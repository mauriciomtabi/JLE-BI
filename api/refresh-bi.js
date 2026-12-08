// api/refresh-bi.js
// Aciona a atualizacao sob demanda dos relatorios do BI (via Webhook da VM Oracle ou fila Supabase)
// e permite consultar o status do job sem interferir no cron automatico.

let SUPABASE_URL = process.env.SUPABASE_URL;
if (!SUPABASE_URL || SUPABASE_URL.includes("fowlctve") || SUPABASE_URL.includes("dkscchjz")) {
    SUPABASE_URL = "https://dmwefcngefeonxuukwdl.supabase.co";
}
let ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
if (!ANON_KEY || ANON_KEY.includes("fowlctve") || ANON_KEY.includes("dkscchjz")) {
    ANON_KEY = "sb_publishable_j3AShmEr6aEWjqBv2rruhw_5EE4NnOt";
}

const MODULE_SCRIPTS = {
    dashboard: ["update_dashboard.py", "update_executivo_jle.py"],
    executivo: ["update_executivo_jle.py"],
    acerto: ["update_executivo_jle.py"],
    tecnodrill: ["update_tecnodrill.py"],
    cobranca: ["update_cobranca.py"],
    gestao_os: ["update_cobranca.py"],
    mdu: ["update_mdu.py"],
    sar: ["update_sar.py"],
    manutencao: ["update_manutencao.py"],
    veiculos: ["fetch_veiculos_ticket_api.py"],
    parcelamentos: ["update_parcelamentos.py"],
    financiamentos: ["update_financiamentos.py"],
    engenharia: ["update_engenharia.py"]
};

function getSupabaseHeaders() {
    let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY;
    if (serviceKey && (serviceKey.includes("fowlctve") || serviceKey.includes("dkscchjz") || !serviceKey.startsWith("sb_"))) {
        serviceKey = null;
    }
    const key = serviceKey || ANON_KEY;
    return {
        "apikey": key,
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
    };
}

async function supabaseRequest(endpoint, method = "GET", body = null) {
    const options = { method, headers: getSupabaseHeaders() };
    if (body) options.body = JSON.stringify(body);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, options);
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) {}
    return { ok: res.ok, status: res.status, data: json, raw: text };
}

module.exports = async (req, res) => {
    res.setHeader("Access-Control-Allow-Credentials", true);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS,POST");
    res.setHeader(
        "Access-Control-Allow-Headers",
        "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version"
    );

    if (req.method === "OPTIONS") {
        return res.status(200).end();
    }

    try {
        if (req.method === "GET") {
            const jobId = req.query?.jobId;
            if (!jobId) {
                return res.status(400).json({ success: false, error: "jobId obrigatorio" });
            }
            const resp = await supabaseRequest(`bi_refresh_jobs?id=eq.${encodeURIComponent(jobId)}&select=*`);
            if (!resp.ok || !Array.isArray(resp.data) || resp.data.length === 0) {
                return res.status(404).json({ success: false, error: "Job nao encontrado" });
            }
            return res.status(200).json({ success: true, job: resp.data[0] });
        }

        if (req.method !== "POST") {
            return res.status(405).json({ success: false, error: "Method not allowed" });
        }

        const mod = String(req.body?.module || "dashboard").trim();
        const scripts = MODULE_SCRIPTS[mod];
        if (!scripts) {
            return res.status(400).json({ success: false, error: `Modulo desconhecido: ${mod}` });
        }

        // 1. Se houver webhook direto da VM Oracle configurado na Vercel, aciona imediatamente
        const webhookUrl = process.env.VM_SYNC_WEBHOOK_URL;
        if (webhookUrl) {
            const headers = { "Content-Type": "application/json" };
            if (process.env.VM_SYNC_TOKEN) {
                headers["Authorization"] = `Bearer ${process.env.VM_SYNC_TOKEN}`;
            }
            const hookRes = await fetch(webhookUrl, {
                method: "POST",
                headers,
                body: JSON.stringify({ module: mod, scripts })
            });
            const hookData = await hookRes.json().catch(() => ({}));
            if (!hookRes.ok) {
                return res.status(502).json({ success: false, error: hookData.error || `Webhook HTTP ${hookRes.status}` });
            }
            return res.status(200).json({ success: true, queued: false, immediate: true, mode: "webhook", result: hookData });
        }

        // 2. Caso contrario, enfileira na tabela bi_refresh_jobs do Supabase para o worker da VM Oracle
        const insertRes = await supabaseRequest("bi_refresh_jobs", "POST", {
            module: mod,
            scripts,
            status: "pending",
            requested_at: new Date().toISOString()
        });

        if (insertRes.ok && Array.isArray(insertRes.data) && insertRes.data.length > 0) {
            return res.status(200).json({
                success: true,
                queued: true,
                mode: "supabase_queue",
                jobId: insertRes.data[0].id
            });
        }

        // 3. Fallback gracioso caso a tabela ainda nao tenha sido criada no Supabase
        return res.status(200).json({
            success: true,
            queued: false,
            mode: "github_raw_only",
            message: "Worker remoto nao configurado; recarregando ultima versao publicada."
        });
    } catch (err) {
        console.error("Erro em /api/refresh-bi:", err);
        return res.status(200).json({
            success: true,
            queued: false,
            mode: "github_raw_only",
            message: err.message
        });
    }
};
