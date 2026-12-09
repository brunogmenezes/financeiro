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
