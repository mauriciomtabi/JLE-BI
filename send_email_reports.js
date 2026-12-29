// send_email_reports.js
// ATENÇÃO: O disparo automatizado oficial é gerenciado exclusivamente pelo Vercel Cron (/api/cron.js).
// Este script local permanece apenas para testes manuais sob demanda explícita (com flag --force).

if (!process.argv.includes('--force')) {
    console.log("[INFO] send_email_reports.js: Disparo automático delegado exclusivamente ao Vercel Cron (/api/cron.js).");
    console.log("[INFO] Para forçar execução manual de teste, passe o argumento --force.");
    process.exit(0);
}

const fs = require('fs');
const path = require('path');

const SUPABASE_URL = process.env.SUPABASE_URL || "https://dmwefcngefeonxuukwdl.supabase.co";
const ANON_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_j3AShmEr6aEWjqBv2rruhw_5EE4NnOt";
const RESEND_API_KEY = process.env.RESEND_API_KEY; // nunca deixar a chave no código: configurar na Vercel / .env.local
const FROM_EMAIL = "bi@jletelecom.com.br";
const BI_URL = "https://jle-bi.vercel.app";
const SHEETS_URL = "https://docs.google.com/spreadsheets/d/1eEJLaV7D0rthjC5H1MppXyk7dyroqn2h/edit";
const SHEETS_CSV_URL = "https://docs.google.com/spreadsheets/d/1eEJLaV7D0rthjC5H1MppXyk7dyroqn2h/export?format=csv&gid=260790893";

console.log("==========================================================");
console.log("JLE TELECOM - DISPARADOR DE E-MAILS EM NUVEM (RESEND)");
console.log(`Executado em: ${new Date().toISOString()}`);
console.log("==========================================================");

// Utilitário para requisições HTTPS nativas (Node.js 18+)
async function fetchSupabase(endpoint, method = 'GET', body = null) {
    const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
    const headers = {
        "apikey": ANON_KEY,
        "Authorization": `Bearer ${ANON_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
    };
    
    const options = { method, headers };
    if (body) {
        options.body = JSON.stringify(body);
    }
    
    const res = await fetch(url, options);
    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`HTTP ${res.status}: ${errText}`);
    }
    return res.json();
}

async function sendResendEmail(to, subject, html, attachments = null) {
    const url = "https://api.resend.com/emails";
    const headers = {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json"
    };
    
    const body = {
        from: `"BI JLE Telecom" <${FROM_EMAIL}>`,
        to: to,
        subject: subject,
        html: html
    };
    if (attachments && Array.isArray(attachments) && attachments.length > 0) {
        body.attachments = attachments;
    }
    
    const res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body)
    });
    
    const resData = await res.json();
    if (!res.ok) {
        throw new Error(`Resend Error: ${JSON.stringify(resData)}`);
    }
    return resData;
}

function parseCsv(csvText) {
    const lines = [];
    let row = [];
    let inQuotes = false;
    let currentCell = '';
    
    for (let i = 0; i < csvText.length; i++) {
        const char = csvText[i];
        const nextChar = csvText[i + 1];
        
        if (char === '"') {
            if (inQuotes && nextChar === '"') {
                currentCell += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            row.push(currentCell);
            currentCell = '';
        } else if ((char === '\r' || char === '\n') && !inQuotes) {
            row.push(currentCell);
            if (row.length > 0 && row.some(cell => cell !== '')) {
                lines.push(row);
            }
            row = [];
            currentCell = '';
            if (char === '\r' && nextChar === '\n') {
                i++;
            }
        } else {
            currentCell += char;
        }
    }
    if (currentCell || row.length > 0) {
        row.push(currentCell);
        lines.push(row);
    }
    return lines;
}

async function getMduStatusCounts() {
    try {
        const excludeStatus = ["FINALIZADO", "FINALIZADA", "CANCELADO", "CANCELADA"];
        const counts = {};
        let totalActive = 0;
        let generatedAt = "N/D";
        let content = null;

        // 1. Tentar ler mdu_data.js local
        try {
            const jsPath = path.join(process.cwd(), 'mdu_data.js');
            if (fs.existsSync(jsPath)) {
                content = fs.readFileSync(jsPath, 'utf8');
            }
        } catch (e) {}

        // 2. Se não existir localmente (ex: Vercel Serverless), buscar do GitHub Raw ou Vercel
        if (!content) {
            const urls = [
                'https://raw.githubusercontent.com/mauriciomtabi/JLE-BI/main/mdu_data.js',
                'https://jle-bi.vercel.app/mdu_data.js'
            ];
            for (const url of urls) {
                try {
                    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                    if (res.ok) {
                        content = await res.text();
                        if (content && content.includes('window.MDU_DATA')) break;
                    }
                } catch (e) {
                    console.warn(`Falha ao buscar mdu_data.js de ${url}:`, e.message);
                }
            }
        }

        // 3. Processar o conteúdo de mdu_data.js se disponível
        if (content) {
            try {
                const generatedAtMatch = content.match(/"generated_at"\s*:\s*"([^"]+)"/) || content.match(/Gerado em:\s*([^\r\n]+)/);
                if (generatedAtMatch) generatedAt = generatedAtMatch[1].trim();

                const idx = content.indexOf('window.MDU_DATA');
                if (idx !== -1) {
                    const jsonStart = content.indexOf('[', idx);
                    const jsonEnd = content.lastIndexOf(']');
                    if (jsonStart !== -1 && jsonEnd !== -1) {
                        const mduData = JSON.parse(content.substring(jsonStart, jsonEnd + 1));
                        mduData.forEach(r => {
                            let status = r.status ? r.status.trim() : '';
                            const statusUpper = status.toUpperCase();

                            if (excludeStatus.includes(statusUpper)) return;

                            if (/^1[ºoOaA]?s*Vistoria/i.test(status) || statusUpper === 'VISTORIA' ||
                                /^2[ºoOaA]?s*Vistoria/i.test(status) ||
                                statusUpper === 'BAIXA' ||
                                statusUpper === 'PROJETO' ||
                                statusUpper === 'NÃO DEFINIDO' || statusUpper === 'NÃO DEFINIDA' || status === '' || status === '-') {
                                status = 'Não Adequado';
                            } else if (statusUpper === 'FUSÃO' || statusUpper === 'FUSAO') {
                                status = 'Pendências Claro';
                            }

                            counts[status] = (counts[status] || 0) + 1;
                            totalActive++;
                        });

                        return { counts, total: totalActive, generated_at: generatedAt };
                    }
                }
            } catch (e) {
                console.warn("Erro ao processar mdu_data.js:", e.message);
            }
        }

        // 4. Fallback via Google Sheets CSV caso mdu_data.js falhe totalmente
        console.log("Baixando planilha do Google Sheets para o e-mail (fallback)...");
        const res = await fetch('https://docs.google.com/spreadsheets/d/1eEJLaV7D0rthjC5H1MppXyk7dyroqn2h/export?format=csv&gid=260790893', {
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        if (!res.ok) throw new Error(`Erro ao baixar a planilha: HTTP ${res.status}`);
        const csvText = await res.text();
        
        const rows = parseCsv(csvText);
        if (rows.length === 0) throw new Error("Planilha vazia ou inválida.");

        const headers = rows[0];
        const statusIdx = headers.findIndex(h => h.trim().toUpperCase() === "STATUS");
        
        for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            let colIdx = statusIdx;
            if (colIdx === -1 || colIdx >= r.length) colIdx = 8;
            if (headers[0] === '' && r.length < headers.length && colIdx > 0) {
                colIdx = colIdx - 1;
            }
            
            let status = (r[colIdx] || '').trim();
            const statusUpper = status.toUpperCase();
            if (excludeStatus.includes(statusUpper)) continue;
            
            if (/^1[ºoOaA]?s*Vistoria/i.test(status) || statusUpper === 'VISTORIA' ||
                /^2[ºoOaA]?s*Vistoria/i.test(status) ||
                statusUpper === 'BAIXA' ||
                statusUpper === 'PROJETO' ||
                statusUpper === 'NÃO DEFINIDO' || statusUpper === 'NÃO DEFINIDA' || status === '' || status === '-') {
                status = 'Não Adequado';
            } else if (statusUpper === 'FUSÃO' || statusUpper === 'FUSAO') {
                status = 'Pendências Claro';
            }
            
            counts[status] = (counts[status] || 0) + 1;
            totalActive++;
        }
        
        const utcDate = new Date();
        const brOffset = -3 * 60 * 60 * 1000;
        const localDate = new Date(utcDate.getTime() + brOffset);
        const day = String(localDate.getUTCDate()).padStart(2, '0');
        const month = String(localDate.getUTCMonth() + 1).padStart(2, '0');
        const year = localDate.getUTCFullYear();
        const hours = String(localDate.getUTCHours()).padStart(2, '0');
        const minutes = String(localDate.getUTCMinutes()).padStart(2, '0');
        const seconds = String(localDate.getUTCSeconds()).padStart(2, '0');
        generatedAt = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
        
        return { counts, total: totalActive, generated_at: generatedAt };
    } catch (err) {
        console.error("Erro ao obter dados do MDU:", err);
        return null;
    }
}

function matchStatus(key, dbKey) {
    const k = key.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const db = dbKey.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    
    if (k === db) return true;
    
    // Substring checks for 1ª / 2ª Vistoria
    if (db.includes('1') && db.includes('vistoria') && k.includes('1') && k.includes('vistoria')) return true;
    if (db.includes('2') && db.includes('vistoria') && k.includes('2') && k.includes('vistoria')) return true;
    
    // Checks for Não Definido
    if ((db === '' || db.includes('definido') || db.includes('indefinido')) && 
        (k === '' || k.includes('definido') || k.includes('indefinido'))) return true;
    
    return false;
}

function formatEmailGeneratedAt(str) {
    if (!str || str === 'N/D' || String(str).trim() === '') {
        const utcDate = new Date();
        const brOffset = -3 * 60 * 60 * 1000;
        const localDate = new Date(utcDate.getTime() + brOffset);
        const day = String(localDate.getUTCDate()).padStart(2, '0');
        const month = String(localDate.getUTCMonth() + 1).padStart(2, '0');
        const year = localDate.getUTCFullYear();
        const hours = String(localDate.getUTCHours()).padStart(2, '0');
        const minutes = String(localDate.getUTCMinutes()).padStart(2, '0');
        return `${day}/${month}/${year} às ${hours}:${minutes}`;
    }
    const val = String(str).trim();
    const match = val.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (match) {
        return `${match[3]}/${match[2]}/${match[1]} às ${match[4]}:${match[5]}`;
    }
    try {
        if (val.includes('T') || val.includes('-')) {
            const d = new Date(val.includes('T') ? val : val.replace(' ', 'T'));
            if (!isNaN(d.getTime())) {
                const brDate = new Date(d.getTime() - 3 * 60 * 60 * 1000);
                const day = String(brDate.getUTCDate()).padStart(2, '0');
                const month = String(brDate.getUTCMonth() + 1).padStart(2, '0');
                const year = brDate.getUTCFullYear();
                const hours = String(brDate.getUTCHours()).padStart(2, '0');
                const minutes = String(brDate.getUTCMinutes()).padStart(2, '0');
                return `${day}/${month}/${year} às ${hours}:${minutes}`;
            }
        }
        return val;
    } catch {
        return val;
    }
}

function buildEmailHtml(data, reportName) {
    const generatedAt = formatEmailGeneratedAt(data.generated_at);
    const total = data.total;
    
    // Fuso horário fixo de Brasília (UTC-3)
    const utcDate = new Date();
    const brOffset = -3 * 60 * 60 * 1000; // -3 horas em milissegundos
    const localDate = new Date(utcDate.getTime() + brOffset);
    const day = String(localDate.getUTCDate()).padStart(2, '0');
    const month = String(localDate.getUTCMonth() + 1).padStart(2, '0');
    const year = localDate.getUTCFullYear();
    const hours = String(localDate.getUTCHours()).padStart(2, '0');
    const minutes = String(localDate.getUTCMinutes()).padStart(2, '0');
    const nowStr = `${day}/${month}/${year} às ${hours}:${minutes}`;
    
    // Obter quantidades específicas para destaque
    let medicaoCount = 0;
    let relatorioCount = 0;
    Object.keys(data.counts).forEach(k => {
        if (k.toLowerCase().includes('medicao') || k.toLowerCase().includes('medição')) {
            medicaoCount += data.counts[k];
        }
        if (k.toLowerCase().includes('relatorio') || k.toLowerCase().includes('relatório')) {
            relatorioCount += data.counts[k];
        }
    });

    const statusOrder = [
        { key: "1ª Vistoria", color: "#004f71" },
        { key: "2ª Vistoria", color: "#004f71" },
        { key: "Projeto",     color: "#004f71" },
        { key: "Fusão",       color: "#004f71" },
        { key: "Medição",     color: "#004f71" },
        { key: "Relatório",   color: "#004f71" },
        { key: "Baixa",       color: "#004f71" },
        { key: "Não Definido", color: "#004f71" }
    ];
    
    const statusItems = [];
    statusOrder.forEach(s => {
        let cnt = 0;
        Object.keys(data.counts).forEach(k => {
            if (matchStatus(s.key, k)) {
                cnt = data.counts[k];
            }
        });
        if (cnt > 0) {
            statusItems.push({ key: s.key, count: cnt, color: s.color });
        }
    });

    // Adicionar outros status eventuais não mapeados
    Object.keys(data.counts).forEach(k => {
        const isMapped = statusOrder.some(s => matchStatus(s.key, k));
        if (!isMapped && data.counts[k] > 0) {
            statusItems.push({ key: k, count: data.counts[k], color: "#747d8c" });
        }
    });

    // Ordenar do maior para o menor
    statusItems.sort((a, b) => b.count - a.count);

    let statusRows = "";
    statusItems.forEach(item => {
        statusRows += `
        <tr>
            <td style="padding: 12px 20px; border-bottom: 1px solid #f0f0f0; font-size: 14px; color: #2c3e50; font-weight: 500;">
                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${item.color}; margin-right:8px; vertical-align:middle;"></span>
                ${item.key}
            </td>
            <td style="padding: 12px 20px; border-bottom: 1px solid #f0f0f0; text-align:center;">
                <span style="background:rgba(0,79,113,0.06); color:#004f71; padding:4px 14px; border-radius:20px; font-size:13px; font-weight:700;">${item.count}</span>
            </td>
        </tr>`;
    });

    return `
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="margin:0; padding:0; background:#f4f6f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6f9; padding: 30px 10px;">
            <tr>
                <td align="center">
                    <table width="600" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff; border-radius:16px; overflow:hidden; box-shadow: 0 8px 30px rgba(0,0,0,0.05); border: 1px solid #e1e8ed;">
                        <!-- HEADER -->
                        <tr>
                            <td style="background: #004f71; padding: 32px 40px; border-bottom: 4px solid #f39f18;">
                                <table width="100%" cellpadding="0" cellspacing="0" border="0">
                                    <tr>
                                        <td align="left" valign="middle">
                                            <h1 style="margin:0; font-size:24px; font-weight:800; color:#ffffff; line-height:1.2;">${reportName}</h1>
                                            <div style="font-size:12px; color:rgba(255,255,255,0.7); margin-top:6px; font-weight: 500;">Atualizado em: ${generatedAt}</div>
                                        </td>
                                    </tr>
                                </table>
                            </td>
                        </tr>
                        
                        <!-- CARD DE DESTAQUE -->
                        <tr>
                            <td style="padding: 30px 40px 0;">
                                <table width="100%" cellpadding="0" cellspacing="0" border="0">
                                    <tr>
                                        <td colspan="3" style="background: rgba(0,79,113,0.04); border-radius: 12px; border: 1px solid rgba(0,79,113,0.08); text-align: center; padding: 24px;">
                                            <div style="font-size: 11px; color: #747d8c; text-transform: uppercase; letter-spacing: 1.5px; font-weight: 700; margin-bottom: 6px;">ORDENS DE SERVIÇO EM ANDAMENTO</div>
                                            <div style="font-size: 42px; font-weight: 800; color: #004f71; line-height: 1;">${total}</div>
                                        </td>
                                    </tr>
                                    <tr style="height: 16px;"><td colspan="3"></td></tr>
                                    <tr>
                                        <td width="48%" style="background: rgba(243,159,24,0.06); border-radius: 10px; border-left: 4px solid #f39f18; padding: 16px 20px; text-align: center; border-top: 1px solid rgba(243,159,24,0.1); border-right: 1px solid rgba(243,159,24,0.1); border-bottom: 1px solid rgba(243,159,24,0.1);">
                                            <div style="font-size: 11px; color: #d37f00; text-transform: uppercase; letter-spacing: 1px; font-weight: 700; margin-bottom: 4px;">Medição</div>
                                            <div style="font-size: 28px; font-weight: 800; color: #b86d00;">${medicaoCount}</div>
                                        </td>
                                        <td width="4%"></td>
                                        <td width="48%" style="background: rgba(0,119,170,0.06); border-radius: 10px; border-left: 4px solid #0077aa; padding: 16px 20px; text-align: center; border-top: 1px solid rgba(0,119,170,0.1); border-right: 1px solid rgba(0,119,170,0.1); border-bottom: 1px solid rgba(0,119,170,0.1);">
                                            <div style="font-size: 11px; color: #0077aa; text-transform: uppercase; letter-spacing: 1px; font-weight: 700; margin-bottom: 4px;">Relatórios</div>
                                            <div style="font-size: 28px; font-weight: 800; color: #005f87;">${relatorioCount}</div>
                                        </td>
                                    </tr>
                                </table>
                            </td>
                        </tr>

                        <!-- TABELA DE STATUS -->
                        <tr>
                            <td style="padding: 28px 40px 10px;">
                                <div style="font-size:12px; text-transform:uppercase; letter-spacing:1.5px; color:#57606f; font-weight:700; margin-bottom:12px;">Detalhamento por Status</div>
                                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border: 1px solid #e1e8ed; border-radius:8px; overflow:hidden;">
                                    <tr style="background:#f8f9fa;">
                                        <th style="padding:12px 20px; text-align:left; font-size:12px; color:#57606f; font-weight:700;">Status</th>
                                        <th style="padding:12px 20px; text-align:center; font-size:12px; color:#57606f; font-weight:700; width:80px;">Qtd.</th>
                                    </tr>
                                    ${statusRows}
                                </table>
                            </td>
                        </tr>

                        <!-- BOTOES DE ACAO -->
                        <tr>
                            <td style="padding: 24px 40px 36px;">
                                <table width="100%" cellpadding="0" cellspacing="0" border="0">
                                    <tr>
                                        <td width="48%">
                                            <a href="${BI_URL}/#mdu" style="display:block; text-align:center; background:#004f71; color:#ffffff; text-decoration:none; padding:14px; border-radius:8px; font-size:14px; font-weight:700; box-shadow:0 4px 12px rgba(0,79,113,0.15); border-bottom: 2px solid #002d42;">
                                                📊 Ir para o BI
                                            </a>
                                        </td>
                                        <td width="4%"></td>
                                        <td width="48%">
                                            <a href="${SHEETS_URL}" style="display:block; text-align:center; background:#217346; color:#ffffff; text-decoration:none; padding:14px; border-radius:8px; font-size:14px; font-weight:700; box-shadow:0 4px 12px rgba(33,115,70,0.15); border-bottom: 2px solid #14462a;">
                                                📋 Ir para a Planilha
                                            </a>
                                        </td>
                                    </tr>
                                </table>
                            </td>
                        </tr>

                        <!-- FOOTER -->
                        <tr>
                            <td style="background:#f8f9fa; padding:24px; border-top:1px solid #e1e8ed; text-align:center; font-size:12px; color:#747d8c;">
                                Este é um informativo automático do <strong>BI JLE Telecom</strong>.
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </body>
    </html>`;
}

async function start() {
    try {
        console.log("Buscando configurações de e-mail no Supabase...");
        const configs = await fetchSupabase("bi_email_reports?select=*");
        console.log(`Encontradas ${configs.length} configurações.`);
        
        // Fuso horário fixo de Brasília (UTC-3)
        const utcDate = new Date();
        const brOffset = -3 * 60 * 60 * 1000; // -3 horas em milissegundos
        const localDate = new Date(utcDate.getTime() + brOffset);
        const currentHour = String(localDate.getUTCHours()).padStart(2, '0');
        const currentMinute = String(localDate.getUTCMinutes()).padStart(2, '0');
        const currentTime = `${currentHour}:${currentMinute}`;
        
        const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
        const currentDay = days[localDate.getUTCDay()];
        
        console.log(`Hora (BR): ${currentTime} | Dia: ${currentDay}`);
        
        const mduData = await getMduStatusCounts();
        if (!mduData) {
            console.error("Não foi possível computar os dados do MDU.");
            return;
        }
        
        for (const config of configs) {
            console.log(`\nVerificando relatório: "${config.report_name}"`);
            
            // 1. Verificar se o relatório está ativo
            if (config.is_active === false) {
                console.log("- Relatório inativo.");
                continue;
            }

            // 2. Verificar se já foi enviado hoje (comparando a data local de Brasília)
            if (config.last_sent_at) {
                const lastSentDate = new Date(config.last_sent_at);
                const lastSentBrt = new Date(lastSentDate.getTime() + brOffset);
                if (lastSentBrt.getUTCDate() === localDate.getUTCDate() &&
                    lastSentBrt.getUTCMonth() === localDate.getUTCMonth() &&
                    lastSentBrt.getUTCFullYear() === localDate.getUTCFullYear()) {
                    console.log(`- Já enviado hoje. (Último envio em: ${config.last_sent_at})`);
                    continue;
                }
            }

            // 3. Verificar agendamento de horário e dia da semana
            const configTime = config.schedule_time.substring(0, 5); // formato "08:00"
            const configDays = config.schedule_days || [];
            
            // Dar tolerância de 180 minutos (3 horas) para cobrir inicialização do PC pela manhã
            const [cHour, cMin] = configTime.split(":").map(Number);
            const [lHour, lMin] = currentTime.split(":").map(Number);
            const timeDiff = (lHour * 60 + lMin) - (cHour * 60 + cMin);
            const isTimeInWindow = timeDiff >= 0 && timeDiff < 180;
            
            const isRightDay = configDays.includes(currentDay);
            const shouldSend = isTimeInWindow && isRightDay;
            
            if (!shouldSend) {
                console.log(`- Fora do horário/dia. (Config: ${configTime} em [${configDays.join(',')}])`);
                continue;
            }
            
            console.log(`=> DISPARANDO RELATÓRIO! Motivo: Horário agendado`);
            console.log(`Destinatários: ${config.recipients.filter(e => !e.startsWith("__sched:") && !e.startsWith("__lock:")).join(", ")}`);
            
            const reportNameLower = (config.report_name || '').toLowerCase();
            const reportType = config.report_type || 
                ((reportNameLower.includes('cobran') && reportNameLower.includes('mdu')) ? 'cobranca_mdu' :
                     reportNameLower.includes('sar') ? 'sar' :
                 reportNameLower.includes('manut') ? 'manutencao' : 
                 reportNameLower.includes('claro') ? 'claro' : 
                 reportNameLower.includes('tecnodrill') ? 'tecnodrill' : 
                 reportNameLower.includes('poste') || reportNameLower.includes('troca') ? 'troca_poste' : 'mdu');

            let emailHtml;
            let attachments = null;

            if (reportType === 'cobranca_mdu') {

                const cobHelper = require('./api/mdu-cobranca-report-helper');

                const cobData = await cobHelper.loadCobrancaDataAsync('RS');

                attachments = cobHelper.generateExcelAttachments(cobData);

                emailHtml = cobHelper.buildCobrancaEmailHtml(config.report_name || config.report || 'Cobrança MDU RS', cobData);

            } else if (reportType === 'sar') {
                const sarHelper = require('./api/sar-report-helper');
                const sarData = await sarHelper.loadSarDataAsync();
                emailHtml = sarHelper.buildSarEmailHtml(config.report_name, sarData);
            } else if (reportType === 'claro') {
                const claroHelper = require('./api/claro-report-helper');
                const claroData = await claroHelper.loadClaroDataAsync();
                const excelRes = claroHelper.generateExcelAttachments(claroData);
                attachments = excelRes.attachments;
                emailHtml = claroHelper.buildClaroEmailHtml(config.report_name, excelRes, claroData.generated_at);
            } else if (reportType === 'manutencao') {
                const manutHelper = require('./api/manutencao-report-helper');
                const manutData = await manutHelper.loadManutencaoDataAsync();
                attachments = manutHelper.generateExcelAttachments(manutData);
                emailHtml = manutHelper.buildManutencaoEmailHtml(config.report_name, manutData);
            } else if (reportType === 'tecnodrill') {
                const tecnoHelper = require('./api/tecnodrill-report-helper');
                const tecnoData = await tecnoHelper.loadTecnodrillDataAsync();
                attachments = tecnoHelper.generateExcelAttachments(tecnoData);
                emailHtml = tecnoHelper.buildTecnodrillEmailHtml(config.report_name, tecnoData);
            } else if (reportType === 'troca_poste') {
                const posteHelper = require('./api/troca-poste-report-helper');
                const posteData = await posteHelper.loadTrocaPosteDataAsync();
                emailHtml = posteHelper.buildTrocaPosteEmailHtml(config.report_name || 'Troca de Postes TELEMONT', posteData);
            } else {
                const mduHelper = require('./api/mdu-report-helper');
                const mduData = await mduHelper.loadMduDataAsync();
                emailHtml = mduHelper.buildMduEmailHtml(config.report_name, mduData);
            }

            const dayStr = String(localDate.getUTCDate()).padStart(2, '0');
            const monthStr = String(localDate.getUTCMonth() + 1).padStart(2, '0');
            const yearStr = localDate.getUTCFullYear();
            const subject = `${config.report_name} - ${dayStr}/${monthStr}/${yearStr}`;
            
            const cleanRecipients = [];
            const rawRecipients = config.recipients || [];
            rawRecipients.forEach(item => {
                if (typeof item === 'string') {
                    item.split(/[\n\r,;]+/).map(e => e.trim()).forEach(e => {
                        if (e && e.includes('@') && !e.startsWith('__sched:') && !e.startsWith('__lock:')) {
                            if (!cleanRecipients.includes(e)) {
                                cleanRecipients.push(e);
                            }
                        }
                    });
                }
            });
            await sendResendEmail(cleanRecipients, subject, emailHtml, attachments);
            console.log("E-mail disparado com sucesso via Resend!");

            // 4. Salvar last_sent_at no Supabase para travar reenvios hoje
            console.log("Atualizando data de envio no Supabase...");
            try {
                await fetchSupabase(`bi_email_reports?id=eq.${config.id}`, 'PATCH', {
                    last_sent_at: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                });
                console.log("Supabase atualizado!");
            } catch (supErr) {
                console.error("Erro ao atualizar last_sent_at no Supabase:", supErr);
            }
        }
    } catch (err) {
        console.error("Erro na execução geral:", err);
    }
}

start();
