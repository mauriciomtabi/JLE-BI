// api/mdu-cobranca-report-helper.js
// E-mail semanal de cobrança do MDU RS: o que falta cobrar da Claro e o que já foi pago ao terceiro.
// Os dados vêm direto do app JLE (mesma regra de cenário do Custos de Terceiros).

const XLSX = require('xlsx');

const APP_URL = process.env.APP_JLE_URL || 'https://jle-monitoramento-tecnico.vercel.app';
const BI_URL = process.env.BI_PUBLIC_URL || 'https://jle-bi.vercel.app';
const DIA = 24 * 3600 * 1000;

const ETAPAS_SEM_COBRANCA = {
    PENDENCIA_REVISITA: 'Pendência',
    PENDENCIA_CLARO: 'Pendência Claro',
    EM_ANDAMENTO: 'Em execução',
    VALIDACAO_GESTOR: 'Validação do gestor',
    '1ª Vistoria': '1ª vistoria'
};

async function loadCobrancaDataAsync(uf = 'RS') {
    const token = process.env.MDU_COBRANCA_TOKEN;
    if (!token) throw new Error('Falta a chave MDU_COBRANCA_TOKEN no BI.');
    const resp = await fetch(`${APP_URL}/api/integracao/mdu-cobranca?uf=${encodeURIComponent(uf)}`, {
        headers: { 'x-bi-token': token }
    });
    if (!resp.ok) throw new Error(`O app JLE não respondeu à cobrança MDU (código ${resp.status}).`);
    return organizar(await resp.json());
}

// Aceita ISO e também "dd/mm/aaaa" (endereços da base antiga)
function quando(v) {
    const m = String(v || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? Date.parse(`${m[3]}-${m[2]}-${m[1]}T12:00:00-03:00`) : Date.parse(v || '');
}

function dias(iso, agora) {
    const t = quando(iso);
    return Number.isFinite(t) ? Math.max(0, Math.floor((agora - t) / DIA)) : null;
}

function organizar(dados) {
    const agora = Date.now();
    const itens = (dados.itens || []).map(i => ({
        ...i,
        pago_terceiro: i.terceiro_status === 'APROVADO' ? Number(i.terceiro_valor || 0) : 0,
        dias_medicao: dias(i.entrada_medicao, agora),
        dias_envio: dias(i.envio_medicao, agora)
    }));
    const porDias = (k) => (a, b) => (b[k] ?? -1) - (a[k] ?? -1);
    const medicao = itens.filter(i => i.status === 'MEDICAO').sort(porDias('dias_medicao'));
    const enviada = itens.filter(i => i.status === 'AGUARDANDO_WF').sort(porDias('dias_envio'));
    const semCobranca = itens.filter(i => ETAPAS_SEM_COBRANCA[i.status] && i.pago_terceiro > 0)
        .sort((a, b) => b.pago_terceiro - a.pago_terceiro);
    const soma = (arr, k) => arr.reduce((n, i) => n + Number(i[k] || 0), 0);
    const pagoNaoCobrado = [...medicao, ...enviada].filter(i => i.pago_terceiro > 0);
    return {
        uf: dados.uf || 'RS',
        gerado_em: dados.gerado_em || new Date().toISOString(),
        medicao, enviada, semCobranca,
        totais: {
            medicao: { n: medicao.length, claro: soma(medicao, 'valor_claro'), pago: soma(medicao, 'pago_terceiro'), semValor: medicao.filter(i => !i.valor_claro).length },
            enviada: { n: enviada.length, claro: soma(enviada, 'valor_claro'), pago: soma(enviada, 'pago_terceiro') },
            semCobranca: { n: semCobranca.length, pago: soma(semCobranca, 'pago_terceiro') },
            pagoNaoCobrado: { n: pagoNaoCobrado.length, pago: soma(pagoNaoCobrado, 'pago_terceiro') }
        }
    };
}

const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlInt = v => 'R$ ' + Math.round(Number(v || 0)).toLocaleString('pt-BR');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nome = v => String(v || '').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());
const dataBr = iso => {
    const t = quando(iso);
    if (!Number.isFinite(t)) return '-';
    return new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const txtDias = d => d === null || d === undefined ? '-' : d === 1 ? '1 dia' : `${d} dias`;

function faixas(arr, campo) {
    const f = [
        { rot: 'Até 7 dias', ok: d => d !== null && d <= 7 },
        { rot: '8 a 15 dias', ok: d => d !== null && d >= 8 && d <= 15 },
        { rot: '16 a 30 dias', ok: d => d !== null && d >= 16 && d <= 30 },
        { rot: 'Mais de 30 dias', ok: d => d !== null && d > 30 },
        { rot: 'Sem data', ok: d => d === null }
    ];
    return f.map(x => {
        const sel = arr.filter(i => x.ok(i[campo]));
        return { rot: x.rot, n: sel.length, claro: sel.reduce((n, i) => n + i.valor_claro, 0), pago: sel.reduce((n, i) => n + i.pago_terceiro, 0) };
    }).filter(x => x.n);
}

const TOP = 15;
const th = (t, alinha = 'left') => `<th style="padding:8px 10px; text-align:${alinha}; font-size:11px; color:#57606f; font-weight:700;">${t}</th>`;
const td = (v, extra = '', alinha = 'left') => `<td style="padding:8px 10px; border-bottom:1px solid #f0f0f0; font-size:12px; color:#2c3e50; text-align:${alinha}; ${extra}">${v}</td>`;

function tabelaFaixas(arr, campo) {
    const linhas = faixas(arr, campo).map(x => `<tr>${td(x.rot)}${td(x.n, '', 'right')}${td(brl(x.claro), 'font-weight:700;', 'right')}${td(brl(x.pago), 'color:#b86d00;', 'right')}</tr>`).join('');
    return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e1e8ed; border-radius:8px; overflow:hidden; margin-top:10px;">
        <tr style="background:#f8f9fa;">${th('Parado há')}${th('Endereços', 'right')}${th('A cobrar da Claro', 'right')}${th('Pago ao terceiro', 'right')}</tr>${linhas}</table>`;
}

function tabelaEnderecos(arr, campoDias, rotuloData, campoData) {
    const linhas = arr.slice(0, TOP).map(i => `<tr>
        ${td(`<b>${esc(i.os)}</b>`, 'white-space:nowrap;')}
        ${td(`${esc(i.endereco)}<div style="color:#747d8c; font-size:11px;">${esc(nome(i.cidade))}${i.tecnico ? ' · ' + esc(nome(i.tecnico)) : ''}</div>`)}
        ${td(`${dataBr(i[campoData])}<div style="color:${(i[campoDias] || 0) > 30 ? '#c0392b' : '#747d8c'}; font-size:11px;">${txtDias(i[campoDias])}</div>`, 'white-space:nowrap;', 'right')}
        ${td(i.valor_claro ? brl(i.valor_claro) : '<span style="color:#c0392b;">sem valor</span>', 'font-weight:700; white-space:nowrap;', 'right')}
        ${td(i.pago_terceiro ? brl(i.pago_terceiro) : '-', 'color:#b86d00; white-space:nowrap;', 'right')}
    </tr>`).join('');
    const resto = arr.length > TOP ? `<div style="font-size:11px; color:#747d8c; margin-top:6px;">Mostrando os ${TOP} parados há mais tempo, de ${arr.length}. A lista completa está no Excel anexo.</div>` : '';
    return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e1e8ed; border-radius:8px; overflow:hidden; margin-top:10px;">
        <tr style="background:#f8f9fa;">${th('OS')}${th('Endereço')}${th(rotuloData, 'right')}${th('Claro', 'right')}${th('Terceiro', 'right')}</tr>${linhas}</table>${resto}`;
}

function bloco(cor, titulo, subtitulo, conteudo) {
    return `<tr><td style="padding: 26px 40px 0;">
        <div style="font-size:15px; font-weight:800; color:${cor}; border-left:4px solid ${cor}; padding-left:10px;">${titulo}</div>
        <div style="font-size:12px; color:#747d8c; margin:4px 0 0 14px;">${subtitulo}</div>
        ${conteudo}
    </td></tr>`;
}

function card(rotulo, valor, detalhe, cor) {
    return `<td width="32%" style="background:#f8f9fa; border-radius:10px; border-top:3px solid ${cor}; padding:16px 10px; text-align:center; vertical-align:top;">
        <div style="font-size:10px; color:${cor}; text-transform:uppercase; letter-spacing:0.8px; font-weight:700; margin-bottom:6px;">${rotulo}</div>
        <div style="font-size:24px; font-weight:800; color:${cor}; line-height:1.1;">${valor}</div>
        <div style="font-size:11px; color:#747d8c; margin-top:6px;">${detalhe}</div>
    </td>`;
}

function buildCobrancaEmailHtml(reportName, d) {
    const t = d.totais;
    const aCobrar = t.medicao.claro + t.enviada.claro;
    const atualizado = new Date(d.gerado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');

    const semCobrancaLinhas = d.semCobranca.slice(0, TOP).map(i => `<tr>
        ${td(`<b>${esc(i.os)}</b>`, 'white-space:nowrap;')}
        ${td(`${esc(i.endereco)}<div style="color:#747d8c; font-size:11px;">${esc(nome(i.cidade))}${i.tecnico ? ' · ' + esc(nome(i.tecnico)) : ''}</div>`)}
        ${td(`${esc(ETAPAS_SEM_COBRANCA[i.status])}${i.motivo ? `<div style="color:#747d8c; font-size:11px;">${esc((s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase())(String(i.motivo).slice(0, 40)))}</div>` : ''}`)}
        ${td(brl(i.pago_terceiro), 'color:#b86d00; font-weight:700; white-space:nowrap;', 'right')}
    </tr>`).join('');
    const semCobrancaResto = d.semCobranca.length > TOP ? `<div style="font-size:11px; color:#747d8c; margin-top:6px;">Mostrando os ${TOP} de maior valor. A lista completa (${d.semCobranca.length}) está no Excel anexo.</div>` : '';

    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0; padding:0; background:#f4f6f9; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6f9; padding:30px 10px;"><tr><td align="center">
<table width="640" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff; border-radius:16px; overflow:hidden; border:1px solid #e1e8ed;">
    <tr><td style="background:#004f71; padding:30px 40px; border-bottom:4px solid #f39f18;">
        <h1 style="margin:0; font-size:23px; font-weight:800; color:#ffffff;">${esc(reportName)}</h1>
        <div style="font-size:12px; color:rgba(255,255,255,0.75); margin-top:6px;">Atualizado em ${atualizado} · dados do app JLE, MDU ${esc(d.uf)}</div>
    </td></tr>

    <tr><td style="padding:26px 40px 0;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            ${card('A cobrar', brlInt(aCobrar), `${t.medicao.n + t.enviada.n} endereços`, '#004f71')}
            <td width="2%"></td>
            ${card('Pago, não recebido', brlInt(t.pagoNaoCobrado.pago), `${t.pagoNaoCobrado.n} endereços`, '#b86d00')}
            <td width="2%"></td>
            ${card('Pago, sem cobrar', brlInt(t.semCobranca.pago), `${t.semCobranca.n} endereços`, '#c0392b')}
        </tr></table>
        <div style="font-size:11px; color:#747d8c; margin-top:10px;">Pago = aprovado ao terceiro em Custos de Terceiros.</div>
    </td></tr>

    ${bloco('#004f71', `1. Medição a enviar à Claro: ${t.medicao.n} endereços · ${brl(t.medicao.claro)}`,
        'Pronto e ainda não enviado à Claro.',
        tabelaFaixas(d.medicao, 'dias_medicao') + tabelaEnderecos(d.medicao.filter(i => i.valor_claro), 'dias_medicao', 'Pronto desde', 'entrada_medicao') + (t.medicao.semValor ? `<div style="font-size:12px; color:#c0392b; margin-top:8px;"><b>${t.medicao.semValor} endereços sem valor de medição</b>, todos da base antiga: não dá para cobrar sem lançar o valor. Lista na aba "Medição a enviar" do Excel.</div>` : ''))}

    ${bloco('#f39f18', `2. Medição enviada, aguardando WF: ${t.enviada.n} endereços · ${brl(t.enviada.claro)}`,
        'Falta a Claro aprovar o WF.',
        tabelaFaixas(d.enviada, 'dias_envio') + tabelaEnderecos(d.enviada, 'dias_envio', 'Enviada em', 'envio_medicao'))}

    ${d.semCobranca.length ? bloco('#c0392b', `3. Pago ao terceiro, sem poder cobrar: ${t.semCobranca.n} endereços · ${brl(t.semCobranca.pago)}`,
        'Endereço ainda em pendência ou execução.',
        `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e1e8ed; border-radius:8px; overflow:hidden; margin-top:10px;">
            <tr style="background:#f8f9fa;">${th('OS')}${th('Endereço')}${th('Situação')}${th('Terceiro', 'right')}</tr>${semCobrancaLinhas}</table>${semCobrancaResto}`) : ''}

    <tr><td style="padding:26px 40px 34px;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td width="48%"><a href="${APP_URL}/app/servicos" style="display:block; text-align:center; background:#004f71; color:#ffffff; text-decoration:none; padding:13px; border-radius:8px; font-size:14px; font-weight:700;">Abrir o MDU no app</a></td>
            <td width="4%"></td>
            <td width="48%"><a href="${BI_URL}/#mdu" style="display:block; text-align:center; background:#f39f18; color:#ffffff; text-decoration:none; padding:13px; border-radius:8px; font-size:14px; font-weight:700;">Ir para o BI</a></td>
        </tr></table>
    </td></tr>
    <tr><td style="background:#f8f9fa; padding:20px; border-top:1px solid #e1e8ed; text-align:center; font-size:12px; color:#747d8c;">Informativo automático do <strong>BI JLE Telecom</strong>. Lista completa no Excel anexo.</td></tr>
</table></td></tr></table></body></html>`;
}

function generateExcelAttachments(d) {
    const linha = (i, extra) => Object.assign({
        'OS': i.os,
        'Endereço': i.endereco,
        'Cidade': nome(i.cidade),
        'Técnico': nome(i.tecnico)
    }, extra, {
        'Valor Claro (R$)': i.valor_claro || 0,
        'Pago ao terceiro (R$)': i.pago_terceiro || 0
    });
    const abas = [
        ['Medição a enviar', d.medicao.map(i => linha(i, { 'Pronto desde': dataBr(i.entrada_medicao), 'Dias parado': i.dias_medicao ?? '' }))],
        ['Aguardando WF', d.enviada.map(i => linha(i, { 'Enviada em': dataBr(i.envio_medicao), 'Dias aguardando': i.dias_envio ?? '', 'Semana': i.semana_medicao || '' }))],
        ['Pago sem cobrar', d.semCobranca.map(i => linha(i, { 'Situação': ETAPAS_SEM_COBRANCA[i.status] || i.status, 'Motivo': i.motivo || '' }))]
    ];
    const wb = XLSX.utils.book_new();
    abas.forEach(([nomeAba, linhas]) => {
        const ws = XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ 'OS': 'Nenhum endereço' }]);
        const chaves = Object.keys(linhas[0] || { OS: '' });
        ws['!cols'] = chaves.map(k => ({ wch: Math.min(60, Math.max(k.length, ...linhas.map(r => String(r[k] ?? '').length)) + 2) }));
        XLSX.utils.book_append_sheet(wb, ws, nomeAba);
    });
    const hoje = new Date().toISOString().substring(0, 10);
    return [{ filename: `Cobranca_MDU_${d.uf}_${hoje}.xlsx`, content: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }).toString('base64') }];
}

module.exports = { loadCobrancaDataAsync, organizar, buildCobrancaEmailHtml, generateExcelAttachments };
