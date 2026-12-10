/**
 * Serviço de cotações da B3 (Ações, FIIs, ETFs, BDRs, Units e Índices)
 *
 * Integração oficial com brapi.dev API v2:
 *   GET https://brapi.dev/api/v2/stocks/quote?symbols=PETR4,VALE3
 *   Header: Authorization: Bearer <BRAPI_TOKEN>
 *
 * - Lê a chave exclusivamente de process.env.BRAPI_TOKEN
 * - Trata HTTP 401, 403, 404, 429 (respeitando Retry-After) e campos null
 * - Busca múltiplos ativos em uma única chamada via parâmetro `symbols`
 *   (com adaptação automática caso o plano limite ativos por requisição, ex: plano Gratuito = 1 ativo/chamada)
 * - Fallback secundário via Yahoo Finance (.SA) apenas para tickers não retornados
 */

const BRAPI_V2_QUOTE_URL = 'https://brapi.dev/api/v2/stocks/quote';
const TIPOS_B3 = new Set(['acao', 'fii', 'etf', 'bdr']);
const MAX_429_RETRIES = 2;
const MAX_RETRY_WAIT_MS = 15000;

class BrapiError extends Error {
  constructor(status, message, { code = null, retryAfter = null } = {}) {
    super(message);
    this.name = 'BrapiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function getFetch() {
  if (typeof globalThis.fetch === 'function') {
    return globalThis.fetch;
  }
  const mod = await import('node-fetch');
  return mod.default;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Interpreta o header HTTP Retry-After (segundos inteiros ou data HTTP)
 */
function parseRetryAfterSeconds(headerValue) {
  if (!headerValue) return 2;
  const trimmed = String(headerValue).trim();
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.ceil(asSeconds);
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isNaN(asDate)) {
    return Math.max(1, Math.ceil((asDate - Date.now()) / 1000));
  }
  return 2;
}

/**
 * Normaliza um ticker brasileiro (ex: "petr4f" -> "PETR4", "mxrf11.sa" -> "MXRF11")
 */
function normalizarTickerB3(tickerRaw) {
  if (!tickerRaw) return '';
  let t = String(tickerRaw).trim().toUpperCase().replace(/\.SA$/i, '');
  t = t.replace(/[^A-Z0-9]/g, '');
  // Remove sufixo 'F' de mercado fracionário (ex: PETR4F -> PETR4, BOVA11F -> BOVA11)
  if (/^[A-Z]{4}\d{1,2}F$/.test(t)) {
    t = t.slice(0, -1);
  }
  return t;
}

function isTipoNegociadoB3(tipoAtivo) {
  return TIPOS_B3.has(String(tipoAtivo || '').toLowerCase());
}

/**
 * Normaliza um item de StockQuoteSeries (resposta de /api/v2/stocks/quote),
 * tratando com segurança todos os campos possivelmente null ou ausentes.
 */
function mapearItemBrapiV2(item) {
  if (!item || typeof item !== 'object') return null;
  const data = item.data && typeof item.data === 'object' ? item.data : null;
  if (!data) return null;

  const preco = typeof data.regularMarketPrice === 'number' && Number.isFinite(data.regularMarketPrice)
    ? Number(data.regularMarketPrice)
    : null;
  if (preco === null || preco <= 0) return null;

  const symbol = item.symbol ? String(item.symbol).trim().toUpperCase() : null;
  const requestedSymbol = item.requestedSymbol
    ? String(item.requestedSymbol).trim().toUpperCase()
    : symbol;

  if (!symbol && !requestedSymbol) return null;

  const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v) : null);

  return {
    ticker: symbol || requestedSymbol,
    requestedSymbol: requestedSymbol || symbol,
    changed: Boolean(item.changed),
    preco,
    nome: (data.longName || data.shortName || symbol || requestedSymbol).trim(),
    nomeCurto: data.shortName ? String(data.shortName).trim() : null,
    variacao: numOrNull(data.regularMarketChange),
    variacaoPercent: numOrNull(data.regularMarketChangePercent),
    abertura: numOrNull(data.regularMarketOpen),
    fechamentoAnterior: numOrNull(data.regularMarketPreviousClose),
    maximaDia: numOrNull(data.regularMarketDayHigh),
    minimaDia: numOrNull(data.regularMarketDayLow),
    volume: numOrNull(data.regularMarketVolume),
    marketCap: numOrNull(data.marketCap),
    horarioCotacao: data.regularMarketTime || null,
    logoUrl: data.logourl || null,
    moeda: data.currency || 'BRL',
    fonte: 'brapi-v2'
  };
}

/**
 * Chama GET /api/v2/stocks/quote?symbols=... com Bearer token,
 * tratando 401, 403, 404 e 429 (respeitando Retry-After).
 */
async function chamarBrapiV2Quotes(symbols, tentativa = 0) {
  const fetchFn = await getFetch();
  const token = (process.env.BRAPI_TOKEN || '').trim();
  const url = `${BRAPI_V2_QUOTE_URL}?symbols=${encodeURIComponent(symbols.join(','))}`;

  const headers = {
    Accept: 'application/json'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  let response;
  try {
    response = await fetchFn(url, { signal: controller.signal, headers });
  } finally {
    clearTimeout(timeout);
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.status === 401) {
    throw new BrapiError(
      401,
      body?.message || 'Token BRAPI_TOKEN ausente ou inválido. Verifique sua chave em https://brapi.dev/dashboard.',
      { code: body?.code || 'UNAUTHORIZED' }
    );
  }

  if (response.status === 403) {
    throw new BrapiError(
      403,
      body?.message || 'O plano atual da brapi.dev não permite esta consulta.',
      { code: body?.code || 'FORBIDDEN' }
    );
  }

  if (response.status === 404) {
    // Nenhum ticker encontrado na chamada: retorna lista vazia sem falhar
    return [];
  }

  if (response.status === 429) {
    const retryAfterSec = parseRetryAfterSeconds(response.headers.get('retry-after'));
    if (tentativa < MAX_429_RETRIES) {
      const waitMs = Math.min(retryAfterSec * 1000, MAX_RETRY_WAIT_MS);
      await sleep(waitMs);
      return chamarBrapiV2Quotes(symbols, tentativa + 1);
    }
    throw new BrapiError(
      429,
      body?.message || `Limite de requisições da brapi.dev excedido. Tente novamente em ${retryAfterSec}s.`,
      { code: body?.code || 'RATE_LIMIT_EXCEEDED', retryAfter: retryAfterSec }
    );
  }

  if (!response.ok) {
    throw new BrapiError(
      response.status,
      body?.message || `Erro HTTP ${response.status} ao consultar brapi.dev.`,
      { code: body?.code || 'BRAPI_ERROR' }
    );
  }

  const results = Array.isArray(body?.results) ? body.results : [];
  return results.map(mapearItemBrapiV2).filter(Boolean);
}

/**
 * Fallback secundário via Yahoo Finance (.SA) caso um ticker não retorne na brapi
 */
async function buscarNoYahoo(ticker) {
  const fetchFn = await getFetch();
  const symbol = `${ticker}.SA`;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchFn(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FinanceiroApp/1.0)',
        Accept: 'application/json'
      }
    });
    if (!response.ok) return null;

    const data = await response.json();
    const meta = data?.chart?.result?.[0]?.meta;
    const preco = meta?.regularMarketPrice;
    if (typeof preco !== 'number' || !Number.isFinite(preco) || preco <= 0) {
      return null;
    }

    const prevClose = meta?.chartPreviousClose || meta?.previousClose;
    const variacaoPercent = prevClose && prevClose > 0 ? ((preco - prevClose) / prevClose) * 100 : null;

    return {
      ticker,
      requestedSymbol: ticker,
      changed: false,
      preco: Number(preco),
      nome: (meta.longName || meta.shortName || ticker).trim(),
      nomeCurto: meta.shortName ? String(meta.shortName).trim() : null,
      variacao: prevClose ? Number((preco - prevClose).toFixed(2)) : null,
      variacaoPercent: variacaoPercent !== null ? Number(variacaoPercent.toFixed(2)) : null,
      abertura: null,
      fechamentoAnterior: typeof prevClose === 'number' ? Number(prevClose) : null,
      maximaDia: null,
      minimaDia: null,
      volume: null,
      marketCap: null,
      horarioCotacao: null,
      logoUrl: null,
      moeda: meta.currency || 'BRL',
      fonte: 'yahoo'
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Busca cotações em lote via brapi.dev /api/v2/stocks/quote?symbols=...
 * - Envia vários ativos em uma única chamada (lotes de até 10 tickers)
 * - Se o plano limitar a quantidade por chamada (403/400 com múltiplos tickers), divide automaticamente em chamadas individuais
 * - Propaga 401 (token inválido) e 429 (rate limit após retries)
 * - Usa Yahoo Finance (.SA) apenas como fallback para tickers não encontrados (404 / fora de results)
 */
async function buscarCotacoesB3EmLote(tickersRaw = [], { usarFallbackYahoo = true } = {}) {
  const unicos = [...new Set(
    tickersRaw
      .map(normalizarTickerB3)
      .filter(t => /^[A-Z]{4}\d{1,2}$/.test(t))
  )];

  const resultados = {};
  const falhas = [];

  if (unicos.length === 0) {
    return { resultados, falhas };
  }

  const registrarItens = (itens) => {
    itens.forEach((cot) => {
      if (cot.requestedSymbol) resultados[cot.requestedSymbol] = cot;
      if (cot.ticker) resultados[cot.ticker] = cot;
    });
  };

  // Tenta buscar em lotes de até 10 ativos em uma única chamada usando `symbols`
  const chunkSize = 10;
  for (let i = 0; i < unicos.length; i += chunkSize) {
    const batch = unicos.slice(i, i + chunkSize);
    try {
      const itens = await chamarBrapiV2Quotes(batch);
      registrarItens(itens);
    } catch (err) {
      // 401 e 429 são erros de autenticação/quota que devem ser reportados
      if (err instanceof BrapiError && (err.status === 401 || err.status === 429)) {
        throw err;
      }

      // Se o plano limitar ativos por requisição (ex: Gratuito = 1 ativo/chamada retorna 403 ou 400),
      // faz chamadas individuais respeitando 401/404/429
      if (batch.length > 1 && err instanceof BrapiError && (err.status === 403 || err.status === 400)) {
        for (const singleTicker of batch) {
          try {
            const singleItens = await chamarBrapiV2Quotes([singleTicker]);
            registrarItens(singleItens);
          } catch (singleErr) {
            if (singleErr instanceof BrapiError && (singleErr.status === 401 || singleErr.status === 429)) {
              throw singleErr;
            }
            // 403/5xx em ativo individual segue para fallback
          }
        }
      }
    }
  }

  // Fallback secundário no Yahoo Finance apenas para tickers que não vieram da brapi
  const pendentes = unicos.filter(t => !resultados[t]);
  if (usarFallbackYahoo && pendentes.length > 0) {
    const settled = await Promise.all(
      pendentes.map(async (ticker) => ({ ticker, cot: await buscarNoYahoo(ticker) }))
    );
    settled.forEach(({ ticker, cot }) => {
      if (cot) {
        resultados[ticker] = cot;
      } else {
        falhas.push(ticker);
      }
    });
  } else {
    falhas.push(...pendentes);
  }

  return { resultados, falhas };
}

/**
 * Busca cotação de um único ticker da B3 via /api/v2/stocks/quote
 */
async function buscarCotacaoB3(tickerRaw) {
  const ticker = normalizarTickerB3(tickerRaw);
  if (!ticker || !/^[A-Z]{4}\d{1,2}$/.test(ticker)) {
    return null;
  }

  const { resultados } = await buscarCotacoesB3EmLote([ticker]);
  return resultados[ticker] || null;
}

module.exports = {
  BrapiError,
  BRAPI_V2_QUOTE_URL,
  normalizarTickerB3,
  isTipoNegociadoB3,
  buscarCotacaoB3,
  buscarCotacoesB3EmLote
};
