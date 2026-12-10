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
      "gemini-3.1-flash",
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
        if (error.message.includes('404') || error.message.includes('not found') || error.message.includes('supported')) {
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
      "gemini-3.1-flash",
      "gemini-2.5-pro"
    ];
    let lastError = null;

    for (const modelName of modelsToTry) {
      try {
        console.log(`Tentando extração de Nota/Extrato B3 com o modelo: ${modelName}...`);

        const isText = mimeType.includes('text') || mimeType.includes('csv') || mimeType.includes('xml') || mimeType.includes('json');
        if (!isText && modelName === "gemini-pro") continue;

        const model = this.genAI.getGenerativeModel({ model: modelName });

        const prompt = `Você é um especialista em mercado financeiro brasileiro (B3, SINACOR, notas de corretagem e Área do Investidor da B3).
Analise o documento enviado (${isText ? 'texto/CSV' : 'PDF ou imagem'}) e extraia TODOS os ativos ou operações de investimento encontrados.

REGRAS IMPORTANTES:
1. IDENTIFICAÇÃO DO DOCUMENTO:
   - Se for uma NOTA DE CORRETAGEM (compra/venda na B3): extraia cada negócio (se houver várias execuções parciais do mesmo ticker e mesma operação C/V no mesmo pregão, você pode consolidar somando as quantidades e calculando o preço médio ponderado, ou listar individualmente). Use "operacao": "compra" para C e "venda" para V.
   - Se for um EXTRATO DE POSIÇÃO / CUSTÓDIA (ex: Área do Investidor da B3, corretora, carteira consolidada, renda fixa): use "operacao": "posicao".
2. TICKER B3:
   - Para Ações, FIIs, ETFs e BDRs, informe o ticker em maiúsculas SEM o sufixo "F" do mercado fracionário (ex: "PETR4F" -> "PETR4", "MXRF11" -> "MXRF11", "IVVB11" -> "IVVB11", "AAPL34" -> "AAPL34").
   - Se na nota aparecer apenas o nome da empresa/fundo (ex: "PETROBRAS PN", "FII MAXI RENDA"), converta para o ticker oficial da B3 quando inequívoco, ou deixe null se não for negociado por ticker (como CDB/Tesouro).
3. CLASSIFICAÇÃO ("tipo_ativo") — use EXATAMENTE um destes valores:
   - "acao" (ações na B3, terminadas em 3, 4, 5, 6, 11 quando units)
   - "fii" (Fundos Imobiliários, Fiagros, FI-Infras)
   - "etf" (ETFs como BOVA11, IVVB11, SMAL11, WRLD11)
   - "bdr" (BDRs terminados em 34, 35, 39)
   - "tesouro" (Tesouro Direto: Selic, IPCA+, Prefixado)
   - "renda_fixa" (CDB, LCI, LCA, CRI, CRA, Debênture, LC)
   - "fundo" (Fundos de investimento multimercado/renda fixa/ações fora de bolsa)
   - "cripto" (Bitcoin, Ethereum, etc.)
   - "outro"
4. VALORES:
   - "quantidade": número positivo (use ponto decimal).
   - "preco_unitario": preço unitário de compra/venda ou preço médio em R$ (número positivo). Para renda fixa sem cotas, use quantidade = 1 e preco_unitario = valor aplicado/atual.
   - "data": data do pregão/aplicação ou referência no formato "YYYY-MM-DD" (ou null se não constar).
   - "taxa_rentabilidade": string opcional para renda fixa (ex: "110% CDI", "IPCA + 6,5%"), caso contrário null.
   - "data_vencimento": data de vencimento "YYYY-MM-DD" para renda fixa/tesouro, caso contrário null.
   - "observacoes": string curta opcional (ex: corretora, número da nota, custos/taxas).
5. FORMATO DE SAÍDA:
   Retorne APENAS um array JSON válido, sem markdown extra:
   [
     {
       "ticker": "PETR4",
       "nome": "Petrobras PN",
       "tipo_ativo": "acao",
       "operacao": "compra",
       "quantidade": 100,
       "preco_unitario": 36.50,
       "data": "2026-04-10",
       "taxa_rentabilidade": null,
       "data_vencimento": null,
       "observacoes": "Nota de corretagem B3"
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
        if (error.message.includes('404') || error.message.includes('not found') || error.message.includes('supported')) {
          continue;
        }
        throw error;
      }
    }

    throw lastError || new Error("Nenhum modelo do Gemini disponível para processar a nota de corretagem.");
  }
}

module.exports = new GeminiService();
