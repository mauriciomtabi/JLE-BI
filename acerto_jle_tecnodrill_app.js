/* ============================================================
   ACERTO JLE x TECNODRILL
   Base: planilha "Acerto de contas JLE x TecnoDrill" (Financeiro / FLUXO DIARIO)
   Dados em window.ACERTO_JLE_TECNODRILL_DATA (publicado junto do executivo_jle_data.js)
   ============================================================ */
(function () {
    'use strict';

    const P = 'acerto-';
    const $ = id => document.getElementById(P + id);
    const MONTHS = { '01': 'Jan', '02': 'Fev', '03': 'Mar', '04': 'Abr', '05': 'Mai', '06': 'Jun', '07': 'Jul', '08': 'Ago', '09': 'Set', '10': 'Out', '11': 'Nov', '12': 'Dez' };
    const FULL = { '01': 'Janeiro', '02': 'Fevereiro', '03': 'Março', '04': 'Abril', '05': 'Maio', '06': 'Junho', '07': 'Julho', '08': 'Agosto', '09': 'Setembro', '10': 'Outubro', '11': 'Novembro', '12': 'Dezembro' };
    const COLORS = { neg: '#f85149', pos: '#10b981' };

    const num = v => (typeof v === 'number' && isFinite(v)) ? v : 0;
    const money = v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(num(v));
    const compact = v => {
        const n = num(v), a = Math.abs(n), s = n < 0 ? '-' : '';
        if (a >= 1e6) return s + 'R$ ' + (a / 1e6).toFixed(1).replace('.', ',') + 'M';
        if (a >= 1e3) return s + 'R$ ' + Math.round(a / 1e3) + 'k';
        return s + 'R$ ' + a.toFixed(0);
    };
    const short = p => { const [y, m] = String(p).split('-'); return `${MONTHS[m] || m}/${(y || '').slice(-2)}`; };
    const full = p => { const [y, m] = String(p).split('-'); return `${FULL[m] || m}/${y}`; };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const state = { start: '', end: '', tab: 'indicators', built: false };
    const charts = {};

    function data() { return window.ACERTO_JLE_TECNODRILL_DATA || null; }

    function buildLayout(container) {
        container.innerHTML = `
        <section class="filter-bar">
            <div class="filter-group">
                <label for="${P}start"><i class="fa-solid fa-calendar-day"></i> Competência inicial</label>
                <select id="${P}start"></select>
            </div>
            <div class="filter-group">
                <label for="${P}end"><i class="fa-solid fa-calendar-check"></i> Competência final</label>
                <div style="display:flex; gap:8px; align-items:center; width:100%;">
                    <select id="${P}end" style="flex-grow:1;"></select>
                    <button id="${P}clear" type="button" class="${P}icon-btn" title="Limpar filtros"><i class="fa-solid fa-eraser"></i></button>
                </div>
            </div>
            <div class="filter-group ${P}source">
                <label><i class="fa-solid fa-file-excel"></i> Base</label>
                <span id="${P}source"></span>
            </div>
        </section>

        <div class="dashboard-tabs" role="tablist" aria-label="Visão do acerto">
            <button class="tab-btn active" id="${P}tab-indicators" role="tab" aria-selected="true"><i class="fa-solid fa-chart-column"></i> Indicadores</button>
            <button class="tab-btn" id="${P}tab-table" role="tab" aria-selected="false"><i class="fa-solid fa-table-list"></i> Demonstrativo mensal</button>
            <div style="margin-left:auto; display:flex; align-items:center;">
                <span class="badge" style="background: rgba(0, 79, 113, 0.2); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.3); font-size: 12px; padding: 6px 14px; font-weight: 600; border-radius: 20px;" id="${P}period-label"></span>
            </div>
        </div>

        <div class="kpi-container" style="grid-template-columns: repeat(4, 1fr);">
            <div class="kpi-card applications ${P}kpi-jle">
                <div class="kpi-info">
                    <span class="kpi-label">Pago pela JLE</span>
                    <h3 class="kpi-value" id="${P}kpi-jle">R$ 0,00</h3>
                    <div class="kpi-analytics">
                        <span class="kpi-subvalue" id="${P}kpi-jle-note"></span>
                        <span class="kpi-subvalue" id="${P}kpi-jle-last"></span>
                    </div>
                </div>
                <div class="kpi-icon-container"><i class="fa-solid fa-hand-holding-dollar"></i></div>
            </div>
            <div class="kpi-card outflows">
                <div class="kpi-info">
                    <span class="kpi-label">Despesas Oper. TecnoDrill</span>
                    <h3 class="kpi-value" id="${P}kpi-tec">R$ 0,00</h3>
                    <div class="kpi-analytics">
                        <span class="kpi-subvalue" id="${P}kpi-tec-note"></span>
                        <span class="kpi-subvalue" id="${P}kpi-tec-last"></span>
                    </div>
                </div>
                <div class="kpi-icon-container"><i class="fa-solid fa-person-digging"></i></div>
            </div>
            <div class="kpi-card inflows">
                <div class="kpi-info">
                    <span class="kpi-label">Receitas de Clientes</span>
                    <h3 class="kpi-value" id="${P}kpi-rec">R$ 0,00</h3>
                    <div class="kpi-analytics">
                        <span class="kpi-subvalue" id="${P}kpi-rec-note"></span>
                        <span class="kpi-subvalue" id="${P}kpi-rec-last"></span>
                    </div>
                </div>
                <div class="kpi-icon-container"><i class="fa-solid fa-money-bill-trend-up"></i></div>
            </div>
            <div class="kpi-card balance" id="${P}kpi-res-card">
                <div class="kpi-info">
                    <span class="kpi-label">Resultado da Operação</span>
                    <h3 class="kpi-value" id="${P}kpi-res">R$ 0,00</h3>
                    <div class="kpi-analytics">
                        <span class="kpi-subvalue" id="${P}kpi-res-note"></span>
                        <span class="kpi-subvalue" id="${P}kpi-res-last"></span>
                    </div>
                </div>
                <div class="kpi-icon-container"><i class="fa-solid fa-scale-balanced"></i></div>
            </div>
        </div>

        <div id="${P}notice" class="${P}notice" style="display:none;">
            <i class="fa-solid fa-circle-info"></i><span id="${P}notice-text"></span>
        </div>

        <div id="${P}indicators">
            <div class="chart-card" style="margin-bottom:24px; width:100%;">
                <div class="chart-header">
                    <div class="chart-title">
                        <h2>Compromisso mensal x Receitas</h2>
                        <span class="${P}chart-note">Compromisso do mês (pago pela JLE + despesas da TecnoDrill) ao lado das receitas de clientes</span>
                    </div>
                </div>
                <div class="chart-body" style="position:relative; height:340px; width:100%;">
                    <canvas id="${P}chart-month" role="img" aria-label="Compromisso mensal e receitas"></canvas>
                </div>
            </div>
            <div class="charts-grid" style="grid-template-columns: 1fr 1fr; margin-bottom:24px;">
                <div class="chart-card">
                    <div class="chart-header">
                        <div class="chart-title">
                            <h2>Resultado da operação</h2>
                            <span class="${P}chart-note">Receitas menos o compromisso do mês · <span id="${P}result-note"></span></span>
                        </div>
                    </div>
                    <div class="chart-body" style="position:relative; height:300px; width:100%;">
                        <canvas id="${P}chart-result" role="img" aria-label="Resultado da operação por mês"></canvas>
                    </div>
                </div>
                <div class="chart-card">
                    <div class="chart-header">
                        <div class="chart-title">
                            <h2>O que a JLE pagou</h2>
                            <span class="${P}chart-note">Composição no período selecionado</span>
                        </div>
                    </div>
                    <div class="chart-body" style="position:relative; height:300px; width:100%;">
                        <canvas id="${P}chart-items" role="img" aria-label="Composição do que a JLE pagou"></canvas>
                    </div>
                </div>
            </div>
        </div>

        <div class="data-table-card" id="${P}table-view" style="display:none;">
            <div class="table-controls">
                <h3 style="font-size:16px; font-weight:700; color:var(--text-primary); margin:0;"><i class="fa-solid fa-table-list"></i> Acerto entre JLE e TecnoDrill</h3>
                <div class="table-actions">
                    <button id="${P}export" class="btn-secondary" type="button" style="background:#107c41; color:#fff; border:none; font-weight:600; padding:7px 16px;">
                        <i class="fa-solid fa-file-excel"></i> Exportar Excel
                    </button>
                </div>
            </div>
            <div class="table-container ${P}matrix-wrap">
                <table class="data-table ${P}matrix">
                    <thead id="${P}thead"></thead>
                    <tbody id="${P}tbody"></tbody>
                </table>
            </div>
        </div>`;

        $('start').addEventListener('change', e => { state.start = e.target.value; fixRange('start'); render(); });
        $('end').addEventListener('change', e => { state.end = e.target.value; fixRange('end'); render(); });
        $('clear').addEventListener('click', () => { state.start = ''; state.end = ''; render(); });
        $('tab-indicators').addEventListener('click', () => setTab('indicators'));
        $('tab-table').addEventListener('click', () => setTab('table'));
        $('export').addEventListener('click', exportExcel);
        state.built = true;
    }

    function fixRange(changed) {
        if (state.start && state.end && state.start > state.end) {
            if (changed === 'start') state.end = state.start; else state.start = state.end;
        }
    }

    function setTab(tab) {
        state.tab = tab;
        $('tab-indicators').classList.toggle('active', tab === 'indicators');
        $('tab-table').classList.toggle('active', tab === 'table');
        $('tab-indicators').setAttribute('aria-selected', tab === 'indicators');
        $('tab-table').setAttribute('aria-selected', tab === 'table');
        $('indicators').style.display = tab === 'indicators' ? '' : 'none';
        $('table-view').style.display = tab === 'table' ? '' : 'none';
        if (tab === 'indicators') Object.values(charts).forEach(c => c && c.resize());
    }

    function fillSelect(sel, periods, value, emptyLabel) {
        sel.innerHTML = `<option value="">${emptyLabel}</option>` +
            periods.map(p => `<option value="${p}"${p === value ? ' selected' : ''}>${full(p)}</option>`).join('');
    }

    function selectedMonths(d) {
        return d.months.filter(m => (!state.start || m.period >= state.start) && (!state.end || m.period <= state.end));
    }

    const sum = (list, k) => list.reduce((a, m) => a + num(m[k]), 0);

    function render() {
        const d = data();
        const container = document.getElementById('view-acerto-container');
        if (!container) return;
        if (!d || !Array.isArray(d.months) || !d.months.length) {
            container.innerHTML = `<div class="chart-card" style="padding:32px; text-align:center; color:var(--text-secondary);">
                <i class="fa-solid fa-circle-info"></i> A base do Acerto JLE x TecnoDrill ainda não foi gerada. Use o botão Atualizar no topo da tela.</div>`;
            state.built = false;
            return;
        }
        if (!state.built || !$('start')) buildLayout(container);

        const periods = d.months.map(m => m.period);
        if (state.start && !periods.includes(state.start)) state.start = '';
        if (state.end && !periods.includes(state.end)) state.end = '';
        fillSelect($('start'), periods, state.start, 'Desde o início');
        fillSelect($('end'), periods, state.end, 'Até o último mês');

        const meta = d.metadata || {};
        $('source').innerHTML = `${esc(meta.source_file || 'Planilha')}` + (meta.fallback ? ' <span class="badge" style="background:rgba(245,158,11,.15); color:#f59e0b;">cópia de contingência</span>' : '');

        const ms = selectedMonths(d);
        const first = ms[0], last = ms[ms.length - 1];
        $('period-label').textContent = ms.length ? (ms.length === 1 ? full(first.period) : `${short(first.period)} a ${short(last.period)} · ${ms.length} meses`) : 'Sem meses';

        const jle = sum(ms, 'jle_total'), tec = sum(ms, 'tecnodrill_ops'), rec = sum(ms, 'receitas'), res = sum(ms, 'resultado');
        const comp = sum(ms, 'compromisso');
        $('kpi-jle').textContent = money(jle);
        $('kpi-jle-note').textContent = comp ? `${(jle / comp * 100).toFixed(1).replace('.', ',')}% do compromisso` : '';
        $('kpi-tec').textContent = money(tec);
        $('kpi-tec-note').textContent = comp ? `${(tec / comp * 100).toFixed(1).replace('.', ',')}% do compromisso` : '';
        $('kpi-rec').textContent = money(rec);
        $('kpi-rec-note').textContent = comp ? `Cobre ${(rec / comp * 100).toFixed(1).replace('.', ',')}% do compromisso` : '';
        $('kpi-res').textContent = money(res);
        $('kpi-res').style.color = res < 0 ? COLORS.neg : COLORS.pos;
        $('kpi-res-note').textContent = `Sem a parte da JLE: ${money(sum(ms, 'resultado_sem_jle'))}`;
        if (last) {
            const tag = short(last.period);
            $('kpi-jle-last').innerHTML = `${tag}: <strong>${money(last.jle_total)}</strong>`;
            $('kpi-tec-last').innerHTML = `${tag}: <strong>${money(last.tecnodrill_ops)}</strong>`;
            $('kpi-rec-last').innerHTML = `${tag}: <strong>${money(last.receitas)}</strong>`;
            $('kpi-res-last').innerHTML = `${tag}: <strong>${money(last.resultado)}</strong>`;
        }

        renderNotice(d, ms);
        renderCharts(d, ms);
        renderTable(d, ms);
        setTab(state.tab);
    }

    // Itens lançados que a própria planilha deixou fora do total pago pela JLE (ex.: cartão em Out e Nov/26)
    function outsideInfo(d, m) {
        if (!num(m.outside_total)) return null;
        const match = (d.items || []).find(it => Math.abs(num(m.items[it.label]) - m.outside_total) < 0.01);
        return { label: match ? match.label : 'Parte dos itens', value: m.outside_total };
    }

    function renderNotice(d, ms) {
        const parts = ms.map(m => ({ m, o: outsideInfo(d, m) })).filter(x => x.o);
        if (!parts.length) { $('notice').style.display = 'none'; return; }
        const labels = [...new Set(parts.map(x => x.o.label))].join(', ');
        const when = parts.map(x => short(x.m.period));
        const whenText = when.length > 1 ? when.slice(0, -1).join(', ') + ' e ' + when[when.length - 1] : when[0];
        $('notice-text').innerHTML = `Em <strong>${whenText}</strong> o item <strong>${esc(labels)}</strong> está lançado na planilha mas não entra no total pago pela JLE (${money(parts.reduce((a, x) => a + x.o.value, 0))}). O painel segue a mesma regra da planilha.`;
        $('notice').style.display = 'flex';
    }

    // Mesmo padrão visual dos gráficos do Consolidado JLE e da TecnoDrill
    function theme() {
        const isLight = document.body.classList.contains('light-theme');
        return {
            text: isLight ? '#1f2c3d' : '#f5f6f8',
            muted: isLight ? '#637381' : '#8a99a8',
            grid: isLight ? '#e0e6ed' : 'rgba(255, 255, 255, 0.06)'
        };
    }

    function baseOptions(t) {
        return {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 24, right: 12 } },
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: t.text, boxWidth: 14, usePointStyle: true, pointStyle: 'rectRounded', font: { family: 'Outfit', size: 11, weight: '500' }, padding: 16 }
                },
                tooltip: {
                    backgroundColor: 'rgba(10, 17, 24, 0.95)', titleColor: '#ffffff', bodyColor: '#ffffff',
                    borderColor: 'rgba(255, 255, 255, 0.1)', borderWidth: 1, padding: 12, cornerRadius: 8,
                    callbacks: { label: c => `${c.dataset.label}: ${money(c.raw)}` }
                },
                datalabels: { display: false }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: t.muted, font: { family: 'Outfit', size: 11 }, maxRotation: 0, autoSkip: false } },
                y: { beginAtZero: true, grace: '18%', grid: { color: t.grid }, ticks: { color: t.muted, font: { family: 'Outfit', size: 10 }, callback: v => compact(v) } }
            }
        };
    }

    const topLabel = t => ({
        anchor: 'end', align: 'top', offset: 4, clip: false,
        color: t.muted, font: { family: 'Outfit', size: 9, weight: 'bold' }
    });

    function draw(id, config) {
        if (typeof Chart === 'undefined') return;
        if (charts[id]) charts[id].destroy();
        const canvas = $(id);
        if (canvas) charts[id] = new Chart(canvas, config);
    }

    function renderCharts(d, ms) {
        const t = theme();
        const labels = ms.map(m => short(m.period));

        // 1) Compromisso do mês (JLE + TecnoDrill empilhados) ao lado das receitas
        const o1 = baseOptions(t);
        o1.scales.x.stacked = true;
        o1.scales.y.stacked = true;
        draw('chart-month', {
            type: 'bar',
            data: {
                labels, datasets: [
                    {
                        label: 'Receitas de clientes', data: ms.map(m => m.receitas), stack: 'rec',
                        backgroundColor: '#10b981', hoverBackgroundColor: '#34d399', borderRadius: 4, borderWidth: 0,
                        datalabels: Object.assign(topLabel(t), { display: c => num(c.dataset.data[c.dataIndex]) > 0, formatter: v => compact(v) })
                    },
                    {
                        label: 'Pago pela JLE', data: ms.map(m => m.jle_total), stack: 'comp',
                        backgroundColor: '#f39f18', hoverBackgroundColor: '#fbbf24', borderRadius: 4, borderWidth: 0
                    },
                    {
                        label: 'Despesas Oper. TecnoDrill', data: ms.map(m => m.tecnodrill_ops), stack: 'comp',
                        backgroundColor: '#004f71', hoverBackgroundColor: '#0a6a94', borderRadius: 4, borderWidth: 0,
                        // rótulo do compromisso total no topo da coluna empilhada
                        datalabels: Object.assign(topLabel(t), {
                            display: c => num(ms[c.dataIndex].compromisso) > 0,
                            formatter: (v, c) => compact(ms[c.dataIndex].compromisso)
                        })
                    }
                ]
            },
            options: o1
        });

        // 2) Resultado: barras para cima (faltou em vermelho, sobrou em verde), lendo de baixo para cima
        const faltou = ms.map(m => num(m.resultado) < 0 ? -num(m.resultado) : 0);
        const sobrou = ms.map(m => num(m.resultado) > 0 ? num(m.resultado) : 0);
        const o2 = baseOptions(t);
        o2.scales.x.stacked = true;
        o2.scales.y.stacked = true;
        o2.scales.x.ticks.font.size = 10;
        o2.plugins.tooltip.callbacks.label = c => num(c.raw) ? `${c.dataset.label}: ${money(c.raw)}` : null;
        const resLabel = color => Object.assign(topLabel(t), {
            color, display: c => num(c.dataset.data[c.dataIndex]) > 0,
            formatter: (v, c) => (c.datasetIndex === 0 ? '-' : '+') + compact(v)
        });
        draw('chart-result', {
            type: 'bar',
            data: {
                labels, datasets: [
                    { label: 'Faltou no mês', data: faltou, backgroundColor: '#f85149', hoverBackgroundColor: '#ff6b63', borderRadius: 4, borderWidth: 0, datalabels: resLabel('#f85149') },
                    { label: 'Sobrou no mês', data: sobrou, backgroundColor: '#10b981', hoverBackgroundColor: '#34d399', borderRadius: 4, borderWidth: 0, datalabels: resLabel('#10b981') }
                ]
            },
            options: o2
        });
        const acc = ms.reduce((a, m) => a + num(m.resultado), 0);
        $('result-note').innerHTML = `Acumulado no período: <strong style="color:${acc < 0 ? '#f85149' : '#10b981'}">${money(acc)}</strong>`;

        // 3) Composição: somente o que entrou no total pago pela JLE
        const totals = (d.items || []).map(it => {
            const v = ms.reduce((a, m) => {
                const o = outsideInfo(d, m);
                const val = num(m.items[it.label]);
                return a + (o && o.label === it.label ? 0 : val);
            }, 0);
            return { label: it.label, v };
        }).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
        const sumItems = totals.reduce((a, x) => a + x.v, 0);
        const o3 = baseOptions(t);
        o3.indexAxis = 'y';
        o3.layout.padding = { top: 4, right: 96 };
        o3.interaction = { mode: 'nearest', intersect: true, axis: 'y' };
        // Legenda das duas cores (despesas e repasses x financiamentos), no mesmo estilo das demais
        o3.plugins.legend.onClick = null;
        o3.plugins.legend.labels.generateLabels = () => [
            { text: 'Despesas e repasses', fillStyle: '#f39f18', strokeStyle: '#f39f18', fontColor: t.text, pointStyle: 'rectRounded', lineWidth: 0, hidden: false },
            { text: 'Financiamentos', fillStyle: '#004f71', strokeStyle: '#004f71', fontColor: t.text, pointStyle: 'rectRounded', lineWidth: 0, hidden: false }
        ];
        o3.plugins.tooltip.callbacks.label = c => ` ${money(c.raw)} (${(c.raw / sumItems * 100).toFixed(1).replace('.', ',')}%)`;
        o3.scales = {
            x: { beginAtZero: true, grid: { color: t.grid }, ticks: { color: t.muted, font: { family: 'Outfit', size: 10 }, callback: v => compact(v) } },
            y: {
                grid: { display: false },
                // largura fixa para os nomes dos itens não serem cortados
                afterFit: scale => { scale.width = Math.max(scale.width, 200); },
                ticks: { color: t.text, font: { family: 'Outfit', size: 11 }, autoSkip: false }
            }
        };
        draw('chart-items', {
            type: 'bar',
            data: {
                labels: totals.map(x => x.label),
                datasets: [{
                    label: 'Pago pela JLE', data: totals.map(x => x.v),
                    backgroundColor: totals.map(x => /^financiamento/i.test(x.label) ? '#004f71' : '#f39f18'),
                    borderRadius: 4, borderWidth: 0,
                    datalabels: {
                        display: true, anchor: 'end', align: 'end', offset: 4, clip: false,
                        color: t.muted, font: { family: 'Outfit', size: 10, weight: 'bold' },
                        formatter: v => `${compact(v)} (${(v / sumItems * 100).toFixed(1).replace('.', ',')}%)`
                    }
                }]
            },
            options: o3
        });
    }

    function matrixRows(d, ms) {
        const rows = (d.items || []).map(it => ({ label: it.label, kind: 'item', values: ms.map(m => m.items[it.label]) }));
        rows.push({ label: 'Despesas mensais pagas pela JLE', kind: 'subtotal', values: ms.map(m => m.jle_total) });
        rows.push({ label: 'Despesas oper. mensais TecnoDrill', kind: 'item', values: ms.map(m => m.tecnodrill_ops) });
        rows.push({ label: 'Compromisso mensal', kind: 'subtotal', values: ms.map(m => m.compromisso) });
        rows.push({ label: 'Receitas de clientes', kind: 'income', values: ms.map(m => m.receitas) });
        rows.push({ label: 'Resultado da operação', kind: 'result', values: ms.map(m => m.resultado) });
        rows.push({ label: 'Resultado TecnoDrill sem JLE', kind: 'result', values: ms.map(m => m.resultado_sem_jle) });
        return rows;
    }

    function renderTable(d, ms) {
        $('thead').innerHTML = `<tr><th class="${P}sticky">Competência</th>${ms.map(m => `<th style="text-align:right;">${short(m.period)}</th>`).join('')}<th style="text-align:right;">Total</th></tr>`;
        $('tbody').innerHTML = matrixRows(d, ms).map(r => {
            // Total da linha segue a planilha: valor fora do total pago pela JLE não entra
            const isOutside = i => { if (r.kind !== 'item') return false; const o = outsideInfo(d, ms[i]); return !!(o && o.label === r.label); };
            const total = r.values.reduce((a, v, i) => a + (isOutside(i) ? 0 : num(v)), 0);
            const cell = (v, i) => {
                const outside = i != null && isOutside(i);
                const cls = r.kind === 'result' && num(v) !== 0 ? (num(v) < 0 ? `${P}neg` : `${P}pos`) : '';
                const shown = (v == null || v === 0) && r.kind === 'item' ? '<span class="' + P + 'zero">—</span>' : money(v);
                return `<td class="${cls}${outside ? ' ' + P + 'outside' : ''}" style="text-align:right;"${outside ? ' title="Fora do total pago pela JLE neste mês (regra da planilha)"' : ''}>${shown}</td>`;
            };
            return `<tr class="${P}row-${r.kind}"><td class="${P}sticky">${esc(r.label)}</td>${r.values.map(cell).join('')}${cell(total, null).replace(/<td class="/, `<td class="${P}total `)}</tr>`;
        }).join('');
    }

    function exportExcel() {
        const d = data();
        if (!d) return;
        if (typeof XLSX === 'undefined') { alert('Biblioteca de exportação XLSX indisponível. Recarregue a página.'); return; }
        const ms = selectedMonths(d);
        const header = ['Competência', ...ms.map(m => short(m.period)), 'Total'];
        const rows = matrixRows(d, ms).map(r => {
            const out = i => { if (r.kind !== 'item') return false; const o = outsideInfo(d, ms[i]); return !!(o && o.label === r.label); };
            const total = r.values.reduce((a, v, i) => a + (out(i) ? 0 : num(v)), 0);
            return [r.label, ...r.values.map(v => v == null ? null : num(v)), Math.round(total * 100) / 100];
        });
        const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
        ws['!cols'] = [{ wch: 34 }, ...header.slice(1).map(() => ({ wch: 14 }))];
        const range = XLSX.utils.decode_range(ws['!ref']);
        for (let R = 1; R <= range.e.r; R++) for (let C = 1; C <= range.e.c; C++) {
            const c = ws[XLSX.utils.encode_cell({ r: R, c: C })];
            if (c && typeof c.v === 'number') c.z = '"R$" #,##0.00;-"R$" #,##0.00';
        }
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Acerto JLE x TecnoDrill');
        XLSX.writeFile(wb, `Acerto_JLE_x_TecnoDrill_${new Date().toISOString().slice(0, 10)}.xlsx`);
    }

    window.initAcertoJleTecnodrill = function () {
        try { render(); } catch (e) { console.error('[Acerto JLE x TecnoDrill]', e); }
    };
})();
