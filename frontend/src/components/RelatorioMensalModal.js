import React, { useMemo, useState, useEffect } from 'react';
import {
  FileText,
  Printer,
  X,
  TrendingUp,
  TrendingDown,
  Wallet,
  PieChart,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Calendar
} from 'lucide-react';
import './RelatorioMensalModal.css';

const MESES_EXTENSO = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const fmtMoeda = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const getMesKey = (dataStr) => {
  if (!dataStr) return '';
  const iso = typeof dataStr === 'string' ? dataStr : new Date(dataStr).toISOString();
  if (/^\d{4}-\d{2}/.test(iso)) return iso.slice(0, 7);
  const d = new Date(dataStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const formatMesExtenso = (mesStr) => {
  if (!mesStr || mesStr === 'TODOS') return 'Todos os meses';
  const [ano, mes] = mesStr.split('-');
  const idx = parseInt(mes, 10) - 1;
  return `${MESES_EXTENSO[idx] || mes} de ${ano}`;
};

const formatDataBr = (dataStr) => {
  if (!dataStr) return '-';
  const raw = String(dataStr).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-');
    return `${d}/${m}/${y}`;
  }
  return new Date(dataStr).toLocaleDateString('pt-BR');
};

const formatTipoLabel = (tipo) => {
  switch (tipo) {
    case 'entrada': return 'Entrada';
    case 'saida': return 'Saída';
    case 'estorno': return 'Estorno';
    case 'transferencia': return 'Transferência';
    case 'pagamento_fatura': return 'Pag. Fatura';
    case 'neutro': return 'Neutro';
    default: return tipo || '-';
  }
};

function RelatorioMensalModal({
  isOpen,
  onClose,
  lancamentos = [],
  contas = [],
  categorias = [],
  investimentos = [],
  mesInicial = ''
}) {
  const mesAtualPadrao = new Date().toLocaleDateString('en-CA').slice(0, 7);
  const [mesSelecionado, setMesSelecionado] = useState(
    mesInicial && mesInicial !== 'TODOS' ? mesInicial : mesAtualPadrao
  );
  const [incluirExtrato, setIncluirExtrato] = useState(true);
  const [incluirInvestimentos, setIncluirInvestimentos] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setMesSelecionado(mesInicial && mesInicial !== 'TODOS' ? mesInicial : mesAtualPadrao);
    }
  }, [isOpen, mesInicial, mesAtualPadrao]);

  const user = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch {
      return {};
    }
  }, []);

  const dados = useMemo(() => {
    const filtrados = mesSelecionado === 'TODOS'
      ? [...lancamentos]
      : lancamentos.filter((l) => getMesKey(l.data) === mesSelecionado);

    filtrados.sort((a, b) => new Date(b.data) - new Date(a.data));

    const entradas = filtrados
      .filter((l) => l.tipo === 'entrada')
      .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

    const estornos = filtrados
      .filter((l) => l.tipo === 'estorno')
      .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

    const saidasBrutas = filtrados
      .filter((l) => l.tipo === 'saida')
      .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

    const totalEntradas = entradas;
    const totalSaidas = Math.max(0, saidasBrutas - estornos);
    const saldoPeriodo = totalEntradas - totalSaidas;
    const taxaPoupanca = totalEntradas > 0 ? (saldoPeriodo / totalEntradas) * 100 : 0;

    const saidasPagas = filtrados
      .filter((l) => l.tipo === 'saida' && (l.pago || l.conta_tipo === 'Cartão de Crédito'))
      .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

    const pendentes = filtrados.filter(
      (l) => l.tipo === 'saida' && !l.pago && l.conta_tipo !== 'Cartão de Crédito'
    );
    const totalPendentes = pendentes.reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

    const pagamentosFatura = filtrados
      .filter((l) => l.tipo === 'pagamento_fatura')
      .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

    // Patrimônio total (soma das contas exceto cartões negativos somados separadamente, seguindo padrão do app)
    const patrimonioTotal = contas.reduce((sum, c) => {
      const val = parseFloat(c.saldo_inicial) || 0;
      return c.tipo === 'Cartão de Crédito' ? sum : sum + val;
    }, 0);

    // Resumo por conta + faturas dos cartões no mês selecionado
    const contasResumo = contas.map((c) => {
      const saldoAtual = parseFloat(c.saldo_inicial) || 0;
      if (c.tipo === 'Cartão de Crédito') {
        const gastosMes = filtrados
          .filter((l) => l.tipo === 'saida' && Number(l.conta_id) === Number(c.id))
          .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);
        const estornosMes = filtrados
          .filter((l) => l.tipo === 'estorno' && Number(l.conta_id) === Number(c.id))
          .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);
        const pagoMes = filtrados
          .filter(
            (l) =>
              (l.tipo === 'pagamento_fatura' && Number(l.conta_destino_id) === Number(c.id)) ||
              (l.tipo === 'entrada' && Number(l.conta_id) === Number(c.id))
          )
          .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);
        const gastoLiq = Math.max(0, gastosMes - estornosMes);
        const restante = Math.max(0, gastoLiq - pagoMes);
        return {
          ...c,
          isCartao: true,
          saldoAtual,
          gastoLiq,
          pagoMes,
          restante
        };
      }
      return {
        ...c,
        isCartao: false,
        saldoAtual
      };
    });

    // Despesas por categoria (com metas)
    const metasMap = new Map();
    categorias.forEach((cat) => {
      if (cat.meta_mensal && Number(cat.meta_mensal) > 0) {
        metasMap.set(cat.nome, Number(cat.meta_mensal));
      }
    });

    const catAgg = new Map();
    filtrados
      .filter((l) => l.tipo === 'saida' || l.tipo === 'estorno')
      .forEach((l) => {
        const nome = l.categoria_nome || 'Sem Categoria';
        const cor = l.categoria_cor || '#4f46e5';
        const prev = catAgg.get(nome) || { nome, cor, total: 0, qtd: 0 };
        const val = parseFloat(l.valor) || 0;
        prev.total += l.tipo === 'estorno' ? -val : val;
        prev.qtd += 1;
        catAgg.set(nome, prev);
      });

    const porCategoria = Array.from(catAgg.values())
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total)
      .map((c) => {
        const meta = metasMap.get(c.nome) || null;
        const pctTotal = totalSaidas > 0 ? (c.total / totalSaidas) * 100 : 0;
        const pctMeta = meta ? (c.total / meta) * 100 : null;
        return { ...c, meta, pctTotal, pctMeta };
      });

    // Carteira de investimentos
    const invItens = investimentos.map((a) => {
      const qtd = parseFloat(a.quantidade) || 0;
      const pm = parseFloat(a.preco_medio) || 0;
      const pa = parseFloat(a.preco_atual) > 0 ? parseFloat(a.preco_atual) : pm;
      const aplicado = qtd * pm;
      const atual = qtd * pa;
      const rent = aplicado > 0 ? ((atual - aplicado) / aplicado) * 100 : 0;
      return { ...a, qtd, aplicado, atual, rent };
    });
    const invTotalAplicado = invItens.reduce((s, a) => s + a.aplicado, 0);
    const invTotalAtual = invItens.reduce((s, a) => s + a.atual, 0);
    const invRentTotal = invTotalAplicado > 0 ? ((invTotalAtual - invTotalAplicado) / invTotalAplicado) * 100 : 0;

    return {
      filtrados,
      totalEntradas,
      totalSaidas,
      saldoPeriodo,
      taxaPoupanca,
      saidasPagas,
      pendentes,
      totalPendentes,
      pagamentosFatura,
      patrimonioTotal,
      contasResumo,
      porCategoria,
      invItens,
      invTotalAplicado,
      invTotalAtual,
      invRentTotal
    };
  }, [lancamentos, contas, categorias, investimentos, mesSelecionado]);

  if (!isOpen) return null;

  const periodoLabel = formatMesExtenso(mesSelecionado);
  const emitidoEm = new Date().toLocaleString('pt-BR');

  const handleExportPdf = () => {
    const printWin = window.open('', '_blank', 'width=980,height=800');
    if (!printWin) {
      window.print();
      return;
    }

    const contasRows = dados.contasResumo
      .map((c) => {
        const detalhe = c.isCartao
          ? `Gasto: R$ ${fmtMoeda(c.gastoLiq)} | Pago: R$ ${fmtMoeda(c.pagoMes)} | Restante: R$ ${fmtMoeda(c.restante)}`
          : (c.descricao || '-');
        const valorCol = c.isCartao
          ? `R$ ${fmtMoeda(c.restante)}`
          : `R$ ${fmtMoeda(c.saldoAtual)}`;
        const cls = c.isCartao ? 'neg' : c.saldoAtual >= 0 ? 'pos' : 'neg';
        return `
          <tr>
            <td><strong>${escapeHtml(c.nome)}</strong></td>
            <td><span class="pill">${escapeHtml(c.tipo || 'Conta')}</span></td>
            <td class="muted">${escapeHtml(detalhe)}</td>
            <td class="num ${cls}">${valorCol}</td>
          </tr>`;
      })
      .join('');

    const catRows = dados.porCategoria
      .map((c) => {
        const metaTxt = c.meta
          ? `R$ ${fmtMoeda(c.meta)} (${c.pctMeta.toFixed(0)}%)${c.pctMeta > 100 ? ' ⚠' : ''}`
          : '-';
        return `
          <tr>
            <td><span class="dot" style="background:${escapeHtml(c.cor)}"></span>${escapeHtml(c.nome)}</td>
            <td class="num">${c.qtd}</td>
            <td class="num">${c.pctTotal.toFixed(1)}%</td>
            <td class="num">${escapeHtml(metaTxt)}</td>
            <td class="num"><strong>R$ ${fmtMoeda(c.total)}</strong></td>
          </tr>`;
      })
      .join('');

    const invSection =
      incluirInvestimentos && dados.invItens.length > 0
        ? `
        <section class="block">
          <h2>Carteira de Investimentos (B3 &amp; Renda Fixa)</h2>
          <div class="subkpis">
            <span>Aplicado: <strong>R$ ${fmtMoeda(dados.invTotalAplicado)}</strong></span>
            <span>Valor Atual: <strong>R$ ${fmtMoeda(dados.invTotalAtual)}</strong></span>
            <span>Rentabilidade: <strong class="${dados.invRentTotal >= 0 ? 'pos' : 'neg'}">${dados.invRentTotal >= 0 ? '+' : ''}${dados.invRentTotal.toFixed(2)}%</strong></span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Ativo</th>
                <th>Tipo</th>
                <th class="num">Qtd</th>
                <th class="num">Aplicado</th>
                <th class="num">Atual</th>
                <th class="num">Rentab.</th>
              </tr>
            </thead>
            <tbody>
              ${dados.invItens
                .map(
                  (a) => `
                <tr>
                  <td><strong>${escapeHtml(a.ticker || a.nome)}</strong>${a.ticker && a.nome ? ` <span class="muted">— ${escapeHtml(a.nome)}</span>` : ''}</td>
                  <td><span class="pill">${escapeHtml((a.tipo_ativo || '').toUpperCase())}</span></td>
                  <td class="num">${Number(a.qtd).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}</td>
                  <td class="num">R$ ${fmtMoeda(a.aplicado)}</td>
                  <td class="num"><strong>R$ ${fmtMoeda(a.atual)}</strong></td>
                  <td class="num ${a.rent >= 0 ? 'pos' : 'neg'}">${a.rent >= 0 ? '+' : ''}${a.rent.toFixed(2)}%</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </section>`
        : '';

    const extratoSection =
      incluirExtrato && dados.filtrados.length > 0
        ? `
        <section class="block">
          <h2>Extrato Detalhado (${dados.filtrados.length} lançamentos)</h2>
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Conta</th>
                <th>Categoria</th>
                <th>Tipo</th>
                <th class="num">Valor</th>
              </tr>
            </thead>
            <tbody>
              ${dados.filtrados
                .map((l) => {
                  const isPos = l.tipo === 'entrada' || l.tipo === 'estorno';
                  const isNeg = l.tipo === 'saida';
                  const cls = isPos ? 'pos' : isNeg ? 'neg' : '';
                  const sinal = isPos ? '+ ' : isNeg ? '- ' : '';
                  return `
                  <tr>
                    <td class="num">${formatDataBr(l.data)}</td>
                    <td>${escapeHtml(l.descricao)}</td>
                    <td class="muted">${escapeHtml(l.conta_nome || '-')}</td>
                    <td class="muted">${escapeHtml(l.categoria_nome || '-')}</td>
                    <td><span class="pill">${escapeHtml(formatTipoLabel(l.tipo))}</span></td>
                    <td class="num ${cls}"><strong>${sinal}R$ ${fmtMoeda(l.valor)}</strong></td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </section>`
        : '';

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório Financeiro — ${escapeHtml(periodoLabel)} — Prospera Conta</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 11.5px;
      line-height: 1.45;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding-bottom: 14px;
      border-bottom: 2px solid #4f46e5;
      margin-bottom: 18px;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand-mark {
      width: 34px; height: 34px; border-radius: 9px;
      background: #4f46e5; color: #fff;
      display: flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 16px;
    }
    .brand h1 { margin: 0; font-size: 18px; letter-spacing: -0.02em; }
    .brand p { margin: 2px 0 0; font-size: 11px; color: #64748b; }
    .meta { text-align: right; font-size: 11px; color: #475569; }
    .meta strong { color: #0f172a; font-size: 13px; display: block; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .kpi {
      border: 1px solid #e2e8f0;
      border-left: 3px solid #4f46e5;
      border-radius: 10px;
      padding: 10px 12px;
      background: #f8fafc;
      break-inside: avoid;
    }
    .kpi.green { border-left-color: #10b981; }
    .kpi.red { border-left-color: #f43f5e; }
    .kpi.amber { border-left-color: #f59e0b; }
    .kpi span { display: block; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; }
    .kpi strong { display: block; font-size: 15px; font-weight: 800; margin-top: 3px; font-variant-numeric: tabular-nums; }
    .kpi small { display: block; font-size: 9.5px; color: #64748b; margin-top: 2px; }
    .block { margin-bottom: 18px; }
    .block h2 {
      font-size: 13px; font-weight: 800; color: #0f172a;
      margin: 0 0 8px; padding-bottom: 5px;
      border-bottom: 1px solid #e2e8f0;
      text-transform: uppercase; letter-spacing: 0.04em;
    }
    .subkpis { display: flex; gap: 18px; font-size: 11px; color: #475569; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 6px 8px; border-bottom: 1px solid #f1f5f9; text-align: left; }
    th { background: #f8fafc; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; }
    tr { break-inside: avoid; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .pos { color: #059669; }
    .neg { color: #e11d48; }
    .muted { color: #64748b; }
    .pill {
      display: inline-block; padding: 2px 7px; border-radius: 999px;
      background: #eef2ff; color: #4338ca; font-size: 9.5px; font-weight: 700;
    }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
    .doc-footer {
      margin-top: 22px; padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      display: flex; justify-content: space-between;
      font-size: 10px; color: #94a3b8;
    }
  </style>
</head>
<body>
  <header class="doc-header">
    <div class="brand">
      <div class="brand-mark">↗</div>
      <div>
        <h1>Prospera Conta</h1>
        <p>Relatório Financeiro Consolidado • prosperaconta.com.br</p>
      </div>
    </div>
    <div class="meta">
      <strong>${escapeHtml(periodoLabel)}</strong>
      <span>Titular: ${escapeHtml(user.nome || 'Usuário')}</span><br/>
      <span>Emitido em ${escapeHtml(emitidoEm)}</span>
    </div>
  </header>

  <div class="kpis">
    <div class="kpi">
      <span>Patrimônio em Contas</span>
      <strong>R$ ${fmtMoeda(dados.patrimonioTotal)}</strong>
      <small>${contas.length} conta(s) cadastrada(s)</small>
    </div>
    <div class="kpi green">
      <span>Total de Entradas</span>
      <strong class="pos">R$ ${fmtMoeda(dados.totalEntradas)}</strong>
      <small>Receitas no período</small>
    </div>
    <div class="kpi red">
      <span>Total de Saídas</span>
      <strong class="neg">R$ ${fmtMoeda(dados.totalSaidas)}</strong>
      <small>Pendentes: R$ ${fmtMoeda(dados.totalPendentes)}</small>
    </div>
    <div class="kpi amber">
      <span>Balanço &amp; Poupança</span>
      <strong class="${dados.saldoPeriodo >= 0 ? 'pos' : 'neg'}">R$ ${fmtMoeda(dados.saldoPeriodo)}</strong>
      <small>Taxa de poupança: ${dados.taxaPoupanca.toFixed(1)}%</small>
    </div>
  </div>

  <section class="block">
    <h2>Contas &amp; Cartões de Crédito</h2>
    <table>
      <thead>
        <tr>
          <th>Conta</th>
          <th>Tipo</th>
          <th>Resumo / Fatura no Período</th>
          <th class="num">Saldo / Fatura</th>
        </tr>
      </thead>
      <tbody>${contasRows || '<tr><td colspan="4" class="muted">Nenhuma conta cadastrada.</td></tr>'}</tbody>
    </table>
  </section>

  ${
    dados.porCategoria.length > 0
      ? `
  <section class="block">
    <h2>Despesas por Categoria</h2>
    <table>
      <thead>
        <tr>
          <th>Categoria</th>
          <th class="num">Qtd</th>
          <th class="num">% Total</th>
          <th class="num">Meta Mensal</th>
          <th class="num">Total Gasto</th>
        </tr>
      </thead>
      <tbody>${catRows}</tbody>
    </table>
  </section>`
      : ''
  }

  ${invSection}
  ${extratoSection}

  <footer class="doc-footer">
    <span>Prospera Conta — Gestão Financeira Inteligente</span>
    <span>Relatório gerado automaticamente para ${escapeHtml(user.email || user.nome || 'sua conta')}</span>
  </footer>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 350);
  };

  return (
    <div className="rel-modal-overlay" onClick={onClose}>
      <div className="rel-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Header fixo */}
        <div className="rel-modal-header">
          <div className="rel-header-brand">
            <span className="rel-header-icon">
              <FileText size={20} strokeWidth={2.1} />
            </span>
            <div>
              <h3>Relatório Financeiro</h3>
              <p>Visualize na tela ou salve em PDF (A4) — <strong>{periodoLabel}</strong></p>
            </div>
          </div>

          <div className="rel-header-actions">
            <button type="button" className="rel-btn-pdf" onClick={handleExportPdf}>
              <Printer size={16} strokeWidth={2.2} />
              <span>Salvar / Imprimir PDF</span>
            </button>
            <button type="button" className="rel-btn-close" onClick={onClose} aria-label="Fechar relatório">
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>
        </div>

        {/* Barra de controles do período e opções de PDF */}
        <div className="rel-toolbar">
          <div className="rel-period-control">
            <Calendar size={15} />
            <label htmlFor="rel-month-input">Período:</label>
            <input
              id="rel-month-input"
              type="month"
              value={mesSelecionado === 'TODOS' ? '' : mesSelecionado}
              onChange={(e) => setMesSelecionado(e.target.value || 'TODOS')}
            />
            <button
              type="button"
              className={`rel-period-all-btn ${mesSelecionado === 'TODOS' ? 'active' : ''}`}
              onClick={() => setMesSelecionado(mesSelecionado === 'TODOS' ? mesAtualPadrao : 'TODOS')}
            >
              {mesSelecionado === 'TODOS' ? 'Mês atual' : 'Todos os meses'}
            </button>
          </div>

          <div className="rel-options-row">
            <label className="rel-checkbox">
              <input
                type="checkbox"
                checked={incluirExtrato}
                onChange={(e) => setIncluirExtrato(e.target.checked)}
              />
              <span>Incluir extrato no PDF</span>
            </label>
            {dados.invItens.length > 0 && (
              <label className="rel-checkbox">
                <input
                  type="checkbox"
                  checked={incluirInvestimentos}
                  onChange={(e) => setIncluirInvestimentos(e.target.checked)}
                />
                <span>Incluir carteira B3</span>
              </label>
            )}
          </div>
        </div>

        {/* Corpo rolável — visualização na tela */}
        <div className="rel-modal-body">
          {/* KPIs */}
          <div className="rel-kpi-grid">
            <div className="rel-kpi-card indigo">
              <div className="rel-kpi-label"><Wallet size={14} /> Patrimônio em Contas</div>
              <strong className="rel-kpi-val">R$ {fmtMoeda(dados.patrimonioTotal)}</strong>
              <span className="rel-kpi-sub">{contas.length} conta(s) ativa(s)</span>
            </div>

            <div className="rel-kpi-card green">
              <div className="rel-kpi-label"><TrendingUp size={14} /> Entradas</div>
              <strong className="rel-kpi-val pos">R$ {fmtMoeda(dados.totalEntradas)}</strong>
              <span className="rel-kpi-sub">Receitas em {periodoLabel}</span>
            </div>

            <div className="rel-kpi-card red">
              <div className="rel-kpi-label"><TrendingDown size={14} /> Saídas</div>
              <strong className="rel-kpi-val neg">R$ {fmtMoeda(dados.totalSaidas)}</strong>
              <span className="rel-kpi-sub">
                Pendentes fora cartão: R$ {fmtMoeda(dados.totalPendentes)}
              </span>
            </div>

            <div className="rel-kpi-card amber">
              <div className="rel-kpi-label"><BarChart3 size={14} /> Balanço &amp; Poupança</div>
              <strong className={`rel-kpi-val ${dados.saldoPeriodo >= 0 ? 'pos' : 'neg'}`}>
                R$ {fmtMoeda(dados.saldoPeriodo)}
              </strong>
              <span className="rel-kpi-sub">
                Taxa de poupança: <strong>{dados.taxaPoupanca.toFixed(1)}%</strong>
              </span>
            </div>
          </div>

          {/* Alerta de pendentes se houver */}
          {dados.pendentes.length > 0 && (
            <div className="rel-alert-box">
              <AlertTriangle size={16} />
              <span>
                Há <strong>{dados.pendentes.length}</strong> saída(s) pendente(s) fora do cartão neste período somando <strong>R$ {fmtMoeda(dados.totalPendentes)}</strong>.
              </span>
            </div>
          )}

          {/* Contas e Cartões */}
          <section className="rel-section">
            <h4 className="rel-section-title"><Wallet size={15} /> Contas &amp; Cartões de Crédito</h4>
            <div className="rel-table-wrap">
              <table className="rel-table">
                <thead>
                  <tr>
                    <th>Conta</th>
                    <th>Tipo</th>
                    <th>Detalhamento no Período</th>
                    <th className="num">Saldo / Fatura</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.contasResumo.map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.nome}</strong></td>
                      <td><span className="rel-pill">{c.tipo || 'Conta'}</span></td>
                      <td className="muted">
                        {c.isCartao
                          ? `Gasto: R$ ${fmtMoeda(c.gastoLiq)} • Pago: R$ ${fmtMoeda(c.pagoMes)}`
                          : (c.descricao || '-')}
                      </td>
                      <td className={`num ${c.isCartao ? 'neg' : c.saldoAtual >= 0 ? 'pos' : 'neg'}`}>
                        <strong>R$ {fmtMoeda(c.isCartao ? c.restante : c.saldoAtual)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Gastos por Categoria */}
          <section className="rel-section">
            <h4 className="rel-section-title"><PieChart size={15} /> Despesas por Categoria</h4>
            {dados.porCategoria.length === 0 ? (
              <p className="rel-empty">Nenhuma despesa registrada neste período.</p>
            ) : (
              <div className="rel-cat-list">
                {dados.porCategoria.map((c) => (
                  <div key={c.nome} className="rel-cat-row">
                    <div className="rel-cat-top">
                      <span className="rel-cat-name">
                        <span className="rel-cat-dot" style={{ backgroundColor: c.cor }} />
                        <strong>{c.nome}</strong>
                        <span className="rel-cat-count">({c.qtd})</span>
                      </span>
                      <span className="rel-cat-values">
                        <strong>R$ {fmtMoeda(c.total)}</strong>
                        <span className="rel-cat-pct">{c.pctTotal.toFixed(1)}%</span>
                        {c.meta && (
                          <span className={`rel-meta-tag ${c.pctMeta > 100 ? 'over' : 'ok'}`}>
                            {c.pctMeta > 100 ? (
                              <>Acima da meta (R$ {fmtMoeda(c.meta)})</>
                            ) : (
                              <><CheckCircle2 size={11} /> Meta R$ {fmtMoeda(c.meta)}</>
                            )}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="rel-cat-bar-bg">
                      <div
                        className="rel-cat-bar-fill"
                        style={{
                          width: `${Math.min(100, c.pctTotal)}%`,
                          backgroundColor: c.pctMeta && c.pctMeta > 100 ? '#f43f5e' : c.cor
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Carteira de Investimentos */}
          {incluirInvestimentos && dados.invItens.length > 0 && (
            <section className="rel-section">
              <div className="rel-section-head-row">
                <h4 className="rel-section-title"><TrendingUp size={15} /> Carteira de Investimentos (B3 &amp; Renda Fixa)</h4>
                <div className="rel-inv-summary">
                  <span>Atual: <strong>R$ {fmtMoeda(dados.invTotalAtual)}</strong></span>
                  <span className={dados.invRentTotal >= 0 ? 'pos' : 'neg'}>
                    <strong>{dados.invRentTotal >= 0 ? '+' : ''}{dados.invRentTotal.toFixed(2)}%</strong>
                  </span>
                </div>
              </div>
              <div className="rel-table-wrap">
                <table className="rel-table">
                  <thead>
                    <tr>
                      <th>Ativo</th>
                      <th>Tipo</th>
                      <th className="num">Qtd</th>
                      <th className="num">Valor Atual</th>
                      <th className="num">Rentab.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.invItens.map((a) => (
                      <tr key={a.id}>
                        <td><strong>{a.ticker || a.nome}</strong>{a.ticker && a.nome ? ` — ${a.nome}` : ''}</td>
                        <td><span className="rel-pill">{String(a.tipo_ativo || '').toUpperCase()}</span></td>
                        <td className="num">{Number(a.qtd).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}</td>
                        <td className="num"><strong>R$ {fmtMoeda(a.atual)}</strong></td>
                        <td className={`num ${a.rent >= 0 ? 'pos' : 'neg'}`}>
                          {a.rent >= 0 ? '+' : ''}{a.rent.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Extrato detalhado na tela */}
          {incluirExtrato && (
            <section className="rel-section">
              <h4 className="rel-section-title">
                <FileText size={15} /> Extrato do Período ({dados.filtrados.length} lançamentos)
              </h4>
              {dados.filtrados.length === 0 ? (
                <p className="rel-empty">Nenhum lançamento encontrado para {periodoLabel}.</p>
              ) : (
                <div className="rel-table-wrap">
                  <table className="rel-table">
                    <thead>
                      <tr>
                        <th>Data</th>
                        <th>Descrição</th>
                        <th>Conta</th>
                        <th>Categoria</th>
                        <th>Tipo</th>
                        <th className="num">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dados.filtrados.map((l) => {
                        const isPos = l.tipo === 'entrada' || l.tipo === 'estorno';
                        const isNeg = l.tipo === 'saida';
                        return (
                          <tr key={l.id}>
                            <td className="num">{formatDataBr(l.data)}</td>
                            <td>{l.descricao}</td>
                            <td className="muted">{l.conta_nome || '-'}</td>
                            <td className="muted">{l.categoria_nome || '-'}</td>
                            <td><span className="rel-pill">{formatTipoLabel(l.tipo)}</span></td>
                            <td className={`num ${isPos ? 'pos' : isNeg ? 'neg' : ''}`}>
                              <strong>{isPos ? '+ ' : isNeg ? '- ' : ''}R$ {fmtMoeda(l.valor)}</strong>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export default RelatorioMensalModal;
