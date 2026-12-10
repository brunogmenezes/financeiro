import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  getInvestimentos,
  createInvestimento,
  updateInvestimento,
  deleteInvestimento,
  getCotacaoB3,
  atualizarCotacoesB3,
  analyzeBrokerageNote,
  confirmInvestimentosImport
} from '../services/api';
import './InvestimentosModal.css';

export const TIPOS_ATIVO = [
  { value: 'acao', label: 'Ação (B3)', cor: '#6366f1', isB3: true },
  { value: 'fii', label: 'FII (B3)', cor: '#8b5cf6', isB3: true },
  { value: 'etf', label: 'ETF (B3)', cor: '#0ea5e9', isB3: true },
  { value: 'bdr', label: 'BDR (B3)', cor: '#14b8a6', isB3: true },
  { value: 'tesouro', label: 'Tesouro Direto', cor: '#10b981', isB3: false },
  { value: 'renda_fixa', label: 'Renda Fixa (CDB/LCI/LCA)', cor: '#22c55e', isB3: false },
  { value: 'fundo', label: 'Fundo de Investimento', cor: '#f59e0b', isB3: false },
  { value: 'cripto', label: 'Criptomoeda', cor: '#f97316', isB3: false },
  { value: 'outro', label: 'Outro', cor: '#64748b', isB3: false }
];

const getTipoInfo = (tipo) => TIPOS_ATIVO.find(t => t.value === tipo) || TIPOS_ATIVO[TIPOS_ATIVO.length - 1];

const fmtMoeda = (val) =>
  Number(val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtQtd = (val) => {
  const n = Number(val || 0);
  if (Number.isInteger(n)) return n.toLocaleString('pt-BR');
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
};

const fmtDataBr = (dateStr) => {
  if (!dateStr) return '-';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

const EMPTY_FORM = {
  tipo_ativo: 'acao',
  ticker: '',
  nome: '',
  quantidade: '',
  preco_medio: '',
  preco_atual: '',
  taxa_rentabilidade: '',
  data_compra: new Date().toLocaleDateString('en-CA'),
  data_vencimento: '',
  observacoes: ''
};

function InvestimentosModal({ isOpen, onClose, conta, onUpdated = () => {}, onToast = () => {} }) {
  const [ativos, setAtivos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('lista'); // 'lista' | 'form' | 'import'
  const [editingAtivo, setEditingAtivo] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [buscandoCotacao, setBuscandoCotacao] = useState(false);
  const [atualizandoB3, setAtualizandoB3] = useState(false);

  // Importação Nota de Corretagem / Extrato B3 (Gemini AI)
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [analyzingNote, setAnalyzingNote] = useState(false);
  const [importItems, setImportItems] = useState([]);
  const [importingNote, setImportingNote] = useState(false);

  const loadAtivos = async () => {
    if (!conta?.id) return;
    try {
      setLoading(true);
      const res = await getInvestimentos(conta.id);
      setAtivos(res.data || []);
    } catch (error) {
      console.error('Erro ao carregar ativos:', error);
      onToast('Erro ao carregar ativos da conta de investimento.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && conta?.id) {
      setActiveTab('lista');
      setEditingAtivo(null);
      setFormData(EMPTY_FORM);
      setSelectedFile(null);
      setImportItems([]);
      loadAtivos();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, conta?.id]);

  // Totais e alocação por classe
  const resumo = useMemo(() => {
    let totalAplicado = 0;
    let totalAtual = 0;
    const porClasse = {};

    ativos.forEach(a => {
      const qtd = parseFloat(a.quantidade) || 0;
      const pm = parseFloat(a.preco_medio) || 0;
      const pa = parseFloat(a.preco_atual) > 0 ? parseFloat(a.preco_atual) : pm;
      const aplicado = qtd * pm;
      const atual = qtd * pa;
      totalAplicado += aplicado;
      totalAtual += atual;

      const classe = a.tipo_ativo || 'outro';
      porClasse[classe] = (porClasse[classe] || 0) + atual;
    });

    const lucro = totalAtual - totalAplicado;
    const rentabilidade = totalAplicado > 0 ? (lucro / totalAplicado) * 100 : 0;

    const alocacao = Object.entries(porClasse)
      .map(([tipo, valor]) => ({
        tipo,
        ...getTipoInfo(tipo),
        valor,
        percentual: totalAtual > 0 ? (valor / totalAtual) * 100 : 0
      }))
      .sort((a, b) => b.valor - a.valor);

    return { totalAplicado, totalAtual, lucro, rentabilidade, alocacao };
  }, [ativos]);

  if (!isOpen || !conta) return null;

  const isTipoAtualB3 = getTipoInfo(formData.tipo_ativo).isB3;

  const handleOpenNew = () => {
    setEditingAtivo(null);
    setFormData(EMPTY_FORM);
    setActiveTab('form');
  };

  const handleOpenEdit = (ativo) => {
    setEditingAtivo(ativo);
    setFormData({
      tipo_ativo: ativo.tipo_ativo || 'acao',
      ticker: ativo.ticker || '',
      nome: ativo.nome || '',
      quantidade: String(ativo.quantidade ?? ''),
      preco_medio: String(ativo.preco_medio ?? ''),
      preco_atual: String(ativo.preco_atual ?? ''),
      taxa_rentabilidade: ativo.taxa_rentabilidade || '',
      data_compra: ativo.data_compra ? String(ativo.data_compra).split('T')[0] : '',
      data_vencimento: ativo.data_vencimento ? String(ativo.data_vencimento).split('T')[0] : '',
      observacoes: ativo.observacoes || ''
    });
    setActiveTab('form');
  };

  const handleBuscarCotacaoTicker = async () => {
    const tickerLimpo = formData.ticker.trim().toUpperCase();
    if (!tickerLimpo) {
      onToast('Digite o ticker primeiro (ex: PETR4, MXRF11, IVVB11).', 'error');
      return;
    }
    try {
      setBuscandoCotacao(true);
      const res = await getCotacaoB3(tickerLimpo);
      const cot = res.data;
      setFormData(prev => ({
        ...prev,
        ticker: cot.ticker || tickerLimpo,
        nome: prev.nome.trim() ? prev.nome : (cot.nome || cot.ticker),
        preco_atual: String(cot.preco),
        preco_medio: prev.preco_medio ? prev.preco_medio : String(cot.preco)
      }));
      onToast(`Cotação B3 de ${cot.ticker}: R$ ${fmtMoeda(cot.preco)} (${cot.fonte})`, 'success');
    } catch (error) {
      const msg = error.response?.data?.error || 'Não foi possível buscar cotação na B3.';
      onToast(msg, 'error');
    } finally {
      setBuscandoCotacao(false);
    }
  };

  const handleSaveForm = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const payload = {
        conta_id: conta.id,
        tipo_ativo: formData.tipo_ativo,
        ticker: formData.ticker.trim() || null,
        nome: formData.nome.trim() || formData.ticker.trim(),
        quantidade: formData.quantidade,
        preco_medio: formData.preco_medio || 0,
        preco_atual: formData.preco_atual || formData.preco_medio || 0,
        taxa_rentabilidade: formData.taxa_rentabilidade.trim() || null,
        data_compra: formData.data_compra || null,
        data_vencimento: formData.data_vencimento || null,
        observacoes: formData.observacoes.trim() || null,
        buscar_cotacao: !editingAtivo && isTipoAtualB3 && !formData.preco_atual
      };

      if (editingAtivo) {
        await updateInvestimento(editingAtivo.id, payload);
        onToast('Ativo atualizado e saldo da conta sincronizado!', 'success');
      } else {
        await createInvestimento(payload);
        onToast('Ativo cadastrado e saldo da conta sincronizado!', 'success');
      }

      setEditingAtivo(null);
      setFormData(EMPTY_FORM);
      setActiveTab('lista');
      await loadAtivos();
      onUpdated();
    } catch (error) {
      const msg = error.response?.data?.error || 'Erro ao salvar ativo de investimento.';
      onToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAtivo = async (ativo) => {
    if (!window.confirm(`Remover "${ativo.ticker || ativo.nome}" desta conta de investimento?`)) return;
    try {
      await deleteInvestimento(ativo.id);
      onToast('Ativo removido e saldo da conta sincronizado!', 'success');
      await loadAtivos();
      onUpdated();
    } catch (error) {
      const msg = error.response?.data?.error || 'Erro ao remover ativo.';
      onToast(msg, 'error');
    }
  };

  const handleAtualizarCotacoes = async () => {
    try {
      setAtualizandoB3(true);
      const res = await atualizarCotacoesB3(conta.id);
      const { atualizados, falhas, message } = res.data || {};
      if (atualizados > 0) {
        const extra = falhas?.length ? ` (não encontrados: ${falhas.join(', ')})` : '';
        onToast(`${message}${extra}`, 'success');
      } else {
        onToast(message || 'Nenhum ativo da B3 atualizado.', 'error');
      }
      await loadAtivos();
      onUpdated();
    } catch (error) {
      const msg = error.response?.data?.error || 'Erro ao atualizar cotações da B3.';
      onToast(msg, 'error');
    } finally {
      setAtualizandoB3(false);
    }
  };

  // --- Importação Nota de Corretagem / Extrato B3 (Gemini AI) ---
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setImportItems([]);
    }
  };

  const handleAnalyzeNote = async () => {
    if (!selectedFile) {
      onToast('Selecione um PDF ou imagem da Nota de Corretagem / Extrato B3.', 'error');
      return;
    }
    try {
      setAnalyzingNote(true);
      const fd = new FormData();
      fd.append('note', selectedFile);
      const res = await analyzeBrokerageNote(fd);
      const itens = res.data?.itens || [];
      setImportItems(itens);
      if (itens.length === 0) {
        onToast(res.data?.message || 'Nenhum ativo identificado no documento.', 'error');
      } else {
        onToast(`${itens.length} item(ns) extraído(s) pela IA! Revise antes de importar.`, 'success');
      }
    } catch (error) {
      const msg = error.response?.data?.error || 'Erro ao analisar arquivo com IA.';
      onToast(msg, 'error');
    } finally {
      setAnalyzingNote(false);
    }
  };

  const updateImportItem = (index, field, value) => {
    setImportItems(prev => prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)));
  };

  const handleConfirmImport = async () => {
    const selecionados = importItems.filter(i => i.selecionado);
    if (selecionados.length === 0) {
      onToast('Selecione ao menos um item para importar.', 'error');
      return;
    }
    try {
      setImportingNote(true);
      const res = await confirmInvestimentosImport({
        conta_id: conta.id,
        itens: selecionados
      });
      onToast(res.data?.message || 'Ativos importados e saldo sincronizado!', 'success');
      setSelectedFile(null);
      setImportItems([]);
      setActiveTab('lista');
      await loadAtivos();
      onUpdated();
    } catch (error) {
      const msg = error.response?.data?.error || 'Erro ao importar ativos.';
      onToast(msg, 'error');
    } finally {
      setImportingNote(false);
    }
  };

  const qtdSelecionadosImport = importItems.filter(i => i.selecionado).length;

  return (
    <div className="inv-modal-overlay" onClick={onClose}>
      <div className="inv-modal-container" onClick={e => e.stopPropagation()}>
        {/* Cabeçalho fixo */}
        <div className="inv-modal-header">
          <div className="inv-header-left">
            <div className="inv-icon-badge">📈</div>
            <div>
              <h3>Carteira — {conta.nome}</h3>
              <p className="inv-subtitle">
                Defina os ativos desta conta de investimento, atualize cotações da B3 ou importe Notas de Corretagem com IA. O saldo da conta é sincronizado automaticamente.
              </p>
            </div>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} title="Fechar">✕</button>
        </div>

        {/* Abas de navegação */}
        <div className="inv-tabs-bar">
          <button
            type="button"
            className={`inv-tab-btn ${activeTab === 'lista' ? 'active' : ''}`}
            onClick={() => setActiveTab('lista')}
          >
            <span>📋</span> Meus Ativos ({ativos.length})
          </button>
          <button
            type="button"
            className={`inv-tab-btn ${activeTab === 'form' ? 'active' : ''}`}
            onClick={handleOpenNew}
          >
            <span>{editingAtivo ? '✏️' : '➕'}</span> {editingAtivo ? 'Editar Ativo' : 'Novo Ativo'}
          </button>
          <button
            type="button"
            className={`inv-tab-btn ${activeTab === 'import' ? 'active' : ''}`}
            onClick={() => setActiveTab('import')}
          >
            <span>🤖</span> Importar Nota B3 (PDF / IA)
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="inv-modal-body">
          {/* Resumo KPI */}
          <div className="inv-kpi-grid">
            <div className="inv-kpi-card">
              <span className="inv-kpi-label">Total Aplicado</span>
              <strong className="inv-kpi-value">R$ {fmtMoeda(resumo.totalAplicado)}</strong>
            </div>
            <div className="inv-kpi-card highlight">
              <span className="inv-kpi-label">Valor Atual (Saldo da Conta)</span>
              <strong className="inv-kpi-value">R$ {fmtMoeda(resumo.totalAtual)}</strong>
            </div>
            <div className="inv-kpi-card">
              <span className="inv-kpi-label">Resultado</span>
              <strong className={`inv-kpi-value ${resumo.lucro >= 0 ? 'positivo' : 'negativo'}`}>
                {resumo.lucro >= 0 ? '+' : ''}R$ {fmtMoeda(resumo.lucro)}
                <small> ({resumo.rentabilidade >= 0 ? '+' : ''}{resumo.rentabilidade.toFixed(2)}%)</small>
              </strong>
            </div>
          </div>

          {/* Barra de Alocação por Classe */}
          {resumo.alocacao.length > 0 && activeTab === 'lista' && (
            <div className="inv-allocation-box">
              <div className="inv-allocation-bar">
                {resumo.alocacao.map(item => (
                  <div
                    key={item.tipo}
                    className="inv-allocation-segment"
                    style={{ width: `${Math.max(item.percentual, 2)}%`, backgroundColor: item.cor }}
                    title={`${item.label}: R$ ${fmtMoeda(item.valor)} (${item.percentual.toFixed(1)}%)`}
                  />
                ))}
              </div>
              <div className="inv-allocation-legend">
                {resumo.alocacao.map(item => (
                  <span key={item.tipo} className="inv-legend-chip">
                    <span className="inv-legend-dot" style={{ backgroundColor: item.cor }} />
                    {item.label}: <strong>{item.percentual.toFixed(1)}%</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* ABA 1: LISTA DE ATIVOS */}
          {activeTab === 'lista' && (
            <div className="inv-list-section">
              <div className="inv-list-toolbar">
                <span className="inv-toolbar-hint">
                  Ativos de Ações, FIIs, ETFs e BDRs podem ter cotações atualizadas direto da B3.
                </span>
                <div className="inv-toolbar-actions">
                  <button
                    type="button"
                    className="inv-btn-b3"
                    onClick={handleAtualizarCotacoes}
                    disabled={atualizandoB3 || ativos.length === 0}
                  >
                    <span>🔄</span> {atualizandoB3 ? 'Atualizando B3...' : 'Atualizar Cotações B3'}
                  </button>
                  <button type="button" className="inv-btn-primary" onClick={handleOpenNew}>
                    <span>➕</span> Novo Ativo
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="inv-empty-state">Carregando carteira...</div>
              ) : ativos.length === 0 ? (
                <div className="inv-empty-state">
                  <div className="inv-empty-icon">💼</div>
                  <h4>Nenhum investimento cadastrado nesta conta</h4>
                  <p>
                    Cadastre seus ativos manualmente (Ações, FIIs, Tesouro, CDB, Cripto) ou importe uma Nota de Corretagem / Extrato da B3 em PDF com IA.
                  </p>
                  <div className="inv-empty-actions">
                    <button type="button" className="inv-btn-primary" onClick={handleOpenNew}>
                      ➕ Cadastrar Primeiro Ativo
                    </button>
                    <button type="button" className="inv-btn-b3" onClick={() => setActiveTab('import')}>
                      🤖 Importar Nota B3 (PDF / IA)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="inv-table-scroll">
                  <table className="inv-table">
                    <thead>
                      <tr>
                        <th>Ativo</th>
                        <th className="num">Qtd</th>
                        <th className="num">Preço Médio</th>
                        <th className="num">Cotação Atual</th>
                        <th className="num">Valor Atual</th>
                        <th className="num">Resultado</th>
                        <th className="center">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ativos.map(a => {
                        const info = getTipoInfo(a.tipo_ativo);
                        const qtd = parseFloat(a.quantidade) || 0;
                        const pm = parseFloat(a.preco_medio) || 0;
                        const pa = parseFloat(a.preco_atual) > 0 ? parseFloat(a.preco_atual) : pm;
                        const aplicado = qtd * pm;
                        const atual = qtd * pa;
                        const resVal = atual - aplicado;
                        const resPct = aplicado > 0 ? (resVal / aplicado) * 100 : 0;

                        return (
                          <tr key={a.id}>
                            <td>
                              <div className="inv-asset-cell">
                                <div className="inv-asset-top">
                                  {a.ticker && <span className="inv-ticker-pill">{a.ticker}</span>}
                                  <span className="inv-classe-badge" style={{ backgroundColor: `${info.cor}18`, color: info.cor, borderColor: `${info.cor}40` }}>
                                    {info.label}
                                  </span>
                                </div>
                                <div className="inv-asset-name">{a.nome}</div>
                                {(a.taxa_rentabilidade || a.data_vencimento) && (
                                  <div className="inv-asset-meta">
                                    {a.taxa_rentabilidade && <span>{a.taxa_rentabilidade}</span>}
                                    {a.data_vencimento && <span>Venc.: {fmtDataBr(a.data_vencimento)}</span>}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="num">{fmtQtd(qtd)}</td>
                            <td className="num">
                              <div>R$ {fmtMoeda(pm)}</div>
                              <small className="inv-sub-val">Aplic.: R$ {fmtMoeda(aplicado)}</small>
                            </td>
                            <td className="num">
                              <div>R$ {fmtMoeda(pa)}</div>
                              {a.ultima_cotacao_em && (
                                <small className="inv-sub-val">
                                  B3 {new Date(a.ultima_cotacao_em).toLocaleDateString('pt-BR')}
                                </small>
                              )}
                            </td>
                            <td className="num"><strong>R$ {fmtMoeda(atual)}</strong></td>
                            <td className={`num ${resVal >= 0 ? 'positivo' : 'negativo'}`}>
                              <div>{resVal >= 0 ? '+' : ''}R$ {fmtMoeda(resVal)}</div>
                              <small>({resPct >= 0 ? '+' : ''}{resPct.toFixed(2)}%)</small>
                            </td>
                            <td className="center">
                              <div className="inv-row-actions">
                                <button type="button" className="inv-icon-btn" onClick={() => handleOpenEdit(a)} title="Editar">✏️</button>
                                <button type="button" className="inv-icon-btn danger" onClick={() => handleDeleteAtivo(a)} title="Excluir">🗑️</button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ABA 2: FORMULÁRIO MANUAL */}
          {activeTab === 'form' && (
            <form className="inv-form" onSubmit={handleSaveForm}>
              <div className="inv-form-grid">
                <div className="inv-field">
                  <label>Classe do Ativo *</label>
                  <select
                    value={formData.tipo_ativo}
                    onChange={e => setFormData({ ...formData, tipo_ativo: e.target.value })}
                    required
                  >
                    {TIPOS_ATIVO.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div className="inv-field">
                  <label>{isTipoAtualB3 ? 'Ticker B3 (ex: PETR4, MXRF11)' : 'Código / Ticker (opcional)'}</label>
                  <div className="inv-ticker-input-row">
                    <input
                      type="text"
                      value={formData.ticker}
                      onChange={e => setFormData({ ...formData, ticker: e.target.value.toUpperCase() })}
                      placeholder={isTipoAtualB3 ? 'PETR4, MXRF11, IVVB11...' : 'Ex: BTC, SELIC2029'}
                    />
                    {isTipoAtualB3 && (
                      <button
                        type="button"
                        className="inv-btn-lookup"
                        onClick={handleBuscarCotacaoTicker}
                        disabled={buscandoCotacao}
                      >
                        {buscandoCotacao ? '...' : '🔍 B3'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="inv-field inv-col-span-2">
                  <label>Nome do Ativo *</label>
                  <input
                    type="text"
                    value={formData.nome}
                    onChange={e => setFormData({ ...formData, nome: e.target.value })}
                    placeholder="Ex: Petrobras PN, CDB Banco Inter 110% CDI, Tesouro Selic 2029..."
                    required
                  />
                </div>

                <div className="inv-field">
                  <label>Quantidade *</label>
                  <input
                    type="number"
                    step="0.000001"
                    min="0.000001"
                    value={formData.quantidade}
                    onChange={e => setFormData({ ...formData, quantidade: e.target.value })}
                    placeholder={isTipoAtualB3 ? 'Ex: 100' : 'Para CDB/Renda Fixa use 1'}
                    required
                  />
                </div>

                <div className="inv-field">
                  <label>{isTipoAtualB3 ? 'Preço Médio Unitário (R$) *' : 'Valor Unitário / Aplicado (R$) *'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.preco_medio}
                    onChange={e => setFormData({ ...formData, preco_medio: e.target.value })}
                    placeholder="0,00"
                    required
                  />
                </div>

                <div className="inv-field">
                  <label>{isTipoAtualB3 ? 'Cotação Atual (R$) — vazio busca na B3' : 'Valor Atual (R$)'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.preco_atual}
                    onChange={e => setFormData({ ...formData, preco_atual: e.target.value })}
                    placeholder="Igual ao preço médio se vazio"
                  />
                </div>

                <div className="inv-field">
                  <label>Taxa / Indexador (Renda Fixa)</label>
                  <input
                    type="text"
                    value={formData.taxa_rentabilidade}
                    onChange={e => setFormData({ ...formData, taxa_rentabilidade: e.target.value })}
                    placeholder="Ex: 110% CDI, IPCA + 6,5%"
                  />
                </div>

                <div className="inv-field">
                  <label>Data da Compra</label>
                  <input
                    type="date"
                    value={formData.data_compra}
                    onChange={e => setFormData({ ...formData, data_compra: e.target.value })}
                  />
                </div>

                <div className="inv-field">
                  <label>Data de Vencimento (se houver)</label>
                  <input
                    type="date"
                    value={formData.data_vencimento}
                    onChange={e => setFormData({ ...formData, data_vencimento: e.target.value })}
                  />
                </div>

                <div className="inv-field inv-col-span-2">
                  <label>Observações</label>
                  <input
                    type="text"
                    value={formData.observacoes}
                    onChange={e => setFormData({ ...formData, observacoes: e.target.value })}
                    placeholder="Ex: Corretora, estratégia, reserva de emergência..."
                  />
                </div>
              </div>

              <div className="inv-form-actions">
                <button
                  type="button"
                  className="inv-btn-secondary"
                  onClick={() => { setEditingAtivo(null); setFormData(EMPTY_FORM); setActiveTab('lista'); }}
                >
                  Cancelar
                </button>
                <button type="submit" className="inv-btn-primary" disabled={saving}>
                  {saving ? 'Salvando...' : editingAtivo ? 'Salvar Alterações' : 'Cadastrar Ativo'}
                </button>
              </div>
            </form>
          )}

          {/* ABA 3: IMPORTAR NOTA DE CORRETAGEM / EXTRATO B3 COM IA */}
          {activeTab === 'import' && (
            <div className="inv-import-section">
              <div className="inv-import-upload-box">
                <div className="inv-import-info">
                  <h4>📄 Importar Nota de Corretagem ou Extrato da B3 com IA</h4>
                  <p>
                    Envie o PDF ou print da sua <strong>Nota de Corretagem (padrão B3/SINACOR)</strong> ou da tela de <strong>Posição da Área do Investidor da B3</strong>. A IA extrai automaticamente os ativos, busca a cotação atual na B3 e permite revisar antes de salvar.
                  </p>
                </div>

                <div className="inv-upload-controls">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt"
                    onChange={handleFileChange}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    className="inv-btn-secondary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    📎 {selectedFile ? selectedFile.name : 'Selecionar PDF / Imagem'}
                  </button>
                  <button
                    type="button"
                    className="inv-btn-primary"
                    onClick={handleAnalyzeNote}
                    disabled={!selectedFile || analyzingNote}
                  >
                    <span>🤖</span> {analyzingNote ? 'Analisando com Gemini...' : 'Analisar Documento'}
                  </button>
                </div>
              </div>

              {importItems.length > 0 && (
                <div className="inv-import-preview">
                  <div className="inv-import-preview-header">
                    <span>
                      <strong>{qtdSelecionadosImport} de {importItems.length}</strong> itens selecionados para importar em <strong>{conta.nome}</strong>
                    </span>
                    <small>
                      Compra recalcula preço médio • Venda abate quantidade • Posição substitui o saldo do ativo
                    </small>
                  </div>

                  <div className="inv-table-scroll">
                    <table className="inv-table inv-import-table">
                      <thead>
                        <tr>
                          <th className="center">✓</th>
                          <th>Operação</th>
                          <th>Classe</th>
                          <th>Ticker</th>
                          <th>Nome</th>
                          <th className="num">Qtd</th>
                          <th className="num">Preço Unit. (R$)</th>
                          <th className="num">Cotação Atual (R$)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importItems.map((item, idx) => (
                          <tr key={idx} className={!item.selecionado ? 'deselected' : ''}>
                            <td className="center">
                              <input
                                type="checkbox"
                                checked={!!item.selecionado}
                                onChange={e => updateImportItem(idx, 'selecionado', e.target.checked)}
                              />
                            </td>
                            <td>
                              <select
                                value={item.operacao}
                                onChange={e => updateImportItem(idx, 'operacao', e.target.value)}
                              >
                                <option value="compra">Compra</option>
                                <option value="venda">Venda</option>
                                <option value="posicao">Posição</option>
                              </select>
                            </td>
                            <td>
                              <select
                                value={item.tipo_ativo}
                                onChange={e => updateImportItem(idx, 'tipo_ativo', e.target.value)}
                              >
                                {TIPOS_ATIVO.map(t => (
                                  <option key={t.value} value={t.value}>{t.label}</option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                type="text"
                                className="inv-inline-input ticker"
                                value={item.ticker}
                                onChange={e => updateImportItem(idx, 'ticker', e.target.value.toUpperCase())}
                                placeholder="-"
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className="inv-inline-input nome"
                                value={item.nome}
                                onChange={e => updateImportItem(idx, 'nome', e.target.value)}
                              />
                            </td>
                            <td className="num">
                              <input
                                type="number"
                                step="0.000001"
                                className="inv-inline-input num"
                                value={item.quantidade}
                                onChange={e => updateImportItem(idx, 'quantidade', e.target.value)}
                              />
                            </td>
                            <td className="num">
                              <input
                                type="number"
                                step="0.01"
                                className="inv-inline-input num"
                                value={item.preco_unitario}
                                onChange={e => updateImportItem(idx, 'preco_unitario', e.target.value)}
                              />
                            </td>
                            <td className="num">
                              <input
                                type="number"
                                step="0.01"
                                className="inv-inline-input num"
                                value={item.preco_atual}
                                onChange={e => updateImportItem(idx, 'preco_atual', e.target.value)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="inv-form-actions">
                    <button
                      type="button"
                      className="inv-btn-secondary"
                      onClick={() => { setImportItems([]); setSelectedFile(null); }}
                    >
                      Limpar
                    </button>
                    <button
                      type="button"
                      className="inv-btn-primary"
                      onClick={handleConfirmImport}
                      disabled={importingNote || qtdSelecionadosImport === 0}
                    >
                      {importingNote ? 'Importando...' : `✅ Confirmar Importação (${qtdSelecionadosImport})`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Rodapé fixo */}
        <div className="inv-modal-footer">
          <span className="inv-footer-note">
            💡 O saldo de <strong>{conta.nome}</strong> é atualizado automaticamente pela soma do valor atual dos ativos.
          </span>
          <button type="button" className="inv-btn-secondary" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

export default InvestimentosModal;
