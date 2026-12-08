"""Le a planilha 'Acerto de contas JLE x TecnoDrill' (sem altera-la) e gera o bloco
window.ACERTO_JLE_TECNODRILL_DATA dentro de executivo_jle_data.js.

O bloco vai no mesmo arquivo do Consolidado JLE para ser publicado pelos mesmos
crons e pelo mesmo botao Atualizar da VM, sem configuracao extra na VM.
Uso isolado: python update_acerto_jle_tecnodrill.py [--source arquivo.xlsx]
"""
import argparse
import datetime as dt
import json
import re
import shutil
import unicodedata
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / 'acerto_jle_tecnodrill_local.xlsx'
OUTPUT = ROOT / 'executivo_jle_data.js'
VAR = 'ACERTO_JLE_TECNODRILL_DATA'
FOLDERS = [
    Path(r'\\10.121.21.252\financeiro\Angelita\2026\FLUXO DIARIO'),
    Path(r'\\10.121.21.252\financeiro\Angelita\2026'),
    Path('/mnt/jle/financeiro/Angelita/2026/FLUXO DIARIO'),
    Path('/mnt/jle/financeiro/Angelita/2026'),
]

TOTAL_KEYS = {
    'despesasmensaispagaspelajle': 'jle_total',
    'compromissomensal': 'compromisso',
    'resultadooperacao': 'resultado',
    'resultadotecnodrillsemjle': 'resultado_sem_jle',
}


def normalize(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', str(value or '')).lower() if not unicodedata.combining(c))


def key(value):
    return re.sub('[^a-z0-9]', '', normalize(value))


def money(value):
    """Valor da celula (ja calculado pelo Excel) em reais com 2 casas; None se vazio."""
    if value is None or value == '':
        return None
    if isinstance(value, (int, float, Decimal)):
        number = Decimal(str(value))
    else:
        text = str(value).strip().replace('R$', '').replace(' ', '')
        if not text or text.startswith('='):
            return None
        if ',' in text:
            text = text.replace('.', '').replace(',', '.')
        try:
            number = Decimal(text)
        except Exception:
            return None
    if not number.is_finite():
        return None
    return float(number.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def classify(label):
    k = key(label)
    if k in TOTAL_KEYS:
        return TOTAL_KEYS[k]
    if k.startswith('receita'):
        return 'receitas'
    if 'tecnodril' in k and k.startswith('despesa'):
        return 'tecnodrill_ops'
    return None


def choose_source():
    candidates = []
    for folder in FOLDERS:
        try:
            if not folder.is_dir():
                continue
            for p in folder.glob('*.xlsx'):
                n = key(p.name)
                if not p.name.startswith('~$') and 'acerto' in n and 'tecnodril' in n:
                    candidates.append(p)
        except OSError:
            continue
    if candidates:
        return max(candidates, key=lambda p: p.stat().st_mtime), False
    if CACHE.is_file():
        return CACHE, True
    raise FileNotFoundError('Planilha Acerto JLE x TecnoDrill indisponivel na rede e no cache.')


def build(source, original_name=None, fallback=False):
    wb = openpyxl.load_workbook(source, read_only=True, data_only=True)
    try:
        sheet = header_row = None
        rows = []
        for ws in wb:
            rows = [list(r) for r in ws.iter_rows(values_only=True)]
            for i, r in enumerate(rows):
                if any(key(v) == 'competencia' for v in r if isinstance(v, str)):
                    sheet, header_row = ws.title, i
                    break
            if sheet:
                break
        if sheet is None:
            raise ValueError('Linha "Competencia" nao encontrada; base anterior preservada.')

        header = rows[header_row]
        label_col = next(i for i, v in enumerate(header) if isinstance(v, str) and key(v) == 'competencia')
        months = []  # (coluna, 'YYYY-MM')
        for i, v in enumerate(header):
            if isinstance(v, (dt.datetime, dt.date)):
                months.append((i, f'{v.year:04d}-{v.month:02d}'))
        if not months:
            raise ValueError('Nenhuma competencia (mes) no cabecalho; base anterior preservada.')

        items, totals = [], {}
        reached_total = False
        for r in rows[header_row + 1:]:
            label = r[label_col] if label_col < len(r) else None
            if not isinstance(label, str) or not label.strip():
                continue
            label = re.sub(r'\s+', ' ', label).strip()
            values = {p: money(r[c] if c < len(r) else None) for c, p in months}
            kind = classify(label)
            if kind:
                totals[kind] = values
                if kind == 'jle_total':
                    reached_total = True
                continue
            if not reached_total:
                group = 'Financiamentos' if key(label).startswith('financiamento') else 'Despesas e repasses'
                items.append({'label': label, 'group': group, 'values': values})

        missing = [k for k in ('jle_total', 'tecnodrill_ops', 'receitas', 'resultado') if k not in totals]
        if missing:
            raise ValueError(f'Linhas de total ausentes: {", ".join(missing)}; base anterior preservada.')

        result = []
        for _, period in months:
            def val(kind):
                return totals.get(kind, {}).get(period)
            item_values = {it['label']: it['values'].get(period) for it in items}
            jle_items_sum = round(sum(v or 0 for v in item_values.values()), 2)
            jle_total = val('jle_total')
            tec = val('tecnodrill_ops')
            receitas = val('receitas')
            if not any([jle_items_sum, jle_total, tec, receitas]):
                continue  # competencia ainda sem lancamentos
            compromisso = val('compromisso')
            if compromisso is None:
                compromisso = round((jle_total or 0) + (tec or 0), 2)
            resultado = val('resultado')
            if resultado is None:
                resultado = round((receitas or 0) - compromisso, 2)
            sem_jle = val('resultado_sem_jle')
            if sem_jle is None:
                sem_jle = round((receitas or 0) - (tec or 0), 2)
            # Itens lancados mas que a propria planilha deixou fora do total pago pela JLE
            outside = round(jle_items_sum - (jle_total or 0), 2)
            result.append({
                'period': period,
                'items': item_values,
                'jle_total': jle_total or 0,
                'jle_items_sum': jle_items_sum,
                'outside_total': outside if abs(outside) >= 0.01 else 0,
                'tecnodrill_ops': tec or 0,
                'compromisso': compromisso,
                'receitas': receitas or 0,
                'resultado': resultado,
                'resultado_sem_jle': sem_jle,
            })
        if not result:
            raise ValueError('Nenhuma competencia com valores; base anterior preservada.')

        return {
            'metadata': {
                'generated_at': dt.datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                'source_file': original_name or Path(source).name,
                'source_modified_at': dt.datetime.fromtimestamp(Path(source).stat().st_mtime).isoformat(timespec='seconds'),
                'sheet': sheet,
                'fallback': fallback,
                'first_period': result[0]['period'],
                'last_period': result[-1]['period'],
            },
            'items': [{'label': it['label'], 'group': it['group']} for it in items],
            'months': result,
        }
    finally:
        wb.close()


def render_block(data):
    return f'window.{VAR} = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n'


def previous_block(text):
    """Bloco do acerto ja publicado, para preservar se a planilha falhar."""
    m = re.search(r'^window\.' + VAR + r' = .*?;\n?$', text, flags=re.M)
    return (m.group(0).rstrip('\n') + '\n') if m else ''


def generate_block(source=None, original_name=None):
    """Retorna o bloco JS novo, ou None se nao der para ler a planilha."""
    try:
        if source:
            src, fallback = Path(source), False
        else:
            src, fallback = choose_source()
        data = build(src, original_name or src.name, fallback)
        if src.resolve() != CACHE.resolve():
            try:
                shutil.copy2(src, CACHE)
            except OSError as exc:
                print('Acerto JLE x TecnoDrill: cache nao atualizado:', exc)
        last = data['months'][-1]
        print(f"Acerto JLE x TecnoDrill: {len(data['months'])} competencias "
              f"({data['metadata']['first_period']} a {data['metadata']['last_period']}) | "
              f"ultimo mes resultado {last['resultado']}")
        return render_block(data)
    except Exception as exc:
        print('Acerto JLE x TecnoDrill: base anterior preservada ->', exc)
        return None


def merge_into(executivo_body, new_block, old_text=''):
    """Junta o bloco do acerto ao conteudo do Consolidado (novo ou o ja publicado)."""
    base = re.sub(r'^window\.' + VAR + r' = .*?;\n?$', '', executivo_body, flags=re.M).rstrip('\n') + '\n'
    block = new_block or previous_block(old_text)
    return base + block


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path)
    args = parser.parse_args()
    block = generate_block(args.source)
    if block is None:
        raise SystemExit(1)
    current = OUTPUT.read_text(encoding='utf-8') if OUTPUT.is_file() else ''
    body = merge_into(current, block)
    tmp = OUTPUT.with_suffix('.js.tmp')
    tmp.write_text(body, encoding='utf-8')
    tmp.replace(OUTPUT)


if __name__ == '__main__':
    main()
