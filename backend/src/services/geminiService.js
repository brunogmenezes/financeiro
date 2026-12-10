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
}

module.exports = new GeminiService();
