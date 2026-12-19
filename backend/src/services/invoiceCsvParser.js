/**
 * Parser determinístico para faturas de cartão de crédito em CSV
 * Suporta Nubank (`date,title,amount`), Inter, Itaú, C6, BTG, XP, Bradesco, Mercado Pago, etc.
 */

function normalizeHeaderKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Faz o parse de uma linha CSV respeitando aspas duplas (RFC 4180)
 */
function parseCsvLine(line, delimiter = ',') {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        fields.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Detecta automaticamente o delimitador mais provável (vírgula, ponto-e-vírgula ou tab)
 */
function detectDelimiter(sampleLine) {
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = 0;

  for (const delim of candidates) {
    const fields = parseCsvLine(sampleLine, delim);
    if (fields.length > bestCount) {
      bestCount = fields.length;
      best = delim;
    }
  }
  return best;
}

/**
 * Converte string monetária BR ou US em número (ex: "- 6.962,82", "1.450,83", "216,00", "-45.90")
 */
function parseAmount(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  let str = String(raw || '').trim();
  if (!str) return NaN;

  // Remover símbolo de moeda e espaços internos entre sinal e número (ex: "- 6.962,82")
  str = str.replace(/R\$/gi, '').replace(/\s+/g, '');

  const isNegative = str.startsWith('-') || (str.startsWith('(') && str.endsWith(')'));
  str = str.replace(/^[-+]/, '').replace(/^\(|\)$/g, '');

  const hasComma = str.includes(',');
  const hasDot = str.includes('.');

  let normalized = str;
  if (hasComma && hasDot) {
    // Decide qual é decimal pela última ocorrência
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      // Formato BR: 1.450,83
      normalized = str.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato US: 1,450.83
      normalized = str.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Formato BR simples: 216,00
    normalized = str.replace(',', '.');
  } else if (hasDot) {
    // Pode ser 216.00 (US) ou 1.000 (milhar sem decimais)
    const parts = str.split('.');
    if (parts.length > 2) {
      normalized = str.replace(/\./g, '');
    } else if (parts[1] && parts[1].length === 3 && parts[0].length >= 1) {
      // Ambíguo, mas em faturas reais quase sempre há 2 casas; se tiver exatamente 3 dígitos após ponto, trata como milhar
      normalized = str.replace(/\./g, '');
    }
  }

  const num = parseFloat(normalized);
  if (!Number.isFinite(num)) return NaN;
  return isNegative ? -Math.abs(num) : Math.abs(num);
}

/**
 * Converte datas YYYY-MM-DD, DD/MM/YYYY, DD/MM/YY ou DD-MM-YYYY para YYYY-MM-DD
 */
function parseDate(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;

  // YYYY-MM-DD (ou ISO com hora)
  let m = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const [, y, mo, d] = m;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  // DD/MM/YYYY ou DD-MM-YYYY
  m = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    let [, d, mo, y] = m;
    if (y.length === 2) y = `20${y}`;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  return null;
}

/**
 * Identifica linhas de pagamento de fatura que não devem entrar como compra/despesa do cartão
 */
function isInvoicePaymentLine(description, amount) {
  const norm = String(description || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const paymentPatterns = [
    /^pagamento\s+recebido/,
    /pagamento\s+de\s+fatura/,
    /pagamento\s+fatura/,
    /pagamento\s+em\s+/,
    /pagamento\s+antecipado/,
    /pagto\s+(fatura|recebido|cartao)/,
    /credito\s+de\s+pagamento/,
    /fatura\s+paga/
  ];

  if (paymentPatterns.some((rx) => rx.test(norm))) {
    return true;
  }

  // Em alguns bancos aparece apenas "Pagamento" com valor negativo
  if (amount < 0 && /^pagamento\b/.test(norm)) {
    return true;
  }

  return false;
}

/**
 * Verifica se o arquivo enviado deve ser tratado pelo parser nativo de CSV
 */
function isCsvInvoiceFile(file) {
  if (!file) return false;
  const name = String(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) return true;
  if (mime.includes('csv') || mime === 'text/plain' || mime === 'application/vnd.ms-excel') return true;
  return false;
}

/**
 * Faz o parse completo de um texto CSV de fatura de cartão de crédito
 * @param {string} rawText
 * @returns {{ transactions: Array, ignoredPayments: Array, skippedRows: number }}
 */
function parseInvoiceCsv(rawText) {
  const cleanText = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = cleanText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { transactions: [], ignoredPayments: [], skippedRows: 0 };
  }

  const delimiter = detectDelimiter(lines[0]);
  const firstRow = parseCsvLine(lines[0], delimiter);
  const firstKeys = firstRow.map(normalizeHeaderKey);

  const DATE_KEYS = ['date', 'data', 'dt', 'datacompra', 'datadacompra', 'datalancamento', 'dia'];
  const TITLE_KEYS = ['title', 'titulo', 'descricao', 'estabelecimento', 'lancamento', 'historico', 'memo', 'nome', 'description', 'estabelecimentodescricao'];
  const AMOUNT_KEYS = ['amount', 'valor', 'value', 'total', 'preco', 'valorbrl', 'valorr', 'valorreais'];

  let dateIdx = firstKeys.findIndex((k) => DATE_KEYS.includes(k));
  let titleIdx = firstKeys.findIndex((k) => TITLE_KEYS.includes(k));
  let amountIdx = firstKeys.findIndex((k) => AMOUNT_KEYS.includes(k));

  let startLine = 1;

  // Se não reconheceu cabeçalho explícito, verifica se a linha 0 já é um lançamento (sem cabeçalho)
  if (dateIdx === -1 || titleIdx === -1 || amountIdx === -1) {
    const maybeDate = parseDate(firstRow[0]);
    const maybeAmount = parseAmount(firstRow[firstRow.length - 1]);
    if (firstRow.length >= 3 && maybeDate && Number.isFinite(maybeAmount)) {
      dateIdx = 0;
      titleIdx = 1;
      amountIdx = firstRow.length - 1;
      startLine = 0;
    } else {
      // Fallback por substring nos nomes de colunas
      if (dateIdx === -1) dateIdx = firstKeys.findIndex((k) => k.includes('dat'));
      if (titleIdx === -1) titleIdx = firstKeys.findIndex((k) => k.includes('tit') || k.includes('desc') || k.includes('estab') || k.includes('hist'));
      if (amountIdx === -1) amountIdx = firstKeys.findIndex((k) => k.includes('val') || k.includes('amoun') || k.includes('tot'));
    }
  }

  if (dateIdx === -1 || titleIdx === -1 || amountIdx === -1) {
    throw new Error('Formato CSV não reconhecido. Esperado cabeçalho com colunas de data, descrição e valor (ex: date,title,amount).');
  }

  const transactions = [];
  const ignoredPayments = [];
  let skippedRows = 0;

  for (let i = startLine; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    if (cols.length <= Math.max(dateIdx, titleIdx, amountIdx)) {
      skippedRows++;
      continue;
    }

    const data = parseDate(cols[dateIdx]);
    const descricao = String(cols[titleIdx] || '').trim();
    const amount = parseAmount(cols[amountIdx]);

    if (!data || !descricao || !Number.isFinite(amount) || amount === 0) {
      skippedRows++;
      continue;
    }

    if (isInvoicePaymentLine(descricao, amount)) {
      ignoredPayments.push({
        data,
        descricao,
        valor: Number(Math.abs(amount).toFixed(2))
      });
      continue;
    }

    const isEstorno = amount < 0;
    transactions.push({
      data,
      descricao,
      valor: Number(Math.abs(amount).toFixed(2)),
      tipo: isEstorno ? 'estorno' : 'saida'
    });
  }

  return { transactions, ignoredPayments, skippedRows };
}

module.exports = {
  parseInvoiceCsv,
  isCsvInvoiceFile,
  parseAmount,
  parseDate
};
