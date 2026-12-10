/**
 * Serviço de cotações da B3 (Ações, FIIs, ETFs, BDRs)
 * Estratégia resiliente:
 * 1) brapi.dev (usa BRAPI_TOKEN do .env se configurado)
 * 2) Fallback automático para Yahoo Finance (.SA), gratuito e sem chave
 */

const TIPOS_B3 = new Set(['acao', 'fii', 'etf', 'bdr']);

async function getFetch() {
  if (typeof globalThis.fetch === 'function') {
    return globalThis.fetch;
  }
  const mod = await import('node-fetch');
  return mod.default;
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
 * Busca cotação na brapi.dev
 */
async function buscarNaBrapi(ticker) {
  const fetchFn = await getFetch();
  const token = process.env.BRAPI_TOKEN;
  const url = `https://brapi.dev/api/quote/${encodeURIComponent(ticker)}${token ? `?token=${encodeURIComponent(token)}` : ''}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchFn(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) return null;

    const data = await response.json();
    const item = data?.results?.[0];
    if (!item || typeof item.regularMarketPrice !== 'number' || Number.isNaN(item.regularMarketPrice)) {
      return null;
    }

    return {
      ticker,
      preco: Number(item.regularMarketPrice),
      nome: item.longName || item.shortName || ticker,
      variacaoPercent: typeof item.regularMarketChangePercent === 'number' ? Number(item.regularMarketChangePercent) : null,
      moeda: item.currency || 'BRL',
      fonte: 'brapi'
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fallback gratuito via Yahoo Finance (.SA) para ativos da B3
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
    if (typeof preco !== 'number' || Number.isNaN(preco) || preco <= 0) {
      return null;
    }

    const prevClose = meta?.chartPreviousClose || meta?.previousClose;
    const variacaoPercent = prevClose && prevClose > 0 ? ((preco - prevClose) / prevClose) * 100 : null;

    return {
      ticker,
      preco: Number(preco),
      nome: meta.longName || meta.shortName || ticker,
      variacaoPercent: variacaoPercent !== null ? Number(variacaoPercent.toFixed(2)) : null,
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
 * Busca cotação de um único ticker da B3 (brapi -> fallback Yahoo Finance)
 */
async function buscarCotacaoB3(tickerRaw) {
  const ticker = normalizarTickerB3(tickerRaw);
  if (!ticker || !/^[A-Z]{4}\d{1,2}$/.test(ticker)) {
    return null;
  }

  // Se houver BRAPI_TOKEN, prioriza brapi; caso contrário tenta brapi (tickers livres) e faz fallback imediato ao Yahoo
  const viaBrapi = await buscarNaBrapi(ticker);
  if (viaBrapi) return viaBrapi;

  const viaYahoo = await buscarNoYahoo(ticker);
  if (viaYahoo) return viaYahoo;

  return null;
}

/**
 * Busca cotações em lote com deduplicação e limite de concorrência
 */
async function buscarCotacoesB3EmLote(tickersRaw = []) {
  const unicos = [...new Set(tickersRaw.map(normalizarTickerB3).filter(Boolean))];
  const resultados = {};
  const falhas = [];

  const concurrency = 4;
  for (let i = 0; i < unicos.length; i += concurrency) {
    const batch = unicos.slice(i, i + concurrency);
    const settled = await Promise.all(
      batch.map(async (ticker) => {
        const cotacao = await buscarCotacaoB3(ticker);
        return { ticker, cotacao };
      })
    );
    settled.forEach(({ ticker, cotacao }) => {
      if (cotacao) {
        resultados[ticker] = cotacao;
      } else {
        falhas.push(ticker);
      }
    });
  }

  return { resultados, falhas };
}

module.exports = {
  normalizarTickerB3,
  isTipoNegociadoB3,
  buscarCotacaoB3,
  buscarCotacoesB3EmLote
};
