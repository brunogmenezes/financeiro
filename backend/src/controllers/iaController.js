const pool = require('../config/database');
const geminiService = require('../services/geminiService');
const { normalizarTickerB3, isTipoNegociadoB3, buscarCotacaoB3 } = require('../services/b3QuoteService');

const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

// Rate limit simples em memória por usuário para proteger a cota da chave Gemini
const rateLimitMap = new Map();
const MAX_REQ_POR_HORA = Math.max(5, parseInt(process.env.IA_MAX_PER_HOUR || '30', 10) || 30);
const JANELA_MS = 60 * 60 * 1000;

function verificarRateLimit(userId) {
  const agora = Date.now();
  const registros = (rateLimitMap.get(userId) || []).filter(ts => agora - ts < JANELA_MS);
  if (registros.length >= MAX_REQ_POR_HORA) {
    const maisAntigo = registros[0];
    const retryAfterSec = Math.max(10, Math.ceil((JANELA_MS - (agora - maisAntigo)) / 1000));
    return { permitido: false, retryAfterSec };
  }
  registros.push(agora);
  rateLimitMap.set(userId, registros);
  return { permitido: true };
}

function fmtMoeda(val) {
  return Number(val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function getMesKey(dateVal) {
  if (!dateVal) return '';
  if (typeof dateVal === 'string' && /^\d{4}-\d{2}/.test(dateVal)) {
    return dateVal.slice(0, 7);
  }
  const d = new Date(dateVal);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatDataBr(dateVal) {
  if (!dateVal) return '-';
  const str = dateVal instanceof Date ? dateVal.toISOString() : String(dateVal);
  const parts = str.split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return str;
}

function formatMesLabel(mesKey) {
  if (!mesKey || mesKey === 'TODOS') return 'Últimos 3 meses';
  const [ano, mes] = mesKey.split('-');
  const idx = parseInt(mes, 10) - 1;
  if (idx >= 0 && idx < 12) return `${MESES_ABREV[idx]}/${ano}`;
  return mesKey;
}

function gerarUltimosNMeses(n = 3) {
  const hoje = new Date();
  const meses = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return meses;
}

function formatTipoLabel(tipo) {
  switch (tipo) {
    case 'entrada': return 'Entrada';
    case 'saida': return 'Saída';
    case 'transferencia': return 'Transferência';
    case 'pagamento_fatura': return 'Pagamento Fatura';
    case 'estorno': return 'Estorno';
    case 'neutro': return 'Neutro';
    default: return tipo || '-';
  }
}

/**
 * Monta o contexto financeiro real e isolado do usuário logado:
 * - Últimos 3 meses + mês filtrado atual
 * - Saldos atuais das contas (por tipo)
 * - Faturas de cartão de crédito (gasto, pago via pagamento_fatura e saldo restante)
 * - Gastos por categoria (com metas) e pendências/atrasos
 * - Carteira de investimentos (B3 / Renda Fixa / Tesouro)
 */
async function montarContextoFinanceiro(userId, mesParam, { incluirIds = true } = {}) {
  const mesAtual = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const mesFiltradoValido = typeof mesParam === 'string' && /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : null;
  const mesReferencia = mesFiltradoValido || mesAtual;

  const ultimos3 = gerarUltimosNMeses(3);
  const mesesAlvoSet = new Set(ultimos3);
  mesesAlvoSet.add(mesReferencia);
  const mesesOrdenados = Array.from(mesesAlvoSet).sort();

  const [contasRes, lancamentosRes, investimentosRes, metasCatRes, categoriasRes, subcategoriasRes] = await Promise.all([
    pool.query(
      'SELECT id, nome, tipo, saldo_inicial, limite_total, dia_vencimento FROM contas WHERE usuario_id = $1 ORDER BY tipo, nome',
      [userId]
    ),
    pool.query(
      `SELECT l.id, l.descricao, l.valor, l.tipo, l.data, l.pago, l.conta_id, l.conta_destino_id,
              c.nome AS conta_nome, c.tipo AS conta_tipo,
              cat.nome AS categoria_nome, subcat.nome AS subcategoria_nome
       FROM lancamentos l
       LEFT JOIN contas c ON l.conta_id = c.id
       LEFT JOIN categorias cat ON l.categoria_id = cat.id
       LEFT JOIN subcategorias subcat ON l.subcategoria_id = subcat.id
       WHERE l.usuario_id = $1
         AND TO_CHAR(l.data, 'YYYY-MM') = ANY($2::text[])
       ORDER BY l.data DESC, l.id DESC`,
      [userId, mesesOrdenados]
    ),
    pool.query(
      `SELECT ia.tipo_ativo, ia.ticker, ia.nome, ia.quantidade, ia.preco_medio, ia.preco_atual,
              ia.taxa_rentabilidade, ia.data_vencimento, c.nome AS conta_nome
       FROM investimentos_ativos ia
       INNER JOIN contas c ON c.id = ia.conta_id
       WHERE ia.usuario_id = $1
       ORDER BY c.nome, ia.tipo_ativo, COALESCE(ia.ticker, ia.nome)`,
      [userId]
    ).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT cat.nome AS categoria_nome, lim.valor_limite
       FROM limites_usuarios lim
       INNER JOIN categorias cat ON cat.id = lim.categoria_id
       WHERE lim.usuario_id = $1 AND lim.categoria_id IS NOT NULL AND lim.valor_limite > 0`,
      [userId]
    ).catch(() => ({ rows: [] })),
    pool.query(
      'SELECT id, nome, tipo FROM categorias ORDER BY tipo, nome'
    ).catch(() => ({ rows: [] })),
    pool.query(
      'SELECT id, nome, categoria_id FROM subcategorias ORDER BY categoria_id, nome'
    ).catch(() => ({ rows: [] }))
  ]);

  const contas = contasRes.rows || [];
  const lancamentos = lancamentosRes.rows || [];
  const investimentos = investimentosRes.rows || [];
  const categorias = categoriasRes.rows || [];
  const subcategorias = subcategoriasRes.rows || [];
  const metasPorCategoria = new Map();
  (metasCatRes.rows || []).forEach(m => {
    metasPorCategoria.set(m.categoria_nome, parseFloat(m.valor_limite) || 0);
  });

  const contasById = new Map(contas.map(c => [Number(c.id), c]));
  const hojeStr = new Date().toISOString().slice(0, 10);

  const lines = [];
  lines.push(`DATA DE HOJE: ${formatDataBr(hojeStr)}`);
  lines.push(`MÊS EM FOCO NO DASHBOARD: ${formatMesLabel(mesReferencia)} (${mesReferencia})`);
  lines.push(`MESES NO RECORTE: ${mesesOrdenados.map(formatMesLabel).join(', ')}`);
  lines.push('');

  // 1. Saldos atuais das contas (inclui IDs apenas quando necessário para ações no chat)
  lines.push(incluirIds ? '=== CADASTROS DISPONÍVEIS: CONTAS (COM IDs) ===' : '=== CONTAS E SALDOS ATUAIS ===');
  let saldoDisponivel = 0;
  let saldoCartoes = 0;
  if (contas.length === 0) {
    lines.push('Nenhuma conta cadastrada.');
  } else {
    contas.forEach(c => {
      const saldo = parseFloat(c.saldo_inicial) || 0;
      const isCard = c.tipo === 'Cartão de Crédito';
      const idPrefix = incluirIds ? `ContaID=${c.id} | ` : '';
      if (isCard) {
        saldoCartoes += saldo;
        const lim = parseFloat(c.limite_total) || 0;
        const venc = c.dia_vencimento ? ` | Vence dia ${c.dia_vencimento}` : '';
        lines.push(`- ${idPrefix}[${c.tipo}] ${c.nome}: Saldo/Fatura acumulada R$ ${fmtMoeda(saldo)}${lim > 0 ? ` | Limite R$ ${fmtMoeda(lim)}` : ''}${venc}`);
      } else {
        saldoDisponivel += saldo;
        lines.push(`- ${idPrefix}[${c.tipo || 'Conta Corrente'}] ${c.nome}: R$ ${fmtMoeda(saldo)}`);
      }
    });
    lines.push(`Total disponível (sem cartões): R$ ${fmtMoeda(saldoDisponivel)}`);
    if (contas.some(c => c.tipo === 'Cartão de Crédito')) {
      lines.push(`Saldo total nos cartões (negativo = fatura/dívida): R$ ${fmtMoeda(saldoCartoes)}`);
    }
  }
  lines.push('');

  if (incluirIds && categorias.length > 0) {
    lines.push('=== CADASTROS DISPONÍVEIS: CATEGORIAS E SUBCATEGORIAS (COM IDs) ===');
    const subsPorCat = new Map();
    subcategorias.forEach(s => {
      const list = subsPorCat.get(Number(s.categoria_id)) || [];
      list.push(`SubID=${s.id} "${s.nome}"`);
      subsPorCat.set(Number(s.categoria_id), list);
    });
    categorias.forEach(cat => {
      const subs = subsPorCat.get(Number(cat.id)) || [];
      lines.push(`- CatID=${cat.id} | "${cat.nome}" (${cat.tipo})${subs.length ? ` | Subcategorias: ${subs.join(', ')}` : ''}`);
    });
    lines.push('');
  }

  // 2. Resumo mensal (últimos 3 meses + mês filtrado)
  lines.push('=== RESUMO MÊS A MÊS ===');
  const isEntrada = (l) => l.tipo === 'entrada' || l.tipo === 'estorno';
  const isSaida = (l) => l.tipo === 'saida';
  const isPagFatura = (l) => l.tipo === 'pagamento_fatura';
  const soma = (arr) => arr.reduce((s, l) => s + (parseFloat(l.valor) || 0), 0);

  mesesOrdenados.forEach(mes => {
    const doMes = lancamentos.filter(l => getMesKey(l.data) === mes);
    const ent = soma(doMes.filter(isEntrada));
    const sai = soma(doMes.filter(isSaida));
    const saiPagas = soma(doMes.filter(l => isSaida(l) && l.pago));
    const saiPend = soma(doMes.filter(l => isSaida(l) && !l.pago && l.conta_tipo !== 'Cartão de Crédito'));
    const pagFat = soma(doMes.filter(isPagFatura));
    lines.push(
      `- ${formatMesLabel(mes)} (${doMes.length} reg.): Entradas R$ ${fmtMoeda(ent)} | Saídas R$ ${fmtMoeda(sai)} (Pagas R$ ${fmtMoeda(saiPagas)}, Pendentes fora cartão R$ ${fmtMoeda(saiPend)}) | Pag. Fatura R$ ${fmtMoeda(pagFat)} | Saldo Líq. R$ ${fmtMoeda(ent - sai)}`
    );
  });
  lines.push('');

  // 3. Faturas dos cartões no mês de referência
  const cartoes = contas.filter(c => c.tipo === 'Cartão de Crédito');
  if (cartoes.length > 0) {
    lines.push(`=== FATURAS DOS CARTÕES EM ${formatMesLabel(mesReferencia).toUpperCase()} ===`);
    cartoes.forEach(card => {
      const doMesCard = lancamentos.filter(l => {
        if (getMesKey(l.data) !== mesReferencia) return false;
        return Number(l.conta_id) === Number(card.id) || (l.tipo === 'pagamento_fatura' && Number(l.conta_destino_id) === Number(card.id));
      });
      const gastos = soma(doMesCard.filter(l => l.tipo === 'saida' && Number(l.conta_id) === Number(card.id)));
      const estornos = soma(doMesCard.filter(l => l.tipo === 'estorno' && Number(l.conta_id) === Number(card.id)));
      const pagoFat = soma(doMesCard.filter(l =>
        (l.tipo === 'pagamento_fatura' && Number(l.conta_destino_id) === Number(card.id)) ||
        (l.tipo === 'entrada' && Number(l.conta_id) === Number(card.id))
      ));
      const gastoLiq = Math.max(0, gastos - estornos);
      const restante = Math.round((gastoLiq - pagoFat) * 100) / 100;
      lines.push(`- ${card.nome}: Gastos R$ ${fmtMoeda(gastoLiq)} | Já pago R$ ${fmtMoeda(pagoFat)} | Restante a pagar R$ ${fmtMoeda(restante)}`);
    });
    lines.push('');
  }

  // 4. Despesas por categoria no mês de referência
  const lancamentosMesRef = lancamentos.filter(l => getMesKey(l.data) === mesReferencia);
  const catMap = new Map();
  lancamentosMesRef.filter(isSaida).forEach(l => {
    const cat = l.categoria_nome || 'Sem Categoria';
    catMap.set(cat, (catMap.get(cat) || 0) + (parseFloat(l.valor) || 0));
  });
  if (catMap.size > 0) {
    lines.push(`=== GASTOS POR CATEGORIA EM ${formatMesLabel(mesReferencia).toUpperCase()} ===`);
    Array.from(catMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .forEach(([cat, total]) => {
        const meta = metasPorCategoria.get(cat);
        const metaInfo = meta ? ` (Meta: R$ ${fmtMoeda(meta)}${total > meta ? ' - ESTOURADA' : ''})` : '';
        lines.push(`- ${cat}: R$ ${fmtMoeda(total)}${metaInfo}`);
      });
    lines.push('');
  }

  // 5. Saídas pendentes / em atraso no recorte (fora cartão de crédito)
  const pendentes = lancamentos.filter(l => isSaida(l) && !l.pago && l.conta_tipo !== 'Cartão de Crédito');
  if (pendentes.length > 0) {
    lines.push(incluirIds ? '=== SAÍDAS PENDENTES / EM ATRASO (FORA CARTÃO, COM IDs) ===' : '=== SAÍDAS PENDENTES / EM ATRASO (FORA CARTÃO) ===');
    pendentes.slice(0, 25).forEach(l => {
      const dataIso = (l.data instanceof Date ? l.data.toISOString() : String(l.data)).slice(0, 10);
      const atrasoTag = dataIso < hojeStr ? ' [EM ATRASO]' : '';
      const lancPrefix = incluirIds ? `LancID=${l.id} | ` : '';
      lines.push(`- ${lancPrefix}${formatDataBr(l.data)} | ${l.descricao} | Conta: ${l.conta_nome || '-'} | Cat: ${l.categoria_nome || '-'} | R$ ${fmtMoeda(l.valor)}${atrasoTag}`);
    });
    lines.push('');
  }

  // 6. Carteira de investimentos
  if (investimentos.length > 0) {
    lines.push('=== CARTEIRA DE INVESTIMENTOS ===');
    let totAplic = 0;
    let totAtual = 0;
    investimentos.forEach(a => {
      const qtd = parseFloat(a.quantidade) || 0;
      const pm = parseFloat(a.preco_medio) || 0;
      const pa = parseFloat(a.preco_atual) > 0 ? parseFloat(a.preco_atual) : pm;
      const aplic = qtd * pm;
      const atual = qtd * pa;
      totAplic += aplic;
      totAtual += atual;
      const rent = aplic > 0 ? (((atual - aplic) / aplic) * 100).toFixed(2) : '0.00';
      const extra = [a.taxa_rentabilidade, a.data_vencimento ? `Venc. ${formatDataBr(a.data_vencimento)}` : null].filter(Boolean).join(', ');
      lines.push(
        `- [${a.conta_nome}] ${a.tipo_ativo.toUpperCase()} ${a.ticker ? `${a.ticker} - ` : ''}${a.nome}: Qtd ${qtd} | Aplicado R$ ${fmtMoeda(aplic)} | Atual R$ ${fmtMoeda(atual)} (${Number(rent) >= 0 ? '+' : ''}${rent}%)${extra ? ` | ${extra}` : ''}`
      );
    });
    const rentTot = totAplic > 0 ? (((totAtual - totAplic) / totAplic) * 100).toFixed(2) : '0.00';
    lines.push(`Total Investimentos: Aplicado R$ ${fmtMoeda(totAplic)} | Atual R$ ${fmtMoeda(totAtual)} (${Number(rentTot) >= 0 ? '+' : ''}${rentTot}%)`);
    lines.push('');
  }

  // 7. Lançamentos detalhados do mês em foco (limitado a 120 registros para manter velocidade e baixo custo de tokens)
  lines.push(`=== LANÇAMENTOS DE ${formatMesLabel(mesReferencia).toUpperCase()} (até 120 mais recentes) ===`);
  if (lancamentosMesRef.length === 0) {
    lines.push('Nenhum lançamento registrado neste mês.');
  } else {
    lancamentosMesRef.slice(0, 120).forEach(l => {
      let contaStr = l.conta_nome || '-';
      if ((l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') && l.conta_destino_id) {
        const dest = contasById.get(Number(l.conta_destino_id));
        contaStr = `${contaStr} -> ${dest ? dest.nome : 'Destino'}`;
      }
      let sit = l.pago ? 'Pago' : 'Pendente';
      if (l.tipo === 'entrada') sit = l.pago ? 'Recebido' : 'A Receber';
      if (l.tipo === 'pagamento_fatura') sit = 'Pago (Fatura)';
      if (l.tipo === 'transferencia') sit = 'Transferido';
      if (l.tipo === 'estorno') sit = 'Estornado';
      if (l.tipo === 'saida' && l.conta_tipo === 'Cartão de Crédito') sit = l.pago ? 'Pago' : 'Fatura Aberta';

      const catStr = l.categoria_nome ? `${l.categoria_nome}${l.subcategoria_nome ? '/' + l.subcategoria_nome : ''}` : '-';
      lines.push(
        `- ${formatDataBr(l.data)} | ${formatTipoLabel(l.tipo)} | ${l.descricao} | ${contaStr} | ${catStr} | R$ ${fmtMoeda(l.valor)} | ${sit}`
      );
    });
  }

  return {
    contextoTexto: lines.join('\n'),
    mesReferencia,
    mesLabel: formatMesLabel(mesReferencia),
    contas,
    categorias,
    subcategorias,
    pendentes
  };
}

/**
 * Valida e sanitiza propostas de ação retornadas pelo Gemini contra os registros reais do usuário
 */
async function sanitizarAcoesPropostas(acoesBrutas, { contas, categorias, subcategorias, pendentes }) {
  if (!Array.isArray(acoesBrutas) || acoesBrutas.length === 0) return [];

  const contasById = new Map(contas.map(c => [Number(c.id), c]));
  const catsById = new Map(categorias.map(c => [Number(c.id), c]));
  const subsById = new Map(subcategorias.map(s => [Number(s.id), s]));
  const pendentesById = new Map(pendentes.map(p => [Number(p.id), p]));
  const primeiraConta = contas[0] || null;
  const primeiraContaInv = contas.find(c => c.tipo === 'Conta Investimento') || null;
  const hojeIso = new Date().toISOString().slice(0, 10);

  const TIPOS_LANC = new Set(['entrada', 'saida', 'transferencia', 'pagamento_fatura', 'estorno', 'neutro']);
  const TIPOS_INV = new Set(['acao', 'fii', 'etf', 'bdr', 'tesouro', 'renda_fixa', 'fundo', 'cripto', 'outro']);

  const validadas = [];

  for (const item of acoesBrutas.slice(0, 10)) {
    if (!item || typeof item !== 'object' || !item.acao || !item.dados) continue;
    const d = item.dados;

    if (item.acao === 'criar_lancamento') {
      const tipo = TIPOS_LANC.has(String(d.tipo || '').toLowerCase()) ? String(d.tipo).toLowerCase() : 'saida';
      const valor = parseFloat(String(d.valor ?? 0).replace(',', '.'));
      if (!Number.isFinite(valor) || valor <= 0) continue;

      const contaObj = contasById.get(Number(d.conta_id)) || primeiraConta;
      const contaDestinoObj = (tipo === 'transferencia' || tipo === 'pagamento_fatura')
        ? (contasById.get(Number(d.conta_destino_id)) || null)
        : null;
      const catObj = (tipo === 'transferencia' || tipo === 'pagamento_fatura')
        ? null
        : (catsById.get(Number(d.categoria_id)) || null);
      const subObj = (catObj && subsById.get(Number(d.subcategoria_id))?.categoria_id === catObj.id)
        ? subsById.get(Number(d.subcategoria_id))
        : null;

      const dataStr = typeof d.data === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d.data) ? d.data.slice(0, 10) : hojeIso;
      const parcelado = Boolean(d.parcelado) && (parseInt(d.num_parcelas, 10) || 1) > 1;
      const numParcelas = parcelado ? Math.min(60, Math.max(2, parseInt(d.num_parcelas, 10) || 2)) : 1;

      const isCartao = contaObj?.tipo === 'Cartão de Crédito';
      const pago = isCartao ? false : (d.pago !== undefined ? Boolean(d.pago) : (tipo === 'transferencia' || tipo === 'pagamento_fatura'));

      validadas.push({
        acao: 'criar_lancamento',
        status: 'pending',
        dados: {
          tipo,
          descricao: String(d.descricao || 'Lançamento').trim().slice(0, 150),
          valor: Math.round(valor * 100) / 100,
          data: dataStr,
          conta_id: contaObj ? contaObj.id : '',
          conta_destino_id: contaDestinoObj ? contaDestinoObj.id : '',
          categoria_id: catObj ? catObj.id : '',
          subcategoria_id: subObj ? subObj.id : '',
          pago,
          parcelado,
          num_parcelas: numParcelas
        }
      });
    } else if (item.acao === 'marcar_pago') {
      const pend = pendentesById.get(Number(d.lancamento_id));
      if (!pend) continue;
      validadas.push({
        acao: 'marcar_pago',
        status: 'pending',
        dados: {
          lancamento_id: pend.id,
          descricao: pend.descricao,
          valor: parseFloat(pend.valor) || 0,
          data: (pend.data instanceof Date ? pend.data.toISOString() : String(pend.data)).slice(0, 10),
          conta_nome: pend.conta_nome || '-',
          categoria_nome: pend.categoria_nome || '-'
        }
      });
    } else if (item.acao === 'criar_investimento') {
      const contaInv = (contasById.get(Number(d.conta_id))?.tipo === 'Conta Investimento')
        ? contasById.get(Number(d.conta_id))
        : primeiraContaInv;
      if (!contaInv) continue;

      const tipoAtivo = TIPOS_INV.has(String(d.tipo_ativo || '').toLowerCase())
        ? String(d.tipo_ativo).toLowerCase()
        : 'acao';
      const operacao = ['compra', 'venda', 'posicao'].includes(String(d.operacao || 'compra').toLowerCase())
        ? String(d.operacao).toLowerCase()
        : 'compra';
      const quantidade = parseFloat(String(d.quantidade ?? 0).replace(',', '.'));
      const precoUnit = parseFloat(String(d.preco_unitario ?? 0).replace(',', '.'));
      if (!Number.isFinite(quantidade) || quantidade <= 0 || !Number.isFinite(precoUnit) || precoUnit < 0) continue;

      const tickerNorm = d.ticker
        ? (isTipoNegociadoB3(tipoAtivo) ? normalizarTickerB3(d.ticker) : String(d.ticker).trim().toUpperCase().slice(0, 30))
        : '';

      let precoAtual = precoUnit;
      let nomeFinal = String(d.nome || tickerNorm || 'Investimento').trim();

      if (isTipoNegociadoB3(tipoAtivo) && tickerNorm) {
        try {
          const cot = await buscarCotacaoB3(tickerNorm);
          if (cot) {
            precoAtual = cot.preco;
            if (!d.nome || nomeFinal === tickerNorm) {
              nomeFinal = cot.nome || tickerNorm;
            }
          }
        } catch {
          // Mantém preço informado se B3 não responder
        }
      }

      validadas.push({
        acao: 'criar_investimento',
        status: 'pending',
        dados: {
          conta_id: contaInv.id,
          conta_nome: contaInv.nome,
          operacao,
          tipo_ativo: tipoAtivo,
          ticker: tickerNorm,
          nome: nomeFinal,
          quantidade,
          preco_unitario: precoUnit,
          preco_atual: precoAtual,
          data: typeof d.data === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d.data) ? d.data.slice(0, 10) : hojeIso,
          taxa_rentabilidade: d.taxa_rentabilidade ? String(d.taxa_rentabilidade).trim() : '',
          data_vencimento: typeof d.data_vencimento === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d.data_vencimento) ? d.data_vencimento.slice(0, 10) : ''
        }
      });
    }
  }

  return validadas;
}

function garantirAcessoPro(req, res) {
  const isPro = req.user?.is_pro || false;
  const isAdmin = req.user?.is_admin || false;
  if (!isPro && !isAdmin) {
    res.status(403).json({
      error: 'O Consultor Financeiro IA é exclusivo do plano PRO. Ative o plano PRO para desbloquear!'
    });
    return false;
  }
  return true;
}

// POST /api/ia/dicas — gera resumo + 3 dicas personalizadas sob demanda
exports.getDicas = async (req, res) => {
  try {
    if (!garantirAcessoPro(req, res)) return;

    const rl = verificarRateLimit(req.userId);
    if (!rl.permitido) {
      res.set('Retry-After', String(rl.retryAfterSec));
      return res.status(429).json({
        error: `Você atingiu o limite temporário de consultas à IA (${MAX_REQ_POR_HORA}/hora). Tente novamente em alguns minutos.`
      });
    }

    const { mes } = req.body || {};
    const { contextoTexto, mesReferencia, mesLabel } = await montarContextoFinanceiro(req.userId, mes, { incluirIds: false });
    const resultado = await geminiService.generateFinancialInsights(contextoTexto, mesLabel);

    res.json({
      ...resultado,
      mesReferencia,
      mesLabel,
      geradoEm: new Date().toISOString()
    });
  } catch (error) {
    console.error('Erro ao gerar dicas de Saúde Financeira com IA:', error);
    res.status(500).json({
      error: error.message || 'Não foi possível gerar a análise com IA agora. Tente novamente em instantes.'
    });
  }
};

// GET /api/ia/historico — retorna últimas 40 mensagens salvas do usuário logado
exports.getHistorico = async (req, res) => {
  try {
    if (!garantirAcessoPro(req, res)) return;

    const result = await pool.query(
      `SELECT id, role, content, created_at
       FROM (
         SELECT id, role, content, created_at
         FROM ia_chat_mensagens
         WHERE usuario_id = $1
         ORDER BY id DESC
         LIMIT 40
       ) sub
       ORDER BY id ASC`,
      [req.userId]
    );

    res.json({ mensagens: result.rows || [] });
  } catch (error) {
    console.error('Erro ao buscar histórico do Consultor IA:', error);
    res.status(500).json({ error: 'Erro ao carregar histórico de conversas com a IA.' });
  }
};

// DELETE /api/ia/historico — apaga todo o histórico de chat do usuário logado
exports.clearHistorico = async (req, res) => {
  try {
    if (!garantirAcessoPro(req, res)) return;

    await pool.query('DELETE FROM ia_chat_mensagens WHERE usuario_id = $1', [req.userId]);
    res.json({ message: 'Histórico de conversa com a IA limpo com sucesso.' });
  } catch (error) {
    console.error('Erro ao limpar histórico do Consultor IA:', error);
    res.status(500).json({ error: 'Erro ao limpar histórico de conversas.' });
  }
};

// POST /api/ia/chat — conversa interativa com o Consultor IA (com persistência no banco)
exports.chat = async (req, res) => {
  try {
    if (!garantirAcessoPro(req, res)) return;

    const { mes, mensagem, historico } = req.body || {};
    const msgLimpa = String(mensagem || '').trim();
    if (!msgLimpa) {
      return res.status(400).json({ error: 'Digite uma pergunta para o Consultor IA.' });
    }
    if (msgLimpa.length > 1500) {
      return res.status(400).json({ error: 'A pergunta está muito longa (máximo 1500 caracteres).' });
    }

    const rl = verificarRateLimit(req.userId);
    if (!rl.permitido) {
      res.set('Retry-After', String(rl.retryAfterSec));
      return res.status(429).json({
        error: `Você atingiu o limite temporário de consultas à IA (${MAX_REQ_POR_HORA}/hora). Tente novamente em alguns minutos.`
      });
    }

    // Buscar histórico recente direto do banco (garante continuidade entre celular/PC e recarregamentos)
    let historicoRecente = Array.isArray(historico) ? historico : [];
    try {
      const histRes = await pool.query(
        `SELECT role, content
         FROM (
           SELECT id, role, content
           FROM ia_chat_mensagens
           WHERE usuario_id = $1
           ORDER BY id DESC
           LIMIT 10
         ) sub
         ORDER BY id ASC`,
        [req.userId]
      );
      if (histRes.rows.length > 0) {
        historicoRecente = histRes.rows;
      }
    } catch (histErr) {
      console.warn('Aviso ao ler histórico do chat IA:', histErr.message);
    }

    const contexto = await montarContextoFinanceiro(req.userId, mes);
    const { resposta, acoes: acoesBrutas } = await geminiService.chatFinancialAssistant(
      contexto.contextoTexto,
      msgLimpa,
      historicoRecente
    );
    const acoes = await sanitizarAcoesPropostas(acoesBrutas, contexto);

    // Salvar pergunta do usuário e resposta da IA no PostgreSQL e manter no máximo 60 mensagens recentes por usuário
    try {
      await pool.query(
        `INSERT INTO ia_chat_mensagens (usuario_id, role, content)
         VALUES ($1, 'user', $2), ($1, 'assistant', $3)`,
        [req.userId, msgLimpa, resposta]
      );
      await pool.query(
        `DELETE FROM ia_chat_mensagens
         WHERE usuario_id = $1
           AND id NOT IN (
             SELECT id FROM ia_chat_mensagens
             WHERE usuario_id = $1
             ORDER BY id DESC
             LIMIT 60
           )`,
        [req.userId]
      );
    } catch (saveErr) {
      console.warn('Aviso ao persistir mensagens do chat IA:', saveErr.message);
    }

    res.json({
      resposta,
      acoes,
      mesReferencia: contexto.mesReferencia,
      mesLabel: contexto.mesLabel,
      geradoEm: new Date().toISOString()
    });
  } catch (error) {
    console.error('Erro no chat do Consultor Financeiro IA:', error);
    res.status(500).json({
      error: error.message || 'Não foi possível obter resposta da IA agora. Tente novamente em instantes.'
    });
  }
};
