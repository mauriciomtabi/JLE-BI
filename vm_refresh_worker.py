"""Worker leve para a VM Oracle atender cliques no botao Atualizar do cabecalho do BI.

Nao interfere nos crons automaticos: usa o mesmo git pull --rebase + commit + push
com lock exclusivo para evitar conflitos simultaneos.
"""

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOCK_FILE = ROOT / ".refresh_worker.lock"

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://dmwefcngefeonxuukwdl.supabase.co")
SUPABASE_KEY = (
    os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    or os.environ.get("SUPABASE_ANON_KEY")
    or "sb_publishable_j3AShmEr6aEWjqBv2rruhw_5EE4NnOt"
)

OUTPUT_MAP = {
    "update_dashboard.py": ["data.js"],
    "update_executivo_jle.py": ["executivo_jle_data.js"],
    "update_tecnodrill.py": ["tecnodrill_data.js"],
    "update_cobranca.py": ["cobranca_data.js", "cobranca_simple.json"],
    "update_mdu.py": ["mdu_data.js"],
    "update_sar.py": ["sar_data.js"],
    "update_manutencao.py": ["manutencao_data.js"],
    "update_jle_bi_veiculos.py": ["veiculos_data.js"],
    "fetch_veiculos_ticket_api.py": ["veiculos_data.js"],
    "update_parcelamentos.py": ["parcelamentos_data.js"],
    "update_financiamentos.py": ["financiamentos_data.js"],
    "update_engenharia.py": ["engenharia_data.js"],
}


def sb_request(endpoint, method="GET", payload=None):
    url = f"{SUPABASE_URL}/rest/v1/{endpoint}"
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else None


def bump_sw():
    sw = ROOT / "sw.js"
    if not sw.exists():
        return
    lines = sw.read_text(encoding="utf-8").splitlines()
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    updated = [
        f"// Versao: {now_str}" if line.startswith("// Versao:") else line
        for line in lines
    ]
    sw.write_text("\n".join(updated) + "\n", encoding="utf-8")


def run_job(job):
    job_id = job["id"]
    module = job["module"]
    scripts = job.get("scripts") or []
    print(f"[{datetime.now().isoformat()}] Processando job #{job_id} ({module}): {scripts}")

    sb_request(
        f"bi_refresh_jobs?id=eq.{job_id}",
        "PATCH",
        {"status": "running", "started_at": datetime.now(timezone.utc).isoformat()},
    )

    try:
        git_publish = ROOT / "cloud_runners" / "git_publish.sh"
        files_to_add = []
        for script in scripts:
            script_path = ROOT / script
            if not script_path.exists():
                raise FileNotFoundError(f"Script nao encontrado: {script}")
            subprocess.run([sys.executable, str(script_path)], cwd=ROOT, check=True)
            files_to_add.extend(OUTPUT_MAP.get(script, []))

        existing = [f for f in dict.fromkeys(files_to_add) if (ROOT / f).exists()]
        if git_publish.exists():
            for f in existing:
                subprocess.run(
                    ["bash", str(git_publish), f, f"data({module}): atualizacao sob demanda via BI"],
                    cwd=ROOT,
                    check=True,
                )
        elif existing:
            bump_sw()
            existing.append("sw.js")
            subprocess.run(["git", "add", *existing], cwd=ROOT, check=True)
            diff = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=ROOT)
            if diff.returncode != 0:
                subprocess.run(
                    ["git", "commit", "-m", f"data({module}): atualizacao sob demanda via BI"],
                    cwd=ROOT,
                    check=True,
                )
                subprocess.run(["git", "push", "origin", "main"], cwd=ROOT, check=True)

        sb_request(
            f"bi_refresh_jobs?id=eq.{job_id}",
            "PATCH",
            {
                "status": "done",
                "finished_at": datetime.now(timezone.utc).isoformat(),
                "message": "Atualizado com sucesso",
            },
        )
        print(f"Job #{job_id} concluido.")
    except Exception as exc:
        print(f"Erro no job #{job_id}: {exc}")
        sb_request(
            f"bi_refresh_jobs?id=eq.{job_id}",
            "PATCH",
            {
                "status": "error",
                "finished_at": datetime.now(timezone.utc).isoformat(),
                "message": str(exc)[:500],
            },
        )


def main():
    print("VM Refresh Worker iniciado (polling bi_refresh_jobs a cada 5s)...")
    while True:
        try:
            jobs = sb_request("bi_refresh_jobs?status=eq.pending&order=requested_at.asc&limit=1")
            if jobs:
                run_job(jobs[0])
        except urllib.error.HTTPError as err:
            print(f"HTTP {err.code} ao consultar Supabase: {err.read().decode('utf-8', 'ignore')}")
        except Exception as exc:
            print(f"Erro no loop do worker: {exc}")
        time.sleep(5)


if __name__ == "__main__":
    main()
