// Utilitário para incluir o saldo atual das contas nos relatórios exportados.
// O saldo atual de cada conta é mantido no campo `saldo_inicial` (atualizado pelo backend a cada lançamento).

const ORDEM_TIPOS = ['Conta Corrente', 'Conta Poupança', 'Conta Investimento', 'Dinheiro', 'Cartão de Crédito'];
const CARTAO = 'Cartão de Crédito';

const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v) => Number(v || 0).toFixed(2).replace('.', ',');

export const gerarResumoContas = (contas = []) => {
  const grupos = {};
  contas.forEach(c => {
    const tipo = c.tipo || 'Conta Corrente';
    if (!grupos[tipo]) grupos[tipo] = [];
    const saldo = Number(c.saldo_inicial) || 0;
    const limite = Number(c.limite_total) || 0;
    grupos[tipo].push({
      id: c.id,
      nome: c.nome || '-',
      tipo,
      saldo,
      limite: tipo === CARTAO ? limite : null,
      limiteDisponivel: tipo === CARTAO && limite > 0 ? limite + Math.min(saldo, 0) : null,
      diaVencimento: tipo === CARTAO ? (c.dia_vencimento || null) : null
    });
  });

  const tipos = Object.keys(grupos).sort((a, b) => {
    const ia = ORDEM_TIPOS.indexOf(a); const ib = ORDEM_TIPOS.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });

  const categorias = tipos.map(tipo => {
    const itens = grupos[tipo].sort((a, b) => a.nome.localeCompare(b.nome));
    return { tipo, contas: itens, subtotal: itens.reduce((s, c) => s + c.saldo, 0) };
  });

  const saldoDisponivel = categorias.filter(g => g.tipo !== CARTAO).reduce((s, g) => s + g.subtotal, 0);
  const saldoCartoes = categorias.filter(g => g.tipo === CARTAO).reduce((s, g) => s + g.subtotal, 0);

  return { categorias, saldoDisponivel, saldoCartoes, totalGeral: saldoDisponivel + saldoCartoes };
};

const linhaExtraCartao = (c, sep = ' | ') => {
  if (c.limite === null) return '';
  const partes = [];
  if (c.limite > 0) partes.push(`Limite: R$ ${fmt(c.limite)}`, `Disponível (estimado): R$ ${fmt(c.limiteDisponivel)}`);
  if (c.diaVencimento) partes.push(`Vence dia ${c.diaVencimento}`);
  return partes.join(sep);
};

export const saldosContasMarkdown = (contas) => {
  const r = gerarResumoContas(contas);
  if (r.categorias.length === 0) return '';
  let out = `### 🏦 Saldo Atual das Contas (por categoria)\n\n`;
  out += `| Categoria | Conta | Saldo Atual | Observações |\n`;
  out += `| :-------- | :---- | ----------: | :---------- |\n`;
  r.categorias.forEach(g => {
    g.contas.forEach(c => {
      out += `| ${g.tipo} | ${c.nome.replace(/\|/g, '-')} | R$ ${fmt(c.saldo)} | ${linhaExtraCartao(c, ' • ') || '-'} |\n`;
    });
    out += `| **Subtotal ${g.tipo}** | | **R$ ${fmt(g.subtotal)}** | |\n`;
  });
  out += `\n- **Saldo disponível (contas, poupança, investimentos e dinheiro):** R$ ${fmt(r.saldoDisponivel)}\n`;
  if (r.categorias.some(g => g.tipo === CARTAO)) {
    out += `- **Saldo nos cartões de crédito (negativo = fatura/dívida):** R$ ${fmt(r.saldoCartoes)}\n`;
    out += `- **Posição líquida (disponível + cartões):** R$ ${fmt(r.totalGeral)}\n`;
  }
  out += `- *Obs.: o saldo das contas já desconta as saídas pagas; saídas pendentes ainda não foram debitadas.*\n`;
  return out + `\n`;
};

export const saldosContasTexto = (contas) => {
  const r = gerarResumoContas(contas);
  if (r.categorias.length === 0) return '';
  const pad = (s, n, right = false) => {
    s = String(s ?? '');
    if (s.length >= n) return s.slice(0, n);
    return right ? ' '.repeat(n - s.length) + s : s + ' '.repeat(n - s.length);
  };
  let out = `SALDO ATUAL DAS CONTAS (POR CATEGORIA):\n`;
  r.categorias.forEach(g => {
    out += `\n[${g.tipo}]\n`;
    g.contas.forEach(c => {
      const extra = linhaExtraCartao(c);
      out += `  ${pad(c.nome, 28)} ${pad(`R$ ${fmt(c.saldo)}`, 18, true)}${extra ? `   ${extra}` : ''}\n`;
    });
    out += `  ${pad('Subtotal', 28)} ${pad(`R$ ${fmt(g.subtotal)}`, 18, true)}\n`;
  });
  out += `\nSaldo disponível (sem cartões): R$ ${fmt(r.saldoDisponivel)}\n`;
  if (r.categorias.some(g => g.tipo === CARTAO)) {
    out += `Saldo nos cartões (negativo = fatura/dívida): R$ ${fmt(r.saldoCartoes)}\n`;
    out += `Posição líquida: R$ ${fmt(r.totalGeral)}\n`;
  }
  return out + `\n`;
};

export const saldosContasCsv = (contas) => {
  const r = gerarResumoContas(contas);
  if (r.categorias.length === 0) return '';
  const esc = (v) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  let out = `SALDO ATUAL DAS CONTAS\n`;
  out += `Categoria;Conta;Saldo Atual;Limite;Limite Disponível (estimado);Dia Vencimento\n`;
  r.categorias.forEach(g => {
    g.contas.forEach(c => {
      out += `${esc(g.tipo)};${esc(c.nome)};${num(c.saldo)};${c.limite !== null ? num(c.limite) : ''};${c.limiteDisponivel !== null ? num(c.limiteDisponivel) : ''};${c.diaVencimento || ''}\n`;
    });
    out += `${esc(`Subtotal ${g.tipo}`)};;${num(g.subtotal)};;;\n`;
  });
  out += `Saldo disponível (sem cartões);;${num(r.saldoDisponivel)};;;\n`;
  if (r.categorias.some(g => g.tipo === CARTAO)) {
    out += `Saldo nos cartões (negativo = dívida);;${num(r.saldoCartoes)};;;\n`;
    out += `Posição líquida;;${num(r.totalGeral)};;;\n`;
  }
  return out;
};

// --- Composição de Carteira de Investimentos (B3 / Renda Fixa / Outros) ---

const LABELS_CLASSE_ATIVO = {
  acao: 'Ação (B3)',
  fii: 'FII (B3)',
  etf: 'ETF (B3)',
  bdr: 'BDR (B3)',
  tesouro: 'Tesouro Direto',
  renda_fixa: 'Renda Fixa',
  fundo: 'Fundo',
  cripto: 'Cripto',
  outro: 'Outro'
};

const labelClasse = (tipo) => LABELS_CLASSE_ATIVO[tipo] || tipo || 'Outro';

const fmtQtd = (v) => {
  const n = Number(v || 0);
  if (Number.isInteger(n)) return n.toLocaleString('pt-BR');
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
};

export const gerarResumoInvestimentos = (investimentos = []) => {
  if (!Array.isArray(investimentos) || investimentos.length === 0) {
    return { itens: [], porClasse: [], totalAplicado: 0, totalAtual: 0, resultado: 0, rentabilidadePercent: 0 };
  }

  let totalAplicado = 0;
  let totalAtual = 0;
  const classesMap = {};

  const itens = investimentos.map(a => {
    const qtd = Number(a.quantidade) || 0;
    const pm = Number(a.preco_medio) || 0;
    const pa = Number(a.preco_atual) > 0 ? Number(a.preco_atual) : pm;
    const aplicado = qtd * pm;
    const atual = qtd * pa;
    const resultado = atual - aplicado;
    const rentabilidadePercent = aplicado > 0 ? (resultado / aplicado) * 100 : 0;

    totalAplicado += aplicado;
    totalAtual += atual;

    const classe = a.tipo_ativo || 'outro';
    classesMap[classe] = (classesMap[classe] || 0) + atual;

    return {
      id: a.id,
      conta: a.conta_nome || 'Conta Investimento',
      classe,
      classeLabel: labelClasse(classe),
      ticker: a.ticker || '-',
      nome: a.nome || a.ticker || '-',
      quantidade: qtd,
      precoMedio: pm,
      precoAtual: pa,
      valorAplicado: aplicado,
      valorAtual: atual,
      resultado,
      rentabilidadePercent: Number(rentabilidadePercent.toFixed(2)),
      taxaRentabilidade: a.taxa_rentabilidade || null,
      dataVencimento: a.data_vencimento ? String(a.data_vencimento).split('T')[0] : null
    };
  });

  const porClasse = Object.entries(classesMap)
    .map(([classe, valorAtual]) => ({
      classe,
      classeLabel: labelClasse(classe),
      valorAtual,
      percentual: totalAtual > 0 ? Number(((valorAtual / totalAtual) * 100).toFixed(2)) : 0
    }))
    .sort((a, b) => b.valorAtual - a.valorAtual);

  const resultado = totalAtual - totalAplicado;
  const rentabilidadePercent = totalAplicado > 0 ? Number(((resultado / totalAplicado) * 100).toFixed(2)) : 0;

  return { itens, porClasse, totalAplicado, totalAtual, resultado, rentabilidadePercent };
};

export const carteiraInvestimentosMarkdown = (investimentos = []) => {
  const r = gerarResumoInvestimentos(investimentos);
  if (r.itens.length === 0) return '';

  let out = `### 📈 Composição da Carteira de Investimentos (B3 & Outros)\n\n`;
  out += `| Conta | Classe | Ticker | Ativo | Qtd | Preço Médio | Preço Atual | Aplicado | Valor Atual | Rentabilidade |\n`;
  out += `| :---- | :----- | :----- | :---- | --: | ----------: | ----------: | -------: | ----------: | ------------: |\n`;
  r.itens.forEach(i => {
    const sinal = i.resultado >= 0 ? '+' : '';
    const extra = [i.taxaRentabilidade, i.dataVencimento ? `Venc. ${i.dataVencimento}` : null].filter(Boolean).join(' • ');
    const nomeCol = (extra ? `${i.nome} (${extra})` : i.nome).replace(/\|/g, '-');
    out += `| ${i.conta.replace(/\|/g, '-')} | ${i.classeLabel} | ${i.ticker} | ${nomeCol} | ${fmtQtd(i.quantidade)} | R$ ${fmt(i.precoMedio)} | R$ ${fmt(i.precoAtual)} | R$ ${fmt(i.valorAplicado)} | R$ ${fmt(i.valorAtual)} | ${sinal}R$ ${fmt(i.resultado)} (${sinal}${i.rentabilidadePercent.toFixed(2)}%) |\n`;
  });

  const sinalTot = r.resultado >= 0 ? '+' : '';
  out += `\n- **Total Aplicado:** R$ ${fmt(r.totalAplicado)} | **Valor Atual:** R$ ${fmt(r.totalAtual)} | **Resultado:** ${sinalTot}R$ ${fmt(r.resultado)} (${sinalTot}${r.rentabilidadePercent.toFixed(2)}%)\n`;
  out += `- **Alocação por Classe:** ${r.porClasse.map(c => `${c.classeLabel}: ${c.percentual.toFixed(1)}% (R$ ${fmt(c.valorAtual)})`).join(' | ')}\n\n`;
  return out;
};

export const carteiraInvestimentosTexto = (investimentos = []) => {
  const r = gerarResumoInvestimentos(investimentos);
  if (r.itens.length === 0) return '';

  const pad = (s, n, right = false) => {
    s = String(s ?? '');
    if (s.length >= n) return s.slice(0, n);
    return right ? ' '.repeat(n - s.length) + s : s + ' '.repeat(n - s.length);
  };

  let out = `COMPOSIÇÃO DA CARTEIRA DE INVESTIMENTOS:\n`;
  out += `${pad('CONTA', 18)} | ${pad('CLASSE', 14)} | ${pad('TICKER', 8)} | ${pad('ATIVO', 24)} | ${pad('QTD', 8, true)} | ${pad('VALOR ATUAL', 15, true)} | ${pad('RENTAB.', 10, true)}\n`;
  r.itens.forEach(i => {
    const sinal = i.rentabilidadePercent >= 0 ? '+' : '';
    out += `${pad(i.conta, 18)} | ${pad(i.classeLabel, 14)} | ${pad(i.ticker, 8)} | ${pad(i.nome, 24)} | ${pad(fmtQtd(i.quantidade), 8, true)} | ${pad(`R$ ${fmt(i.valorAtual)}`, 15, true)} | ${pad(`${sinal}${i.rentabilidadePercent.toFixed(2)}%`, 10, true)}\n`;
  });
  const sinalTot = r.resultado >= 0 ? '+' : '';
  out += `Total Aplicado: R$ ${fmt(r.totalAplicado)} | Valor Atual: R$ ${fmt(r.totalAtual)} | Resultado: ${sinalTot}R$ ${fmt(r.resultado)} (${sinalTot}${r.rentabilidadePercent.toFixed(2)}%)\n`;
  out += `Alocação: ${r.porClasse.map(c => `${c.classeLabel}: ${c.percentual.toFixed(1)}%`).join(' | ')}\n\n`;
  return out;
};

export const carteiraInvestimentosCsv = (investimentos = []) => {
  const r = gerarResumoInvestimentos(investimentos);
  if (r.itens.length === 0) return '';

  const esc = (v) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  let out = `CARTEIRA DE INVESTIMENTOS\n`;
  out += `Conta;Classe;Ticker;Ativo;Quantidade;Preço Médio;Preço Atual;Valor Aplicado;Valor Atual;Resultado (R$);Rentabilidade (%);Taxa/Indexador;Vencimento\n`;
  r.itens.forEach(i => {
    out += `${esc(i.conta)};${esc(i.classeLabel)};${esc(i.ticker)};${esc(i.nome)};${String(i.quantidade).replace('.', ',')};${num(i.precoMedio)};${num(i.precoAtual)};${num(i.valorAplicado)};${num(i.valorAtual)};${num(i.resultado)};${num(i.rentabilidadePercent)};${esc(i.taxaRentabilidade || '')};${esc(i.dataVencimento || '')}\n`;
  });
  out += `TOTAL CARTEIRA;;;;;;;${num(r.totalAplicado)};${num(r.totalAtual)};${num(r.resultado)};${num(r.rentabilidadePercent)};;\n`;
  return out;
};
