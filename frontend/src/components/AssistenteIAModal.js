import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Trash2,
  X,
  Mic,
  Square,
  Send,
  MessageSquare
} from 'lucide-react';
import {
  sendChatIA,
  clearHistoricoChatIA,
  createLancamento,
  togglePagoLancamento,
  confirmInvestimentosImport,
  getSubcategorias
} from '../services/api';
import './AssistenteIAModal.css';

const SUGESTOES_PADRAO = [
  'Consigo quitar minhas contas pendentes com o saldo atual?',
  'Onde estou gastando mais e onde posso economizar?',
  'Gastei 50 reais no mercado hoje',
  'Avalie minha carteira de investimentos atual.'
];

const TIPOS_LANCAMENTO_LABEL = {
  saida: '↓ Saída',
  entrada: '↑ Entrada',
  transferencia: '⇄ Transferência',
  pagamento_fatura: '💳 Pag. Fatura',
  estorno: '↺ Estorno',
  neutro: '⊝ Neutro'
};

const fmtMoeda = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Renderiza negrito (**texto**) de forma segura sem innerHTML
 */
function renderInlineBold(text, keyPrefix) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={`${keyPrefix}-b-${idx}`}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

/**
 * Formata resposta da IA (parágrafos, listas e negrito) como elementos React seguros
 */
function renderMensagemFormatada(texto) {
  const linhas = String(texto || '').split('\n');
  const blocos = [];
  let listaAtual = [];

  const flushLista = (keyBase) => {
    if (listaAtual.length > 0) {
      blocos.push(
        <ul key={`ul-${keyBase}`} className="ia-msg-list">
          {listaAtual.map((item, i) => (
            <li key={`li-${keyBase}-${i}`}>{renderInlineBold(item, `li-${keyBase}-${i}`)}</li>
          ))}
        </ul>
      );
      listaAtual = [];
    }
  };

  linhas.forEach((linha, idx) => {
    const trimmed = linha.trim();
    if (!trimmed) {
      flushLista(idx);
      return;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      listaAtual.push(trimmed.replace(/^[-*•]\s+/, ''));
      return;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      listaAtual.push(trimmed);
      return;
    }
    flushLista(idx);
    if (/^#{1,3}\s+/.test(trimmed)) {
      blocos.push(
        <div key={`h-${idx}`} className="ia-msg-heading">
          {renderInlineBold(trimmed.replace(/^#{1,3}\s+/, ''), `h-${idx}`)}
        </div>
      );
    } else {
      blocos.push(
        <p key={`p-${idx}`} className="ia-msg-paragraph">
          {renderInlineBold(trimmed, `p-${idx}`)}
        </p>
      );
    }
  });
  flushLista('end');

  return blocos;
}

function AssistenteIAModal({
  isOpen,
  onClose,
  mesAtual,
  mesLabel,
  messages = [],
  setMessages = () => {},
  pendingPrompt = '',
  onPendingPromptHandled = () => {},
  sugestoes = [],
  contas = [],
  categorias = [],
  onDataChanged = () => {},
  onToast = () => {}
}) {
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [executingKey, setExecutingKey] = useState(null);
  const [subcategoriasPorCat, setSubcategoriasPorCat] = useState({});
  const loadedCatsRef = useRef(new Set());

  const ensureSubcategoriasLoaded = async (categoriaId) => {
    const cid = Number(categoriaId);
    if (!cid || loadedCatsRef.current.has(cid)) return;
    loadedCatsRef.current.add(cid);
    try {
      const res = await getSubcategorias(cid);
      setSubcategoriasPorCat(prev => ({ ...prev, [cid]: res.data || [] }));
    } catch {
      loadedCatsRef.current.delete(cid);
    }
  };

  // Carrega automaticamente subcategorias de todas as categorias sugeridas nas ações
  useEffect(() => {
    if (!isOpen) return;
    messages.forEach(msg => {
      (msg.acoes || []).forEach(a => {
        if (a?.acao === 'criar_lancamento' && a?.dados?.categoria_id) {
          ensureSubcategoriasLoaded(a.dados.categoria_id);
        }
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, messages]);

  // Reconhecimento de voz (Web Speech API - pt-BR)
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);
  const baseTextBeforeSpeechRef = useRef('');

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const listaSugestoes = sugestoes && sugestoes.length > 0 ? sugestoes : SUGESTOES_PADRAO;
  const contasInvestimento = contas.filter(c => c.tipo === 'Conta Investimento');

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignora
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopListening();
    }
    return () => stopListening();
  }, [isOpen]);

  const handleToggleVoice = () => {
    if (isListening) {
      stopListening();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      onToast('Seu navegador não suporta ditado direto. Use o microfone do teclado do celular!', 'error');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'pt-BR';
      recognition.interimResults = true;
      recognition.continuous = false;

      baseTextBeforeSpeechRef.current = inputText.trim();

      recognition.onstart = () => setIsListening(true);
      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        const prefix = baseTextBeforeSpeechRef.current ? `${baseTextBeforeSpeechRef.current} ` : '';
        setInputText(`${prefix}${transcript}`.trimStart());
      };
      recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
          onToast('Permissão de microfone negada no navegador.', 'error');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          onToast('Não consegui captar o áudio. Tente novamente.', 'error');
        }
        setIsListening(false);
      };
      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      onToast('Não foi possível ativar o microfone neste dispositivo.', 'error');
      setIsListening(false);
    }
  };

  const handleLimparConversa = async () => {
    if (clearing || sending) return;
    try {
      setClearing(true);
      await clearHistoricoChatIA();
      setMessages([]);
      onToast('Histórico da conversa limpo.', 'success');
    } catch (error) {
      onToast(error.response?.data?.error || 'Erro ao limpar histórico.', 'error');
    } finally {
      setClearing(false);
    }
  };

  const enviarPergunta = async (textoPergunta) => {
    const pergunta = String(textoPergunta || '').trim();
    if (!pergunta || sending) return;

    stopListening();

    const historicoParaEnviar = messages.map(m => ({ role: m.role, content: m.content }));
    const novaMsgUsuario = {
      role: 'user',
      content: pergunta,
      time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, novaMsgUsuario]);
    setInputText('');
    setSending(true);

    try {
      const res = await sendChatIA({
        mes: mesAtual,
        mensagem: pergunta,
        historico: historicoParaEnviar
      });

      const resposta = res.data?.resposta || 'Não consegui gerar uma resposta agora.';
      const acoes = Array.isArray(res.data?.acoes) ? res.data.acoes : [];

      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: resposta,
          acoes,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } catch (error) {
      const msgErro = error.response?.data?.error || 'Erro ao conversar com o Consultor IA. Tente novamente.';
      onToast(msgErro, 'error');
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: `⚠️ ${msgErro}`,
          isError: true,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  // Atualiza campo editável de uma proposta de ação antes da confirmação
  const updateActionField = (msgIdx, acaoIdx, field, value) => {
    setMessages(prev =>
      prev.map((msg, mIdx) => {
        if (mIdx !== msgIdx || !Array.isArray(msg.acoes)) return msg;
        const novasAcoes = msg.acoes.map((a, aIdx) =>
          aIdx === acaoIdx ? { ...a, dados: { ...a.dados, [field]: value } } : a
        );
        return { ...msg, acoes: novasAcoes };
      })
    );
  };

  const setActionStatus = (msgIdx, acaoIdx, status, statusMsg = '') => {
    setMessages(prev =>
      prev.map((msg, mIdx) => {
        if (mIdx !== msgIdx || !Array.isArray(msg.acoes)) return msg;
        const novasAcoes = msg.acoes.map((a, aIdx) =>
          aIdx === acaoIdx ? { ...a, status, statusMsg } : a
        );
        return { ...msg, acoes: novasAcoes };
      })
    );
  };

  const handleConfirmAction = async (msgIdx, acaoIdx, acaoItem) => {
    const key = `${msgIdx}-${acaoIdx}`;
    if (executingKey) return;
    setExecutingKey(key);

    try {
      const d = acaoItem.dados;

      if (acaoItem.acao === 'criar_lancamento') {
        if (!d.conta_id) {
          onToast('Selecione uma conta antes de confirmar.', 'error');
          return;
        }
        if ((d.tipo === 'transferencia' || d.tipo === 'pagamento_fatura') && !d.conta_destino_id) {
          onToast('Selecione a conta de destino antes de confirmar.', 'error');
          return;
        }
        const valorNum = parseFloat(String(d.valor).replace(',', '.'));
        if (!Number.isFinite(valorNum) || valorNum <= 0) {
          onToast('Informe um valor válido maior que zero.', 'error');
          return;
        }

        await createLancamento({
          descricao: d.descricao,
          valor: valorNum,
          tipo: d.tipo,
          data: d.data,
          conta_id: Number(d.conta_id),
          conta_destino_id: d.conta_destino_id ? Number(d.conta_destino_id) : null,
          categoria_id: d.categoria_id ? Number(d.categoria_id) : null,
          subcategoria_id: d.subcategoria_id ? Number(d.subcategoria_id) : null,
          pago: Boolean(d.pago),
          parcelado: Boolean(d.parcelado) && Number(d.num_parcelas) > 1,
          num_parcelas: Boolean(d.parcelado) ? Math.max(2, parseInt(d.num_parcelas, 10) || 2) : 1
        });

        setActionStatus(msgIdx, acaoIdx, 'confirmed', 'Lançamento salvo com sucesso!');
        onToast(`Lançamento "${d.descricao}" salvo!`, 'success');
        onDataChanged();
      } else if (acaoItem.acao === 'marcar_pago') {
        await togglePagoLancamento(d.lancamento_id);
        setActionStatus(msgIdx, acaoIdx, 'confirmed', 'Marcado como pago!');
        onToast(`"${d.descricao}" marcado como pago!`, 'success');
        onDataChanged();
      } else if (acaoItem.acao === 'criar_investimento') {
        if (!d.conta_id) {
          onToast('Selecione uma Conta Investimento.', 'error');
          return;
        }
        await confirmInvestimentosImport({
          conta_id: Number(d.conta_id),
          itens: [
            {
              ticker: d.ticker || '',
              nome: d.nome || d.ticker || 'Investimento',
              tipo_ativo: d.tipo_ativo || 'acao',
              operacao: d.operacao || 'compra',
              quantidade: parseFloat(String(d.quantidade).replace(',', '.')) || 1,
              preco_unitario: parseFloat(String(d.preco_unitario).replace(',', '.')) || 0,
              preco_atual: parseFloat(String(d.preco_atual || d.preco_unitario).replace(',', '.')) || 0,
              data: d.data || new Date().toISOString().slice(0, 10),
              taxa_rentabilidade: d.taxa_rentabilidade || '',
              data_vencimento: d.data_vencimento || ''
            }
          ]
        });
        setActionStatus(msgIdx, acaoIdx, 'confirmed', 'Carteira atualizada e saldo sincronizado!');
        onToast(`Ativo "${d.ticker || d.nome}" registrado na carteira!`, 'success');
        onDataChanged();
      }
    } catch (error) {
      const msgErro = error.response?.data?.error || 'Erro ao executar ação. Verifique os campos.';
      onToast(msgErro, 'error');
    } finally {
      setExecutingKey(null);
    }
  };

  // Se o modal foi aberto com uma pergunta vinda do card Saúde Financeira, dispara automaticamente
  useEffect(() => {
    if (isOpen && pendingPrompt && !sending) {
      const texto = pendingPrompt;
      onPendingPromptHandled();
      enviarPergunta(texto);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, pendingPrompt]);

  // Auto-scroll ao receber nova mensagem
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, sending, isOpen]);

  // Foca o input ao abrir (no desktop)
  useEffect(() => {
    if (isOpen && window.innerWidth > 768) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      enviarPergunta(inputText);
    }
  };

  return (
    <div className="ia-chat-modal-overlay" onClick={onClose}>
      <div className="ia-chat-modal-container" onClick={e => e.stopPropagation()}>
        {/* Header fixo */}
        <div className="ia-chat-header">
          <div className="ia-chat-title-group">
            <div className="ia-chat-avatar">
              <Sparkles size={20} strokeWidth={2.2} />
            </div>
            <div>
              <h3>Consultor Financeiro IA</h3>
              <p className="ia-chat-context-badge">
                Base real: <strong>{mesLabel}</strong> + últimos 3 meses • Texto ou voz
              </p>
            </div>
          </div>
          <div className="ia-chat-header-actions">
            {messages.length > 0 && (
              <button
                type="button"
                className="ia-chat-clear-btn"
                onClick={handleLimparConversa}
                disabled={clearing || sending}
                title="Limpar conversa"
              >
                <Trash2 size={14} strokeWidth={2.1} />
                <span>{clearing ? '...' : 'Limpar'}</span>
              </button>
            )}
            <button type="button" className="ia-chat-close-btn" onClick={onClose} title="Fechar" aria-label="Fechar">
              <X size={17} strokeWidth={2.2} />
            </button>
          </div>
        </div>

        {/* Área de mensagens rolável */}
        <div className="ia-chat-messages">
          {messages.length === 0 ? (
            <div className="ia-chat-welcome">
              <div className="ia-chat-welcome-icon">
                <Sparkles size={24} strokeWidth={2.1} />
              </div>
              <h4>Consulte suas finanças ou lance falando</h4>
              <p>
                Tire dúvidas sobre gastos, faturas e carteira B3 — ou mande comandos como <strong>"Gastei 85 reais no mercado no Nubank"</strong>, <strong>"Marque a conta de luz como paga"</strong> ou <strong>"Comprei 10 PETR4 a 41 reais na XP"</strong>.
              </p>
              <div className="ia-chat-welcome-chips">
                {listaSugestoes.map((sug, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="ia-suggestion-chip"
                    onClick={() => enviarPergunta(sug)}
                    disabled={sending}
                  >
                    <MessageSquare size={14} strokeWidth={2} />
                    <span>{sug}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg, msgIdx) => (
                <div key={msgIdx} className={`ia-chat-row ${msg.role}`}>
                  {msg.role === 'assistant' && <div className="ia-bubble-icon"><Sparkles size={15} strokeWidth={2.2} /></div>}
                  <div className={`ia-chat-bubble ${msg.role} ${msg.isError ? 'error' : ''}`}>
                    <div className="ia-bubble-content">
                      {msg.role === 'assistant' ? renderMensagemFormatada(msg.content) : msg.content}
                    </div>

                    {/* Cards de confirmação em 1 toque para ações propostas pela IA */}
                    {Array.isArray(msg.acoes) && msg.acoes.length > 0 && (
                      <div className="ia-action-cards-list">
                        {msg.acoes.map((acaoItem, acaoIdx) => {
                          const key = `${msgIdx}-${acaoIdx}`;
                          const isBusy = executingKey === key;
                          const isDone = acaoItem.status === 'confirmed';
                          const isDismissed = acaoItem.status === 'dismissed';
                          const d = acaoItem.dados || {};

                          if (isDismissed) {
                            return (
                              <div key={acaoIdx} className="ia-action-card dismissed">
                                <span>Ação descartada.</span>
                              </div>
                            );
                          }

                          return (
                            <div key={acaoIdx} className={`ia-action-card ${isDone ? 'confirmed' : ''}`}>
                              {acaoItem.acao === 'criar_lancamento' && (
                                <>
                                  <div className="ia-action-card-header">
                                    <span className={`ia-action-badge tipo-${d.tipo}`}>
                                      {TIPOS_LANCAMENTO_LABEL[d.tipo] || d.tipo}
                                    </span>
                                    <strong className="ia-action-amount">
                                      R$ {fmtMoeda(d.valor)}
                                      {d.parcelado && Number(d.num_parcelas) > 1 && ` (${d.num_parcelas}x)`}
                                    </strong>
                                  </div>

                                  {!isDone ? (
                                    <div className="ia-action-form-grid">
                                      <label className="ia-action-field span-2">
                                        <span>Descrição</span>
                                        <input
                                          type="text"
                                          value={d.descricao || ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'descricao', e.target.value)}
                                        />
                                      </label>
                                      <label className="ia-action-field">
                                        <span>Valor (R$)</span>
                                        <input
                                          type="number"
                                          step="0.01"
                                          value={d.valor ?? ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'valor', e.target.value)}
                                        />
                                      </label>
                                      <label className="ia-action-field">
                                        <span>Data</span>
                                        <input
                                          type="date"
                                          value={d.data || ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'data', e.target.value)}
                                        />
                                      </label>
                                      <label className="ia-action-field">
                                        <span>{d.tipo === 'pagamento_fatura' ? 'Conta de origem' : 'Conta'}</span>
                                        <select
                                          value={d.conta_id || ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'conta_id', e.target.value)}
                                        >
                                          <option value="">Selecione...</option>
                                          {contas.map(c => (
                                            <option key={c.id} value={c.id}>{c.nome}</option>
                                          ))}
                                        </select>
                                      </label>

                                      {(d.tipo === 'transferencia' || d.tipo === 'pagamento_fatura') ? (
                                        <label className="ia-action-field">
                                          <span>{d.tipo === 'pagamento_fatura' ? 'Cartão destino' : 'Conta destino'}</span>
                                          <select
                                            value={d.conta_destino_id || ''}
                                            onChange={e => updateActionField(msgIdx, acaoIdx, 'conta_destino_id', e.target.value)}
                                          >
                                            <option value="">Selecione...</option>
                                            {contas.map(c => (
                                              <option key={c.id} value={c.id}>{c.nome}</option>
                                            ))}
                                          </select>
                                        </label>
                                      ) : (
                                        <>
                                          <label className="ia-action-field">
                                            <span>Categoria</span>
                                            <select
                                              value={d.categoria_id || ''}
                                              onChange={e => {
                                                const novaCat = e.target.value;
                                                updateActionField(msgIdx, acaoIdx, 'categoria_id', novaCat);
                                                updateActionField(msgIdx, acaoIdx, 'subcategoria_id', '');
                                                if (novaCat) ensureSubcategoriasLoaded(novaCat);
                                              }}
                                            >
                                              <option value="">Sem categoria</option>
                                              {categorias
                                                .filter(cat => !d.tipo || d.tipo === 'estorno' || d.tipo === 'neutro' || cat.tipo === d.tipo)
                                                .map(cat => (
                                                  <option key={cat.id} value={cat.id}>{cat.nome}</option>
                                                ))}
                                            </select>
                                          </label>

                                          {d.categoria_id && (subcategoriasPorCat[Number(d.categoria_id)] || []).length > 0 && (
                                            <label className="ia-action-field">
                                              <span>Subcategoria</span>
                                              <select
                                                value={d.subcategoria_id || ''}
                                                onChange={e => updateActionField(msgIdx, acaoIdx, 'subcategoria_id', e.target.value)}
                                              >
                                                <option value="">Sem subcategoria</option>
                                                {(subcategoriasPorCat[Number(d.categoria_id)] || []).map(sub => (
                                                  <option key={sub.id} value={sub.id}>{sub.nome}</option>
                                                ))}
                                              </select>
                                            </label>
                                          )}
                                        </>
                                      )}

                                      {d.tipo !== 'transferencia' && d.tipo !== 'pagamento_fatura' && (
                                        <label className="ia-action-checkbox span-2">
                                          <input
                                            type="checkbox"
                                            checked={Boolean(d.pago)}
                                            onChange={e => updateActionField(msgIdx, acaoIdx, 'pago', e.target.checked)}
                                          />
                                          <span>{d.tipo === 'entrada' ? 'Já recebido' : 'Já pago'}</span>
                                        </label>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="ia-action-done-banner">✅ {acaoItem.statusMsg || 'Salvo!'}</div>
                                  )}
                                </>
                              )}

                              {acaoItem.acao === 'marcar_pago' && (
                                <>
                                  <div className="ia-action-card-header">
                                    <span className="ia-action-badge tipo-pago">✅ Marcar como Pago</span>
                                    <strong className="ia-action-amount">R$ {fmtMoeda(d.valor)}</strong>
                                  </div>
                                  <div className="ia-action-summary-lines">
                                    <div><strong>{d.descricao}</strong></div>
                                    <div>Conta: {d.conta_nome} • Venc.: {d.data?.split('-').reverse().join('/')}</div>
                                  </div>
                                  {isDone && (
                                    <div className="ia-action-done-banner">✅ {acaoItem.statusMsg || 'Marcado como pago!'}</div>
                                  )}
                                </>
                              )}

                              {acaoItem.acao === 'criar_investimento' && (
                                <>
                                  <div className="ia-action-card-header">
                                    <span className="ia-action-badge tipo-inv">
                                      📈 Investimento ({d.operacao === 'venda' ? 'Venda' : d.operacao === 'posicao' ? 'Posição' : 'Compra'})
                                    </span>
                                    <strong className="ia-action-amount">
                                      R$ {fmtMoeda((parseFloat(d.quantidade) || 0) * (parseFloat(d.preco_unitario) || 0))}
                                    </strong>
                                  </div>

                                  {!isDone ? (
                                    <div className="ia-action-form-grid">
                                      <label className="ia-action-field">
                                        <span>Conta Investimento</span>
                                        <select
                                          value={d.conta_id || ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'conta_id', e.target.value)}
                                        >
                                          {contasInvestimento.map(c => (
                                            <option key={c.id} value={c.id}>{c.nome}</option>
                                          ))}
                                        </select>
                                      </label>
                                      <label className="ia-action-field">
                                        <span>Ticker / Código</span>
                                        <input
                                          type="text"
                                          value={d.ticker || ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'ticker', e.target.value.toUpperCase())}
                                          placeholder="Ex: PETR4"
                                        />
                                      </label>
                                      <label className="ia-action-field span-2">
                                        <span>Ativo</span>
                                        <input
                                          type="text"
                                          value={d.nome || ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'nome', e.target.value)}
                                        />
                                      </label>
                                      <label className="ia-action-field">
                                        <span>Quantidade</span>
                                        <input
                                          type="number"
                                          step="0.000001"
                                          value={d.quantidade ?? ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'quantidade', e.target.value)}
                                        />
                                      </label>
                                      <label className="ia-action-field">
                                        <span>Preço Unit. (R$)</span>
                                        <input
                                          type="number"
                                          step="0.01"
                                          value={d.preco_unitario ?? ''}
                                          onChange={e => updateActionField(msgIdx, acaoIdx, 'preco_unitario', e.target.value)}
                                        />
                                      </label>
                                    </div>
                                  ) : (
                                    <div className="ia-action-done-banner">✅ {acaoItem.statusMsg || 'Carteira atualizada!'}</div>
                                  )}
                                </>
                              )}

                              {!isDone && (
                                <div className="ia-action-card-footer">
                                  <button
                                    type="button"
                                    className="ia-action-btn-dismiss"
                                    onClick={() => setActionStatus(msgIdx, acaoIdx, 'dismissed')}
                                    disabled={isBusy}
                                  >
                                    ✕ Ignorar
                                  </button>
                                  <button
                                    type="button"
                                    className="ia-action-btn-confirm"
                                    onClick={() => handleConfirmAction(msgIdx, acaoIdx, acaoItem)}
                                    disabled={isBusy}
                                  >
                                    {isBusy
                                      ? 'Salvando...'
                                      : acaoItem.acao === 'marcar_pago'
                                      ? '✅ Confirmar Pagamento'
                                      : acaoItem.acao === 'criar_investimento'
                                      ? '✅ Confirmar na Carteira'
                                      : '✅ Confirmar e Lançar'}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {msg.time && <span className="ia-bubble-time">{msg.time}</span>}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="ia-chat-row assistant">
                  <div className="ia-bubble-icon"><Sparkles size={15} strokeWidth={2.2} /></div>
                  <div className="ia-chat-bubble assistant typing">
                    <span className="ia-typing-dots">
                      <span></span><span></span><span></span>
                    </span>
                    <span className="ia-typing-label">Analisando seus dados financeiros...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Chips rápidos acima do input quando já há conversa */}
        {messages.length > 0 && (
          <div className="ia-chat-quick-bar">
            {listaSugestoes.slice(0, 3).map((sug, idx) => (
              <button
                key={idx}
                type="button"
                className="ia-quick-chip-small"
                onClick={() => enviarPergunta(sug)}
                disabled={sending}
              >
                {sug}
              </button>
            ))}
          </div>
        )}

        {/* Composer fixo no rodapé com botão de Microfone */}
        <form
          className="ia-chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            enviarPergunta(inputText);
          }}
        >
          <button
            type="button"
            className={`ia-chat-mic-btn ${isListening ? 'listening' : ''}`}
            onClick={handleToggleVoice}
            disabled={sending}
            title={isListening ? 'Parar gravação' : 'Falar comando ou pergunta (pt-BR)'}
            aria-label={isListening ? 'Parar gravação' : 'Falar comando por voz'}
          >
            {isListening ? <Square size={16} strokeWidth={2.4} /> : <Mic size={18} strokeWidth={2.1} />}
          </button>
          <textarea
            ref={inputRef}
            className="ia-chat-input"
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isListening ? 'Ouvindo... fale seu gasto ou pergunta' : 'Ex: "Gastei 60 no mercado no Nubank" ou pergunte algo...'}
            disabled={sending}
          />
          <button
            type="submit"
            className="ia-chat-send-btn"
            disabled={sending || !inputText.trim()}
          >
            <span>{sending ? '...' : 'Enviar'}</span>
            {!sending && <Send size={15} strokeWidth={2.2} />}
          </button>
        </form>
      </div>
    </div>
  );
}

export default AssistenteIAModal;
