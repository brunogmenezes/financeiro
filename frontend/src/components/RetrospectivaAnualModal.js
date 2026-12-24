import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  X,
  ChevronLeft,
  ChevronRight,
  Printer,
  Copy,
  Check,
  TrendingUp,
  TrendingDown,
  Trophy,
  Flame,
  Award,
  Calendar,
  PieChart,
  BarChart3,
  Wallet,
  CreditCard,
  Layers,
  Eye,
  EyeOff,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  Star,
  Target,
  Activity
} from 'lucide-react';
import { Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js';
import './RetrospectivaAnualModal.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const MESES_EXTENSO = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const MESES_CURTO = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

const DIAS_SEMANA = [
  'Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'
];

const DIAS_SEMANA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const fmtMoeda = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const parseDateParts = (dataStr) => {
  if (!dataStr) return null;
  const raw = String(dataStr).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    return { year: y, month: m, day: d, iso: raw };
  }
  const dt = new Date(dataStr);
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = dt.getMonth() + 1;
  const d = dt.getDate();
  return {
    year: y,
    month: m,
    day: d,
    iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  };
};

const formatDataBr = (dataStr) => {
  const parts = parseDateParts(dataStr);
  if (!parts) return '-';
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`;
};

const calcularResumoBasicoAno = (lancamentos, ano) => {
  const itens = lancamentos.filter((l) => {
    const p = parseDateParts(l.data);
    return p && p.year === ano;
  });
  const entradas = itens
    .filter((l) => l.tipo === 'entrada')
    .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);
  const estornos = itens
    .filter((l) => l.tipo === 'estorno')
    .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);
  const saidasBrutas = itens
    .filter((l) => l.tipo === 'saida')
    .reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);
  const saidas = Math.max(0, saidasBrutas - estornos);
  return {
    qtd: itens.length,
    entradas,
    saidas,
    saldo: entradas - saidas
  };
};

function RetrospectivaAnualModal({
  isOpen,
  onClose,
  lancamentos = [],
  contas = [],
  investimentos = [],
  anoInicial = null,
  onToast
}) {
  const hoje = useMemo(() => new Date(), []);
  const anoAtualSistema = hoje.getFullYear();
  const mesAtualSistema = hoje.getMonth() + 1;

  // Anos disponíveis com lançamentos (ordenados do mais recente ao mais antigo)
  const anosDisponiveis = useMemo(() => {
    const set = new Set();
    lancamentos.forEach((l) => {
      const p = parseDateParts(l.data);
      if (p && p.year >= 2000 && p.year <= 2100) {
        set.add(p.year);
      }
    });
    if (set.size === 0) {
      set.add(mesAtualSistema === 1 ? anoAtualSistema - 1 : anoAtualSistema);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [lancamentos, anoAtualSistema, mesAtualSistema]);

  const anoPadrao = useMemo(() => {
    if (anoInicial && anosDisponiveis.includes(anoInicial)) return anoInicial;
    // Em janeiro, se houver dados do ano anterior, abre direto no ano que acabou de passar
    if (mesAtualSistema <= 2 && anosDisponiveis.includes(anoAtualSistema - 1)) {
      return anoAtualSistema - 1;
    }
    if (anosDisponiveis.includes(anoAtualSistema)) return anoAtualSistema;
    return anosDisponiveis[0];
  }, [anoInicial, anosDisponiveis, anoAtualSistema, mesAtualSistema]);

  const [anoSelecionado, setAnoSelecionado] = useState(anoPadrao);
  const [modoView, setModoView] = useState('stories'); // 'stories' | 'completo'
  const [slideIndex, setSlideIndex] = useState(0);
  const [rankingModo, setRankingModo] = useState('qtd'); // 'qtd' | 'valor'
  const [ocultarValores, setOcultarValores] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const TOTAL_SLIDES = 6;

  useEffect(() => {
    if (isOpen) {
      setAnoSelecionado(anoPadrao);
      setSlideIndex(0);
      setModoView('stories');
      setCopiado(false);
    }
  }, [isOpen, anoPadrao]);

  // Navegação por teclado no modo Destaques
  const nextSlide = useCallback(() => {
    setSlideIndex((prev) => Math.min(TOTAL_SLIDES - 1, prev + 1));
  }, []);

  const prevSlide = useCallback(() => {
    setSlideIndex((prev) => Math.max(0, prev - 1));
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (modoView === 'stories') {
        if (e.key === 'ArrowRight') nextSlide();
        if (e.key === 'ArrowLeft') prevSlide();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, modoView, nextSlide, prevSlide, onClose]);

  const user = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch {
      return {};
    }
  }, []);

  // Cálculos completos da Retrospectiva
  const dados = useMemo(() => {
    const itensAno = lancamentos
      .map((l) => ({ ...l, _date: parseDateParts(l.data) }))
      .filter((l) => l._date && l._date.year === anoSelecionado);

    const anoAnteriorResumo = calcularResumoBasicoAno(lancamentos, anoSelecionado - 1);

    // 12 meses estruturados
    const meses = Array.from({ length: 12 }, (_, idx) => ({
      mesNum: idx + 1,
      nome: MESES_EXTENSO[idx],
      curto: MESES_CURTO[idx],
      entradas: 0,
      saidasBrutas: 0,
      estornos: 0,
      saidas: 0,
      saldo: 0,
      taxaPoupanca: 0,
      qtdTotal: 0,
      qtdEntradas: 0,
      qtdSaidas: 0,
      maiorEntrada: null,
      maiorSaida: null
    }));

    let totalEntradas = 0;
    let totalSaidasBrutas = 0;
    let totalEstornos = 0;
    let totalPagamentosFatura = 0;
    let qtdPagamentosFatura = 0;
    let totalTransferencias = 0;
    let qtdTransferencias = 0;
    let qtdEntradas = 0;
    let qtdSaidas = 0;
    let qtdEstornos = 0;
    let qtdRecorrentes = 0;
    let qtdParcelados = 0;

    const diasAtivosSet = new Set();
    const catGeralMap = new Map();
    const catSaidasMap = new Map();
    const subcatMap = new Map();
    const contasMap = new Map();
    const diasSemana = Array.from({ length: 7 }, (_, idx) => ({
      dia: idx,
      nome: DIAS_SEMANA[idx],
      curto: DIAS_SEMANA_CURTO[idx],
      totalSaidas: 0,
      qtdSaidas: 0
    }));

    const listaEntradas = [];
    const listaSaidas = [];

    itensAno.forEach((l) => {
      const val = parseFloat(l.valor) || 0;
      const mIdx = l._date.month - 1;
      const mObj = meses[mIdx];
      mObj.qtdTotal += 1;
      diasAtivosSet.add(l._date.iso);

      if (l.recorrente) qtdRecorrentes += 1;
      if (l.parcelado) qtdParcelados += 1;

      if (l.tipo === 'entrada') {
        totalEntradas += val;
        qtdEntradas += 1;
        mObj.entradas += val;
        mObj.qtdEntradas += 1;
        listaEntradas.push(l);
        if (!mObj.maiorEntrada || val > (parseFloat(mObj.maiorEntrada.valor) || 0)) {
          mObj.maiorEntrada = l;
        }
      } else if (l.tipo === 'saida') {
        totalSaidasBrutas += val;
        qtdSaidas += 1;
        mObj.saidasBrutas += val;
        mObj.qtdSaidas += 1;
        listaSaidas.push(l);
        if (!mObj.maiorSaida || val > (parseFloat(mObj.maiorSaida.valor) || 0)) {
          mObj.maiorSaida = l;
        }

        // Dia da semana (usando data local sem deslocamento UTC)
        const dtLocal = new Date(l._date.year, l._date.month - 1, l._date.day);
        const dow = dtLocal.getDay();
        diasSemana[dow].totalSaidas += val;
        diasSemana[dow].qtdSaidas += 1;
      } else if (l.tipo === 'estorno') {
        totalEstornos += val;
        qtdEstornos += 1;
        mObj.estornos += val;
      } else if (l.tipo === 'pagamento_fatura') {
        totalPagamentosFatura += val;
        qtdPagamentosFatura += 1;
      } else if (l.tipo === 'transferencia') {
        totalTransferencias += val;
        qtdTransferencias += 1;
      }

      // Categorias (considerando lançamentos reais de entrada/saida/estorno ou categorizados)
      if (l.tipo === 'entrada' || l.tipo === 'saida' || l.tipo === 'estorno') {
        const catNome = l.categoria_nome || 'Sem Categoria';
        const catCor = l.categoria_cor || '#64748b';
        const prevGeral = catGeralMap.get(catNome) || {
          nome: catNome,
          cor: catCor,
          qtd: 0,
          qtdSaidas: 0,
          qtdEntradas: 0,
          totalMovimentado: 0,
          totalSaidas: 0,
          totalEntradas: 0,
          isSemCategoria: !l.categoria_nome
        };
        prevGeral.qtd += 1;
        if (l.tipo === 'saida') {
          prevGeral.qtdSaidas += 1;
          prevGeral.totalSaidas += val;
          prevGeral.totalMovimentado += val;
        } else if (l.tipo === 'estorno') {
          prevGeral.totalSaidas -= val;
        } else if (l.tipo === 'entrada') {
          prevGeral.qtdEntradas += 1;
          prevGeral.totalEntradas += val;
          prevGeral.totalMovimentado += val;
        }
        catGeralMap.set(catNome, prevGeral);
      }

      // Categorias só de despesas (para ranking de gasto)
      if (l.tipo === 'saida' || l.tipo === 'estorno') {
        const catNome = l.categoria_nome || 'Sem Categoria';
        const catCor = l.categoria_cor || '#4f46e5';
        const prevS = catSaidasMap.get(catNome) || {
          nome: catNome,
          cor: catCor,
          qtd: 0,
          total: 0,
          isSemCategoria: !l.categoria_nome
        };
        if (l.tipo === 'saida') {
          prevS.qtd += 1;
          prevS.total += val;
        } else {
          prevS.total -= val;
        }
        catSaidasMap.set(catNome, prevS);

        if (l.subcategoria_nome) {
          const subKey = `${catNome}__${l.subcategoria_nome}`;
          const prevSub = subcatMap.get(subKey) || {
            nome: l.subcategoria_nome,
            categoria: catNome,
            cor: l.subcategoria_cor || catCor,
            qtd: 0,
            total: 0
          };
          if (l.tipo === 'saida') {
            prevSub.qtd += 1;
            prevSub.total += val;
          } else {
            prevSub.total -= val;
          }
          subcatMap.set(subKey, prevSub);
        }
      }

      // Contas
      const contaKey = l.conta_id || l.conta_nome || 'sem-conta';
      const contaPrev = contasMap.get(contaKey) || {
        id: l.conta_id,
        nome: l.conta_nome || 'Conta não informada',
        tipo: l.conta_tipo || 'Conta',
        qtd: 0,
        entradas: 0,
        saidas: 0,
        faturasPagas: 0
      };
      contaPrev.qtd += 1;
      if (l.tipo === 'entrada') contaPrev.entradas += val;
      if (l.tipo === 'saida') contaPrev.saidas += val;
      if (l.tipo === 'estorno') contaPrev.saidas = Math.max(0, contaPrev.saidas - val);
      if (l.tipo === 'pagamento_fatura') contaPrev.faturasPagas += val;
      contasMap.set(contaKey, contaPrev);
    });

    // Finaliza cálculos mensais
    meses.forEach((m) => {
      m.saidas = Math.max(0, m.saidasBrutas - m.estornos);
      m.saldo = m.entradas - m.saidas;
      m.taxaPoupanca = m.entradas > 0 ? (m.saldo / m.entradas) * 100 : 0;
    });

    const totalSaidas = Math.max(0, totalSaidasBrutas - totalEstornos);
    const saldoAnual = totalEntradas - totalSaidas;
    const taxaPoupancaAnual = totalEntradas > 0 ? (saldoAnual / totalEntradas) * 100 : 0;

    const mesesComMovimento = meses.filter((m) => m.qtdTotal > 0);
    const qtdMesesAtivos = mesesComMovimento.length;
    const mesesPositivos = mesesComMovimento.filter((m) => m.saldo >= 0).length;
    const mesesNegativos = mesesComMovimento.filter((m) => m.saldo < 0).length;

    const mediaMensalEntradas = qtdMesesAtivos > 0 ? totalEntradas / qtdMesesAtivos : 0;
    const mediaMensalSaidas = qtdMesesAtivos > 0 ? totalSaidas / qtdMesesAtivos : 0;
    const ticketMedioSaida = qtdSaidas > 0 ? totalSaidas / qtdSaidas : 0;
    const diasCorridosAno = anoSelecionado === anoAtualSistema
      ? Math.max(1, Math.floor((hoje - new Date(anoSelecionado, 0, 1)) / (1000 * 60 * 60 * 24)) + 1)
      : ((anoSelecionado % 4 === 0 && anoSelecionado % 100 !== 0) || anoSelecionado % 400 === 0 ? 366 : 365);
    const gastoMedioDiario = totalSaidas / diasCorridosAno;

    // Meses recordistas
    const mesesComEntrada = meses.filter((m) => m.entradas > 0);
    const mesMaisEntradas = mesesComEntrada.length > 0
      ? [...mesesComEntrada].sort((a, b) => b.entradas - a.entradas)[0]
      : null;

    const mesesComSaida = meses.filter((m) => m.saidas > 0);
    const mesMaisSaidas = mesesComSaida.length > 0
      ? [...mesesComSaida].sort((a, b) => b.saidas - a.saidas)[0]
      : null;

    const mesMaisEconomico = mesesComMovimento.length > 0
      ? [...mesesComMovimento].sort((a, b) => b.saldo - a.saldo)[0]
      : null;

    const mesMaisApertado = mesesComMovimento.length > 0
      ? [...mesesComMovimento].sort((a, b) => a.saldo - b.saldo)[0]
      : null;

    // Rankings de categorias
    const categoriasPorQtdAll = Array.from(catGeralMap.values())
      .map((c) => ({
        ...c,
        totalSaidas: Math.max(0, c.totalSaidas),
        ticketMedio: c.qtd > 0 ? c.totalMovimentado / c.qtd : 0
      }))
      .sort((a, b) => b.qtd - a.qtd || b.totalMovimentado - a.totalMovimentado);

    // Prioriza categoria nomeada como campeã se existir; senão cai na primeira
    const categoriaMaisLancamentos =
      categoriasPorQtdAll.find((c) => !c.isSemCategoria) || categoriasPorQtdAll[0] || null;

    const categoriasPorValor = Array.from(catSaidasMap.values())
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total)
      .map((c) => ({
        ...c,
        pctTotal: totalSaidas > 0 ? (c.total / totalSaidas) * 100 : 0,
        ticketMedio: c.qtd > 0 ? c.total / c.qtd : 0
      }));

    const categoriaMaiorGasto =
      categoriasPorValor.find((c) => !c.isSemCategoria) || categoriasPorValor[0] || null;

    const subcategoriasPorValor = Array.from(subcatMap.values())
      .filter((s) => s.total > 0)
      .sort((a, b) => b.total - a.total);

    const subcategoriasPorQtd = Array.from(subcatMap.values())
      .filter((s) => s.qtd > 0)
      .sort((a, b) => b.qtd - a.qtd || b.total - a.total);

    // Ranking de contas
    const contasRanking = Array.from(contasMap.values())
      .sort((a, b) => b.qtd - a.qtd || (b.saidas + b.entradas) - (a.saidas + a.entradas));
    const contaMaisUsada = contasRanking[0] || null;

    // Top 5 maiores entradas e saídas
    const topEntradas = [...listaEntradas]
      .sort((a, b) => (parseFloat(b.valor) || 0) - (parseFloat(a.valor) || 0))
      .slice(0, 5);
    const topSaidas = [...listaSaidas]
      .sort((a, b) => (parseFloat(b.valor) || 0) - (parseFloat(a.valor) || 0))
      .slice(0, 5);

    // Dia da semana campeão de gastos
    const diaSemanaMaisGasta = [...diasSemana]
      .sort((a, b) => b.totalSaidas - a.totalSaidas)[0];
    const maxGastoDiaSemana = Math.max(...diasSemana.map((d) => d.totalSaidas), 1);

    // Investimentos atuais
    const invTotalAtual = investimentos.reduce((s, a) => {
      const qtd = parseFloat(a.quantidade) || 0;
      const pm = parseFloat(a.preco_medio) || 0;
      const pa = parseFloat(a.preco_atual) > 0 ? parseFloat(a.preco_atual) : pm;
      return s + qtd * pa;
    }, 0);

    // Patrimônio atual (excluindo cartões de crédito)
    const patrimonioAtual = contas.reduce((s, c) => {
      if (c.tipo === 'Cartão de Crédito') return s;
      return s + (parseFloat(c.saldo_inicial) || 0);
    }, 0);

    // Comparativo com ano anterior
    const temAnoAnterior = anoAnteriorResumo.qtd > 0;
    const varEntradasPct = temAnoAnterior && anoAnteriorResumo.entradas > 0
      ? ((totalEntradas - anoAnteriorResumo.entradas) / anoAnteriorResumo.entradas) * 100
      : null;
    const varSaidasPct = temAnoAnterior && anoAnteriorResumo.saidas > 0
      ? ((totalSaidas - anoAnteriorResumo.saidas) / anoAnteriorResumo.saidas) * 100
      : null;

    // Perfil Financeiro do Ano
    let perfil = {
      titulo: 'Explorador Financeiro',
      subtitulo: 'Você deu passos importantes para acompanhar o seu dinheiro de perto.',
      badge: 'Em Evolução',
      cor: '#6366f1'
    };
    if (itensAno.length > 0) {
      if (taxaPoupancaAnual >= 25 && mesesPositivos >= Math.ceil(qtdMesesAtivos * 0.6)) {
        perfil = {
          titulo: 'Mestre da Prosperidade',
          subtitulo: `Você poupou ${taxaPoupancaAnual.toFixed(1)}% de tudo o que entrou e manteve a consistência o ano todo!`,
          badge: 'Elite Financeira',
          cor: '#10b981'
        };
      } else if (taxaPoupancaAnual >= 10) {
        perfil = {
          titulo: 'Poupador Consistente',
          subtitulo: `Fechou o ano no azul com ${taxaPoupancaAnual.toFixed(1)}% de margem de sobra. Ótima disciplina!`,
          badge: 'No Azul',
          cor: '#059669'
        };
      } else if (saldoAnual >= 0) {
        perfil = {
          titulo: 'Equilibrista Financeiro',
          subtitulo: 'Você terminou o ano no positivo! Pequenos ajustes nas categorias top podem turbinar sua reserva.',
          badge: 'Equilibrado',
          cor: '#3b82f6'
        };
      } else {
        perfil = {
          titulo: 'Ano de Reorganização',
          subtitulo: 'As saídas superaram as entradas este ano, mas ter clareza desses números é o primeiro passo da virada.',
          badge: 'Foco em Virada',
          cor: '#f59e0b'
        };
      }
    }

    return {
      totalRegistros: itensAno.length,
      qtdEntradas,
      qtdSaidas,
      qtdEstornos,
      qtdRecorrentes,
      qtdParcelados,
      qtdDiasAtivos: diasAtivosSet.size,
      qtdMesesAtivos,
      mesesPositivos,
      mesesNegativos,
      totalEntradas,
      totalSaidas,
      totalEstornos,
      saldoAnual,
      taxaPoupancaAnual,
      totalPagamentosFatura,
      qtdPagamentosFatura,
      totalTransferencias,
      qtdTransferencias,
      mediaMensalEntradas,
      mediaMensalSaidas,
      ticketMedioSaida,
      gastoMedioDiario,
      meses,
      mesMaisEntradas,
      mesMaisSaidas,
      mesMaisEconomico,
      mesMaisApertado,
      categoriasPorQtdAll,
      categoriaMaisLancamentos,
      categoriasPorValor,
      categoriaMaiorGasto,
      subcategoriasPorValor,
      subcategoriasPorQtd,
      contasRanking,
      contaMaisUsada,
      topEntradas,
      topSaidas,
      diasSemana,
      diaSemanaMaisGasta,
      maxGastoDiaSemana,
      invTotalAtual,
      patrimonioAtual,
      temAnoAnterior,
      anoAnteriorResumo,
      varEntradasPct,
      varSaidasPct,
      perfil
    };
  }, [lancamentos, contas, investimentos, anoSelecionado, anoAtualSistema, hoje]);

  const showVal = (v) => (ocultarValores ? 'R$ •••••' : `R$ ${fmtMoeda(v)}`);

  // Dados do gráfico de barras anual (12 meses)
  const chartAnualData = useMemo(() => ({
    labels: dados.meses.map((m) => m.curto),
    datasets: [
      {
        label: 'Entradas',
        data: dados.meses.map((m) => m.entradas),
        backgroundColor: 'rgba(16, 185, 129, 0.85)',
        hoverBackgroundColor: '#059669',
        borderRadius: 6,
        borderSkipped: false,
        barPercentage: 0.72,
        categoryPercentage: 0.76
      },
      {
        label: 'Saídas',
        data: dados.meses.map((m) => m.saidas),
        backgroundColor: 'rgba(244, 63, 94, 0.82)',
        hoverBackgroundColor: '#e11d48',
        borderRadius: 6,
        borderSkipped: false,
        barPercentage: 0.72,
        categoryPercentage: 0.76
      }
    ]
  }), [dados.meses]);

  const chartAnualOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 8,
          padding: 14,
          color: '#475569',
          font: { family: "'Inter', sans-serif", size: 12, weight: '600' }
        }
      },
      tooltip: {
        backgroundColor: '#0f172a',
        titleColor: '#f8fafc',
        bodyColor: '#e2e8f0',
        padding: 12,
        cornerRadius: 10,
        callbacks: {
          label: (ctx) => {
            const label = ctx.dataset.label || '';
            if (ocultarValores) return `${label}: R$ •••••`;
            return `${label}: R$ ${fmtMoeda(ctx.parsed.y)}`;
          },
          afterBody: (items) => {
            if (!items || !items.length) return '';
            const idx = items[0].dataIndex;
            const m = dados.meses[idx];
            if (!m) return '';
            if (ocultarValores) return 'Saldo do mês: R$ •••••';
            return `Saldo do mês: ${m.saldo >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(m.saldo))}`;
          }
        }
      }
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: { color: '#64748b', font: { size: 11.5, weight: '600' } }
      },
      y: {
        border: { display: false },
        grid: { color: 'rgba(15, 23, 42, 0.06)' },
        ticks: {
          color: '#94a3b8',
          font: { size: 11 },
          callback: (val) => (ocultarValores ? '•••' : `R$ ${Number(val).toLocaleString('pt-BR')}`)
        }
      }
    }
  }), [dados.meses, ocultarValores]);

  if (!isOpen) return null;

  const primeiroNome = (user.nome || 'Você').split(' ')[0];

  // Copiar resumo formatado para WhatsApp / redes sociais
  const handleCopiarResumo = async () => {
    const linhas = [
      `✨ *Minha Retrospectiva Financeira ${anoSelecionado}* — Prospera Conta`,
      `🏅 Perfil do Ano: *${dados.perfil.titulo}*`,
      ``,
      `📊 *Resumo Geral (${dados.totalRegistros} lançamentos em ${dados.qtdMesesAtivos} meses):*`,
      ocultarValores
        ? `• Taxa de poupança anual: ${dados.taxaPoupancaAnual.toFixed(1)}%`
        : `• Total de Entradas: R$ ${fmtMoeda(dados.totalEntradas)}`,
      ocultarValores
        ? `• Meses no azul: ${dados.mesesPositivos} de ${dados.qtdMesesAtivos}`
        : `• Total de Saídas: R$ ${fmtMoeda(dados.totalSaidas)}`,
      ...(ocultarValores
        ? []
        : [
            `• Saldo Líquido do Ano: ${dados.saldoAnual >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(dados.saldoAnual))} (${dados.taxaPoupancaAnual.toFixed(1)}%)`
          ]),
      ``,
      `🏆 *Recordes de ${anoSelecionado}:*`,
      dados.mesMaisEntradas
        ? `• Mês com mais entradas: *${dados.mesMaisEntradas.nome}*${ocultarValores ? '' : ` (R$ ${fmtMoeda(dados.mesMaisEntradas.entradas)})`}`
        : null,
      dados.mesMaisSaidas
        ? `• Mês com mais saídas: *${dados.mesMaisSaidas.nome}*${ocultarValores ? '' : ` (R$ ${fmtMoeda(dados.mesMaisSaidas.saidas)})`}`
        : null,
      dados.categoriaMaisLancamentos
        ? `• Categoria com mais lançamentos: *${dados.categoriaMaisLancamentos.nome}* (${dados.categoriaMaisLancamentos.qtd}x)`
        : null,
      dados.categoriaMaiorGasto
        ? `• Categoria com maior gasto: *${dados.categoriaMaiorGasto.nome}* (${dados.categoriaMaiorGasto.pctTotal.toFixed(1)}% das saídas)`
        : null,
      dados.diaSemanaMaisGasta && dados.diaSemanaMaisGasta.totalSaidas > 0
        ? `• Dia da semana que mais gastei: *${dados.diaSemanaMaisGasta.nome}*`
        : null,
      ``,
      `Controle financeiro inteligente em prosperaconta.com.br`
    ].filter((l) => l !== null);

    try {
      await navigator.clipboard.writeText(linhas.join('\n'));
      setCopiado(true);
      if (onToast) onToast('Resumo da retrospectiva copiado!');
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      if (onToast) onToast('Não foi possível copiar automaticamente.', 'error');
    }
  };

  // Exportar PDF A4 completo da Retrospectiva Anual
  const handleExportPdf = () => {
    const printWin = window.open('', '_blank', 'width=1020,height=820');
    if (!printWin) {
      window.print();
      return;
    }

    const emitidoEm = new Date().toLocaleString('pt-BR');

    const mesesRows = dados.meses
      .map((m) => {
        const badges = [];
        if (dados.mesMaisEntradas && dados.mesMaisEntradas.mesNum === m.mesNum) {
          badges.push('<span class="tag green">+Entradas</span>');
        }
        if (dados.mesMaisSaidas && dados.mesMaisSaidas.mesNum === m.mesNum) {
          badges.push('<span class="tag red">+Saídas</span>');
        }
        if (dados.mesMaisEconomico && dados.mesMaisEconomico.mesNum === m.mesNum && m.saldo > 0) {
          badges.push('<span class="tag indigo">Melhor Saldo</span>');
        }
        return `
          <tr>
            <td><strong>${escapeHtml(m.nome)}</strong> ${badges.join(' ')}</td>
            <td class="num">${m.qtdTotal}</td>
            <td class="num pos">R$ ${fmtMoeda(m.entradas)}</td>
            <td class="num neg">R$ ${fmtMoeda(m.saidas)}</td>
            <td class="num ${m.saldo >= 0 ? 'pos' : 'neg'}"><strong>${m.saldo >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(m.saldo))}</strong></td>
            <td class="num">${m.entradas > 0 ? `${m.taxaPoupanca.toFixed(1)}%` : '-'}</td>
          </tr>`;
      })
      .join('');

    const catQtdRows = dados.categoriasPorQtdAll
      .slice(0, 12)
      .map(
        (c, i) => `
          <tr>
            <td>${i + 1}º</td>
            <td><span class="dot" style="background:${escapeHtml(c.cor)}"></span><strong>${escapeHtml(c.nome)}</strong></td>
            <td class="num"><strong>${c.qtd}</strong></td>
            <td class="num">${c.qtdSaidas} saída(s) / ${c.qtdEntradas} entrada(s)</td>
            <td class="num">R$ ${fmtMoeda(c.totalMovimentado)}</td>
          </tr>`
      )
      .join('');

    const catValorRows = dados.categoriasPorValor
      .slice(0, 12)
      .map(
        (c, i) => `
          <tr>
            <td>${i + 1}º</td>
            <td><span class="dot" style="background:${escapeHtml(c.cor)}"></span><strong>${escapeHtml(c.nome)}</strong></td>
            <td class="num">${c.qtd}</td>
            <td class="num">${c.pctTotal.toFixed(1)}%</td>
            <td class="num"><strong>R$ ${fmtMoeda(c.total)}</strong></td>
          </tr>`
      )
      .join('');

    const topSaidasRows = dados.topSaidas
      .map(
        (l) => `
          <tr>
            <td>${formatDataBr(l.data)}</td>
            <td><strong>${escapeHtml(l.descricao)}</strong></td>
            <td>${escapeHtml(l.categoria_nome || 'Sem Categoria')}</td>
            <td>${escapeHtml(l.conta_nome || '-')}</td>
            <td class="num neg"><strong>R$ ${fmtMoeda(l.valor)}</strong></td>
          </tr>`
      )
      .join('');

    const topEntradasRows = dados.topEntradas
      .map(
        (l) => `
          <tr>
            <td>${formatDataBr(l.data)}</td>
            <td><strong>${escapeHtml(l.descricao)}</strong></td>
            <td>${escapeHtml(l.categoria_nome || 'Sem Categoria')}</td>
            <td>${escapeHtml(l.conta_nome || '-')}</td>
            <td class="num pos"><strong>R$ ${fmtMoeda(l.valor)}</strong></td>
          </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Retrospectiva Financeira ${anoSelecionado} — Prospera Conta</title>
  <style>
    @page { size: A4; margin: 13mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .cover {
      background: linear-gradient(135deg, #0b1220 0%, #1e1b4b 60%, #312e81 100%);
      color: #ffffff;
      border-radius: 14px;
      padding: 20px 24px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .cover h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; color: #ffffff; }
    .cover p { margin: 4px 0 0; font-size: 11px; color: #cbd5e1; }
    .cover-right { text-align: right; font-size: 10.5px; color: #cbd5e1; }
    .cover-right strong { color: #ffffff; font-size: 12px; }
    .perfil-pill {
      display: inline-block;
      margin-top: 8px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.25);
      color: #ffffff;
      font-weight: 700;
      font-size: 10px;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 14px;
    }
    .kpi {
      border: 1px solid #e2e8f0;
      border-left: 3px solid #4f46e5;
      border-radius: 10px;
      padding: 10px 12px;
      background: #f8fafc;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .kpi.green { border-left-color: #10b981; }
    .kpi.red { border-left-color: #f43f5e; }
    .kpi.amber { border-left-color: #f59e0b; }
    .kpi .lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; }
    .kpi .val { font-size: 15px; font-weight: 800; margin-top: 3px; font-variant-numeric: tabular-nums; }
    .kpi .sub { font-size: 9.5px; color: #64748b; margin-top: 2px; }
    .records {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin-bottom: 16px;
    }
    .rec {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      background: #ffffff;
    }
    .rec .rlbl { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; letter-spacing: 0.04em; }
    .rec .rval { font-size: 13px; font-weight: 800; color: #0f172a; margin-top: 3px; }
    .rec .rsub { font-size: 10px; color: #475569; margin-top: 2px; }
    .block { margin-bottom: 16px; page-break-inside: avoid; }
    h2 {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #334155;
      margin: 0 0 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #e2e8f0;
    }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th {
      text-align: left;
      background: #f1f5f9;
      color: #475569;
      font-weight: 700;
      padding: 6px 8px;
      border-bottom: 1px solid #cbd5e1;
      font-size: 9.5px;
      text-transform: uppercase;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    td { padding: 5.5px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .pos { color: #059669; }
    .neg { color: #dc2626; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
    .tag {
      display: inline-block;
      font-size: 8.5px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      margin-left: 4px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .tag.green { background: #ecfdf5; color: #059669; }
    .tag.red { background: #fef2f2; color: #dc2626; }
    .tag.indigo { background: #eef2ff; color: #4f46e5; }
    .footer {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="cover">
    <div>
      <h1>Retrospectiva Financeira ${anoSelecionado}</h1>
      <p>Relatório anual consolidado — Prospera Conta (prosperaconta.com.br)</p>
      <span class="perfil-pill">Perfil do Ano: ${escapeHtml(dados.perfil.titulo)}</span>
    </div>
    <div class="cover-right">
      <div><strong>${escapeHtml(user.nome || 'Usuário')}</strong></div>
      <div>${escapeHtml(user.email || '')}</div>
      <div>Emitido em ${escapeHtml(emitidoEm)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi green">
      <div class="lbl">Total de Entradas</div>
      <div class="val pos">R$ ${fmtMoeda(dados.totalEntradas)}</div>
      <div class="sub">${dados.qtdEntradas} entrada(s) • média R$ ${fmtMoeda(dados.mediaMensalEntradas)}/mês</div>
    </div>
    <div class="kpi red">
      <div class="lbl">Total de Saídas</div>
      <div class="val neg">R$ ${fmtMoeda(dados.totalSaidas)}</div>
      <div class="sub">${dados.qtdSaidas} saída(s) • média R$ ${fmtMoeda(dados.mediaMensalSaidas)}/mês</div>
    </div>
    <div class="kpi">
      <div class="lbl">Saldo Líquido do Ano</div>
      <div class="val ${dados.saldoAnual >= 0 ? 'pos' : 'neg'}">${dados.saldoAnual >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(dados.saldoAnual))}</div>
      <div class="sub">Taxa de poupança: ${dados.taxaPoupancaAnual.toFixed(1)}%</div>
    </div>
    <div class="kpi amber">
      <div class="lbl">Atividade no Ano</div>
      <div class="val">${dados.totalRegistros} lanç.</div>
      <div class="sub">${dados.mesesPositivos} meses no azul • ticket R$ ${fmtMoeda(dados.ticketMedioSaida)}</div>
    </div>
  </div>

  <div class="records">
    <div class="rec">
      <div class="rlbl">Mês com Mais Entradas</div>
      <div class="rval">${dados.mesMaisEntradas ? `${escapeHtml(dados.mesMaisEntradas.nome)} — R$ ${fmtMoeda(dados.mesMaisEntradas.entradas)}` : 'Sem entradas'}</div>
      <div class="rsub">${dados.mesMaisEntradas ? `${dados.mesMaisEntradas.qtdEntradas} entrada(s) (${dados.totalEntradas > 0 ? ((dados.mesMaisEntradas.entradas / dados.totalEntradas) * 100).toFixed(1) : '0.0'}% do ano)` : ''}</div>
    </div>
    <div class="rec">
      <div class="rlbl">Mês com Mais Saídas</div>
      <div class="rval">${dados.mesMaisSaidas ? `${escapeHtml(dados.mesMaisSaidas.nome)} — R$ ${fmtMoeda(dados.mesMaisSaidas.saidas)}` : 'Sem saídas'}</div>
      <div class="rsub">${dados.mesMaisSaidas ? `${dados.mesMaisSaidas.qtdSaidas} saída(s) (${dados.totalSaidas > 0 ? ((dados.mesMaisSaidas.saidas / dados.totalSaidas) * 100).toFixed(1) : '0.0'}% do ano)` : ''}</div>
    </div>
    <div class="rec">
      <div class="rlbl">Categoria com Mais Lançamentos</div>
      <div class="rval">${dados.categoriaMaisLancamentos ? `${escapeHtml(dados.categoriaMaisLancamentos.nome)} — ${dados.categoriaMaisLancamentos.qtd} lançamentos` : 'Sem dados'}</div>
      <div class="rsub">${dados.categoriaMaisLancamentos ? `Total movimentado: R$ ${fmtMoeda(dados.categoriaMaisLancamentos.totalMovimentado)}` : ''}</div>
    </div>
    <div class="rec">
      <div class="rlbl">Categoria com Maior Gasto</div>
      <div class="rval">${dados.categoriaMaiorGasto ? `${escapeHtml(dados.categoriaMaiorGasto.nome)} — R$ ${fmtMoeda(dados.categoriaMaiorGasto.total)}` : 'Sem dados'}</div>
      <div class="rsub">${dados.categoriaMaiorGasto ? `${dados.categoriaMaiorGasto.pctTotal.toFixed(1)}% das saídas • ${dados.categoriaMaiorGasto.qtd} lançamentos` : ''}</div>
    </div>
  </div>

  <section class="block">
    <h2>Evolução Mensal (Janeiro a Dezembro de ${anoSelecionado})</h2>
    <table>
      <thead>
        <tr>
          <th>Mês</th>
          <th class="num">Lanç.</th>
          <th class="num">Entradas</th>
          <th class="num">Saídas</th>
          <th class="num">Saldo</th>
          <th class="num">Poupança</th>
        </tr>
      </thead>
      <tbody>${mesesRows}</tbody>
    </table>
  </section>

  ${
    catQtdRows
      ? `<section class="block">
          <h2>Ranking de Categorias por Quantidade de Lançamentos</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Categoria</th>
                <th class="num">Lançamentos</th>
                <th class="num">Distribuição</th>
                <th class="num">Total Movimentado</th>
              </tr>
            </thead>
            <tbody>${catQtdRows}</tbody>
          </table>
        </section>`
      : ''
  }

  ${
    catValorRows
      ? `<section class="block">
          <h2>Ranking de Categorias por Valor Gasto</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Categoria</th>
                <th class="num">Qtd</th>
                <th class="num">% Saídas</th>
                <th class="num">Total Gasto</th>
              </tr>
            </thead>
            <tbody>${catValorRows}</tbody>
          </table>
        </section>`
      : ''
  }

  ${
    topSaidasRows
      ? `<section class="block">
          <h2>Top 5 Maiores Saídas de ${anoSelecionado}</h2>
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Categoria</th>
                <th>Conta</th>
                <th class="num">Valor</th>
              </tr>
            </thead>
            <tbody>${topSaidasRows}</tbody>
          </table>
        </section>`
      : ''
  }

  ${
    topEntradasRows
      ? `<section class="block">
          <h2>Top 5 Maiores Entradas de ${anoSelecionado}</h2>
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Categoria</th>
                <th>Conta</th>
                <th class="num">Valor</th>
              </tr>
            </thead>
            <tbody>${topEntradasRows}</tbody>
          </table>
        </section>`
      : ''
  }

  <div class="footer">
    <span>Prospera Conta • Retrospectiva Financeira Anual ${anoSelecionado}</span>
    <span>Gasto médio diário: R$ ${fmtMoeda(dados.gastoMedioDiario)} • Faturas pagas: R$ ${fmtMoeda(dados.totalPagamentosFatura)}</span>
  </div>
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

  // Renderização dos Slides Interativos (Modo Destaques / Wrapped)
  const renderStorySlide = () => {
    if (dados.totalRegistros === 0) {
      return (
        <div className="retro-story-card theme-cover">
          <div className="retro-story-empty">
            <Sparkles size={38} />
            <h2>Ainda não há lançamentos em {anoSelecionado}</h2>
            <p>
              Selecione outro ano no topo ou comece a registrar suas entradas e saídas para desbloquear sua retrospectiva completa!
            </p>
          </div>
        </div>
      );
    }

    switch (slideIndex) {
      // SLIDE 0: Capa + Perfil do Ano
      case 0:
        return (
          <div className="retro-story-card theme-cover">
            <div className="retro-story-kicker">
              <Sparkles size={14} /> RETROSPECTIVA FINANCEIRA {anoSelecionado}
            </div>
            <h2 className="retro-story-hero-title">
              {primeiroNome}, olha tudo o que você construiu em {anoSelecionado}!
            </h2>
            <p className="retro-story-lead">
              Analisamos cada movimentação do seu ano para transformar seus números em clareza para o próximo ciclo.
            </p>

            <div className="retro-cover-stats">
              <div className="retro-cover-stat">
                <strong>{dados.totalRegistros}</strong>
                <span>Lançamentos no ano</span>
              </div>
              <div className="retro-cover-stat">
                <strong>{dados.qtdMesesAtivos}</strong>
                <span>{dados.qtdMesesAtivos === 1 ? 'Mês ativo' : 'Meses ativos'}</span>
              </div>
              <div className="retro-cover-stat">
                <strong>{dados.qtdDiasAtivos}</strong>
                <span>Dias registrados</span>
              </div>
            </div>

            <div className="retro-perfil-box">
              <div className="retro-perfil-icon">
                <Award size={26} />
              </div>
              <div className="retro-perfil-copy">
                <span className="retro-perfil-label">SEU PERFIL EM {anoSelecionado} • {dados.perfil.badge.toUpperCase()}</span>
                <h3>{dados.perfil.titulo}</h3>
                <p>{dados.perfil.subtitulo}</p>
              </div>
            </div>
          </div>
        );

      // SLIDE 1: Grande Balanço (Entradas, Saídas, Saldo, Taxa de Poupança)
      case 1:
        return (
          <div className="retro-story-card theme-balance">
            <div className="retro-story-kicker">
              <BarChart3 size={14} /> O GRANDE BALANÇO DE {anoSelecionado}
            </div>
            <h2 className="retro-story-title">Quanto entrou e quanto saiu no ano</h2>

            <div className="retro-balance-grid">
              <div className="retro-bal-box entrada">
                <span className="retro-bal-lbl">
                  <TrendingUp size={15} /> Total de Entradas
                </span>
                <strong className="retro-bal-val">{showVal(dados.totalEntradas)}</strong>
                <span className="retro-bal-sub">
                  {dados.qtdEntradas} entrada(s) • média {showVal(dados.mediaMensalEntradas)}/mês
                </span>
                {dados.varEntradasPct !== null && (
                  <span className={`retro-delta ${dados.varEntradasPct >= 0 ? 'up' : 'down'}`}>
                    {dados.varEntradasPct >= 0 ? '+' : ''}{dados.varEntradasPct.toFixed(1)}% vs {anoSelecionado - 1}
                  </span>
                )}
              </div>

              <div className="retro-bal-box saida">
                <span className="retro-bal-lbl">
                  <TrendingDown size={15} /> Total de Saídas
                </span>
                <strong className="retro-bal-val">{showVal(dados.totalSaidas)}</strong>
                <span className="retro-bal-sub">
                  {dados.qtdSaidas} saída(s) • média {showVal(dados.mediaMensalSaidas)}/mês
                </span>
                {dados.varSaidasPct !== null && (
                  <span className={`retro-delta ${dados.varSaidasPct <= 0 ? 'up' : 'down'}`}>
                    {dados.varSaidasPct >= 0 ? '+' : ''}{dados.varSaidasPct.toFixed(1)}% vs {anoSelecionado - 1}
                  </span>
                )}
              </div>
            </div>

            <div className={`retro-net-banner ${dados.saldoAnual >= 0 ? 'pos' : 'neg'}`}>
              <div>
                <span className="retro-net-lbl">SALDO LÍQUIDO DO ANO</span>
                <strong className="retro-net-val">
                  {ocultarValores
                    ? 'R$ •••••'
                    : `${dados.saldoAnual >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(dados.saldoAnual))}`}
                </strong>
              </div>
              <div className="retro-net-right">
                <span className="retro-net-pill">
                  Taxa de poupança: {dados.taxaPoupancaAnual.toFixed(1)}%
                </span>
                <span className="retro-net-meta">
                  {dados.mesesPositivos} {dados.mesesPositivos === 1 ? 'mês' : 'meses'} no azul • {dados.mesesNegativos} no vermelho
                </span>
              </div>
            </div>
          </div>
        );

      // SLIDE 2: Meses Recordistas
      case 2:
        return (
          <div className="retro-story-card theme-records">
            <div className="retro-story-kicker">
              <Trophy size={14} /> SEUS MESES RECORDISTAS
            </div>
            <h2 className="retro-story-title">Os picos e destaques do calendário</h2>

            <div className="retro-records-2col">
              <div className="retro-rec-hero green">
                <div className="retro-rec-top">
                  <span className="retro-rec-badge"><Trophy size={14} /> Mês com MAIS Entradas</span>
                </div>
                <div className="retro-rec-month">
                  {dados.mesMaisEntradas ? dados.mesMaisEntradas.nome : 'Sem entradas'}
                </div>
                {dados.mesMaisEntradas && (
                  <>
                    <div className="retro-rec-amount">{showVal(dados.mesMaisEntradas.entradas)}</div>
                    <p className="retro-rec-desc">
                      Representou{' '}
                      <strong>
                        {dados.totalEntradas > 0
                          ? ((dados.mesMaisEntradas.entradas / dados.totalEntradas) * 100).toFixed(1)
                          : '0.0'}%
                      </strong>{' '}
                      de todas as receitas do ano em {dados.mesMaisEntradas.qtdEntradas} entrada(s).
                    </p>
                  </>
                )}
              </div>

              <div className="retro-rec-hero rose">
                <div className="retro-rec-top">
                  <span className="retro-rec-badge"><Flame size={14} /> Mês com MAIS Saídas</span>
                </div>
                <div className="retro-rec-month">
                  {dados.mesMaisSaidas ? dados.mesMaisSaidas.nome : 'Sem saídas'}
                </div>
                {dados.mesMaisSaidas && (
                  <>
                    <div className="retro-rec-amount">{showVal(dados.mesMaisSaidas.saidas)}</div>
                    <p className="retro-rec-desc">
                      Representou{' '}
                      <strong>
                        {dados.totalSaidas > 0
                          ? ((dados.mesMaisSaidas.saidas / dados.totalSaidas) * 100).toFixed(1)
                          : '0.0'}%
                      </strong>{' '}
                      das despesas do ano em {dados.mesMaisSaidas.qtdSaidas} saída(s).
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="retro-mini-highlights">
              {dados.mesMaisEconomico && (
                <div className="retro-mini-hi">
                  <span className="retro-mini-hi-lbl">💎 Mês com Melhor Saldo</span>
                  <strong>{dados.mesMaisEconomico.nome}</strong>
                  <span>
                    {ocultarValores
                      ? 'R$ •••••'
                      : `${dados.mesMaisEconomico.saldo >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(dados.mesMaisEconomico.saldo))}`}
                  </span>
                </div>
              )}
              {dados.mesMaisApertado && (
                <div className="retro-mini-hi">
                  <span className="retro-mini-hi-lbl">⚡ Mês Mais Apertado</span>
                  <strong>{dados.mesMaisApertado.nome}</strong>
                  <span>
                    {ocultarValores
                      ? 'R$ •••••'
                      : `${dados.mesMaisApertado.saldo >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(dados.mesMaisApertado.saldo))}`}
                  </span>
                </div>
              )}
            </div>
          </div>
        );

      // SLIDE 3: Campeões de Categorias (Mais lançamentos + Maior valor)
      case 3:
        return (
          <div className="retro-story-card theme-categories">
            <div className="retro-story-kicker">
              <PieChart size={14} /> CAMPEÃS DE CATEGORIAS
            </div>
            <h2 className="retro-story-title">Onde seu dinheiro mais passou em {anoSelecionado}</h2>

            <div className="retro-records-2col">
              <div className="retro-rec-hero indigo">
                <div className="retro-rec-top">
                  <span className="retro-rec-badge"><Layers size={14} /> Mais Lançamentos</span>
                </div>
                <div className="retro-rec-month">
                  {dados.categoriaMaisLancamentos ? dados.categoriaMaisLancamentos.nome : 'Sem categoria'}
                </div>
                {dados.categoriaMaisLancamentos && (
                  <>
                    <div className="retro-rec-amount">
                      {dados.categoriaMaisLancamentos.qtd} lançamentos
                    </div>
                    <p className="retro-rec-desc">
                      Movimentou <strong>{showVal(dados.categoriaMaisLancamentos.totalMovimentado)}</strong> no ano
                      (ticket médio de {showVal(dados.categoriaMaisLancamentos.ticketMedio)}).
                    </p>
                  </>
                )}
              </div>

              <div className="retro-rec-hero amber">
                <div className="retro-rec-top">
                  <span className="retro-rec-badge"><Target size={14} /> Maior Valor Gasto</span>
                </div>
                <div className="retro-rec-month">
                  {dados.categoriaMaiorGasto ? dados.categoriaMaiorGasto.nome : 'Sem despesas'}
                </div>
                {dados.categoriaMaiorGasto && (
                  <>
                    <div className="retro-rec-amount">{showVal(dados.categoriaMaiorGasto.total)}</div>
                    <p className="retro-rec-desc">
                      Respondeu por <strong>{dados.categoriaMaiorGasto.pctTotal.toFixed(1)}%</strong> de todas as suas
                      saídas em {dados.categoriaMaiorGasto.qtd} lançamento(s).
                    </p>
                  </>
                )}
              </div>
            </div>

            {dados.categoriasPorQtdAll.length > 1 && (
              <div className="retro-top-pills">
                <span className="retro-top-pills-title">Top 4 categorias com mais lançamentos:</span>
                <div className="retro-top-pills-list">
                  {dados.categoriasPorQtdAll.slice(0, 4).map((c, idx) => (
                    <div key={c.nome} className="retro-top-pill">
                      <span className="retro-pill-rank">{idx + 1}º</span>
                      <span className="retro-pill-dot" style={{ background: c.cor }} />
                      <span className="retro-pill-name">{c.nome}</span>
                      <strong>{c.qtd}x</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );

      // SLIDE 4: Raio-X de Hábitos & Curiosidades
      case 4:
        return (
          <div className="retro-story-card theme-habits">
            <div className="retro-story-kicker">
              <Activity size={14} /> RAIO-X DOS SEUS HÁBITOS
            </div>
            <h2 className="retro-story-title">Curiosidades que só os seus dados revelam</h2>

            <div className="retro-habits-grid">
              <div className="retro-habit-card">
                <span className="retro-habit-lbl">💸 Maior Gasto Único</span>
                {dados.topSaidas[0] ? (
                  <>
                    <strong>{showVal(dados.topSaidas[0].valor)}</strong>
                    <span className="retro-habit-sub" title={dados.topSaidas[0].descricao}>
                      {dados.topSaidas[0].descricao} • {formatDataBr(dados.topSaidas[0].data)}
                    </span>
                  </>
                ) : (
                  <strong>-</strong>
                )}
              </div>

              <div className="retro-habit-card">
                <span className="retro-habit-lbl">💰 Maior Entrada Única</span>
                {dados.topEntradas[0] ? (
                  <>
                    <strong>{showVal(dados.topEntradas[0].valor)}</strong>
                    <span className="retro-habit-sub" title={dados.topEntradas[0].descricao}>
                      {dados.topEntradas[0].descricao} • {formatDataBr(dados.topEntradas[0].data)}
                    </span>
                  </>
                ) : (
                  <strong>-</strong>
                )}
              </div>

              <div className="retro-habit-card">
                <span className="retro-habit-lbl">🏦 Conta / Cartão Mais Usado</span>
                {dados.contaMaisUsada ? (
                  <>
                    <strong>{dados.contaMaisUsada.nome}</strong>
                    <span className="retro-habit-sub">
                      {dados.contaMaisUsada.qtd} movimentações no ano
                    </span>
                  </>
                ) : (
                  <strong>-</strong>
                )}
              </div>

              <div className="retro-habit-card">
                <span className="retro-habit-lbl">📆 Gasto Médio por Dia</span>
                <strong>{showVal(dados.gastoMedioDiario)}</strong>
                <span className="retro-habit-sub">
                  Ticket médio por compra: {showVal(dados.ticketMedioSaida)}
                </span>
              </div>
            </div>

            {/* Mini gráfico de gastos por dia da semana */}
            <div className="retro-dow-box">
              <div className="retro-dow-head">
                <span>Dia da semana que mais gasta</span>
                {dados.diaSemanaMaisGasta && dados.diaSemanaMaisGasta.totalSaidas > 0 && (
                  <strong>🔥 {dados.diaSemanaMaisGasta.nome}</strong>
                )}
              </div>
              <div className="retro-dow-bars">
                {dados.diasSemana.map((d) => {
                  const pct = Math.max(8, (d.totalSaidas / dados.maxGastoDiaSemana) * 100);
                  const isTop =
                    dados.diaSemanaMaisGasta &&
                    d.dia === dados.diaSemanaMaisGasta.dia &&
                    d.totalSaidas > 0;
                  return (
                    <div key={d.dia} className={`retro-dow-col ${isTop ? 'top' : ''}`}>
                      <div className="retro-dow-track">
                        <div
                          className="retro-dow-fill"
                          style={{ height: `${d.totalSaidas > 0 ? pct : 4}%` }}
                          title={`${d.nome}: ${showVal(d.totalSaidas)} (${d.qtdSaidas} saídas)`}
                        />
                      </div>
                      <span>{d.curto}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );

      // SLIDE 5: Encerramento & Compartilhamento
      case 5:
      default:
        return (
          <div className="retro-story-card theme-finale">
            <div className="retro-story-kicker">
              <Star size={14} /> PRONTO PARA {anoSelecionado + 1}!
            </div>
            <h2 className="retro-story-title">Seu cartão resumo de {anoSelecionado}</h2>

            <div className="retro-summary-ticket">
              <div className="retro-ticket-row">
                <span>Perfil do Ano</span>
                <strong>{dados.perfil.titulo}</strong>
              </div>
              <div className="retro-ticket-row">
                <span>Entradas no Ano</span>
                <strong className="green">{showVal(dados.totalEntradas)}</strong>
              </div>
              <div className="retro-ticket-row">
                <span>Saídas no Ano</span>
                <strong className="rose">{showVal(dados.totalSaidas)}</strong>
              </div>
              <div className="retro-ticket-row">
                <span>Mês +Entradas</span>
                <strong>{dados.mesMaisEntradas ? dados.mesMaisEntradas.nome : '-'}</strong>
              </div>
              <div className="retro-ticket-row">
                <span>Mês +Saídas</span>
                <strong>{dados.mesMaisSaidas ? dados.mesMaisSaidas.nome : '-'}</strong>
              </div>
              <div className="retro-ticket-row">
                <span>Categoria +Lançamentos</span>
                <strong>
                  {dados.categoriaMaisLancamentos
                    ? `${dados.categoriaMaisLancamentos.nome} (${dados.categoriaMaisLancamentos.qtd}x)`
                    : '-'}
                </strong>
              </div>
              {dados.totalPagamentosFatura > 0 && (
                <div className="retro-ticket-row">
                  <span>Faturas de Cartão Pagas</span>
                  <strong>{showVal(dados.totalPagamentosFatura)} ({dados.qtdPagamentosFatura}x)</strong>
                </div>
              )}
            </div>

            <div className="retro-finale-actions">
              <button type="button" className="retro-btn-light" onClick={handleCopiarResumo}>
                {copiado ? <Check size={16} /> : <Copy size={16} />}
                <span>{copiado ? 'Resumo Copiado!' : 'Copiar p/ WhatsApp'}</span>
              </button>
              <button type="button" className="retro-btn-light" onClick={handleExportPdf}>
                <Printer size={16} />
                <span>Baixar PDF A4</span>
              </button>
              <button
                type="button"
                className="retro-btn-accent"
                onClick={() => setModoView('completo')}
              >
                <BarChart3 size={16} />
                <span>Ver Relatório Completo</span>
              </button>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="retro-modal-overlay" onClick={onClose}>
      <div className="retro-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Header fixo */}
        <div className="retro-modal-header">
          <div className="retro-header-left">
            <div className="retro-header-badge">
              <Sparkles size={20} strokeWidth={2.2} />
            </div>
            <div>
              <h3>Retrospectiva Anual {anoSelecionado}</h3>
              <p>Análise completa dos seus recordes, categorias e evolução no ano</p>
            </div>
          </div>

          <div className="retro-header-controls">
            {/* Seletor de Ano */}
            <div className="retro-year-select-wrap">
              <Calendar size={14} />
              <select
                value={anoSelecionado}
                onChange={(e) => {
                  setAnoSelecionado(Number(e.target.value));
                  setSlideIndex(0);
                }}
                aria-label="Selecionar ano da retrospectiva"
              >
                {anosDisponiveis.map((ano) => (
                  <option key={ano} value={ano}>
                    {ano}
                  </option>
                ))}
              </select>
            </div>

            {/* Ocultar/Mostrar valores (ótimo p/ printar e compartilhar!) */}
            <button
              type="button"
              className={`retro-icon-btn ${ocultarValores ? 'active' : ''}`}
              onClick={() => setOcultarValores((v) => !v)}
              title={ocultarValores ? 'Mostrar valores' : 'Ocultar valores (modo privacidade)'}
              aria-label={ocultarValores ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {ocultarValores ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>

            <button
              type="button"
              className="retro-btn-pdf"
              onClick={handleExportPdf}
              title="Gerar PDF A4 da Retrospectiva"
            >
              <Printer size={15} />
              <span>PDF</span>
            </button>

            <button
              type="button"
              className="retro-icon-btn"
              onClick={onClose}
              aria-label="Fechar retrospectiva"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Barra de Abas: Destaques Interativos vs Relatório Completo */}
        <div className="retro-mode-bar">
          <div className="retro-mode-tabs">
            <button
              type="button"
              className={`retro-mode-tab ${modoView === 'stories' ? 'active' : ''}`}
              onClick={() => setModoView('stories')}
            >
              <Sparkles size={14} />
              <span>Destaques (Wrapped)</span>
            </button>
            <button
              type="button"
              className={`retro-mode-tab ${modoView === 'completo' ? 'active' : ''}`}
              onClick={() => setModoView('completo')}
            >
              <BarChart3 size={14} />
              <span>Relatório Completo</span>
            </button>
          </div>

          <button
            type="button"
            className="retro-copy-inline"
            onClick={handleCopiarResumo}
          >
            {copiado ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiado ? 'Copiado!' : 'Copiar resumo'}</span>
          </button>
        </div>

        {/* Corpo */}
        <div className="retro-modal-body">
          {modoView === 'stories' ? (
            <div className="retro-stories-wrap">
              {/* Barra de progresso estilo Stories */}
              <div className="retro-progress-track">
                {Array.from({ length: TOTAL_SLIDES }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`retro-progress-seg ${idx <= slideIndex ? 'filled' : ''} ${idx === slideIndex ? 'current' : ''}`}
                    onClick={() => setSlideIndex(idx)}
                    aria-label={`Ir para destaque ${idx + 1}`}
                  />
                ))}
              </div>

              {renderStorySlide()}

              {/* Controles de navegação */}
              <div className="retro-stories-nav">
                <button
                  type="button"
                  className="retro-nav-btn"
                  onClick={prevSlide}
                  disabled={slideIndex === 0}
                >
                  <ChevronLeft size={17} />
                  <span>Anterior</span>
                </button>

                <span className="retro-slide-counter">
                  {slideIndex + 1} / {TOTAL_SLIDES}
                </span>

                {slideIndex < TOTAL_SLIDES - 1 ? (
                  <button
                    type="button"
                    className="retro-nav-btn primary"
                    onClick={nextSlide}
                  >
                    <span>Próximo</span>
                    <ChevronRight size={17} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="retro-nav-btn primary"
                    onClick={() => setModoView('completo')}
                  >
                    <span>Ver Tudo</span>
                    <BarChart3 size={15} />
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* ================= MODO RELATÓRIO COMPLETO ================= */
            <div className="retro-full-report">
              {dados.totalRegistros === 0 ? (
                <div className="retro-empty-full">
                  <Sparkles size={32} />
                  <h4>Nenhum lançamento encontrado em {anoSelecionado}</h4>
                  <p>Selecione outro ano acima para visualizar sua retrospectiva completa.</p>
                </div>
              ) : (
                <>
                  {/* Banner de Perfil */}
                  <div className="retro-full-hero">
                    <div>
                      <span className="retro-full-badge">
                        <Award size={14} /> {dados.perfil.badge} • {anoSelecionado}
                      </span>
                      <h2>{dados.perfil.titulo}</h2>
                      <p>{dados.perfil.subtitulo}</p>
                    </div>
                    <div className="retro-full-hero-pills">
                      <div>
                        <span>Lançamentos</span>
                        <strong>{dados.totalRegistros}</strong>
                      </div>
                      <div>
                        <span>Meses no Azul</span>
                        <strong>{dados.mesesPositivos}/{dados.qtdMesesAtivos}</strong>
                      </div>
                      <div>
                        <span>Taxa de Poupança</span>
                        <strong>{dados.taxaPoupancaAnual.toFixed(1)}%</strong>
                      </div>
                    </div>
                  </div>

                  {/* 4 KPIs principais */}
                  <div className="retro-kpi-grid">
                    <div className="retro-kpi green">
                      <span className="retro-kpi-lbl"><TrendingUp size={14} /> Total de Entradas</span>
                      <strong className="retro-kpi-val pos">{showVal(dados.totalEntradas)}</strong>
                      <span className="retro-kpi-sub">
                        {dados.qtdEntradas} entrada(s) • média {showVal(dados.mediaMensalEntradas)}/mês
                      </span>
                    </div>

                    <div className="retro-kpi red">
                      <span className="retro-kpi-lbl"><TrendingDown size={14} /> Total de Saídas</span>
                      <strong className="retro-kpi-val neg">{showVal(dados.totalSaidas)}</strong>
                      <span className="retro-kpi-sub">
                        {dados.qtdSaidas} saída(s) • média {showVal(dados.mediaMensalSaidas)}/mês
                      </span>
                    </div>

                    <div className="retro-kpi indigo">
                      <span className="retro-kpi-lbl"><Wallet size={14} /> Saldo do Ano</span>
                      <strong className={`retro-kpi-val ${dados.saldoAnual >= 0 ? 'pos' : 'neg'}`}>
                        {ocultarValores
                          ? 'R$ •••••'
                          : `${dados.saldoAnual >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(dados.saldoAnual))}`}
                      </strong>
                      <span className="retro-kpi-sub">
                        {dados.totalEstornos > 0
                          ? `Estornos abatidos: ${showVal(dados.totalEstornos)}`
                          : `Poupança anual: ${dados.taxaPoupancaAnual.toFixed(1)}%`}
                      </span>
                    </div>

                    <div className="retro-kpi amber">
                      <span className="retro-kpi-lbl"><Clock size={14} /> Ritmo de Gastos</span>
                      <strong className="retro-kpi-val">{showVal(dados.gastoMedioDiario)}/dia</strong>
                      <span className="retro-kpi-sub">
                        Ticket médio: {showVal(dados.ticketMedioSaida)}
                      </span>
                    </div>
                  </div>

                  {/* 6 Recordes do Ano */}
                  <section className="retro-section">
                    <div className="retro-section-head">
                      <h4><Trophy size={16} /> Recordes de {anoSelecionado}</h4>
                    </div>
                    <div className="retro-records-grid">
                      <div className="retro-rec-card green">
                        <span className="retro-rec-card-lbl">Mês com Mais Entradas</span>
                        <strong>{dados.mesMaisEntradas ? dados.mesMaisEntradas.nome : 'Sem entradas'}</strong>
                        <span className="retro-rec-card-val pos">
                          {dados.mesMaisEntradas ? showVal(dados.mesMaisEntradas.entradas) : '-'}
                        </span>
                        {dados.mesMaisEntradas && (
                          <span className="retro-rec-card-sub">
                            {dados.mesMaisEntradas.qtdEntradas} entrada(s) •{' '}
                            {dados.totalEntradas > 0
                              ? ((dados.mesMaisEntradas.entradas / dados.totalEntradas) * 100).toFixed(1)
                              : '0.0'}% do ano
                          </span>
                        )}
                      </div>

                      <div className="retro-rec-card rose">
                        <span className="retro-rec-card-lbl">Mês com Mais Saídas</span>
                        <strong>{dados.mesMaisSaidas ? dados.mesMaisSaidas.nome : 'Sem saídas'}</strong>
                        <span className="retro-rec-card-val neg">
                          {dados.mesMaisSaidas ? showVal(dados.mesMaisSaidas.saidas) : '-'}
                        </span>
                        {dados.mesMaisSaidas && (
                          <span className="retro-rec-card-sub">
                            {dados.mesMaisSaidas.qtdSaidas} saída(s) •{' '}
                            {dados.totalSaidas > 0
                              ? ((dados.mesMaisSaidas.saidas / dados.totalSaidas) * 100).toFixed(1)
                              : '0.0'}% do ano
                          </span>
                        )}
                      </div>

                      <div className="retro-rec-card indigo">
                        <span className="retro-rec-card-lbl">Categoria com Mais Lançamentos</span>
                        <strong>
                          {dados.categoriaMaisLancamentos ? dados.categoriaMaisLancamentos.nome : 'Sem categoria'}
                        </strong>
                        <span className="retro-rec-card-val">
                          {dados.categoriaMaisLancamentos ? `${dados.categoriaMaisLancamentos.qtd} lançamentos` : '-'}
                        </span>
                        {dados.categoriaMaisLancamentos && (
                          <span className="retro-rec-card-sub">
                            Total: {showVal(dados.categoriaMaisLancamentos.totalMovimentado)}
                          </span>
                        )}
                      </div>

                      <div className="retro-rec-card amber">
                        <span className="retro-rec-card-lbl">Categoria com Maior Gasto</span>
                        <strong>{dados.categoriaMaiorGasto ? dados.categoriaMaiorGasto.nome : 'Sem despesas'}</strong>
                        <span className="retro-rec-card-val neg">
                          {dados.categoriaMaiorGasto ? showVal(dados.categoriaMaiorGasto.total) : '-'}
                        </span>
                        {dados.categoriaMaiorGasto && (
                          <span className="retro-rec-card-sub">
                            {dados.categoriaMaiorGasto.pctTotal.toFixed(1)}% das saídas • {dados.categoriaMaiorGasto.qtd}x
                          </span>
                        )}
                      </div>

                      <div className="retro-rec-card emerald">
                        <span className="retro-rec-card-lbl">Melhor Mês (Maior Saldo)</span>
                        <strong>{dados.mesMaisEconomico ? dados.mesMaisEconomico.nome : '-'}</strong>
                        <span className={`retro-rec-card-val ${dados.mesMaisEconomico && dados.mesMaisEconomico.saldo >= 0 ? 'pos' : 'neg'}`}>
                          {dados.mesMaisEconomico
                            ? ocultarValores
                              ? 'R$ •••••'
                              : `${dados.mesMaisEconomico.saldo >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(dados.mesMaisEconomico.saldo))}`
                            : '-'}
                        </span>
                        {dados.mesMaisEconomico && (
                          <span className="retro-rec-card-sub">
                            Poupança de {dados.mesMaisEconomico.taxaPoupanca.toFixed(1)}%
                          </span>
                        )}
                      </div>

                      <div className="retro-rec-card slate">
                        <span className="retro-rec-card-lbl">Conta / Cartão Mais Usado</span>
                        <strong>{dados.contaMaisUsada ? dados.contaMaisUsada.nome : '-'}</strong>
                        <span className="retro-rec-card-val">
                          {dados.contaMaisUsada ? `${dados.contaMaisUsada.qtd} registros` : '-'}
                        </span>
                        {dados.contaMaisUsada && (
                          <span className="retro-rec-card-sub">
                            {dados.contaMaisUsada.tipo} • Saídas: {showVal(dados.contaMaisUsada.saidas)}
                          </span>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Gráfico Evolução Mensal (Jan-Dez) */}
                  <section className="retro-section">
                    <div className="retro-section-head">
                      <h4><BarChart3 size={16} /> Evolução Mês a Mês ({anoSelecionado})</h4>
                    </div>
                    <div className="retro-chart-box">
                      <Bar data={chartAnualData} options={chartAnualOptions} />
                    </div>

                    <div className="retro-table-wrap">
                      <table className="retro-table">
                        <thead>
                          <tr>
                            <th>Mês</th>
                            <th className="num">Lanç.</th>
                            <th className="num">Entradas</th>
                            <th className="num">Saídas</th>
                            <th className="num">Saldo</th>
                            <th className="num">Poupança</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dados.meses.map((m) => {
                            const isMaxEnt = dados.mesMaisEntradas?.mesNum === m.mesNum;
                            const isMaxSai = dados.mesMaisSaidas?.mesNum === m.mesNum;
                            const isBest = dados.mesMaisEconomico?.mesNum === m.mesNum && m.saldo > 0;
                            return (
                              <tr key={m.mesNum} className={m.qtdTotal === 0 ? 'empty-row' : ''}>
                                <td>
                                  <div className="retro-month-cell">
                                    <strong>{m.nome}</strong>
                                    {isMaxEnt && <span className="retro-tag green">+Entradas</span>}
                                    {isMaxSai && <span className="retro-tag red">+Saídas</span>}
                                    {isBest && <span className="retro-tag indigo">Melhor Saldo</span>}
                                  </div>
                                </td>
                                <td className="num">{m.qtdTotal}</td>
                                <td className="num pos">{showVal(m.entradas)}</td>
                                <td className="num neg">{showVal(m.saidas)}</td>
                                <td className={`num ${m.saldo >= 0 ? 'pos' : 'neg'}`}>
                                  <strong>
                                    {ocultarValores
                                      ? 'R$ •••••'
                                      : `${m.saldo >= 0 ? '+' : '-'}R$ ${fmtMoeda(Math.abs(m.saldo))}`}
                                  </strong>
                                </td>
                                <td className="num">
                                  {m.entradas > 0 ? `${m.taxaPoupanca.toFixed(1)}%` : '-'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Ranking de Categorias (Toggle Quantidade vs Valor) */}
                  <section className="retro-section">
                    <div className="retro-section-head space">
                      <h4><PieChart size={16} /> Categorias do Ano</h4>
                      <div className="retro-seg-toggle">
                        <button
                          type="button"
                          className={rankingModo === 'qtd' ? 'active' : ''}
                          onClick={() => setRankingModo('qtd')}
                        >
                          Mais Lançamentos
                        </button>
                        <button
                          type="button"
                          className={rankingModo === 'valor' ? 'active' : ''}
                          onClick={() => setRankingModo('valor')}
                        >
                          Maior Valor Gasto
                        </button>
                      </div>
                    </div>

                    {rankingModo === 'qtd' ? (
                      <div className="retro-bars-list">
                        {dados.categoriasPorQtdAll.slice(0, 10).map((c, idx) => {
                          const maxQtd = dados.categoriasPorQtdAll[0]?.qtd || 1;
                          const pct = (c.qtd / maxQtd) * 100;
                          return (
                            <div key={c.nome} className="retro-bar-row">
                              <div className="retro-bar-head">
                                <div className="retro-bar-name">
                                  <span className="retro-rank-num">{idx + 1}º</span>
                                  <span className="retro-cat-dot" style={{ background: c.cor }} />
                                  <strong>{c.nome}</strong>
                                  <span className="retro-bar-meta">
                                    ({c.qtdSaidas} saída{c.qtdSaidas === 1 ? '' : 's'}
                                    {c.qtdEntradas > 0 ? ` • ${c.qtdEntradas} entrada${c.qtdEntradas === 1 ? '' : 's'}` : ''})
                                  </span>
                                </div>
                                <div className="retro-bar-right">
                                  <strong>{c.qtd} lanç.</strong>
                                  <span>{showVal(c.totalMovimentado)}</span>
                                </div>
                              </div>
                              <div className="retro-bar-track">
                                <div
                                  className="retro-bar-fill"
                                  style={{ width: `${Math.max(4, pct)}%`, background: c.cor }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="retro-bars-list">
                        {dados.categoriasPorValor.slice(0, 10).map((c, idx) => (
                          <div key={c.nome} className="retro-bar-row">
                            <div className="retro-bar-head">
                              <div className="retro-bar-name">
                                <span className="retro-rank-num">{idx + 1}º</span>
                                <span className="retro-cat-dot" style={{ background: c.cor }} />
                                <strong>{c.nome}</strong>
                                <span className="retro-bar-meta">
                                  ({c.qtd}x • ticket {showVal(c.ticketMedio)})
                                </span>
                              </div>
                              <div className="retro-bar-right">
                                <strong>{showVal(c.total)}</strong>
                                <span>{c.pctTotal.toFixed(1)}%</span>
                              </div>
                            </div>
                            <div className="retro-bar-track">
                              <div
                                className="retro-bar-fill"
                                style={{ width: `${Math.max(4, c.pctTotal)}%`, background: c.cor }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Top Subcategorias */}
                    {dados.subcategoriasPorQtd.length > 0 && (
                      <div className="retro-subcats-strip">
                        <span className="retro-subcats-title">Subcategorias em destaque:</span>
                        <div className="retro-subcats-chips">
                          {(rankingModo === 'qtd' ? dados.subcategoriasPorQtd : dados.subcategoriasPorValor)
                            .slice(0, 6)
                            .map((s) => (
                              <span key={`${s.categoria}-${s.nome}`} className="retro-subcat-chip">
                                <span className="retro-cat-dot" style={{ background: s.cor }} />
                                <strong>{s.nome}</strong>
                                <em>
                                  {rankingModo === 'qtd' ? `${s.qtd}x` : showVal(s.total)}
                                </em>
                              </span>
                            ))}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Top 5 Maiores Entradas e Top 5 Maiores Saídas */}
                  <div className="retro-two-col">
                    <section className="retro-section">
                      <div className="retro-section-head">
                        <h4><ArrowUpRight size={16} className="pos" /> Maiores Entradas</h4>
                      </div>
                      {dados.topEntradas.length > 0 ? (
                        <div className="retro-top-list">
                          {dados.topEntradas.map((l, idx) => (
                            <div key={l.id || idx} className="retro-top-item">
                              <span className="retro-top-idx green">{idx + 1}</span>
                              <div className="retro-top-info">
                                <strong>{l.descricao}</strong>
                                <span>{formatDataBr(l.data)} • {l.conta_nome || '-'}</span>
                              </div>
                              <strong className="retro-top-val pos">{showVal(l.valor)}</strong>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="retro-muted-msg">Nenhuma entrada registrada em {anoSelecionado}.</p>
                      )}
                    </section>

                    <section className="retro-section">
                      <div className="retro-section-head">
                        <h4><ArrowDownRight size={16} className="neg" /> Maiores Saídas</h4>
                      </div>
                      {dados.topSaidas.length > 0 ? (
                        <div className="retro-top-list">
                          {dados.topSaidas.map((l, idx) => (
                            <div key={l.id || idx} className="retro-top-item">
                              <span className="retro-top-idx red">{idx + 1}</span>
                              <div className="retro-top-info">
                                <strong>{l.descricao}</strong>
                                <span>
                                  {formatDataBr(l.data)} • {l.categoria_nome || 'Sem Categoria'}
                                </span>
                              </div>
                              <strong className="retro-top-val neg">{showVal(l.valor)}</strong>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="retro-muted-msg">Nenhuma saída registrada em {anoSelecionado}.</p>
                      )}
                    </section>
                  </div>

                  {/* Contas & Cartões + Dia da Semana */}
                  <div className="retro-two-col">
                    <section className="retro-section">
                      <div className="retro-section-head">
                        <h4><CreditCard size={16} /> Movimentação por Conta</h4>
                      </div>
                      <div className="retro-contas-list">
                        {dados.contasRanking.slice(0, 8).map((c) => (
                          <div key={`${c.id}-${c.nome}`} className="retro-conta-row">
                            <div>
                              <strong>{c.nome}</strong>
                              <span>{c.tipo} • {c.qtd} lanç.</span>
                            </div>
                            <div className="retro-conta-vals">
                              {c.entradas > 0 && <span className="pos">+{showVal(c.entradas)}</span>}
                              {c.saidas > 0 && <span className="neg">-{showVal(c.saidas)}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    <section className="retro-section">
                      <div className="retro-section-head">
                        <h4><Activity size={16} /> Gastos por Dia da Semana</h4>
                      </div>
                      <div className="retro-dow-full">
                        {dados.diasSemana.map((d) => {
                          const pct = (d.totalSaidas / dados.maxGastoDiaSemana) * 100;
                          const isTop =
                            dados.diaSemanaMaisGasta &&
                            d.dia === dados.diaSemanaMaisGasta.dia &&
                            d.totalSaidas > 0;
                          return (
                            <div key={d.dia} className={`retro-dow-full-row ${isTop ? 'top' : ''}`}>
                              <span className="retro-dow-lbl">{d.nome}</span>
                              <div className="retro-dow-full-track">
                                <div
                                  className="retro-dow-full-fill"
                                  style={{ width: `${d.totalSaidas > 0 ? Math.max(4, pct) : 0}%` }}
                                />
                              </div>
                              <span className="retro-dow-val">{showVal(d.totalSaidas)}</span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="retro-extra-facts">
                        <span>💳 Faturas pagas: <strong>{showVal(dados.totalPagamentosFatura)}</strong> ({dados.qtdPagamentosFatura}x)</span>
                        <span>🔁 Recorrentes: <strong>{dados.qtdRecorrentes}</strong></span>
                        {dados.invTotalAtual > 0 && (
                          <span>📈 Carteira B3/RF atual: <strong>{showVal(dados.invTotalAtual)}</strong></span>
                        )}
                      </div>
                    </section>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default RetrospectivaAnualModal;
