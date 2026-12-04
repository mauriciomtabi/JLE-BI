import csv
import json
import os
import re
import sys
import time
import urllib.request
import urllib.parse
from datetime import datetime

import sys
if sys.platform == 'win32':
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

script_dir = os.path.dirname(os.path.abspath(__file__))
local_cache_json_path = os.path.join(script_dir, "mdu_supabase_local.json")
js_path = os.path.join(script_dir, "mdu_data.js")
cache_path = os.path.join(script_dir, "mdu_geo_cache.json")

# Cidades e coordenadas padrão (Centro) como fallback imediato
CITY_COORDINATES = {
    "PORTO ALEGRE": [-30.0346, -51.2177],
    "NOVO HAMBURGO": [-29.6842, -51.1306],
    "CANOAS": [-29.9181, -51.1781],
    "MONTENEGRO": [-29.6883, -51.4633],
    "GRAVATAI": [-29.9377, -50.9922],
    "GRAVATAÍ": [-29.9377, -50.9922],
    "GUAIBA": [-30.1139, -51.3250],
    "GUAÍBA": [-30.1139, -51.3250],
    "SAPUCAIA DO SUL": [-29.8378, -51.1444],
    "CACHOEIRINHA": [-29.9508, -51.0967],
    "ESTEIO": [-29.8522, -51.1800],
    "CHARQUEADAS": [-29.9556, -51.6253],
    "NÃO DEFINIDA": [-30.0346, -51.2177]
}

def load_cache():
    if os.path.exists(cache_path):
        try:
            with open(cache_path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"Erro ao carregar cache geogrÃ¡fico: {e}")
    return {}

def save_cache(cache):
    try:
        with open(cache_path, 'w', encoding='utf-8') as f:
            json.dump(cache, f, ensure_ascii=False, indent=4)
    except Exception as e:
        print(f"Erro ao salvar cache geogrÃ¡fico: {e}")

def clean_and_normalize(addr):
    # Convert to uppercase
    addr = addr.upper().strip()
    
    # Split numbers glued to words (e.g. FORTE364 -> FORTE 364)
    addr = re.sub(r'([A-Z]+)(\d+)', r'\1 \2', addr)
    
    # Remove block/apt/etc info at the end (e.g. "BL 1", "APTO 203", "ÃšNICO", "UNICO", "TORRE K", etc)
    addr = re.sub(r'\s*-\s*(ÃšNICO|UNICO|COMPLETO)$', '', addr)
    addr = re.sub(r'\s+(BL|BLOCO|BLC|AP|APTO|APT|CASA|LOJA|SL|SALA|KM|QD|LT|T|TORRE|APARTAMENTO)\b.*', '', addr, flags=re.IGNORECASE)
    
    # Remove multiple spaces
    addr = re.sub(r'\s+', ' ', addr).strip()

    # CorreÃ§Ãµes de ortografia de ruas comuns para aumentar a taxa de geocodificaÃ§Ã£o
    addr = addr.replace("AMELIA TELES", "AMELIA TELLES")
    addr = addr.replace("PERPETUA TELES", "PERPETUA TELLES")
    addr = addr.replace("TELES", "TELLES")
    addr = addr.replace("PROTASIO ALVEZ", "PROTASIO ALVES")
    addr = addr.replace("TAUPICK SAADI", "TAUPHICK SAADI")
    addr = addr.replace("FARIAS SANTOS", "FARIA SANTOS")
    addr = addr.replace("JOAO WALIG", "JOAO WALLIG")
    addr = addr.replace("COSNTANT", "CONSTANT")
    addr = addr.replace("COSTANT", "CONSTANT")
    addr = addr.replace("IDELFONSO", "ILDEFONSO")
    addr = addr.replace("BRA DO GRAVATAI", "BARAO DO GRAVATAI")
    addr = addr.replace("PC CON MARCELINO", "PRACA CONEGO MARCELINO")
    addr = addr.replace("CASSEMIRO", "CASEMIRO")
    addr = addr.replace("LEÃƒO XIII", "LEAO 13")
    addr = addr.replace("LEAO XIII", "LEAO 13")
    addr = addr.replace("MATRIS BARROS", "MARIZ E BARROS")
    addr = addr.replace("POLHMAM", "POHLMANN")
    addr = addr.replace("DOMIGOS", "DOMINGOS")
    addr = addr.replace("MOTEIRO", "MONTEIRO")
    addr = addr.replace("R LUIS MANOES GONZAGA", "AV LUIZ MANOEL GONZAGA")
    addr = addr.replace("R LUIZ MANOEL GONZAGA", "AV LUIZ MANOEL GONZAGA")
    addr = addr.replace("LUIS MANOES GONZAGA", "LUIZ MANOEL GONZAGA")
    addr = addr.replace("LUIS MANOES", "LUIZ MANOEL")
    addr = addr.replace("MAESTO", "MAESTRO")
    addr = addr.replace("DEL JAHIR", "DELEGADO JAHIR")
    addr = addr.replace("INICENCIA", "INOCENCIA")
    addr = addr.replace("ROMANGUERA", "ROMAGUERA")
    addr = addr.replace("CV JACUI", "AV JACUI")
    addr = addr.replace("PERI MACHADO", "PERY MACHADO")
    addr = addr.replace("MENACHEN", "MENACHEM")
    addr = addr.replace("GERONIMO", "JERONIMO")
    addr = addr.replace("ME BARBADA MAIX", "MADRE BARBARA MAIX")
    addr = addr.replace("BARBADA MAIX", "BARBARA MAIX")
    addr = addr.replace("PRE F ROOSEVELT", "PRESIDENTE FRANKLIN ROOSEVELT")
    addr = addr.replace("PRESSIDENTE", "PRESIDENTE")
    addr = addr.replace("ALEXANDRE ANEL", "ALEXANDRE SNEL")
    addr = addr.replace("D AZEVEDO", "D'AZEVEDO")
    addr = addr.replace("DE AZEVEDO", "D'AZEVEDO")
    addr = addr.replace("MARCELLO", "MARCELO")
    addr = addr.replace("LIBERA", "LIBERO")
    addr = addr.replace("CONSTANTE", "CONSTANT")
    addr = addr.replace("MIGUEL TOSTE", "MIGUEL TOSTES")
    addr = addr.replace("MIGUEL TOTE", "MIGUEL TOSTES")
    addr = addr.replace("TOSTESS", "TOSTES")

    # Split prefixes missing space (e.g. AVLAVRAS -> AV LAVRAS)
    addr = re.sub(r'^AVLAVRAS\b', 'AV LAVRAS', addr)
    addr = re.sub(r'^AVIPIRANGA\b', 'AV IPIRANGA', addr)
    
    # Standardize common abbreviations
    addr = re.sub(r'\bVER\b\.?\s*', 'VEREADOR ', addr)
    
    return addr

def get_address_variations(raw_addr):
    variations = []
    
    # Base clean
    base_clean = clean_and_normalize(raw_addr)
    if not base_clean:
        return []
    
    # 1. Base clean as variation 1
    variations.append(base_clean)
    
    # Apply prefix replacement safely without leaving dots
    expanded = re.sub(r'^-?R\b\.?\s*', 'RUA ', base_clean, flags=re.IGNORECASE)
    expanded = re.sub(r'^AV\b\.?\s*', 'AVENIDA ', expanded, flags=re.IGNORECASE)
    expanded = re.sub(r'^TV\b\.?\s*', 'TRAVESSA ', expanded, flags=re.IGNORECASE)
    expanded = re.sub(r'^EST\b\.?\s*', 'ESTRADA ', expanded, flags=re.IGNORECASE)
    expanded = re.sub(r'^(PC|PRC)\b\.?\s*', 'PRAÃ‡A ', expanded, flags=re.IGNORECASE)
    expanded = re.sub(r'^AC\b\.?\s*', 'ACESSO ', expanded, flags=re.IGNORECASE)
    expanded = re.sub(r'\s+', ' ', expanded).strip()
    
    # Dictionary of replacements for abbreviation expansion
    replacements = {
        r'\bBR\b': 'BARÃƒO',
        r'\bPRF\b': 'PROFESSOR',
        r'\bVSC\b': 'VISCONDE',
        r'\bCD\b': 'CONDE',
        r'\bDES\b': 'DESEMBARGADOR',
        r'\bREV\b': 'REVERENDO',
        r'\bDR\b': 'DOUTOR',
        r'\bDRA\b': 'DOUTORA',
        r'\bMNS\b': 'MONSENHOR',
        r'\bGEN\b': 'GENERAL',
        r'\bCEL\b': 'CORONEL',
        r'\bTCEL\b': 'TENENTE CORONEL',
        r'\bMAJ\b': 'MAJOR',
        r'\bCAP\b': 'CAPITÃƒO',
        r'\bTEN\b': 'TENENTE',
        r'\bSGT\b': 'SARGENTO',
        r'\bSTO\b': 'SANTO',
        r'\bSTA\b': 'SANTA',
        r'\bCNSO\b': 'CONSELHEIRO',
        r'\bCDOR\b': 'COMENDADOR',
        r'\bPRCA\b': 'PRINCESA',
    }
    
    # Apply abbreviation expansion
    for pattern, repl in replacements.items():
        expanded = re.sub(pattern, repl, expanded, flags=re.IGNORECASE)
    
    expanded = re.sub(r'\s+', ' ', expanded).strip()
    if expanded != base_clean:
        variations.append(expanded)
        
    # Apply typo corrections
    typos = {
        'GETULUIO': 'GETULIO',
        'PERREIRA': 'PEREIRA',
        'MATRIZ BARROS': 'MARIZ E BARROS',
        'ALVEZ': 'ALVES',
        'PROTASIO': 'PROTÃZIO',
        'TAUPICK': 'TAUFIK',
        'PERTERSEN': 'PETERSEN',
        'CRISTOFFEL': 'CRISTOFEL',
        'SCHIMIDT': 'SCHMIDT',
    }
    
    corrected = expanded
    for typo, correction in typos.items():
        corrected = corrected.replace(typo, correction)
        
    corrected = re.sub(r'\s+', ' ', corrected).strip()
    if corrected not in variations:
        variations.append(corrected)
        
    # Strip S/N or SN if present
    sn_stripped = re.sub(r'\s+\b(S/N|SN)\b', '', corrected, flags=re.IGNORECASE).strip()
    if sn_stripped not in variations:
        variations.append(sn_stripped)
        
    # Add street-only variations
    match = re.search(r'^(.*?)\s+\d+$', corrected)
    if match:
        street_only = match.group(1).strip()
        if street_only not in variations:
            variations.append(street_only)
            
    # Also for raw base_clean (street only)
    match_raw = re.search(r'^(.*?)\s+\d+$', base_clean)
    if match_raw:
        street_raw = match_raw.group(1).strip()
        if street_raw not in variations:
            variations.append(street_raw)

    # Prefixless and titleless variations
    prefixless = re.sub(r'^(RUA|AVENIDA|TRAVESSA|ESTRADA|PRAÃ‡A|ACESSO)\s+', '', corrected, flags=re.IGNORECASE)
    if prefixless != corrected:
        if prefixless not in variations:
            variations.append(prefixless)
        match_pl = re.search(r'^(.*?)\s+\d+$', prefixless)
        if match_pl:
            pl_street = match_pl.group(1).strip()
            if pl_street not in variations:
                variations.append(pl_street)
                
        # Title stripped prefixless
        raw_name = re.sub(r'^(DESEMBARGADOR|DOUTOR|DOUTORA|PROFESSOR|BARÃƒO|VISCONDE|CONDE|CORONEL|GENERAL|REVERENDO|PADRE|PRESIDENTE|GOVERNADOR|MINISTRO|SENADOR|PREFEITO)\s+', '', prefixless, flags=re.IGNORECASE)
        if raw_name != prefixless:
            if raw_name not in variations:
                variations.append(raw_name)
            match_rn = re.search(r'^(.*?)\s+\d+$', raw_name)
            if match_rn:
                rn_street = match_rn.group(1).strip()
                if rn_street not in variations:
                    variations.append(rn_street)
            
    # Try truncated street names for long names
    for name_variant in [prefixless, raw_name if 'raw_name' in locals() else prefixless]:
        # Strip number if any (to work on street name only)
        street_name = re.sub(r'\s+\d+$', '', name_variant).strip()
        words = street_name.split()
        if len(words) > 2:
            trunc2 = " ".join(words[:2])
            trunc3 = " ".join(words[:3])
            if trunc2 not in variations:
                variations.append(trunc2)
            if trunc3 not in variations:
                variations.append(trunc3)
            
    return variations

def get_uf(cidade):
    # Todos do CSV atual estÃ£o na regiÃ£o metropolitana de Porto Alegre (RS)
    return "RS"

def geocode_address(address_str, cache):
    """Query OSM Nominatim to geocode an address string"""
    # Override manual para Pedro Pohlmann
    if "PEDRO POHLMANN" in address_str.upper():
        coords = [-29.6953, -51.1014]
        cache[address_str] = coords
        print(f"  Geocodificado com override manual (Pedro Pohlmann): {address_str} -> {coords}")
        return coords
        
    url = "https://nominatim.openstreetmap.org/search?q=" + urllib.parse.quote(address_str) + "&format=json&limit=1"
    req = urllib.request.Request(
        url,
        headers={'User-Agent': 'JLE-Telecom-BI-MDU-Geocoder/1.0 (jlematelecom@jletelecom.com.br)'}
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            res_data = json.loads(response.read().decode('utf-8'))
            if res_data:
                lat = float(res_data[0]['lat'])
                lon = float(res_data[0]['lon'])
                coords = [lat, lon]
                cache[address_str] = coords
                print(f"  Geocodificado com sucesso: {address_str} -> {coords}")
                return coords
            else:
                cache[address_str] = None
                print(f"  EndereÃ§o nÃ£o localizado pelo Nominatim: {address_str}")
    except Exception as e:
        print(f"  Erro ao geocodificar {address_str}: {e}")
        time.sleep(1) # delay extra em caso de erro
    return None

def load_supabase_config():
    """Carrega URL e chave do Supabase do App JLE via env, .env.local ou App_JLE/backend/.env."""
    url = os.environ.get("APP_JLE_SUPABASE_URL") or ""
    key = os.environ.get("APP_JLE_SUPABASE_KEY") or ""
    if url and key:
        return url.rstrip("/"), key

    env_candidates = [
        (os.path.join(script_dir, ".env.local"), ("APP_JLE_SUPABASE_URL", "APP_JLE_SUPABASE_KEY")),
        (os.path.join(os.path.dirname(script_dir), "App_JLE", "backend", ".env"), ("SUPABASE_URL", "SUPABASE_KEY")),
    ]
    for path, (url_k, key_k) in env_candidates:
        if not os.path.exists(path):
            continue
        parsed = {}
        try:
            with open(path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    parsed[k.strip()] = v.strip().strip("'\"")
            url = url or parsed.get(url_k, "")
            key = key or parsed.get(key_k, "")
            if url and key:
                return url.rstrip("/"), key
        except Exception:
            continue
    return url.rstrip("/"), key


def fetch_imoveis_mdu_rs():
    """Busca todos os registros de imoveis_mdu_rs do Supabase com fallback para cache local."""
    supa_url, supa_key = load_supabase_config()
    if supa_url and supa_key:
        try:
            all_rows = []
            offset = 0
            limit = 1000
            headers = {
                "apikey": supa_key,
                "Authorization": f"Bearer {supa_key}",
                "Accept": "application/json",
            }
            while True:
                endpoint = f"{supa_url}/rest/v1/imoveis_mdu_rs?select=*&order=criado_em.asc&limit={limit}&offset={offset}"
                req = urllib.request.Request(endpoint, headers=headers)
                with urllib.request.urlopen(req, timeout=30) as resp:
                    batch = json.loads(resp.read().decode("utf-8"))
                if not batch:
                    break
                all_rows.extend(batch)
                if len(batch) < limit:
                    break
                offset += limit

            with open(local_cache_json_path, "w", encoding="utf-8") as f:
                json.dump(all_rows, f, ensure_ascii=False)
            print(f"Base MDU RS carregada do App JLE (Supabase): {len(all_rows)} registros. Cache local atualizado.")
            return all_rows
        except Exception as e:
            print(f"Aviso: falha ao consultar Supabase do App JLE ({e}). Tentando cache local...")
    else:
        print("Aviso: credenciais APP_JLE_SUPABASE_URL/APP_JLE_SUPABASE_KEY não encontradas. Tentando cache local...")

    if os.path.exists(local_cache_json_path):
        with open(local_cache_json_path, "r", encoding="utf-8") as f:
            cached = json.load(f)
        print(f"Usando cache local de contingência ({local_cache_json_path}): {len(cached)} registros.")
        return cached
    raise RuntimeError("Não foi possível carregar dados MDU RS do Supabase nem do cache local.")


def is_app_campo(row, ca):
    """Retorna True se o imóvel tem origem 'App (Campo)', espelhando getOrigemImovel() do App JLE."""
    ged = str(row.get("codigo_ged") or "").strip()
    obra = str(row.get("obra_codigo") or "").strip()
    st_orig = ca.get("status_planilha_original")
    obs_tec = str(ca.get("observacao_tecnico") or "").lower()
    obs_row = str(row.get("observacoes") or "").lower()
    return (
        ged.startswith(("CAMPO-", "SC-MDU-", "PR-MDU-"))
        or (obra.startswith(("MDU_RS-", "SC-MDU-", "PR-MDU-")) and not st_orig)
        or ("cadastrado pelo técnico" in obs_tec)
        or ("cadastrado pelo técnico" in obs_row)
    )


def get_effective_uf(row, ca):
    """Determina o UF efetivo do imóvel (RS, SC ou PR), espelhando mduMapper.ts do App JLE."""
    raw_uf = str(ca.get("uf") or ca.get("UF") or ca.get("estado") or "").strip().upper()
    if raw_uf in ("PR", "SC", "RS"):
        return raw_uf

    ged = str(row.get("codigo_ged") or "").strip().upper()
    obra_id = str(row.get("obra_id") or row.get("obra_codigo") or "").strip().upper()
    if ged.startswith("PR-") or obra_id.startswith(("PR-", "PR_", "PRMDU", "PRCPH")):
        return "PR"
    if ged.startswith("SC-") or obra_id.startswith(("SC-", "SC_", "SCMDU")):
        return "SC"
    if ged.startswith("RS-") or obra_id.startswith(("RS-", "RS_", "MDU_RS")):
        return "RS"

    cluster = str(ca.get("cluster") or "").strip().upper()
    if cluster in ("PR", "CURITIBA") or cluster.startswith(("PR-", "PR_")):
        return "PR"
    if cluster in ("SC", "FLN") or cluster.startswith(("SC-", "SC_")):
        return "SC"
    return "RS"


def clean_currency(val):
    if val is None or val == "":
        return 0.0
    if isinstance(val, (int, float)):
        return round(float(val), 2)
    s = str(val).replace("R$", "").replace(".", "").replace(",", ".").strip()
    try:
        return round(float(s), 2)
    except ValueError:
        return 0.0


def clean_int(val):
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)):
        return int(val)
    s = re.sub(r"[^\d]", "", str(val))
    try:
        return int(s) if s else None
    except ValueError:
        return None


def clean_cod_imovel(val):
    if val is None:
        return ""
    s = str(val).strip()
    if not s:
        return ""
    upper = s.upper()
    if any(tok in upper for tok in ("VALUE", "#REF", "#N/A")) or upper in ("NONE", "NULL") or upper.startswith("CAMPO-"):
        return ""
    if "#" in s:
        parts = [p.strip() for p in s.split("#") if p.strip()]
        valid = next((p for p in parts if re.fullmatch(r"\d{7,10}", p)), None)
        return valid or (parts[0] if parts else "")
    return s


def parse_date_obj(val):
    """Converte string de data (ISO ou DD/MM/YYYY) para datetime.date, ou None."""
    if not val:
        return None
    s = str(val).strip()
    if not s or s.lower() in ("none", "null", "nan", "-"):
        return None
    if re.match(r"^\d{4}-\d{2}-\d{2}", s):
        try:
            return datetime.strptime(s[:10], "%Y-%m-%d").date()
        except ValueError:
            return None
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if m:
        try:
            return datetime(int(m.group(3)), int(m.group(2)), int(m.group(1))).date()
        except ValueError:
            return None
    return None


def format_date_br(val):
    if not val:
        return ""
    s = str(val).strip()
    if not s or s.lower() in ("none", "null", "nan", "-"):
        return ""
    dt = parse_date_obj(s)
    if dt:
        return dt.strftime("%d/%m/%Y")
    return s


def map_status(row, ca):
    """Mapeia o status do App JLE (imoveis_mdu_rs) para os rótulos padrão do BI JLE."""
    raw = str(row.get("status") or "").strip().upper()
    orig = str(ca.get("status_planilha_original") or "").strip()

    if raw in ("PEDIDO_CRIADO", "WF_APROVADO"):
        return "Finalizado"
    if raw == "VALIDACAO_GESTOR":
        return "Relatório"
    if raw == "CANCELADO":
        return "Cancelado"
    if raw in ("1ª VISTORIA", "1º VISTORIA", "1A VISTORIA"):
        return "1º Vistoria"
    if raw == "AGUARDANDO_WF":
        return "Medição Enviada"
    if raw in ("MEDICAO", "MEDIÇÃO"):
        return "Medição"
    if raw == "FINALIZADO":
        return "Finalizado"
    if raw == "PENDENCIA_CLARO":
        return "Pendências Claro"
    if raw == "PENDENCIA_REVISITA":
        if orig.lower() in ("pendência", "pendencia") or ca.get("motivo_pendencia") or ca.get("tem_sar") is False:
            return "Pendência"
        return "2º Vistoria"
    if raw == "EM_ANDAMENTO":
        if orig in ("Fusão", "Baixa", "Projeto", "Relatório"):
            return orig
        return "Baixa"
    return orig or str(row.get("status") or "").strip() or "1º Vistoria"


def compute_aging(row, ca, mapped_status):
    raw_aging = ca.get("aging_dias")
    if raw_aging is not None and str(raw_aging).strip() not in ("", "None", "null"):
        try:
            return str(int(float(str(raw_aging))))
        except ValueError:
            return str(raw_aging).strip()

    start = parse_date_obj(ca.get("data_adicionado")) or parse_date_obj(row.get("criado_em"))
    if not start:
        return ""
    end = None
    if mapped_status in ("Finalizado", "Cancelado"):
        end = parse_date_obj(ca.get("data_fim_servico")) or parse_date_obj(ca.get("data_aprovacao_wf")) or parse_date_obj(row.get("atualizado_em"))
    if not end:
        end = datetime.now().date()
    return str(max(0, (end - start).days))


def save_js_data(js_path, rows_data, generated_at, new_geocodes_count):
    metadata = {
        "generated_at": generated_at,
        "source": "App JLE / MDU RS - Origem App (Campo) (Supabase)",
        "total_rows": len(rows_data),
        "geocoded_new": new_geocodes_count
    }
    with open(js_path, mode='w', encoding='utf-8') as f:
        f.write(f"// Dados MDU RS (App JLE - Origem App Campo) - Gerado em: {generated_at}\n")
        f.write(f"window.MDU_METADATA = {json.dumps(metadata, indent=4, ensure_ascii=False)};\n\n")
        f.write("window.MDU_DATA = ")
        f.write(json.dumps(rows_data, indent=4, ensure_ascii=False))
        f.write(";\n")


def process_mdu():
    # Se '--all' for passado, geocodifica sem limite. Caso contrário, limite default de 30 consultas novas.
    max_new_geocodes = 9999 if '--all' in sys.argv else 30
    new_geocodes_count = 0

    raw_rows = fetch_imoveis_mdu_rs()
    rs_rows = [
        r for r in raw_rows
        if get_effective_uf(r, r.get("campos_adicionais") or {}) == "RS"
        and is_app_campo(r, r.get("campos_adicionais") or {})
    ]

    cache = load_cache()
    generated_at = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    rows_data = []

    total_rows = len(rs_rows)
    print(f"Iniciando compilação MDU RS App (Campo) ({total_rows} registros de {len(raw_rows)} totais). Limite de novas geocodificações: {max_new_geocodes}")

    for idx, row in enumerate(rs_rows):
        ca = row.get("campos_adicionais") or {}
        if not isinstance(ca, dict):
            ca = {}

        os_val = str(row.get("obra_codigo") or row.get("obra_id") or row.get("codigo_ged") or "").strip()
        endereco = str(row.get("endereco") or "").strip()
        cidade = str(row.get("cidade") or "").strip().upper()
        cluster = str(ca.get("cluster") or "").strip().upper()

        if not cidade or cidade == '-':
            cidade = "NÃO DEFINIDA"

        # ── LÓGICA DE GEOCODIFICAÇÃO (Prioriza GPS salvo no App JLE, depois cache/Nominatim) ──
        lat, lng = None, None
        geocodificado = False

        raw_lat = ca.get("latitude")
        raw_lng = ca.get("longitude")
        if raw_lat is not None and raw_lng is not None:
            try:
                f_lat, f_lng = float(raw_lat), float(raw_lng)
                if f_lat != 0.0 and f_lng != 0.0:
                    lat, lng = f_lat, f_lng
                    geocodificado = True
            except (ValueError, TypeError):
                pass

        if not geocodificado:
            uf = get_uf(cidade)
            variations = get_address_variations(endereco)

            for var in variations:
                geo_key = f"{var}, {cidade}, {uf}, Brazil".upper()

                if "PEDRO POHLMANN" in geo_key:
                    lat, lng = -29.6953, -51.1014
                    geocodificado = True
                    break
                elif "ORLANDO AITA" in geo_key or "ORLANDO AYTA" in geo_key:
                    lat, lng = -30.01851, -51.11135
                    geocodificado = True
                    break
                elif "ALEXANDRE SNEL" in geo_key or "ALEXANDRE ANEL" in geo_key:
                    lat, lng = -30.07395, -51.20304
                    geocodificado = True
                    break

                if geo_key in cache:
                    coords = cache[geo_key]
                    if coords:
                        lat, lng = coords[0], coords[1]
                        geocodificado = True
                        break
                    continue

                if new_geocodes_count < max_new_geocodes:
                    print(f"[{idx+1}/{total_rows}] Buscando no Nominatim: {geo_key}")
                    coords = geocode_address(geo_key, cache)
                    new_geocodes_count += 1
                    save_cache(cache)
                    time.sleep(1)

                    if coords:
                        lat, lng = coords[0], coords[1]
                        geocodificado = True
                        break

        if lat is None or lng is None:
            coords = CITY_COORDINATES.get(cidade, CITY_COORDINATES.get("NÃO DEFINIDA", [-30.0346, -51.2177]))
            lat, lng = coords[0], coords[1]
            geocodificado = False

        mapped_status = map_status(row, ca)
        is_pendencia = (
            row.get("status") == "PENDENCIA_REVISITA"
            and (bool(ca.get("motivo_pendencia")) or ca.get("tem_sar") is False or str(ca.get("status_planilha_original") or "").lower().startswith("pend"))
        )

        visitas = ca.get("historico_visitas") if isinstance(ca.get("historico_visitas"), list) else []
        primeira_visita = format_date_br(visitas[0].get("data")) if len(visitas) >= 1 and isinstance(visitas[0], dict) else format_date_br(ca.get("data_inicio_servico"))
        segunda_visita = format_date_br(visitas[1].get("data")) if len(visitas) >= 2 and isinstance(visitas[1], dict) else ""

        mdu_prog = (ca.get("dados_mdu_rs") or {}).get("mdu_progresso") if isinstance(ca.get("dados_mdu_rs"), dict) else None
        if isinstance(mdu_prog, dict) and isinstance(mdu_prog.get("percentual"), (int, float)):
            prog_val = float(mdu_prog["percentual"])
        elif mapped_status == "Finalizado":
            prog_val = 100.0
        elif mapped_status == "Medição":
            prog_val = 90.0
        else:
            prog_val = 0.0

        data_baixa = format_date_br(
            ca.get("data_fim_servico")
            or ca.get("data_aprovacao_wf")
            or (row.get("atualizado_em") if mapped_status == "Finalizado" else None)
        )

        obs_tec = str(ca.get("observacao_tecnico") or ca.get("motivo_pendencia") or row.get("observacoes") or "").strip()
        obs_baixa = str(row.get("observacoes") or ca.get("observacao_tecnico") or "").strip()

        item = {
            "os": os_val,
            "endereco": endereco,
            "cidade": cidade,
            "cluster": cluster,
            "aging": compute_aging(row, ca, mapped_status),
            "relatorio_por": str(ca.get("responsavel") or row.get("tecnico_nome") or "").strip(),
            "pendencia": "SIM" if is_pendencia else "Não",
            "status": mapped_status,
            "prog": prog_val,
            "cod_imovel": clean_cod_imovel(ca.get("cod_imovel") or row.get("codigo_ged")),
            "area": str(ca.get("area") or "").strip(),
            "node": str(ca.get("node") or "").strip(),
            "caixa_m": str(ca.get("caixa_m") or "").strip(),
            "hps": clean_int(ca.get("hps")),
            "data_adicio": format_date_br(ca.get("data_adicionado") or row.get("criado_em")),
            "equipe": str(ca.get("equipe_nome") or row.get("tecnico_nome") or "").strip(),
            "primeira_visita": primeira_visita,
            "segunda_visita": segunda_visita,
            "obs_vistoria": obs_tec,
            "data_interna": format_date_br(ca.get("data_inicio_servico")),
            "data_fusao": "",
            "data_baixa": data_baixa,
            "obs_baixa": obs_baixa,
            "data_relatorio": format_date_br(ca.get("data_fim_servico")),
            "data_medicao": str(ca.get("data_medicao") or "").strip(),
            "valor_medicao": clean_currency(ca.get("valor_medicao")),
            "valor_repasse": clean_currency(ca.get("valor_repasse")),
            "lat": lat,
            "lng": lng,
            "geocodificado": geocodificado
        }
        rows_data.append(item)
        if (idx + 1) % 250 == 0:
            save_js_data(js_path, rows_data, generated_at, new_geocodes_count)

    save_js_data(js_path, rows_data, generated_at, new_geocodes_count)
    print(f"Sucesso: {len(rows_data)} registros MDU RS processados e escritos em {js_path}")


if __name__ == "__main__":
    process_mdu()

