// =============================================================================
// BI JLE Telecom - Ajustes de comportamento para CELULAR (até 768px)
// Par do mobile_styles.css. Vale para todas as páginas, do mesmo jeito.
//  1. Gráficos legíveis: sem números amontoados, poucos rótulos no eixo.
//  2. Tabelas viram lista de cards (cada linha um card, sem rolar para o lado).
//  3. Abas com nomes curtos.
//  4. Filtros de todas as páginas abrem e fecham pelo mesmo "Mostrar Filtros".
//  5. Explicações longas ficam numa linha (toque para ler tudo).
// No computador nada disso roda.
// =============================================================================
(function () {
    'use strict';

    var MQ = window.matchMedia('(max-width: 768px)');
    function ehCelular() { return MQ.matches; }

    // ---------------------------------------------------------------- 1. Gráficos
    function ajustarGrafico(chart) {
        if (!ehCelular() || !chart || !chart.options) return;
        var cfg = chart.config || {};
        var tipo = cfg.type || (cfg._config && cfg._config.type);
        var dados = chart.data || {};
        var qtdRotulos = (dados.labels || []).length;
        var qtdSeries = (dados.datasets || []).length;
        // Mexe nas opções originais do gráfico (as "resolvidas" são recalculadas a cada atualização)
        var o = (chart.config && chart.config.options) || chart.options;
        if (!o) return;
        o.plugins = o.plugins || {};
        var horizontal = o.indexAxis === 'y';

        // Gráficos mistos (barra + linha) não têm tipo geral: olha o tipo de cada série
        var cartesiano = tipo === 'bar' || tipo === 'line' ||
            (!tipo && (dados.datasets || []).some(function (ds) { return ds && (ds.type === 'bar' || ds.type === 'line'); }));
        if (cartesiano) {
            // Muitos pontos: os números em cima das barras/linhas somem (aparecem ao tocar)
            var pontos = qtdRotulos * Math.max(1, qtdSeries);
            if (!horizontal && (qtdRotulos > 6 || pontos > 10)) {
                o.plugins.datalabels = o.plugins.datalabels || {};
                o.plugins.datalabels.display = false;
                // Alguns gráficos definem os números por série: desliga lá também
                (dados.datasets || []).forEach(function (ds) {
                    if (ds && ds.datalabels && typeof ds.datalabels === 'object') ds.datalabels.display = false;
                });
            } else if (o.plugins.datalabels && o.plugins.datalabels.font) {
                o.plugins.datalabels.font.size = Math.min(o.plugins.datalabels.font.size || 10, 10);
            }
            var eixoCategoria = horizontal ? 'y' : 'x';
            var eixoValor = horizontal ? 'x' : 'y';
            o.scales = o.scales || {};
            Object.keys(o.scales).forEach(function (k) {
                var s = o.scales[k];
                if (!s || typeof s !== 'object') return;
                s.ticks = s.ticks || {};
                s.ticks.font = Object.assign({}, s.ticks.font || {}, { size: 10 });
                var ehCategoria = (k === eixoCategoria) || (s.type === 'category');
                if (!ehCategoria) { s.ticks.maxRotation = 0; s.ticks.minRotation = 0; }
                if (ehCategoria && horizontal) {
                    s.ticks.autoSkip = false;
                    // Nomes compridos no eixo das barras deitadas: corta com reticências em vez de sumir da tela
                    if (!s.ticks.__jleCorte) {
                        var original = typeof s.ticks.callback === 'function' ? s.ticks.callback : null;
                        s.ticks.callback = function (valor, indice, ticks) {
                            var r = original ? original.call(this, valor, indice, ticks) : this.getLabelForValue(valor);
                            if (Array.isArray(r) || r === null || r === undefined) return r;
                            r = String(r);
                            return r.length > 14 ? r.slice(0, 13).trim() + '…' : r;
                        };
                        s.ticks.__jleCorte = true;
                    }
                }
                if (ehCategoria && !horizontal) {
                    s.ticks.autoSkip = true;
                    s.ticks.maxTicksLimit = 6;
                    s.ticks.maxRotation = 0;
                    s.ticks.minRotation = 0;
                } else if (k.indexOf(eixoValor) === 0 || s.position === 'left' || s.position === 'right') {
                    s.ticks.maxTicksLimit = 5;
                }
            });
        }

        // Legendas compactas; com muitas séries, legenda embaixo e pequena
        if (o.plugins.legend && o.plugins.legend.display !== false) {
            var lg = o.plugins.legend;
            lg.labels = lg.labels || {};
            lg.labels.boxWidth = 10;
            lg.labels.boxHeight = 10;
            lg.labels.padding = 8;
            lg.labels.font = Object.assign({}, lg.labels.font || {}, { size: 10.5 });
            if (qtdSeries > 4 && tipo !== 'doughnut' && tipo !== 'pie') lg.position = 'bottom';
        }
    }

    function registrarAjusteGraficos() {
        if (!window.Chart || !window.Chart.register || registrarAjusteGraficos.feito) return;
        registrarAjusteGraficos.feito = true;
        window.Chart.register({
            id: 'ajusteCelularJLE',
            beforeInit: function (chart) { try { ajustarGrafico(chart); } catch (e) { /* nunca quebra o gráfico */ } },
            beforeUpdate: function (chart) { try { ajustarGrafico(chart); } catch (e) { /* nunca quebra o gráfico */ } }
        });
    }

    // ---------------------------------------------------------------- 2. Tabelas em cards
    function rotularTabela(tabela) {
        var cabecalhos = tabela.querySelectorAll(':scope > thead > tr:last-child > th');
        if (!cabecalhos.length) return false;
        var nomes = [];
        cabecalhos.forEach(function (th) {
            var span = parseInt(th.getAttribute('colspan') || '1', 10) || 1;
            var txt = (th.innerText || th.textContent || '').replace(/\s+/g, ' ').trim();
            for (var i = 0; i < span; i++) nomes.push(txt);
        });
        if (nomes.length < 3) return false; // tabelas pequenas ficam como estão
        tabela.querySelectorAll(':scope > tbody > tr, :scope > tfoot > tr').forEach(function (tr) {
            var celulas = Array.prototype.filter.call(tr.children, function (c) { return c.tagName === 'TD' || c.tagName === 'TH'; });
            var col = 0;
            celulas.forEach(function (td) {
                var span = parseInt(td.getAttribute('colspan') || '1', 10) || 1;
                var rotulo = span > 1 ? '' : (nomes[col] || '');
                if (td.getAttribute('data-rotulo') !== rotulo) td.setAttribute('data-rotulo', rotulo);
                col += span;
            });
        });
        return true;
    }

    function processarTabelas(raiz) {
        if (!ehCelular()) return;
        (raiz || document).querySelectorAll('#dashboard-main-content table').forEach(function (t) {
            if (t.closest('.eng-modal-card')) return;
            if (rotularTabela(t)) {
                t.classList.add('tabela-cards');
                var p = t.parentElement;
                for (var i = 0; i < 3 && p && p.id !== 'dashboard-main-content'; i++) {
                    var s = window.getComputedStyle(p);
                    if (s.overflowX === 'auto' || s.overflowX === 'scroll') p.classList.add('envolve-tabela-cards');
                    p = p.parentElement;
                }
            }
        });
    }

    // ---------------------------------------------------------------- 3. Abas com nomes curtos
    var NOMES_CURTOS = {
        'Indicadores & Funil': 'Indicadores',
        'Relatório de Obras & OSs': 'Relatório',
        'Visão Geral & Consolidado': 'Visão Geral',
        'Detalhamento por Acordo (60x)': 'Acordos',
        'Saldo Credor INSS': 'INSS',
        'Cronograma Detalhado & PMTs': 'Cronograma',
        'Projeção de Desembolso Anual': 'Projeção',
        'Aprovadas Aguardando Pedido': 'Aguard. Pedido',
        'Exportar Consolidado (.xlsx)': 'Exportar',
        'Exportar Excel': 'Exportar',
        'Radar: Em Aberto (': 'Radar (',
        'Mostrar Filtros': 'Filtros',
        'Ocultar Filtros': 'Ocultar'
    };

    function encurtarTextos(raiz) {
        (raiz || document).querySelectorAll('#dashboard-main-content button, #mobile-filter-toggle').forEach(function (b) {
            var nos = Array.prototype.filter.call(b.childNodes, function (n) {
                return (n.nodeType === 3 && n.textContent.trim()) || (n.nodeType === 1 && n.tagName === 'SPAN' && !n.children.length);
            });
            nos.forEach(function (n) {
                var atual = n.textContent.replace(/\s+/g, ' ').trim();
                var cheio = n.__textoCheio || atual;
                var curto = NOMES_CURTOS[cheio];
                if (!curto && NOMES_CURTOS[atual]) { cheio = atual; curto = NOMES_CURTOS[atual]; }
                if (!curto) return;
                n.__textoCheio = cheio;
                var desejado = ehCelular() ? curto : cheio;
                if (atual !== desejado) n.textContent = (n.nodeType === 3 ? ' ' : '') + desejado;
                if (!b.title) b.title = cheio;
            });
        });
    }

    // ---------------------------------------------------------------- 4. Filtros: um botão para todas as páginas
    function telaAtual() {
        try { if (typeof activeView !== 'undefined' && activeView) return activeView; } catch (e) {}
        return document.body.getAttribute('data-tela') || '';
    }
    // Marca a página no <body> para o CSS saber onde o botão "Filtros" não tem o que mostrar
    function marcarTela() {
        var t = telaAtual();
        if (t && document.body.getAttribute('data-tela') !== t) document.body.setAttribute('data-tela', t);
    }

    function ligarFiltros() {
        if (typeof window.toggleMobileFilters === 'function' && !window.toggleMobileFilters.__jle) {
            var original = window.toggleMobileFilters;
            window.toggleMobileFilters = function () {
                // Engenharia e Financiamentos têm filtros próprios: o botão antigo abria os filtros do Financeiro
                var tela = telaAtual();
                if (tela !== 'engenharia' && tela !== 'financiamentos') {
                    try { original.apply(this, arguments); } catch (e) {}
                }
                document.body.classList.toggle('filtros-celular-abertos');
                var btn = document.getElementById('mobile-filter-toggle');
                if (btn) {
                    var aberto = document.body.classList.contains('filtros-celular-abertos');
                    btn.innerHTML = aberto
                        ? '<i class="fa-solid fa-filter-circle-xmark"></i> <span>Ocultar Filtros</span>'
                        : '<i class="fa-solid fa-filter"></i> <span>Mostrar Filtros</span>';
                    encurtarTextos(btn.parentElement);
                }
            };
            window.toggleMobileFilters.__jle = true;
        }
        if (typeof window.switchView === 'function' && !window.switchView.__jle) {
            var trocar = window.switchView;
            window.switchView = function (nome) {
                document.body.classList.remove('filtros-celular-abertos');
                var r = trocar.apply(this, arguments);
                marcarTela();
                setTimeout(aplicarTudo, 400);
                setTimeout(aplicarTudo, 1500);
                return r;
            };
            window.switchView.__jle = true;
        }
    }

    // ---------------------------------------------------------------- 5. Explicações longas
    function encurtarExplicacoes(raiz) {
        if (!ehCelular()) return;
        var cartoes = (raiz || document).querySelectorAll('#dashboard-main-content .chart-card, #dashboard-main-content .mdu-card, #dashboard-main-content .sar-card, #dashboard-main-content .eng-chart-card, #dashboard-main-content .eng-table-card');
        cartoes.forEach(function (card) {
            card.querySelectorAll('p, small, span, div').forEach(function (el) {
                if (el.classList.contains('texto-apoio-celular')) return;
                // Só texto corrido (no máximo ícone/negrito dentro), logo abaixo de um título
                var soTexto = Array.prototype.every.call(el.children, function (c) { return /^(I|B|STRONG|EM|BR)$/.test(c.tagName); });
                if (!soTexto) return;
                var anterior = el.previousElementSibling;
                var pai = el.parentElement;
                var temTitulo = (anterior && /^H[1-6]$/.test(anterior.tagName)) ||
                    (pai && pai.previousElementSibling === null && pai.parentElement && pai.parentElement.querySelector(':scope > h2, :scope > h3, :scope > h4')) ||
                    (pai && pai.querySelector(':scope > h2, :scope > h3, :scope > h4, :scope > .chart-title'));
                if (!temTitulo) return;
                var txt = (el.innerText || '').trim();
                if (txt.length < 45) return;
                var fs = parseFloat(window.getComputedStyle(el).fontSize) || 14;
                if (fs > 13.5) return;
                var r = el.getBoundingClientRect();
                if (r.height < 26) return; // já está numa linha
                el.classList.add('texto-apoio-celular');
                el.title = txt;
                el.addEventListener('click', function (ev) { ev.stopPropagation(); el.classList.toggle('aberto'); });
            });
        });
    }

    // ---------------------------------------------------------------- Juntando tudo
    var agendado = null;
    function aplicarTudo() {
        agendado = null;
        registrarAjusteGraficos();
        marcarTela();
        ligarFiltros();
        encurtarTextos();
        if (!ehCelular()) return;
        processarTabelas();
        encurtarExplicacoes();
    }
    function agendar() {
        if (agendado) return;
        agendado = setTimeout(aplicarTudo, 250);
    }

    registrarAjusteGraficos();
    document.addEventListener('DOMContentLoaded', aplicarTudo);
    window.addEventListener('load', function () {
        aplicarTudo();
        var main = document.getElementById('dashboard-main-content');
        if (main && window.MutationObserver) {
            new MutationObserver(function () { if (ehCelular()) agendar(); }).observe(main, { childList: true, subtree: true });
        }
    });
    if (MQ.addEventListener) MQ.addEventListener('change', function () { aplicarTudo(); });
})();
