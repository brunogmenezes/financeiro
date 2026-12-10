const pool = require('../config/database');
const { registrarLog } = require('./logsController');
const geminiService = require('../services/geminiService');
const {
  BrapiError,
  normalizarTickerB3,
  isTipoNegociadoB3,
  buscarCotacaoB3,
  buscarCotacoesB3EmLote
} = require('../services/b3QuoteService');

const TIPOS_VALIDOS = new Set([
  'acao',
  'fii',
  'etf',
  'bdr',
  'renda_fixa',
  'tesouro',
  'fundo',
  'cripto',
  'outro'
]);

function parseNumero(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const limpo = String(val).trim().replace(/\s+/g, '');
  // Se tiver vírgula e ponto (ex: "1.234,56"), remove separador de milhar
  const normalizado = limpo.includes(',') && limpo.includes('.')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo.replace(',', '.');
  const num = parseFloat(normalizado);
  return Number.isFinite(num) ? num : fallback;
}

function normalizarTipoAtivo(tipo) {
  const t = String(tipo || 'acao').trim().toLowerCase();
  return TIPOS_VALIDOS.has(t) ? t : 'outro';
}

function normalizarTicker(ticker, tipoAtivo) {
  if (!ticker) return null;
  if (isTipoNegociadoB3(tipoAtivo)) {
    const t = normalizarTickerB3(ticker);
    return t || null;
  }
  const limpo = String(ticker).trim().toUpperCase().slice(0, 30);
  return limpo || null;
}

function normalizarData(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

/**
 * Sincroniza contas.saldo_inicial com a soma do valor atual de todos os ativos da conta de investimento
 */
async function syncContaInvestimentoSaldo(dbClient, contaId, usuarioId) {
  const somaRes = await dbClient.query(
    `SELECT COALESCE(SUM(quantidade * CASE WHEN preco_atual > 0 THEN preco_atual ELSE preco_medio END), 0) AS total
     FROM investimentos_ativos
     WHERE conta_id = $1 AND usuario_id = $2`,
    [contaId, usuarioId]
  );
  const total = Math.round(parseFloat(somaRes.rows[0].total || 0) * 100) / 100;

  await dbClient.query(
    `UPDATE contas
     SET saldo_inicial = $1
     WHERE id = $2 AND usuario_id = $3 AND tipo = 'Conta Investimento'`,
    [total, contaId, usuarioId]
  );

  return total;
}

async function verificarContaInvestimento(dbClient, contaId, usuarioId) {
  const res = await dbClient.query(
    'SELECT * FROM contas WHERE id = $1 AND usuario_id = $2',
    [contaId, usuarioId]
  );
  if (res.rows.length === 0) {
    return { erro: { status: 404, message: 'Conta não encontrada.' } };
  }
  if (res.rows[0].tipo !== 'Conta Investimento') {
    return { erro: { status: 400, message: 'A conta selecionada não é do tipo Conta Investimento.' } };
  }
  return { conta: res.rows[0] };
}

// Listar todos os ativos de investimento do usuário (opcionalmente por conta_id)
exports.getAll = async (req, res) => {
  try {
    const { conta_id } = req.query;
    const params = [req.userId];
    let query = `
      SELECT ia.*, c.nome AS conta_nome, c.tipo AS conta_tipo
      FROM investimentos_ativos ia
      INNER JOIN contas c ON c.id = ia.conta_id
      WHERE ia.usuario_id = $1
    `;

    if (conta_id) {
      params.push(conta_id);
      query += ` AND ia.conta_id = $2`;
    }

    query += ` ORDER BY c.nome ASC, ia.tipo_ativo ASC, COALESCE(ia.ticker, ia.nome) ASC`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar ativos de investimento:', error);
    res.status(500).json({ error: 'Erro ao buscar ativos de investimento' });
  }
};

// Buscar cotação pontual ou em lote na B3 (ex: /cotacao/PETR4 ou /cotacao/PETR4,VALE3)
exports.getCotacaoB3 = async (req, res) => {
  try {
    const rawParam = String(req.params.ticker || '');
    const tickers = rawParam.split(',').map(normalizarTickerB3).filter(Boolean);
    if (tickers.length === 0) {
      return res.status(400).json({ error: 'Informe um ticker válido da B3 (ex: PETR4, MXRF11, IVVB11).' });
    }

    if (tickers.length === 1) {
      const cotacao = await buscarCotacaoB3(tickers[0]);
      if (!cotacao) {
        return res.status(404).json({ error: `Cotação não encontrada na B3 para "${tickers[0]}". Você pode informar o preço manualmente.` });
      }
      return res.json(cotacao);
    }

    const { resultados, falhas } = await buscarCotacoesB3EmLote(tickers);
    const lista = tickers.map(t => resultados[t]).filter(Boolean);
    if (lista.length === 0) {
      return res.status(404).json({ error: `Nenhuma cotação encontrada na B3 para: ${tickers.join(', ')}.`, falhas });
    }

    return res.json({ results: lista, falhas });
  } catch (error) {
    if (error instanceof BrapiError) {
      if (error.status === 429 && error.retryAfter) {
        res.set('Retry-After', String(error.retryAfter));
      }
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    console.error('Erro ao consultar cotação B3:', error);
    res.status(500).json({ error: 'Erro ao consultar cotação na B3' });
  }
};

// Criar ativo de investimento
exports.create = async (req, res) => {
  try {
    const {
      conta_id,
      tipo_ativo,
      ticker,
      nome,
      quantidade,
      preco_medio,
      preco_atual,
      taxa_rentabilidade,
      data_compra,
      data_vencimento,
      observacoes,
      buscar_cotacao
    } = req.body;

    if (!conta_id) {
      return res.status(400).json({ error: 'Selecione uma Conta Investimento.' });
    }

    const { erro, conta } = await verificarContaInvestimento(pool, conta_id, req.userId);
    if (erro) return res.status(erro.status).json({ error: erro.message });

    const tipoNorm = normalizarTipoAtivo(tipo_ativo);
    const tickerNorm = normalizarTicker(ticker, tipoNorm);
    const qtd = parseNumero(quantidade, 0);
    const pm = parseNumero(preco_medio, 0);
    let pAtual = parseNumero(preco_atual, 0);
    let nomeFinal = String(nome || '').trim();
    let ultimaCotacaoEm = null;

    if (qtd <= 0) {
      return res.status(400).json({ error: 'A quantidade deve ser maior que zero.' });
    }
    if (pm < 0 || pAtual < 0) {
      return res.status(400).json({ error: 'Os preços não podem ser negativos.' });
    }

    // Se for ativo B3 e não veio preço atual (ou pediu busca automática), tenta buscar na B3
    if (isTipoNegociadoB3(tipoNorm) && tickerNorm && (buscar_cotacao || pAtual <= 0 || !nomeFinal)) {
      try {
        const cotacao = await buscarCotacaoB3(tickerNorm);
        if (cotacao) {
          if (pAtual <= 0 || buscar_cotacao) {
            pAtual = cotacao.preco;
            ultimaCotacaoEm = new Date();
          }
          if (!nomeFinal && cotacao.nome) {
            nomeFinal = cotacao.nome;
          }
        }
      } catch (cotErr) {
        console.warn(`Aviso ao buscar cotação inicial de ${tickerNorm}:`, cotErr.message);
      }
    }

    if (!nomeFinal) {
      nomeFinal = tickerNorm || 'Investimento';
    }
    if (pAtual <= 0) {
      pAtual = pm;
    }

    const result = await pool.query(
      `INSERT INTO investimentos_ativos
        (usuario_id, conta_id, tipo_ativo, ticker, nome, quantidade, preco_medio, preco_atual, taxa_rentabilidade, data_compra, data_vencimento, observacoes, ultima_cotacao_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        req.userId,
        conta_id,
        tipoNorm,
        tickerNorm,
        nomeFinal,
        qtd,
        pm,
        pAtual,
        taxa_rentabilidade ? String(taxa_rentabilidade).trim() : null,
        normalizarData(data_compra),
        normalizarData(data_vencimento),
        observacoes ? String(observacoes).trim() : null,
        ultimaCotacaoEm
      ]
    );

    const saldoAtualizado = await syncContaInvestimentoSaldo(pool, conta_id, req.userId);

    const userRes = await pool.query('SELECT nome FROM usuarios WHERE id = $1', [req.userId]);
    await registrarLog(
      req.userId,
      userRes.rows[0]?.nome || 'Usuário',
      'CRIAR',
      'investimentos_ativos',
      result.rows[0].id,
      `Ativo "${tickerNorm || nomeFinal}" adicionado na conta "${conta.nome}"`
    );

    res.status(201).json({
      ativo: { ...result.rows[0], conta_nome: conta.nome },
      saldoContaAtualizado: saldoAtualizado
    });
  } catch (error) {
    console.error('Erro ao criar ativo de investimento:', error);
    res.status(500).json({ error: 'Erro ao cadastrar ativo de investimento' });
  }
};

// Atualizar ativo de investimento
exports.update = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      tipo_ativo,
      ticker,
      nome,
      quantidade,
      preco_medio,
      preco_atual,
      taxa_rentabilidade,
      data_compra,
      data_vencimento,
      observacoes
    } = req.body;

    const existingRes = await pool.query(
      'SELECT * FROM investimentos_ativos WHERE id = $1 AND usuario_id = $2',
      [id, req.userId]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ativo não encontrado.' });
    }
    const existing = existingRes.rows[0];

    const tipoNorm = normalizarTipoAtivo(tipo_ativo ?? existing.tipo_ativo);
    const tickerNorm = normalizarTicker(ticker !== undefined ? ticker : existing.ticker, tipoNorm);
    const qtd = parseNumero(quantidade !== undefined ? quantidade : existing.quantidade, 0);
    const pm = parseNumero(preco_medio !== undefined ? preco_medio : existing.preco_medio, 0);
    let pAtual = parseNumero(preco_atual !== undefined ? preco_atual : existing.preco_atual, 0);
    const nomeFinal = String(nome !== undefined ? nome : existing.nome).trim() || tickerNorm || 'Investimento';

    if (qtd <= 0) {
      return res.status(400).json({ error: 'A quantidade deve ser maior que zero.' });
    }
    if (pm < 0 || pAtual < 0) {
      return res.status(400).json({ error: 'Os preços não podem ser negativos.' });
    }
    if (pAtual <= 0) pAtual = pm;

    const result = await pool.query(
      `UPDATE investimentos_ativos
       SET tipo_ativo = $1,
           ticker = $2,
           nome = $3,
           quantidade = $4,
           preco_medio = $5,
           preco_atual = $6,
           taxa_rentabilidade = $7,
           data_compra = $8,
           data_vencimento = $9,
           observacoes = $10,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $11 AND usuario_id = $12
       RETURNING *`,
      [
        tipoNorm,
        tickerNorm,
        nomeFinal,
        qtd,
        pm,
        pAtual,
        taxa_rentabilidade !== undefined ? (taxa_rentabilidade ? String(taxa_rentabilidade).trim() : null) : existing.taxa_rentabilidade,
        data_compra !== undefined ? normalizarData(data_compra) : existing.data_compra,
        data_vencimento !== undefined ? normalizarData(data_vencimento) : existing.data_vencimento,
        observacoes !== undefined ? (observacoes ? String(observacoes).trim() : null) : existing.observacoes,
        id,
        req.userId
      ]
    );

    const saldoAtualizado = await syncContaInvestimentoSaldo(pool, existing.conta_id, req.userId);

    const userRes = await pool.query('SELECT nome FROM usuarios WHERE id = $1', [req.userId]);
    await registrarLog(
      req.userId,
      userRes.rows[0]?.nome || 'Usuário',
      'EDITAR',
      'investimentos_ativos',
      result.rows[0].id,
      `Ativo "${tickerNorm || nomeFinal}" atualizado`
    );

    res.json({
      ativo: result.rows[0],
      saldoContaAtualizado: saldoAtualizado
    });
  } catch (error) {
    console.error('Erro ao atualizar ativo de investimento:', error);
    res.status(500).json({ error: 'Erro ao atualizar ativo de investimento' });
  }
};

// Excluir ativo de investimento
exports.delete = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'DELETE FROM investimentos_ativos WHERE id = $1 AND usuario_id = $2 RETURNING *',
      [id, req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Ativo não encontrado.' });
    }

    const removed = result.rows[0];
    const saldoAtualizado = await syncContaInvestimentoSaldo(pool, removed.conta_id, req.userId);

    const userRes = await pool.query('SELECT nome FROM usuarios WHERE id = $1', [req.userId]);
    await registrarLog(
      req.userId,
      userRes.rows[0]?.nome || 'Usuário',
      'EXCLUIR',
      'investimentos_ativos',
      id,
      `Ativo "${removed.ticker || removed.nome}" removido`
    );

    res.json({
      message: 'Ativo removido com sucesso',
      saldoContaAtualizado: saldoAtualizado
    });
  } catch (error) {
    console.error('Erro ao excluir ativo de investimento:', error);
    res.status(500).json({ error: 'Erro ao excluir ativo de investimento' });
  }
};

// Atualizar cotações da B3 para todos os ativos listados (de uma conta ou de todas)
exports.atualizarCotacoesB3 = async (req, res) => {
  try {
    const { conta_id } = req.body || {};
    const params = [req.userId];
    let query = `
      SELECT * FROM investimentos_ativos
      WHERE usuario_id = $1 AND ticker IS NOT NULL AND TRIM(ticker) <> ''
    `;
    if (conta_id) {
      params.push(conta_id);
      query += ` AND conta_id = $2`;
    }

    const ativosRes = await pool.query(query, params);
    const ativosB3 = ativosRes.rows.filter(a => isTipoNegociadoB3(a.tipo_ativo));

    if (ativosB3.length === 0) {
      return res.json({
        atualizados: 0,
        falhas: [],
        message: 'Nenhum ativo negociado na B3 (Ações, FIIs, ETFs ou BDRs) com ticker cadastrado para atualizar.'
      });
    }

    const { resultados, falhas } = await buscarCotacoesB3EmLote(ativosB3.map(a => a.ticker));
    const contasAfetadas = new Set();
    let atualizados = 0;

    for (const ativo of ativosB3) {
      const tickerNorm = normalizarTickerB3(ativo.ticker);
      const cotacao = resultados[tickerNorm];
      if (!cotacao) continue;

      await pool.query(
        `UPDATE investimentos_ativos
         SET preco_atual = $1,
             ultima_cotacao_em = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND usuario_id = $3`,
        [cotacao.preco, ativo.id, req.userId]
      );
      contasAfetadas.add(ativo.conta_id);
      atualizados += 1;
    }

    const saldosContas = {};
    for (const cid of contasAfetadas) {
      saldosContas[cid] = await syncContaInvestimentoSaldo(pool, cid, req.userId);
    }

    res.json({
      atualizados,
      falhas,
      saldosContas,
      message: atualizados > 0
        ? `${atualizados} ${atualizados === 1 ? 'ativo atualizado' : 'ativos atualizados'} com cotações da B3.`
        : 'Não foi possível obter cotações da B3 no momento.'
    });
  } catch (error) {
    if (error instanceof BrapiError) {
      if (error.status === 429 && error.retryAfter) {
        res.set('Retry-After', String(error.retryAfter));
      }
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    console.error('Erro ao atualizar cotações B3:', error);
    res.status(500).json({ error: 'Erro ao atualizar cotações na B3' });
  }
};

// Analisar Nota de Corretagem / Extrato da B3 (PDF ou Imagem) via Gemini AI
exports.analyzeNote = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    }

    const extracted = await geminiService.extractBrokerageNote(req.file.buffer, req.file.mimetype);
    if (!extracted || extracted.length === 0) {
      return res.status(200).json({
        itens: [],
        message: 'Nenhum ativo ou operação foi identificado neste arquivo.'
      });
    }

    // Normalizar itens extraídos
    const itensNormalizados = extracted
      .map((item) => {
        const tipoNorm = normalizarTipoAtivo(item.tipo_ativo);
        const tickerNorm = normalizarTicker(item.ticker, tipoNorm);
        const operacaoRaw = String(item.operacao || 'compra').trim().toLowerCase();
        const operacao = ['compra', 'venda', 'posicao'].includes(operacaoRaw) ? operacaoRaw : 'compra';
        const quantidade = parseNumero(item.quantidade, 0);
        const precoUnitario = parseNumero(item.preco_unitario ?? item.preco_medio ?? item.valor_aplicado ?? item.valor, 0);
        const precoAtualExtraido = parseNumero(item.preco_atual ?? item.valor_atualizado, 0);
        const precoAtual = precoAtualExtraido > 0 ? precoAtualExtraido : precoUnitario;

        return {
          ticker: tickerNorm || '',
          nome: String(item.nome || tickerNorm || 'Investimento').trim(),
          tipo_ativo: tipoNorm,
          operacao,
          quantidade,
          preco_unitario: precoUnitario,
          preco_atual: precoAtual,
          data: normalizarData(item.data) || new Date().toISOString().slice(0, 10),
          taxa_rentabilidade: item.taxa_rentabilidade ? String(item.taxa_rentabilidade).trim() : '',
          data_vencimento: normalizarData(item.data_vencimento) || '',
          observacoes: item.observacoes ? String(item.observacoes).trim() : '',
          selecionado: true
        };
      })
      .filter(i => i.quantidade > 0 && i.preco_unitario >= 0);

    // Enriquecer tickers B3 com cotação atual para preview
    const tickersB3 = itensNormalizados
      .filter(i => isTipoNegociadoB3(i.tipo_ativo) && i.ticker)
      .map(i => i.ticker);

    if (tickersB3.length > 0) {
      try {
        const { resultados } = await buscarCotacoesB3EmLote(tickersB3);
        itensNormalizados.forEach(item => {
          const cot = resultados[item.ticker];
          if (cot) {
            item.preco_atual = cot.preco;
            item.cotacao_b3_fonte = cot.fonte;
            if (!item.nome || item.nome === item.ticker) {
              item.nome = cot.nome || item.ticker;
            }
          }
        });
      } catch (err) {
        console.warn('Falha ao buscar cotações B3 no preview da nota:', err.message);
      }
    }

    res.json({ itens: itensNormalizados });
  } catch (error) {
    console.error('Erro ao analisar nota de corretagem:', error);
    res.status(500).json({ error: error.message || 'Erro ao analisar arquivo com IA.' });
  }
};

// Confirmar importação dos itens revisados da Nota de Corretagem / Extrato B3
exports.confirmImport = async (req, res) => {
  const client = await pool.connect();
  try {
    const { conta_id, itens } = req.body;

    if (!conta_id) {
      return res.status(400).json({ error: 'Selecione uma Conta Investimento.' });
    }
    if (!Array.isArray(itens) || itens.length === 0) {
      return res.status(400).json({ error: 'Nenhum item selecionado para importar.' });
    }

    const { erro, conta } = await verificarContaInvestimento(client, conta_id, req.userId);
    if (erro) return res.status(erro.status).json({ error: erro.message });

    // Ordenar cronologicamente (mais antigo -> mais recente; compras/posições antes de vendas no mesmo dia)
    const ordemOp = { posicao: 0, compra: 1, venda: 2 };
    const itensOrdenados = [...itens].sort((a, b) => {
      const da = normalizarData(a.data) || '9999-12-31';
      const db = normalizarData(b.data) || '9999-12-31';
      if (da !== db) return da.localeCompare(db);
      return (ordemOp[String(a.operacao || 'compra').toLowerCase()] ?? 1) - (ordemOp[String(b.operacao || 'compra').toLowerCase()] ?? 1);
    });

    await client.query('BEGIN');

    let criados = 0;
    let atualizados = 0;
    let encerrados = 0;

    for (const raw of itensOrdenados) {
      const tipoNorm = normalizarTipoAtivo(raw.tipo_ativo);
      const tickerNorm = normalizarTicker(raw.ticker, tipoNorm);
      const nomeFinal = String(raw.nome || tickerNorm || 'Investimento').trim();
      const operacao = ['compra', 'venda', 'posicao'].includes(String(raw.operacao || 'compra').toLowerCase())
        ? String(raw.operacao).toLowerCase()
        : 'compra';
      const qtd = parseNumero(raw.quantidade, 0);
      const precoUnit = parseNumero(raw.preco_unitario, 0);
      const precoAtual = parseNumero(raw.preco_atual, 0) > 0 ? parseNumero(raw.preco_atual, 0) : precoUnit;
      const dataCompra = normalizarData(raw.data);
      const dataVencimento = normalizarData(raw.data_vencimento);
      const taxaRent = raw.taxa_rentabilidade ? String(raw.taxa_rentabilidade).trim() : null;
      const obs = raw.observacoes ? String(raw.observacoes).trim() : null;

      if (qtd <= 0) continue;

      // Localizar se o ativo já existe na conta (por ticker normalizado ou por nome exato)
      let existente = null;
      if (tickerNorm) {
        const resExist = await client.query(
          `SELECT * FROM investimentos_ativos
           WHERE usuario_id = $1 AND conta_id = $2 AND UPPER(ticker) = $3
           LIMIT 1`,
          [req.userId, conta_id, tickerNorm]
        );
        existente = resExist.rows[0] || null;
      } else {
        const resExist = await client.query(
          `SELECT * FROM investimentos_ativos
           WHERE usuario_id = $1 AND conta_id = $2 AND LOWER(nome) = LOWER($3)
           LIMIT 1`,
          [req.userId, conta_id, nomeFinal]
        );
        existente = resExist.rows[0] || null;
      }

      if (operacao === 'venda') {
        if (!existente) continue;
        const qtdAtual = parseFloat(existente.quantidade) || 0;
        const novaQtd = qtdAtual - qtd;
        if (novaQtd <= 0.000001) {
          await client.query('DELETE FROM investimentos_ativos WHERE id = $1 AND usuario_id = $2', [existente.id, req.userId]);
          encerrados += 1;
        } else {
          await client.query(
            `UPDATE investimentos_ativos
             SET quantidade = $1,
                 preco_atual = COALESCE(NULLIF($2, 0), preco_atual),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $3 AND usuario_id = $4`,
            [novaQtd, precoAtual, existente.id, req.userId]
          );
          atualizados += 1;
        }
      } else if (operacao === 'posicao') {
        if (existente) {
          await client.query(
            `UPDATE investimentos_ativos
             SET tipo_ativo = $1,
                 nome = $2,
                 quantidade = $3,
                 preco_medio = $4,
                 preco_atual = $5,
                 taxa_rentabilidade = COALESCE($6, taxa_rentabilidade),
                 data_vencimento = COALESCE($7, data_vencimento),
                 observacoes = COALESCE($8, observacoes),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $9 AND usuario_id = $10`,
            [tipoNorm, nomeFinal, qtd, precoUnit, precoAtual, taxaRent, dataVencimento, obs, existente.id, req.userId]
          );
          atualizados += 1;
        } else {
          await client.query(
            `INSERT INTO investimentos_ativos
              (usuario_id, conta_id, tipo_ativo, ticker, nome, quantidade, preco_medio, preco_atual, taxa_rentabilidade, data_compra, data_vencimento, observacoes)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [req.userId, conta_id, tipoNorm, tickerNorm, nomeFinal, qtd, precoUnit, precoAtual, taxaRent, dataCompra, dataVencimento, obs]
          );
          criados += 1;
        }
      } else {
        // operacao === 'compra' -> recalcula preço médio ponderado se ativo já existir
        if (existente) {
          const qtdAtual = parseFloat(existente.quantidade) || 0;
          const pmAtual = parseFloat(existente.preco_medio) || 0;
          const novaQtd = qtdAtual + qtd;
          const novoPM = novaQtd > 0 ? ((qtdAtual * pmAtual) + (qtd * precoUnit)) / novaQtd : precoUnit;

          await client.query(
            `UPDATE investimentos_ativos
             SET quantidade = $1,
                 preco_medio = $2,
                 preco_atual = CASE WHEN $3 > 0 THEN $3 ELSE preco_atual END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $4 AND usuario_id = $5`,
            [novaQtd, novoPM, precoAtual, existente.id, req.userId]
          );
          atualizados += 1;
        } else {
          await client.query(
            `INSERT INTO investimentos_ativos
              (usuario_id, conta_id, tipo_ativo, ticker, nome, quantidade, preco_medio, preco_atual, taxa_rentabilidade, data_compra, data_vencimento, observacoes)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [req.userId, conta_id, tipoNorm, tickerNorm, nomeFinal, qtd, precoUnit, precoAtual, taxaRent, dataCompra, dataVencimento, obs]
          );
          criados += 1;
        }
      }
    }

    const saldoAtualizado = await syncContaInvestimentoSaldo(client, conta_id, req.userId);
    await client.query('COMMIT');

    const userRes = await pool.query('SELECT nome FROM usuarios WHERE id = $1', [req.userId]);
    await registrarLog(
      req.userId,
      userRes.rows[0]?.nome || 'Usuário',
      'CRIAR',
      'investimentos_ativos',
      conta_id,
      `Importação B3 na conta "${conta.nome}": ${criados} criados, ${atualizados} atualizados, ${encerrados} encerrados`
    );

    res.json({
      criados,
      atualizados,
      encerrados,
      saldoContaAtualizado: saldoAtualizado,
      message: `Importação concluída! ${criados} novo(s), ${atualizados} atualizado(s)${encerrados > 0 ? `, ${encerrados} encerrado(s)` : ''}.`
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao confirmar importação de investimentos:', error);
    res.status(500).json({ error: 'Erro ao importar ativos de investimento' });
  } finally {
    client.release();
  }
};
