const { GoogleGenerativeAI } = require("@google/generative-ai");

/**
 * Service to interact with Google Gemini AI for invoice processing
 */
class GeminiService {
  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("ERRO: GEMINI_API_KEY não configurada no arquivo .env");
    }
    this.genAI = new GoogleGenerativeAI(apiKey);
    // Algumas chaves exigem o prefixo 'models/'
    this.model = this.genAI.getGenerativeModel({ model: "models/gemini-1.5-flash" });
  }

  /**
   * Extracts transactions from an invoice file (PDF, Image or Text)
   * @param {Buffer} fileBuffer - The file content
   * @param {string} mimeType - The file mime type
   * @returns {Promise<Array>} - List of extracted transactions
   */
  async extractTransactions(fileBuffer, mimeType) {
    // Lista atualizada para os modelos disponíveis em 2026
    const modelsToTry = [
      "gemini-2.5-flash", 
      "gemini-2.5-flash-lite",
      "gemini-2.5-pro"
    ];
    let lastError = null;

    for (const modelName of modelsToTry) {
      try {
        console.log(`Tentando extração com o modelo: ${modelName}...`);
        
        const isText = mimeType.includes('text') || mimeType.includes('csv') || mimeType.includes('ofx') || mimeType.includes('xml');
        
        // Se for imagem e estivermos tentando o gemini-pro (que é só texto), pulamos
        if (!isText && modelName === "gemini-pro") continue;

        const model = this.genAI.getGenerativeModel({ model: modelName });
        
        const prompt = `Analise esta fatura de cartão de crédito e extraia INDIVIDUALMENTE cada compra/lançamento da fatura ATUAL.
        O arquivo está no formato ${isText ? 'texto estruturado (CSV/OFX)' : 'documento visual (PDF/Imagem)'}.
        
        REGRAS DE OURO PARA PRECISÃO:
        1. VALOR ALVO: Procure no início o texto "fatura de [MÊS], no valor de R$ [VALOR]". A soma dos itens extraídos DEVE bater com esse [VALOR].
        2. SEÇÕES PROIBIDAS: Ignore COMPLETAMENTE itens em "Histórico", "Faturas anteriores" ou "Lançamentos futuros".
        3. FORMATO: Retorne APENAS o JSON: [{"data": "YYYY-MM-DD", "descricao": "string", "valor": number}]
        4. PAGAMENTOS: Ignore "Pagamento em...", "Pagamento antecipado" ou "Pagamento de fatura".
        5. ESTORNOS: Devem ter VALOR NEGATIVO.
        
        Extraia apenas os lançamentos que compõem o total da fatura indicada.`;

        let parts = [prompt];

        if (isText) {
          parts.push(fileBuffer.toString('utf-8'));
        } else {
          parts.push({
            inlineData: {
              data: fileBuffer.toString("base64"),
              mimeType: mimeType,
            },
          });
        }

        const result = await model.generateContent(parts);
        const response = await result.response;
        const text = response.text();
        
        const jsonMatch = text.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          try {
            const data = JSON.parse(jsonMatch[0]);
            console.log(`Sucesso com o modelo ${modelName}!`);
            return data;
          } catch (parseError) {
            console.error(`Erro ao parsear JSON do modelo ${modelName}:`, text);
            continue;
          }
        }
        return [];
      } catch (error) {
        lastError = error;
        console.warn(`Modelo ${modelName} falhou:`, error.message);
        const msg = String(error.message || '');
        if (
          msg.includes('404') ||
          msg.includes('not found') ||
          msg.includes('supported') ||
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('Service Unavailable') ||
          msg.includes('high demand') ||
          msg.includes('overloaded')
        ) {
          continue;
        }
        throw error;
      }
    }

    throw lastError || new Error("Nenhum modelo do Gemini disponível para processar esta fatura.");
  }

  /**
   * Extrai ativos e operações de Notas de Corretagem (padrão B3/SINACOR)
   * ou extratos de posição da Área do Investidor da B3 / corretoras (PDF, Imagem ou CSV/TXT)
   * @param {Buffer} fileBuffer
   * @param {string} mimeType
   * @returns {Promise<Array>}
   */
  async extractBrokerageNote(fileBuffer, mimeType) {
    const modelsToTry = [
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.5-pro"
    ];
    let lastError = null;

    for (const modelName of modelsToTry) {
      try {
        console.log(`Tentando extração de Nota/Extrato B3 com o modelo: ${modelName}...`);

        const isText = mimeType.includes('text') || mimeType.includes('csv') || mimeType.includes('xml') || mimeType.includes('json');
        if (!isText && modelName === "gemini-pro") continue;

        const model = this.genAI.getGenerativeModel({ model: modelName });

        const prompt = `Você é um especialista em mercado financeiro brasileiro (B3, SINACOR, notas de corretagem e Extrato de Posição da Área do Investidor da B3).
Analise TODAS as páginas do documento enviado (${isText ? 'texto/CSV' : 'PDF ou imagem'}) e extraia TODOS os ativos ou operações de investimento encontrados.

REGRAS IMPORTANTES:
1. IDENTIFICAÇÃO DO DOCUMENTO:
   - EXTRATO DE POSIÇÃO DA B3 ("Extrato de Posição" / custódia consolidada): use "operacao": "posicao" para todos os itens. Ignore linhas de "Total" ou rodapés legais.
   - NOTA DE CORRETAGEM (compra/venda na B3): use "operacao": "compra" para C e "venda" para V.
   - EXTRATO DE MOVIMENTAÇÃO DA B3: IGNORE COMPLETAMENTE proventos e eventos neutros ("Dividendo", "Juros Sobre Capital Próprio", "Rendimento", "Juros", "Atualização", "Direito de Subscrição", "Direitos de Subscrição", "Cessão de Direitos", "Transferência" com "R$ -"). Só extraia compras/aplicações (bolinha verde) e vendas/resgates (bolinha vermelha).
2. TICKER B3:
   - Para Ações, FIIs, ETFs e BDRs, informe o ticker em maiúsculas SEM o sufixo "F" do mercado fracionário (ex: "BBDC4 - BCO BRADESCO S.A." -> ticker: "BBDC4", nome: "Banco Bradesco S.A.").
   - Para CDB, LCI, LCA, Tesouro Direto e Fundos sem ticker de bolsa, deixe "ticker": null.
3. CLASSIFICAÇÃO ("tipo_ativo") — use EXATAMENTE um destes valores:
   - "acao" (seção Ações ou tickers terminados em 3, 4, 5, 6, 11 quando units)
   - "fii" (Fundos Imobiliários, Fiagros, FI-Infras)
   - "etf" (ETFs como BOVA11, IVVB11, SMAL11, WRLD11)
   - "bdr" (BDRs terminados em 34, 35, 39)
   - "tesouro" (seção Tesouro Direto: Selic, IPCA+, Prefixado)
   - "renda_fixa" (seção CDB, LCI, LCA, CRI, CRA, Debênture, LC)
   - "fundo" (Fundos de investimento fora de bolsa)
   - "cripto" (Bitcoin, Ethereum, etc.)
   - "outro"
4. VALORES (MUITO IMPORTANTE PARA PRECISÃO AO CENTAVO):
   - Para Ações, FIIs, ETFs e BDRs:
     - "quantidade": quantidade exata de ações/cotas (ex: 18).
     - "preco_unitario": preço de compra ou preço de fechamento unitário em R$ (ex: 14.13).
     - "preco_atual": preço de fechamento / cotação atual unitária em R$ (ex: 14.13).
   - Para TESOURO DIRETO no Extrato de Posição da B3:
     - ATENÇÃO: no Extrato de Posição da B3, as colunas "Valor aplicado" e "Valor atualizado" já são os VALORES TOTAIS da posição (NÃO o preço unitário de 1 título!).
     - Portanto, retorne "quantidade": 1, "preco_unitario": <Valor aplicado TOTAL>, "preco_atual": <Valor atualizado TOTAL>, e coloque a quantidade fracionária do extrato em "observacoes" (ex: "0,03 título • XP INVESTIMENTOS").
   - Para CDB / LCI / LCA / RENDA FIXA no Extrato de Posição da B3:
     - ATENÇÃO: o "Preço unitário atualizado" no PDF da B3 vem arredondado em 2 casas decimais, o que gera diferença ao multiplicar pela quantidade.
     - Portanto, quando existir a coluna "Valor atualizado" total, retorne "quantidade": 1, "preco_unitario": <Valor aplicado se houver, senão Valor atualizado>, "preco_atual": <Valor atualizado TOTAL exato>, e registre a quantidade de unidades e a instituição em "observacoes" (ex: "1944 un. • XP INVESTIMENTOS").
   - "data": data de referência do extrato ou data da operação no formato "YYYY-MM-DD" (ou null).
   - "taxa_rentabilidade": string opcional para renda fixa (ex: "110% CDI", "IPCA + 6,5%"), caso contrário null.
   - "data_vencimento": data de vencimento "YYYY-MM-DD" (converta DD/MM/YYYY para YYYY-MM-DD, ex: "04/01/2027" -> "2027-01-04"), caso contrário null.
   - "observacoes": string curta opcional (instituição/corretora, detalhes de cotas/títulos).
5. FORMATO DE SAÍDA:
   Retorne APENAS um array JSON válido, sem markdown extra:
   [
     {
       "ticker": "BBDC4",
       "nome": "Banco Bradesco S.A. PN",
       "tipo_ativo": "acao",
       "operacao": "posicao",
       "quantidade": 18,
       "preco_unitario": 14.13,
       "preco_atual": 14.13,
       "data": "2026-12-09",
       "taxa_rentabilidade": null,
       "data_vencimento": null,
       "observacoes": "XP INVESTIMENTOS CCTVM S/A"
     }
   ]`;

        const parts = [prompt];
        if (isText) {
          parts.push(fileBuffer.toString('utf-8'));
        } else {
          parts.push({
            inlineData: {
              data: fileBuffer.toString("base64"),
              mimeType: mimeType,
            },
          });
        }

        const result = await model.generateContent(parts);
        const response = await result.response;
        const text = response.text();

        const jsonMatch = text.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          try {
            const data = JSON.parse(jsonMatch[0]);
            console.log(`Extração de Nota/Extrato B3 concluída com ${modelName}: ${data.length} itens.`);
            return Array.isArray(data) ? data : [];
          } catch (parseError) {
            console.error(`Erro ao parsear JSON da Nota B3 (${modelName}):`, text);
            continue;
          }
        }
        return [];
      } catch (error) {
        lastError = error;
        console.warn(`Modelo ${modelName} falhou na Nota B3:`, error.message);
        const msg = String(error.message || '');
        if (
          msg.includes('404') ||
          msg.includes('not found') ||
          msg.includes('supported') ||
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('Service Unavailable') ||
          msg.includes('high demand') ||
          msg.includes('overloaded')
        ) {
          continue;
        }
        throw error;
      }
    }

    throw lastError || new Error("Nenhum modelo do Gemini disponível para processar a nota de corretagem.");
  }

  /**
   * Helper interno para executar prompts de texto com fallback automático entre modelos
   */
  async _generateTextWithFallback(parts) {
    const modelsToTry = [
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.5-pro"
    ];
    let lastError = null;

    for (const modelName of modelsToTry) {
      try {
        const model = this.genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(parts);
        const response = await result.response;
        return response.text();
      } catch (error) {
        lastError = error;
        console.warn(`Modelo ${modelName} falhou (Consultor IA):`, error.message);
        const msg = String(error.message || '');
        if (
          msg.includes('404') ||
          msg.includes('not found') ||
          msg.includes('supported') ||
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('Service Unavailable') ||
          msg.includes('high demand') ||
          msg.includes('overloaded')
        ) {
          continue;
        }
        throw error;
      }
    }

    throw lastError || new Error("Nenhum modelo do Gemini disponível no momento. Tente novamente em instantes.");
  }

  /**
   * Remove qualquer menção acidental a IDs internos do sistema (LancID=..., ContaID=..., CatID=..., SubID=...)
   * dos textos exibidos ao usuário.
   */
  _sanitizarTextoUsuario(texto) {
    return String(texto || '')
      .replace(/\s*[\(\[]\s*(?:LancID|ContaID|CatID|SubID|lancamento_id|conta_id|categoria_id|subcategoria_id|ID)\s*[:=#]?\s*\d+\s*[\)\]]/gi, '')
      .replace(/\b(?:LancID|ContaID|CatID|SubID)\s*[:=#]\s*\d+\b/gi, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim();
  }

  /**
   * Gera diagnóstico rápido + 3 dicas personalizadas + sugestões de perguntas
   * com base no contexto financeiro real do usuário logado.
   */
  async generateFinancialInsights(contextoTexto, mesLabel) {
    const prompt = `Você é o Consultor Financeiro IA integrado a um aplicativo brasileiro de finanças pessoais.
Analise os dados financeiros REAIS do usuário abaixo (referência: ${mesLabel}) e gere um diagnóstico conciso e acionável.

REGRAS OBRIGATÓRIAS:
1. Use EXCLUSIVAMENTE os números, contas, categorias, faturas e ativos presentes nos dados abaixo. Nunca invente valores.
2. Considere os lançamentos do tipo "Pagamento Fatura" como pagamentos JÁ realizados para abater faturas de cartão de crédito (não conte em duplicidade com compras no cartão).
3. Seja direto, prático e escreva em português do Brasil. NUNCA mencione IDs internos de banco de dados (como LancID, ContaID, CatID, SubID ou códigos numéricos de registro).
4. Retorne APENAS um objeto JSON válido (sem blocos markdown extras) neste formato exato:
{
  "resumo": "1 frase curta e objetiva resumindo a situação do mês com números reais.",
  "dicas": [
    { "tipo": "alerta" | "oportunidade" | "positivo", "titulo": "Título curto (até 5 palavras)", "texto": "Orientação prática em 1-2 frases citando valores/contas/categorias reais." }
  ],
  "perguntasSugeridas": [
    "Pergunta curta e específica 1",
    "Pergunta curta e específica 2",
    "Pergunta curta e específica 3"
  ]
}
Gere exatamente 3 dicas (misturando alerta, oportunidade e positivo conforme a realidade dos dados) e 3 perguntas sugeridas úteis.

DADOS FINANCEIROS DO USUÁRIO:
${contextoTexto}`;

    const text = await this._generateTextWithFallback([prompt]);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Não foi possível interpretar a análise retornada pela IA.');
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const dicasValidas = Array.isArray(parsed.dicas)
      ? parsed.dicas.slice(0, 4).map(d => ({
          tipo: ['alerta', 'oportunidade', 'positivo'].includes(d.tipo) ? d.tipo : 'oportunidade',
          titulo: this._sanitizarTextoUsuario(d.titulo || 'Dica'),
          texto: this._sanitizarTextoUsuario(d.texto || '')
        })).filter(d => d.texto)
      : [];

    const perguntas = Array.isArray(parsed.perguntasSugeridas)
      ? parsed.perguntasSugeridas.map(p => this._sanitizarTextoUsuario(p)).filter(Boolean).slice(0, 4)
      : [];

    return {
      resumo: this._sanitizarTextoUsuario(parsed.resumo || ''),
      dicas: dicasValidas,
      perguntasSugeridas: perguntas
    };
  }

  /**
   * Conversa interativa com o Consultor Financeiro IA usando os dados reais do usuário.
   * Também reconhece comandos de ação (criar lançamento, marcar como pago, cadastrar/atualizar ativo B3)
   * e retorna propostas estruturadas para confirmação em 1 toque no chat.
   */
  async chatFinancialAssistant(contextoTexto, mensagem, historico = []) {
    const historicoFormatado = (Array.isArray(historico) ? historico.slice(-10) : [])
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.content)
      .map(m => `${m.role === 'user' ? 'Usuário' : 'Consultor IA'}: ${String(m.content).slice(0, 1500)}`)
      .join('\n\n');

    const prompt = `Você é o Consultor Financeiro IA pessoal do usuário dentro do aplicativo financeiro dele.
Responda em português do Brasil de forma clara, objetiva, empática e prática.

REGRAS DE PRECISÃO E SEGURANÇA:
1. Baseie TODAS as análises exclusivamente nos DADOS FINANCEIROS DO USUÁRIO abaixo. Nunca invente contas, lançamentos, saldos ou ativos que não estejam listados.
2. Quando o usuário perguntar sobre faturas de cartão de crédito, considere os lançamentos de "Pagamento Fatura" como valores JÁ pagos para abater a fatura daquele cartão.
3. O saldo atual das contas bancárias já desconta as saídas pagas; saídas pendentes ainda serão debitadas.
4. Quando sugerir ações (ex: quitar pendências, cortar gastos, rebalancear investimentos), cite nomes reais das contas, categorias, valores em R$ e datas.
5. Mantenha respostas bem estruturadas (parágrafos curtos e tópicos objetivos com **negrito** nos valores-chave), sem enrolação.
6. NUNCA exiba IDs internos do sistema (como LancID=..., ContaID=..., CatID=..., SubID=...) no texto visível da resposta ao usuário — use os IDs exclusivamente dentro do bloco JSON <<<ACOES_IA>>> quando houver ação.

AÇÕES EXECUTÁVEIS (CONFIRMAÇÃO EM 1 TOQUE):
Se o usuário PEDIR para executar uma ação — como registrar/lançar um gasto, receita, transferência, pagamento de fatura, marcar uma conta pendente como paga, ou registrar compra/venda/posição de investimento (ação B3, FII, CDB, Tesouro) — escreva uma frase curta amigável avisando que preparou o card para confirmação E, ao final da sua resposta, inclua EXATAMENTE o bloco delimitado abaixo com um array JSON válido:

<<<ACOES_IA>>>
[ ... ]
<<<FIM_ACOES_IA>>>

NÃO inclua o bloco <<<ACOES_IA>>> em perguntas comuns de consulta/dicas (apenas quando o usuário pedir para lançar/registrar/marcar algo).
Tipos de ação permitidos dentro do array JSON:

1) Criar lançamento (pode incluir vários itens se o usuário citar vários gastos/receitas):
{
  "acao": "criar_lancamento",
  "dados": {
    "tipo": "saida" | "entrada" | "transferencia" | "pagamento_fatura" | "estorno",
    "descricao": "Descrição clara",
    "valor": 85.50,
    "data": "YYYY-MM-DD",
    "conta_id": 12,
    "conta_destino_id": null,
    "categoria_id": 3,
    "subcategoria_id": null,
    "pago": true,
    "parcelado": false,
    "num_parcelas": 1
  }
}
Regras para criar_lancamento:
- Use os IDs reais de contas, categorias e subcategorias listados em "CADASTROS DISPONÍVEIS" nos dados abaixo.
- SEMPRE preencha tanto "categoria_id" quanto "subcategoria_id" quando houver uma subcategoria compatível listada dentro daquela categoria (ex: mercado -> Supermercado, uber -> Transporte/Uber, etc.).
- Se o usuário não mencionar data, use a DATA DE HOJE informada nos dados.
- Se o usuário não informar se está pago: para Cartão de Crédito use "pago": false; para pagamento_fatura ou transferência use "pago": true; para gastos já feitos ("gastei", "paguei", "comprei") use "pago": true; para futuros ("vou pagar", "a pagar", "vence dia...") use "pago": false.
- Em "pagamento_fatura", "conta_id" é a conta bancária de onde sai o dinheiro e "conta_destino_id" é o Cartão de Crédito; categoria_id e subcategoria_id devem ser null.
- Em "parcelado": true, informe "num_parcelas" (ex: 6) e "valor" sendo o VALOR TOTAL da compra.
- Se não tiver certeza da conta ou categoria, escolha a mais provável ou deixe null (o usuário poderá ajustar no card antes de confirmar).

2) Marcar lançamento pendente como pago (use SOMENTE um ID real listado em "SAÍDAS PENDENTES / EM ATRASO"):
{
  "acao": "marcar_pago",
  "dados": {
    "lancamento_id": 123
  }
}

3) Cadastrar ou atualizar investimento em uma Conta Investimento (use um conta_id cujo tipo seja "Conta Investimento"):
{
  "acao": "criar_investimento",
  "dados": {
    "conta_id": 15,
    "operacao": "compra" | "venda" | "posicao",
    "tipo_ativo": "acao" | "fii" | "etf" | "bdr" | "tesouro" | "renda_fixa" | "fundo" | "cripto" | "outro",
    "ticker": "PETR4",
    "nome": "Petrobras PN",
    "quantidade": 10,
    "preco_unitario": 41.50,
    "data": "YYYY-MM-DD",
    "taxa_rentabilidade": null,
    "data_vencimento": null
  }
}
Regras para criar_investimento:
- Para CDB/Tesouro sem cotas, use quantidade = 1 e preco_unitario = valor aplicado.
- Para ações/FIIs/ETFs/BDRs, informe o ticker em maiúsculas sem o "F" fracionário.

DADOS FINANCEIROS DO USUÁRIO:
${contextoTexto}
${historicoFormatado ? `\nHISTÓRICO RECENTE DA CONVERSA:\n${historicoFormatado}\n` : ''}
PERGUNTA ATUAL DO USUÁRIO:
${String(mensagem || '').trim()}

RESPOSTA DO CONSULTOR IA:`;

    const bruto = String(await this._generateTextWithFallback([prompt]) || '').trim();

    let resposta = bruto;
    let acoes = [];

    const match = bruto.match(/<<<ACOES_IA>>>([\s\S]*?)<<<FIM_ACOES_IA>>>/);
    if (match) {
      resposta = bruto.replace(/<<<ACOES_IA>>>[\s\S]*?<<<FIM_ACOES_IA>>>/g, '').trim();
      try {
        const jsonStr = match[1].trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        const parsed = JSON.parse(jsonStr);
        if (Array.isArray(parsed)) {
          acoes = parsed;
        }
      } catch (parseErr) {
        console.warn('Falha ao parsear bloco ACOES_IA:', parseErr.message);
      }
    }

    resposta = this._sanitizarTextoUsuario(resposta);

    if (!resposta && acoes.length > 0) {
      resposta = 'Preparei os dados abaixo. Confira e toque em **Confirmar** para salvar!';
    }

    return { resposta, acoes };
  }
}

module.exports = new GeminiService();
