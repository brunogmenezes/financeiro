import React, { useState, useMemo, useEffect } from 'react';
import './ExportLancamentosModal.css';
import {
  gerarResumoContas,
  saldosContasMarkdown,
  saldosContasTexto,
  saldosContasCsv,
  gerarResumoInvestimentos,
  carteiraInvestimentosMarkdown,
  carteiraInvestimentosTexto,
  carteiraInvestimentosCsv
} from '../utils/saldosContas';

const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

// Mesma regra usada no filtro de mês da página de Lançamentos
const getMesKey = (dateStr) => {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const formatMesLabel = (key) => {
  const [ano, mes] = key.split('-');
  return `${MESES_ABREV[parseInt(mes, 10) - 1]}/${ano}`;
};

function ExportLancamentosModal({
  isOpen,
  onClose,
  lancamentos = [], // lançamentos com os demais filtros aplicados (sem o filtro de mês)
  todosLancamentos = [], // todos os lançamentos do usuário (para incluir pagamentos de fatura mesmo com filtros)
  filterMes = 'TODOS',
  filterTipo = 'TODOS',
  filterCategoria = 'TODAS',
  filterConta = 'TODAS',
  filterAtraso = false,
  contas = [],
  investimentos = [],
  totais = {},
  onToast = () => {}
}) {
  const [formatType, setFormatType] = useState('markdown'); // 'markdown', 'aligned', 'csv', 'json'
  const [includeAiPrompt, setIncludeAiPrompt] = useState(true);
  const [includeTotals, setIncludeTotals] = useState(true);
  const [includeSaldos, setIncludeSaldos] = useState(true);
  const [includeInvestimentos, setIncludeInvestimentos] = useState(true);
  const [includePagamentoFatura, setIncludePagamentoFatura] = useState(true);
  const [copied, setCopied] = useState(false);
  const [selectedMeses, setSelectedMeses] = useState([]);

  // Base de lançamentos combinando os filtrados com pagamentos de fatura (quando habilitado)
  const lancamentosBase = useMemo(() => {
    const mapa = new Map();
    const getKey = (l, idx) => l.id ?? `${l.data}-${l.tipo}-${l.valor}-${l.descricao}-${idx}`;

    lancamentos.forEach((l, idx) => {
      if (!includePagamentoFatura && l.tipo === 'pagamento_fatura') return;
      mapa.set(getKey(l, idx), l);
    });

    if (includePagamentoFatura) {
      const fontePagamentos = todosLancamentos.length > 0 ? todosLancamentos : lancamentos;
      fontePagamentos.forEach((l, idx) => {
        if (l.tipo !== 'pagamento_fatura') return;
        if (filterConta && filterConta !== 'TODAS') {
          const matchConta = String(l.conta_id) === String(filterConta) || String(l.conta_destino_id) === String(filterConta);
          if (!matchConta) return;
        }
        const key = getKey(l, idx);
        if (!mapa.has(key)) {
          mapa.set(key, l);
        }
      });
    }

    return Array.from(mapa.values());
  }, [lancamentos, todosLancamentos, includePagamentoFatura, filterConta]);

  // Meses disponíveis (mais recente primeiro)
  const mesesDisponiveis = useMemo(
    () => [...new Set(lancamentosBase.map(l => getMesKey(l.data)))].sort().reverse(),
    [lancamentosBase]
  );

  // Ao abrir, pré-seleciona o mês do filtro atual (ou todos)
  useEffect(() => {
    if (!isOpen) return;
    if (filterMes !== 'TODOS' && mesesDisponiveis.includes(filterMes)) {
      setSelectedMeses([filterMes]);
    } else {
      setSelectedMeses(mesesDisponiveis);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const mesesOrdenados = useMemo(() => [...selectedMeses].sort(), [selectedMeses]);

  const toggleMes = (mes) => {
    setSelectedMeses(prev => prev.includes(mes) ? prev.filter(m => m !== mes) : [...prev, mes]);
  };

  const selecionarUltimos = (n) => setSelectedMeses(mesesDisponiveis.slice(0, n));

  const lancamentosSelecionados = useMemo(
    () => lancamentosBase
      .filter(l => selectedMeses.includes(getMesKey(l.data)))
      .sort((a, b) => new Date(a.data) - new Date(b.data)),
    [lancamentosBase, selectedMeses]
  );

  const formatDataBr = (dateStr) => {
    if (!dateStr) return '-';
    try {
      const parts = dateStr.split('T')[0].split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      const d = new Date(dateStr);
      return d.toLocaleDateString('pt-BR');
    } catch {
      return dateStr;
    }
  };

  const formatMoeda = (val) => {
    return parseFloat(val || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  const formatTipoLabel = (tipo) => {
    switch (tipo) {
      case 'entrada': return 'Entrada';
      case 'saida': return 'Saída';
      case 'transferencia': return 'Transferência';
      case 'pagamento_fatura': return 'Pagamento Fatura';
      case 'estorno': return 'Estorno';
      case 'neutro': return 'Neutro';
      default: return tipo || '-';
    }
  };

  const formatSituacao = (l) => {
    if (l.tipo === 'entrada') {
      return l.pago ? 'Recebido' : 'A Receber';
    }
    if (l.tipo === 'estorno') {
      return 'Estornado';
    }
    if (l.tipo === 'transferencia') {
      return 'Transferido';
    }
    if (l.tipo === 'pagamento_fatura') {
      return 'Pago (Fatura)';
    }
    if (l.tipo === 'saida') {
      if (l.conta_tipo === 'Cartão de Crédito') {
        return l.pago ? 'Pago' : 'Fatura Aberta';
      }
      return l.pago ? 'Pago' : 'Não Pago';
    }
    return l.pago ? 'Pago' : 'Não Pago';
  };

  const formatContaNome = (l) => {
    const contaOrigemNome = l.conta_nome || contas.find(c => Number(c.id) === Number(l.conta_id))?.nome || 'Conta';
    if ((l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') && l.conta_destino_id) {
      const contaDestino = contas.find(c => Number(c.id) === Number(l.conta_destino_id));
      const nomeDestino = contaDestino ? contaDestino.nome : 'Conta Destino';
      return `${contaOrigemNome} ➔ ${nomeDestino}`;
    }
    return l.conta_nome || contaOrigemNome || '-';
  };

  const getFiltroLabel = () => {
    const filtrosAplicados = [];
    if (mesesOrdenados.length === 0) {
      filtrosAplicados.push('Meses: nenhum selecionado');
    } else if (mesesOrdenados.length === 1) {
      filtrosAplicados.push(`Mês: ${formatMesLabel(mesesOrdenados[0])}`);
    } else {
      filtrosAplicados.push(`Meses (${mesesOrdenados.length}): ${mesesOrdenados.map(formatMesLabel).join(', ')}`);
    }

    if (filterTipo && filterTipo !== 'TODOS') filtrosAplicados.push(`Tipo: ${formatTipoLabel(filterTipo)}`);
    if (filterConta && filterConta !== 'TODAS') {
      const contaObj = contas.find(c => String(c.id) === String(filterConta));
      filtrosAplicados.push(`Conta: ${contaObj ? contaObj.nome : filterConta}`);
    }
    if (filterCategoria && filterCategoria !== 'TODAS') filtrosAplicados.push(`Categoria Selecionada`);
    if (filterAtraso) filtrosAplicados.push(`Apenas Lançamentos em Atraso`);
    if (
      includePagamentoFatura &&
      ((filterTipo && filterTipo !== 'TODOS' && filterTipo !== 'pagamento_fatura') ||
        (filterCategoria && filterCategoria !== 'TODAS') ||
        filterAtraso)
    ) {
      filtrosAplicados.push(`+ Pagamentos de Fatura`);
    }

    return filtrosAplicados.join(' | ');
  };

  // Preparar dados estruturados
  const dadosExportacao = useMemo(() => {
    return lancamentosSelecionados.map(l => {
      const contaDestino = l.conta_destino_id
        ? contas.find(c => Number(c.id) === Number(l.conta_destino_id))
        : null;
      return {
        mes: getMesKey(l.data),
        data: formatDataBr(l.data),
        tipo: formatTipoLabel(l.tipo),
        descricao: l.descricao || '-',
        conta: formatContaNome(l),
        contaDestinoNome: contaDestino ? contaDestino.nome : null,
        categoria: l.categoria_nome || '-',
        subcategoria: l.subcategoria_nome || '-',
        tipoRaw: l.tipo,
        pago: !!l.pago,
        valorNumero: parseFloat(l.valor || 0),
        valorFormatado: `R$ ${formatMoeda(l.valor)}`,
        situacao: formatSituacao(l)
      };
    });
  }, [lancamentosSelecionados, contas]);

  // Gerar texto exportável
  const exportText = useMemo(() => {
    if (!dadosExportacao || dadosExportacao.length === 0) {
      return 'Nenhum lançamento encontrado para os filtros selecionados.';
    }

    const dataHoraExtracao = new Date().toLocaleString('pt-BR');
    const isEntrada = (d) => d.tipoRaw === 'entrada' || d.tipoRaw === 'estorno';
    const isSaida = (d) => d.tipoRaw === 'saida';
    const isPagamentoFatura = (d) => d.tipoRaw === 'pagamento_fatura';
    const soma = (arr) => arr.reduce((s, d) => s + d.valorNumero, 0);
    const totalEntradas = totais.totalEntradas ?? soma(dadosExportacao.filter(isEntrada));
    const totalSaidas = totais.totalSaidas ?? soma(dadosExportacao.filter(isSaida));
    const totalSaidasPagos = totais.totalSaidasPagos ?? soma(dadosExportacao.filter(d => isSaida(d) && d.pago));
    const totalSaidasPendentes = totais.totalSaidasPendentes ?? soma(dadosExportacao.filter(d => isSaida(d) && !d.pago));
    const pagamentosFatura = dadosExportacao.filter(isPagamentoFatura);
    const totalPagamentosFatura = soma(pagamentosFatura);
    const saldoPeriodo = totalEntradas - totalSaidas;

    // Agrupar pagamentos de fatura por cartão de crédito de destino
    const pagamentosPorCartaoMap = new Map();
    pagamentosFatura.forEach(p => {
      const cartaoNome = p.contaDestinoNome || 'Cartão de Crédito';
      const atual = pagamentosPorCartaoMap.get(cartaoNome) || { cartao: cartaoNome, total: 0, quantidade: 0 };
      atual.total += p.valorNumero;
      atual.quantidade += 1;
      pagamentosPorCartaoMap.set(cartaoNome, atual);
    });
    const pagamentosFaturaPorCartao = Array.from(pagamentosPorCartaoMap.values()).sort((a, b) => a.cartao.localeCompare(b.cartao));

    // Resumo mês a mês (útil quando há mais de um mês selecionado)
    const multiMes = mesesOrdenados.length > 1;
    const resumoMensal = mesesOrdenados.map(mes => {
      const doMes = dadosExportacao.filter(d => d.mes === mes);
      const entradas = soma(doMes.filter(isEntrada));
      const saidas = soma(doMes.filter(isSaida));
      return {
        mes,
        label: formatMesLabel(mes),
        lancamentos: doMes.length,
        entradas,
        saidas,
        saidasPendentes: soma(doMes.filter(d => isSaida(d) && !d.pago)),
        pagamentosFatura: soma(doMes.filter(isPagamentoFatura)),
        saldo: entradas - saidas
      };
    });
    const mediaEntradas = resumoMensal.length ? totalEntradas / resumoMensal.length : 0;
    const mediaSaidas = resumoMensal.length ? totalSaidas / resumoMensal.length : 0;

    let output = '';

    if (formatType === 'markdown') {
      if (includeAiPrompt) {
        output += `# 📊 RELATÓRIO FINANCEIRO PARA AVALIAÇÃO DE IA\n\n`;
        output += `**Data da Extração:** ${dataHoraExtracao}\n`;
        output += `**Filtro Aplicado:** ${getFiltroLabel()}\n`;
        output += `**Total de Lançamentos:** ${dadosExportacao.length}\n\n`;
      }

      if (includeTotals) {
        output += `### 📌 Resumo Financeiro do Período\n`;
        output += `- **Total de Entradas:** R$ ${formatMoeda(totalEntradas)}\n`;
        output += `- **Total de Saídas:** R$ ${formatMoeda(totalSaidas)}\n`;
        output += `  - *Saídas Pagas:* R$ ${formatMoeda(totalSaidasPagos)}\n`;
        output += `  - *Saídas Pendentes (Não Pagas):* R$ ${formatMoeda(totalSaidasPendentes)}\n`;
        if (totalPagamentosFatura > 0) {
          output += `- **Pagamentos de Fatura de Cartão no Período:** R$ ${formatMoeda(totalPagamentosFatura)} *(valores já pagos para abater faturas; não somados em Total de Saídas para evitar duplicidade)*\n`;
          pagamentosFaturaPorCartao.forEach(p => {
            output += `  - *${p.cartao}:* R$ ${formatMoeda(p.total)} (${p.quantidade} ${p.quantidade === 1 ? 'pagamento' : 'pagamentos'})\n`;
          });
        }
        output += `- **Saldo Líquido do Período:** R$ ${formatMoeda(saldoPeriodo)}\n\n`;

        if (multiMes) {
          output += `### 📅 Resumo Mês a Mês\n\n`;
          if (totalPagamentosFatura > 0) {
            output += `| Mês | Lançamentos | Entradas | Saídas | Saídas Pendentes | Pag. Fatura | Saldo |\n`;
            output += `| :-- | ----------: | -------: | -----: | ---------------: | ----------: | ----: |\n`;
            resumoMensal.forEach(r => {
              output += `| ${r.label} | ${r.lancamentos} | R$ ${formatMoeda(r.entradas)} | R$ ${formatMoeda(r.saidas)} | R$ ${formatMoeda(r.saidasPendentes)} | R$ ${formatMoeda(r.pagamentosFatura)} | R$ ${formatMoeda(r.saldo)} |\n`;
            });
          } else {
            output += `| Mês | Lançamentos | Entradas | Saídas | Saídas Pendentes | Saldo |\n`;
            output += `| :-- | ----------: | -------: | -----: | ---------------: | ----: |\n`;
            resumoMensal.forEach(r => {
              output += `| ${r.label} | ${r.lancamentos} | R$ ${formatMoeda(r.entradas)} | R$ ${formatMoeda(r.saidas)} | R$ ${formatMoeda(r.saidasPendentes)} | R$ ${formatMoeda(r.saldo)} |\n`;
            });
          }
          output += `\n- **Média mensal de Entradas:** R$ ${formatMoeda(mediaEntradas)}\n`;
          output += `- **Média mensal de Saídas:** R$ ${formatMoeda(mediaSaidas)}\n\n`;
        }
      }

      if (includeSaldos) output += saldosContasMarkdown(contas);
      if (includeInvestimentos && investimentos.length > 0) output += carteiraInvestimentosMarkdown(investimentos);

      output += `### 📋 Tabela de Lançamentos\n\n`;
      output += `| Data | Tipo | Descrição | Conta | Categoria | Subcategoria | Valor | Situação |\n`;
      output += `| :--- | :--- | :-------- | :---- | :-------- | :----------- | ----: | :------- |\n`;

      dadosExportacao.forEach(row => {
        // Escapar pipes no markdown
        const desc = row.descricao.replace(/\|/g, '-');
        const conta = row.conta.replace(/\|/g, '-');
        const cat = row.categoria.replace(/\|/g, '-');
        const subCat = row.subcategoria.replace(/\|/g, '-');
        output += `| ${row.data} | ${row.tipo} | ${desc} | ${conta} | ${cat} | ${subCat} | ${row.valorFormatado} | ${row.situacao} |\n`;
      });

      if (includeAiPrompt) {
        output += `\n---\n`;
        output += `### 🤖 Instruções para a IA:\n`;
        output += `Por favor, atue como um consultor financeiro especialista. Analise os lançamentos e métricas financeiras acima e responda de forma estruturada:\n`;
        output += `1. **Diagnóstico da Saúde Financeira**: Avalie se o orçamento está saudável, equilibrado ou em risco.\n`;
        output += `2. **Principais Centros de Custo**: Aponte para onde está indo o dinheiro e as principais categorias de despesas.\n`;
        output += `3. **Alertas & Riscos**: Identifique pendências, pagamentos não realizados e riscos de fluxo de caixa. Considere os lançamentos do tipo **Pagamento Fatura** como pagamentos já efetuados para abater a fatura do cartão de crédito de destino (evitando cobrar novamente valores já pagos).\n`;
        output += `4. **Plano de Ação Prático**: Dê 3 a 5 recomendações práticas e objetivas para cortar gastos supérfluos, equilibrar contas e economizar mais.\n`;
        if (multiMes) {
          output += `5. **Evolução entre os Meses**: Compare os meses, aponte tendências (gastos crescendo/caindo), despesas recorrentes e meses atípicos, e sugira a melhor ordem/estratégia de pagamento para os próximos meses.\n`;
        }
        if (includeSaldos) {
          output += `${multiMes ? 6 : 5}. **Uso dos Saldos Atuais**: Considerando o saldo atual de cada conta (por categoria), as faturas dos cartões e os pagamentos de fatura já realizados, diga se consigo quitar as saídas pendentes, de qual conta pagar cada uma e em que ordem, preservando uma reserva mínima.\n`;
        }
        if (includeInvestimentos && investimentos.length > 0) {
          const nextNum = 5 + (multiMes ? 1 : 0) + (includeSaldos ? 1 : 0);
          output += `${nextNum}. **Análise da Carteira de Investimentos**: Avalie a diversificação por classe de ativo, concentração em ativos individuais e rentabilidade da carteira apresentada, sugerindo ajustes alinhados ao fluxo de caixa e reserva de emergência.\n`;
        }
      }
    } else if (formatType === 'aligned') {
      // Texto Tabular com colunas com largura alinhada
      const colWidths = {
        data: 10,
        tipo: 16,
        descricao: 32,
        conta: 20,
        categoria: 18,
        subcategoria: 16,
        valor: 16,
        situacao: 16
      };

      // Ajustar larguras dinamicamente para não truncar dados importantes
      dadosExportacao.forEach(r => {
        if (r.descricao.length > colWidths.descricao) colWidths.descricao = Math.min(50, r.descricao.length);
        if (r.conta.length > colWidths.conta) colWidths.conta = Math.min(34, r.conta.length);
        if (r.categoria.length > colWidths.categoria) colWidths.categoria = Math.min(25, r.categoria.length);
        if (r.subcategoria.length > colWidths.subcategoria) colWidths.subcategoria = Math.min(25, r.subcategoria.length);
      });

      const pad = (str, len, alignRight = false) => {
        const s = String(str || '');
        if (s.length >= len) return s.slice(0, len);
        const spaces = ' '.repeat(len - s.length);
        return alignRight ? spaces + s : s + spaces;
      };

      const lineDivider = '-'.repeat(
        colWidths.data + colWidths.tipo + colWidths.descricao + colWidths.conta +
        colWidths.categoria + colWidths.subcategoria + colWidths.valor + colWidths.situacao + 21
      );

      if (includeAiPrompt) {
        output += `========================================================================================\n`;
        output += `RELATÓRIO FINANCEIRO PARA AVALIAÇÃO DE IA\n`;
        output += `Data da Extração: ${dataHoraExtracao}\n`;
        output += `Filtro Aplicado: ${getFiltroLabel()}\n`;
        output += `Total de Registros: ${dadosExportacao.length}\n`;
        output += `========================================================================================\n\n`;
      }

      if (includeTotals) {
        output += `RESUMO FINANCEIRO:\n`;
        output += `Entradas: R$ ${formatMoeda(totalEntradas)} | Saídas: R$ ${formatMoeda(totalSaidas)} (Pagas: R$ ${formatMoeda(totalSaidasPagos)} | Pendentes: R$ ${formatMoeda(totalSaidasPendentes)}) | Saldo: R$ ${formatMoeda(saldoPeriodo)}\n`;
        if (totalPagamentosFatura > 0) {
          output += `Pagamentos de Fatura (já abatidos dos cartões): R$ ${formatMoeda(totalPagamentosFatura)} -> ${pagamentosFaturaPorCartao.map(p => `${p.cartao}: R$ ${formatMoeda(p.total)}`).join(' | ')}\n`;
        }
        output += `\n`;
        if (multiMes) {
          output += `RESUMO MÊS A MÊS:\n`;
          if (totalPagamentosFatura > 0) {
            output += `${pad('MÊS', 9)} | ${pad('QTD', 5, true)} | ${pad('ENTRADAS', 16, true)} | ${pad('SAÍDAS', 16, true)} | ${pad('PENDENTES', 16, true)} | ${pad('PAG. FATURA', 16, true)} | ${pad('SALDO', 16, true)}\n`;
            resumoMensal.forEach(r => {
              output += `${pad(r.label, 9)} | ${pad(r.lancamentos, 5, true)} | ${pad(`R$ ${formatMoeda(r.entradas)}`, 16, true)} | ${pad(`R$ ${formatMoeda(r.saidas)}`, 16, true)} | ${pad(`R$ ${formatMoeda(r.saidasPendentes)}`, 16, true)} | ${pad(`R$ ${formatMoeda(r.pagamentosFatura)}`, 16, true)} | ${pad(`R$ ${formatMoeda(r.saldo)}`, 16, true)}\n`;
            });
          } else {
            output += `${pad('MÊS', 9)} | ${pad('QTD', 5, true)} | ${pad('ENTRADAS', 16, true)} | ${pad('SAÍDAS', 16, true)} | ${pad('PENDENTES', 16, true)} | ${pad('SALDO', 16, true)}\n`;
            resumoMensal.forEach(r => {
              output += `${pad(r.label, 9)} | ${pad(r.lancamentos, 5, true)} | ${pad(`R$ ${formatMoeda(r.entradas)}`, 16, true)} | ${pad(`R$ ${formatMoeda(r.saidas)}`, 16, true)} | ${pad(`R$ ${formatMoeda(r.saidasPendentes)}`, 16, true)} | ${pad(`R$ ${formatMoeda(r.saldo)}`, 16, true)}\n`;
            });
          }
          output += `Média mensal -> Entradas: R$ ${formatMoeda(mediaEntradas)} | Saídas: R$ ${formatMoeda(mediaSaidas)}\n\n`;
        }
      }

      if (includeSaldos) output += saldosContasTexto(contas);
      if (includeInvestimentos && investimentos.length > 0) output += carteiraInvestimentosTexto(investimentos);

      output += `${pad('DATA', colWidths.data)} | ${pad('TIPO', colWidths.tipo)} | ${pad('DESCRIÇÃO', colWidths.descricao)} | ${pad('CONTA', colWidths.conta)} | ${pad('CATEGORIA', colWidths.categoria)} | ${pad('SUBCATEGORIA', colWidths.subcategoria)} | ${pad('VALOR (R$)', colWidths.valor, true)} | ${pad('SITUAÇÃO', colWidths.situacao)}\n`;
      output += `${lineDivider}\n`;

      dadosExportacao.forEach(r => {
        output += `${pad(r.data, colWidths.data)} | ${pad(r.tipo, colWidths.tipo)} | ${pad(r.descricao, colWidths.descricao)} | ${pad(r.conta, colWidths.conta)} | ${pad(r.categoria, colWidths.categoria)} | ${pad(r.subcategoria, colWidths.subcategoria)} | ${pad(r.valorFormatado, colWidths.valor, true)} | ${pad(r.situacao, colWidths.situacao)}\n`;
      });
      output += `${lineDivider}\n`;

      if (includeAiPrompt) {
        output += `\nINSTRUÇÃO PARA A IA:\n`;
        output += `Analise a saúde financeira acima com base nos dados alinhados. Forneça diagnóstico, alertas de contas pendentes e dicas de economia.\n`;
        output += `Considere os lançamentos do tipo Pagamento Fatura como pagamentos já efetuados para abater a fatura de cada cartão de crédito.\n`;
        if (includeSaldos) output += `Use o saldo atual das contas para indicar se é possível quitar as pendências, de qual conta pagar e em que ordem.\n`;
        if (includeInvestimentos && investimentos.length > 0) output += `Avalie também a composição, diversificação e rentabilidade da carteira de investimentos.\n`;
      }
    } else if (formatType === 'csv') {
      // CSV com delimitador ; e UTF-8
      const escapeCsv = (val) => {
        const s = String(val || '');
        if (s.includes(';') || s.includes('"') || s.includes('\n')) {
          return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
      };

      const num = (v) => Number(v || 0).toFixed(2).replace('.', ',');

      output += `Data;Tipo;Descrição;Conta;Categoria;Subcategoria;Entrada;Saída;Valor;Situação\n`;
      dadosExportacao.forEach(r => {
        const entrada = isEntrada(r) ? num(r.valorNumero) : '';
        const saida = isSaida(r) ? num(r.valorNumero) : '';
        output += `${escapeCsv(r.data)};${escapeCsv(r.tipo)};${escapeCsv(r.descricao)};${escapeCsv(r.conta)};${escapeCsv(r.categoria)};${escapeCsv(r.subcategoria)};${entrada};${saida};${num(r.valorNumero)};${escapeCsv(r.situacao)}\n`;
      });

      if (includeTotals) {
        output += `\n`;
        output += `RESUMO;${escapeCsv(getFiltroLabel())}\n`;
        output += `Total de Entradas;${num(totalEntradas)}\n`;
        output += `Total de Saídas;${num(totalSaidas)}\n`;
        output += `Saídas Pagas;${num(totalSaidasPagos)}\n`;
        output += `Saídas Pendentes;${num(totalSaidasPendentes)}\n`;
        if (totalPagamentosFatura > 0) {
          output += `Pagamentos de Fatura (Total);${num(totalPagamentosFatura)}\n`;
          pagamentosFaturaPorCartao.forEach(p => {
            output += `Pagamento Fatura - ${escapeCsv(p.cartao)};${num(p.total)}\n`;
          });
        }
        output += `Saldo (Entradas - Saídas);${num(saldoPeriodo)}\n`;
        if (multiMes) {
          output += `\n`;
          output += `RESUMO MÊS A MÊS\n`;
          output += `Mês;Lançamentos;Entradas;Saídas;Saídas Pendentes;Pagamentos de Fatura;Saldo\n`;
          resumoMensal.forEach(r => {
            output += `${r.label};${r.lancamentos};${num(r.entradas)};${num(r.saidas)};${num(r.saidasPendentes)};${num(r.pagamentosFatura)};${num(r.saldo)}\n`;
          });
          output += `Média mensal;;${num(mediaEntradas)};${num(mediaSaidas)};;;\n`;
        }
      }

      if (includeSaldos) {
        const blocoSaldos = saldosContasCsv(contas);
        if (blocoSaldos) output += `\n${blocoSaldos}`;
      }

      if (includeInvestimentos && investimentos.length > 0) {
        const blocoInv = carteiraInvestimentosCsv(investimentos);
        if (blocoInv) output += `\n${blocoInv}`;
      }
    } else if (formatType === 'json') {
      const payload = {
        meta: {
          dataExtracao: dataHoraExtracao,
          filtro: getFiltroLabel(),
          totalRegistros: dadosExportacao.length,
          resumo: {
            totalEntradas,
            totalSaidas,
            totalSaidasPagos,
            totalSaidasPendentes,
            totalPagamentosFatura,
            pagamentosFaturaPorCartao,
            saldoPeriodo
          },
          meses: mesesOrdenados,
          resumoMensal: resumoMensal.map(({ label, ...r }) => ({ ...r, mesLabel: label }))
        },
        ...(includeSaldos ? { saldosContas: gerarResumoContas(contas) } : {}),
        ...(includeInvestimentos && investimentos.length > 0 ? { carteiraInvestimentos: gerarResumoInvestimentos(investimentos) } : {}),
        lancamentos: dadosExportacao
      };
      output = JSON.stringify(payload, null, 2);
    }

    return output;
  }, [dadosExportacao, mesesOrdenados, formatType, includeAiPrompt, includeTotals, includeSaldos, includeInvestimentos, includePagamentoFatura, contas, investimentos, totais, filterMes, filterTipo, filterConta, filterCategoria, filterAtraso]);

  if (!isOpen) return null;

  const getArquivoSufixo = () => {
    if (mesesOrdenados.length === 0) return 'vazio';
    if (mesesOrdenados.length === 1) return mesesOrdenados[0];
    return `${mesesOrdenados[0]}_a_${mesesOrdenados[mesesOrdenados.length - 1]}`;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      onToast('Dados copiados para a área de transferência! Cole na sua IA 🚀', 'success');
      setTimeout(() => setCopied(false), 3000);
    } catch (err) {
      // Fallback para navegadores sem API Clipboard ativa
      try {
        const textarea = document.createElement('textarea');
        textarea.value = exportText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        setCopied(true);
        onToast('Dados copiados com sucesso!', 'success');
        setTimeout(() => setCopied(false), 3000);
      } catch {
        onToast('Erro ao copiar dados automaticamente. Selecione e copie o texto.', 'error');
      }
    }
  };

  const handleDownload = () => {
    const filename = `relatorio_financeiro_${getArquivoSufixo()}_${new Date().toLocaleDateString('en-CA')}.${
      formatType === 'csv' ? 'csv' : formatType === 'json' ? 'json' : formatType === 'markdown' ? 'md' : 'txt'
    }`;

    // UTF-8 BOM para CSV abrir perfeitamente no Excel
    const content = formatType === 'csv' ? '\uFEFF' + exportText : exportText;
    const mimeType = formatType === 'csv' 
      ? 'text/csv;charset=utf-8;' 
      : formatType === 'json' 
      ? 'application/json;charset=utf-8;' 
      : 'text/plain;charset=utf-8;';

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast(`Arquivo baixado: ${filename}`, 'success');
  };

  return (
    <div className="export-ai-modal-overlay" onClick={onClose}>
      <div className="export-ai-modal-container" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="export-ai-header">
          <div className="export-ai-title-group">
            <div className="export-ai-icon-badge">🤖</div>
            <div>
              <h3>Exportar Dados para Avaliação de IA</h3>
              <p className="export-ai-subtitle">
                Gere dados financeiros alinhados referentes aos filtros atuais para análise no ChatGPT, Claude, Gemini, etc.
              </p>
            </div>
          </div>
          <button type="button" className="export-ai-close-btn" onClick={onClose} title="Fechar">✕</button>
        </div>

        {/* Corpo rolável do modal */}
        <div className="export-ai-body">
          {/* Informações dos Filtros Ativos */}
          <div className="export-ai-filter-badge-bar">
            <div className="filter-summary-item">
              <span className="badge-icon">🔍</span>
              <span className="badge-text"><strong>Filtros ativos:</strong> {getFiltroLabel()}</span>
            </div>
            <div className="filter-summary-item count-item">
              <span className="badge-count">{dadosExportacao.length}</span>
              <span className="badge-text">lançamentos encontrados</span>
            </div>
          </div>

          {/* Seleção de Meses */}
          <div className="export-ai-months">
            <div className="export-ai-months-header">
              <span className="export-ai-months-title">📅 Meses para exportar <small>({selectedMeses.length} de {mesesDisponiveis.length})</small></span>
              <div className="export-ai-months-presets">
                <button type="button" onClick={() => selecionarUltimos(1)}>Último mês</button>
                <button type="button" onClick={() => selecionarUltimos(3)}>Últimos 3</button>
                <button type="button" onClick={() => selecionarUltimos(6)}>Últimos 6</button>
                <button type="button" onClick={() => selecionarUltimos(12)}>Últimos 12</button>
                <button type="button" onClick={() => setSelectedMeses(mesesDisponiveis)}>Todos</button>
                <button type="button" onClick={() => setSelectedMeses([])}>Limpar</button>
              </div>
            </div>
            <div className="export-ai-months-chips">
              {mesesDisponiveis.length === 0 && <span className="export-ai-months-empty">Nenhum mês disponível.</span>}
              {mesesDisponiveis.map(mes => (
                <button
                  key={mes}
                  type="button"
                  className={`month-chip ${selectedMeses.includes(mes) ? 'active' : ''}`}
                  onClick={() => toggleMes(mes)}
                >
                  {formatMesLabel(mes)}
                </button>
              ))}
            </div>
          </div>

          {/* Seletor de Formato */}
          <div className="export-ai-controls">
            <div className="format-selector-tabs">
              <button 
                type="button" 
                className={`format-tab-btn ${formatType === 'markdown' ? 'active' : ''}`}
                onClick={() => setFormatType('markdown')}
              >
                <span className="tab-icon">📑</span>
                Tabela Markdown (Ideal p/ IA)
              </button>
              <button 
                type="button" 
                className={`format-tab-btn ${formatType === 'aligned' ? 'active' : ''}`}
                onClick={() => setFormatType('aligned')}
              >
                <span className="tab-icon">📏</span>
                Texto Alinhado em Colunas
              </button>
              <button 
                type="button" 
                className={`format-tab-btn ${formatType === 'csv' ? 'active' : ''}`}
                onClick={() => setFormatType('csv')}
              >
                <span className="tab-icon">📊</span>
                CSV (Planilha / Excel)
              </button>
              <button 
                type="button" 
                className={`format-tab-btn ${formatType === 'json' ? 'active' : ''}`}
                onClick={() => setFormatType('json')}
              >
                <span className="tab-icon">{'{ }'}</span>
                JSON
              </button>
            </div>

            <div className="export-ai-toggles">
              <label className="toggle-label">
                <input 
                  type="checkbox" 
                  checked={includeAiPrompt} 
                  onChange={e => setIncludeAiPrompt(e.target.checked)} 
                />
                <span>Prompt de Instruções para IA</span>
              </label>
              <label className="toggle-label">
                <input 
                  type="checkbox" 
                  checked={includeTotals} 
                  onChange={e => setIncludeTotals(e.target.checked)} 
                />
                <span>Resumo de Totais e Saldo</span>
              </label>
              <label className="toggle-label">
                <input 
                  type="checkbox" 
                  checked={includeSaldos} 
                  onChange={e => setIncludeSaldos(e.target.checked)} 
                />
                <span>Saldo Atual das Contas</span>
              </label>
              <label className="toggle-label">
                <input 
                  type="checkbox" 
                  checked={includeInvestimentos} 
                  onChange={e => setIncludeInvestimentos(e.target.checked)} 
                />
                <span>Composição dos Investimentos</span>
              </label>
              <label className="toggle-label">
                <input 
                  type="checkbox" 
                  checked={includePagamentoFatura} 
                  onChange={e => setIncludePagamentoFatura(e.target.checked)} 
                />
                <span>Incluir Pagamentos de Fatura</span>
              </label>
            </div>
          </div>

          {/* Caixa de Pré-visualização com Texto Alinhado */}
          <div className="export-ai-preview-wrapper">
            <div className="preview-toolbar">
              <span className="preview-label">Visualização do conteúdo gerado:</span>
              <span className="preview-hint">Alinhamento perfeito de Data, Descrição, Conta, Valor e Situação</span>
            </div>
            <textarea 
              className="export-ai-textarea" 
              value={exportText} 
              readOnly 
              spellCheck="false"
            />
          </div>

          {/* Dica para o usuário */}
          <div className="export-ai-tips">
            <span className="tip-icon">💡</span>
            <span className="tip-text">
              <strong>Como usar:</strong> Clique em <strong>Copiar Dados para IA</strong>, abra o ChatGPT, Gemini ou Claude e simplesmente cole (Ctrl+V). A IA receberá as colunas perfeitamente alinhadas e gerará sua consultoria financeira instantaneamente.
            </span>
          </div>
        </div>

        {/* Ações do Modal */}
        <div className="export-ai-actions">
          <button type="button" className="btn-cancel" onClick={onClose}>
            Fechar
          </button>
          
          <button type="button" className="btn-download-export" onClick={handleDownload}>
            <span>📥</span> Baixar Arquivo (.{formatType === 'csv' ? 'csv' : formatType === 'json' ? 'json' : formatType === 'markdown' ? 'md' : 'txt'})
          </button>

          <button 
            type="button" 
            className={`btn-copy-export ${copied ? 'copied' : ''}`} 
            onClick={handleCopy}
          >
            <span>{copied ? '✅' : '📋'}</span>
            {copied ? 'Copiado para Área de Transferência!' : 'Copiar Dados para IA'}
          </button>
        </div>

      </div>
    </div>
  );
}

export default ExportLancamentosModal;
