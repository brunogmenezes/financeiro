import React, { useState, useEffect } from 'react';
import {
  FileUp,
  FileSpreadsheet,
  ClipboardPaste,
  X,
  Sparkles,
  Info
} from 'lucide-react';
import {
  analyzeInvoice,
  confirmInvoiceImport,
  getContas,
  getCategorias
} from '../services/api';
import './InvoiceImportModal.css';

const InvoiceImportModal = ({ isOpen, onClose, onSuccess }) => {
  const [step, setStep] = useState('upload'); // 'upload', 'analyzing', 'review'
  const [inputMode, setInputMode] = useState('file'); // 'file' | 'csv_paste'
  const [file, setFile] = useState(null);
  const [csvText, setCsvText] = useState('');
  const [contas, setContas] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [selectedConta, setSelectedConta] = useState('');
  const [targetMonth, setTargetMonth] = useState('');
  const [extractedData, setExtractedData] = useState([]);
  const [ignoredPayments, setIgnoredPayments] = useState([]);
  const [analysisSource, setAnalysisSource] = useState('ai');
  const [summary, setSummary] = useState({ total: 0, new: 0, duplicates: 0, ignoredPayments: 0, ignoredPaymentsTotal: 0 });
  const [selectedItems, setSelectedItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      loadContas();
      loadCategorias();
      resetModal();
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      setTargetMonth(currentMonth);
    }
  }, [isOpen]);

  const loadContas = async () => {
    try {
      const response = await getContas();
      const cartoes = response.data.filter(c => c.tipo === 'Cartão de Crédito');
      setContas(cartoes);
      if (cartoes.length > 0) setSelectedConta(cartoes[0].id);
    } catch (err) {
      setError('Erro ao carregar cartões de crédito');
    }
  };

  const loadCategorias = async () => {
    try {
      const response = await getCategorias();
      setCategorias((response.data || []).filter(c => c.tipo === 'saida'));
    } catch (err) {
      console.error('Erro ao carregar categorias:', err);
    }
  };

  const resetModal = () => {
    setStep('upload');
    setFile(null);
    setCsvText('');
    setExtractedData([]);
    setIgnoredPayments([]);
    setSelectedItems([]);
    setError('');
    setLoading(false);
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      setFile(selectedFile);
      setError('');
    }
  };

  const isCsvSelected = () => {
    if (inputMode === 'csv_paste') return true;
    if (!file) return false;
    const name = String(file.name || '').toLowerCase();
    return name.endsWith('.csv') || name.endsWith('.txt');
  };

  const canAnalyze = () => {
    if (!selectedConta || loading) return false;
    if (inputMode === 'csv_paste') return csvText.trim().length > 0;
    return Boolean(file);
  };

  const handleStartAnalysis = async () => {
    if (!canAnalyze()) return;

    setLoading(true);
    setStep('analyzing');
    setError('');

    const formData = new FormData();
    formData.append('conta_id', selectedConta);
    if (targetMonth) formData.append('target_month', targetMonth);

    if (inputMode === 'csv_paste') {
      formData.append('csv_text', csvText);
    } else {
      formData.append('invoice', file);
    }

    try {
      const response = await analyzeInvoice(formData);
      const txs = response.data.transactions || [];
      setExtractedData(txs);
      setIgnoredPayments(response.data.ignoredPayments || []);
      setAnalysisSource(response.data.source || 'ai');
      setSummary(response.data.summary || { total: txs.length, new: txs.length, duplicates: 0, ignoredPayments: 0, ignoredPaymentsTotal: 0 });

      if (txs.length === 0) {
        setError(response.data.message || 'Nenhum lançamento de compra encontrado na fatura.');
        setStep('upload');
        return;
      }

      // Pré-selecionar apenas os que não são duplicatas
      const newIndices = [];
      txs.forEach((t, idx) => {
        if (!t.isDuplicate) newIndices.push(idx);
      });
      setSelectedItems(newIndices);

      setStep('review');
    } catch (err) {
      setError(err.response?.data?.error || 'Erro ao analisar fatura. Verifique o arquivo ou formato CSV.');
      setStep('upload');
    } finally {
      setLoading(false);
    }
  };

  const toggleItemSelection = (index) => {
    if (selectedItems.includes(index)) {
      setSelectedItems(selectedItems.filter(i => i !== index));
    } else {
      setSelectedItems([...selectedItems, index]);
    }
  };

  const toggleSelectAll = () => {
    if (selectedItems.length === extractedData.length) {
      setSelectedItems([]);
    } else {
      setSelectedItems(extractedData.map((_, index) => index));
    }
  };

  const handleCategoryChange = (index, categoriaId) => {
    setExtractedData(prev => prev.map((item, i) => (
      i === index
        ? { ...item, categoria_id: categoriaId, subcategoria_id: '' }
        : item
    )));
  };

  const handleConfirmImport = async () => {
    if (loading) return;

    const toImport = extractedData.filter((_, index) => selectedItems.includes(index));
    if (toImport.length === 0) return;

    setLoading(true);
    try {
      await confirmInvoiceImport({
        transactions: toImport,
        conta_id: selectedConta,
        target_month: targetMonth
      });
      onSuccess(`${toImport.length} lançamentos importados!`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Erro ao importar lançamentos');
    } finally {
      setLoading(false);
    }
  };

  const calculateTotalSelected = () => {
    return extractedData
      .filter((_, index) => selectedItems.includes(index))
      .reduce((sum, t) => {
        const v = Number(t.valor || 0);
        return t.tipo === 'estorno' ? sum - v : sum + v;
      }, 0);
  };

  if (!isOpen) return null;

  return (
    <div className="invoice-modal-overlay" onClick={onClose}>
      <div
        className={`invoice-modal-content ${step === 'review' ? 'review-mode' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} aria-label="Fechar">
          <X size={17} strokeWidth={2.2} />
        </button>

        <div className="invoice-modal-header">
          <h2>Importar Fatura do Cartão</h2>
          <p>Envie um arquivo <strong>CSV</strong>, <strong>PDF</strong> ou <strong>Imagem</strong>, ou cole o CSV direto do seu banco (Nubank, Inter, Itaú, etc.).</p>
        </div>

        {error && <div className="invoice-error">{error}</div>}

        {step === 'upload' && (
          <div className="upload-step">
            <div className="invoice-mode-tabs">
              <button
                type="button"
                className={`invoice-mode-tab ${inputMode === 'file' ? 'active' : ''}`}
                onClick={() => { setInputMode('file'); setError(''); }}
              >
                <FileUp size={15} strokeWidth={2.1} />
                <span>Enviar Arquivo (PDF / CSV / Img)</span>
              </button>
              <button
                type="button"
                className={`invoice-mode-tab ${inputMode === 'csv_paste' ? 'active' : ''}`}
                onClick={() => { setInputMode('csv_paste'); setError(''); }}
              >
                <ClipboardPaste size={15} strokeWidth={2.1} />
                <span>Colar CSV</span>
              </button>
            </div>

            <div className="invoice-form-row">
              <div className="form-group">
                <label>Mês da Fatura (Referência)</label>
                <input
                  type="month"
                  className="invoice-select"
                  value={targetMonth}
                  onChange={(e) => setTargetMonth(e.target.value)}
                  disabled={loading}
                />
              </div>

              <div className="form-group">
                <label>Cartão de Crédito</label>
                <select
                  value={selectedConta}
                  onChange={(e) => setSelectedConta(e.target.value)}
                  className="invoice-select"
                  disabled={loading}
                >
                  {contas.length === 0 && <option value="">Nenhum cartão cadastrado</option>}
                  {contas.map(c => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </div>
            </div>

            {inputMode === 'file' ? (
              <div className="file-drop-area">
                <input
                  type="file"
                  onChange={handleFileChange}
                  accept="image/*,application/pdf,.csv,.txt,.ofx,text/csv"
                  id="invoice-file"
                />
                <label htmlFor="invoice-file">
                  <div className="upload-icon-clean">
                    {file && String(file.name).toLowerCase().endsWith('.csv')
                      ? <FileSpreadsheet size={26} strokeWidth={1.9} />
                      : <FileUp size={26} strokeWidth={1.9} />}
                  </div>
                  <span className="upload-main-label">
                    {file ? file.name : 'Clique para selecionar ou arraste a fatura'}
                  </span>
                  <small>CSV (leitura instantânea e exata), PDF, PNG ou JPG</small>
                </label>
              </div>
            ) : (
              <div className="form-group">
                <label>Cole o conteúdo CSV da fatura</label>
                <textarea
                  className="invoice-csv-textarea"
                  rows={8}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={'date,title,amount\n2026-12-19,Royal Pet,"216,00"\n2026-12-18,Rancho,"280,70"'}
                  disabled={loading}
                />
                <small className="invoice-csv-hint">
                  Aceita padrão Nubank (date,title,amount) e outros bancos com vírgula ou ponto-e-vírgula. Linhas de "Pagamento recebido" são ignoradas automaticamente.
                </small>
              </div>
            )}

            <button
              className="btn-analyze"
              onClick={handleStartAnalysis}
              disabled={!canAnalyze()}
            >
              {isCsvSelected() ? (
                <>
                  <FileSpreadsheet size={17} strokeWidth={2.1} />
                  <span>{loading ? 'Lendo CSV...' : 'Ler Fatura CSV'}</span>
                </>
              ) : (
                <>
                  <Sparkles size={17} strokeWidth={2.1} />
                  <span>{loading ? 'Analisando...' : 'Analisar com IA'}</span>
                </>
              )}
            </button>
          </div>
        )}

        {step === 'analyzing' && (
          <div className="analyzing-step">
            <div className="ai-loader">
              <div className="ai-circles">
                <div></div><div></div><div></div>
              </div>
              <h3>{isCsvSelected() ? 'Processando CSV...' : 'Analisando Fatura com IA...'}</h3>
              <p>
                {isCsvSelected()
                  ? 'Validando valores, estornos, duplicatas e sugerindo categorias do seu histórico.'
                  : 'Aguarde enquanto a IA identifica os lançamentos da sua fatura.'}
              </p>
            </div>
          </div>
        )}

        {step === 'review' && (
          <div className="review-step">
            <div className="import-summary">
              <div className="summary-card">
                <span className="count">{summary.new}</span>
                <span className="label">Novos</span>
              </div>
              <div className="summary-card duplicate">
                <span className="count">{summary.duplicates}</span>
                <span className="label">Possíveis duplicados</span>
              </div>
              <div className="summary-card total-value">
                <span className="count">
                  R$ {calculateTotalSelected().toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="label">
                  Total Selecionado ({analysisSource === 'csv' ? 'CSV exato' : 'IA'})
                </span>
              </div>
            </div>

            {ignoredPayments.length > 0 && (
              <div className="invoice-ignored-banner">
                <Info size={16} strokeWidth={2.1} />
                <span>
                  <strong>{ignoredPayments.length}</strong> {ignoredPayments.length === 1 ? 'pagamento de fatura' : 'pagamentos de fatura'} (R$ {Number(summary.ignoredPaymentsTotal || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) {ignoredPayments.length === 1 ? 'foi ignorado' : 'foram ignorados'} automaticamente para não duplicar como compra.
                </span>
              </div>
            )}

            <div className="transactions-review-list">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: '36px' }}>
                      <input
                        type="checkbox"
                        checked={selectedItems.length === extractedData.length && extractedData.length > 0}
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th>Data</th>
                    <th>Descrição</th>
                    <th>Categoria</th>
                    <th style={{ textAlign: 'right' }}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {extractedData.map((t, index) => (
                    <tr key={index} className={t.isDuplicate ? 'is-duplicate' : ''}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedItems.includes(index)}
                          onChange={() => toggleItemSelection(index)}
                        />
                      </td>
                      <td className="invoice-date-cell">
                        {new Date(`${t.data}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}
                      </td>
                      <td>
                        <div className="desc-cell">
                          <span>{t.descricao}</span>
                          <div className="invoice-row-badges">
                            {t.tipo === 'estorno' && (
                              <span className="estorno-badge">Estorno</span>
                            )}
                            {t.isDuplicate && (
                              <span className="duplicate-badge">Possível Duplicado</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <select
                          className="invoice-cat-select"
                          value={t.categoria_id || ''}
                          onChange={(e) => handleCategoryChange(index, e.target.value)}
                        >
                          <option value="">Sem categoria</option>
                          {categorias.map(cat => (
                            <option key={cat.id} value={cat.id}>{cat.nome}</option>
                          ))}
                        </select>
                      </td>
                      <td
                        className={`invoice-val-cell ${t.tipo === 'estorno' ? 'estorno' : ''}`}
                        style={{ textAlign: 'right', whiteSpace: 'nowrap' }}
                      >
                        {t.tipo === 'estorno' ? '- ' : ''}R$ {Number(t.valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="review-footer">
              <button className="btn-cancel" onClick={resetModal} disabled={loading}>Voltar</button>
              <button
                className="btn-confirm"
                onClick={handleConfirmImport}
                disabled={selectedItems.length === 0 || loading}
              >
                {loading ? 'Importando...' : `Importar ${selectedItems.length} Lançamentos`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default InvoiceImportModal;
