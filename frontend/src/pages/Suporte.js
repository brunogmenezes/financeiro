import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MessageCircle, Plus, Send, ArrowLeft, Headphones, CheckCircle2, Clock } from 'lucide-react';
import {
  getMySuporteChamados,
  createSuporteChamado,
  getMySuporteMensagens,
  sendMySuporteMensagem
} from '../services/api';
import './Suporte.css';

const STATUS_LABELS = {
  aberto: 'Aberto',
  em_atendimento: 'Em atendimento',
  resolvido: 'Resolvido'
};

const formatHora = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  if (mesmoDia) {
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

function Suporte() {
  const [chamados, setChamados] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeChamado, setActiveChamado] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [creatingNew, setCreatingNew] = useState(false);
  const [assunto, setAssunto] = useState('');
  const [primeiraMensagem, setPrimeiraMensagem] = useState('');
  const [novaMensagem, setNovaMensagem] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [sending, setSending] = useState(false);
  const [mobileConvOpen, setMobileConvOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const messagesEndRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  const loadChamados = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoadingList(true);
      const res = await getMySuporteChamados();
      const lista = res.data || [];
      setChamados(lista);

      if (!silent) {
        if (lista.length > 0) {
          setSelectedId((prev) => prev || lista[0].id);
        } else {
          setCreatingNew(true);
        }
      }
    } catch (err) {
      if (!silent) setErrorMsg('Não foi possível carregar seus chamados.');
    } finally {
      if (!silent) setLoadingList(false);
    }
  }, []);

  const loadMensagens = useCallback(async (id, silent = false) => {
    if (!id) return;
    try {
      const res = await getMySuporteMensagens(id);
      setActiveChamado(res.data.chamado);
      setMensagens(res.data.mensagens || []);
      // Zera não lidas localmente e avisa a Sidebar
      setChamados((prev) => prev.map((c) => (c.id === id ? { ...c, nao_lidas: 0 } : c)));
      window.dispatchEvent(new CustomEvent('prospera:suporte-updated'));
    } catch (err) {
      if (!silent) setErrorMsg('Erro ao carregar mensagens deste chamado.');
    }
  }, []);

  useEffect(() => {
    loadChamados(false);
  }, [loadChamados]);

  useEffect(() => {
    if (selectedId && !creatingNew) {
      loadMensagens(selectedId, false);
    }
  }, [selectedId, creatingNew, loadMensagens]);

  // Polling leve a cada 5s para receber respostas do suporte em tempo real
  useEffect(() => {
    const interval = setInterval(() => {
      loadChamados(true);
      if (selectedId && !creatingNew) {
        loadMensagens(selectedId, true);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [selectedId, creatingNew, loadChamados, loadMensagens]);

  // Auto-scroll quando chegam novas mensagens
  useEffect(() => {
    if (mensagens.length > prevMsgCountRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevMsgCountRef.current = mensagens.length;
  }, [mensagens]);

  const handleSelectChamado = (chamado) => {
    setCreatingNew(false);
    setSelectedId(chamado.id);
    setMobileConvOpen(true);
    setErrorMsg('');
  };

  const handleOpenNew = () => {
    setCreatingNew(true);
    setMobileConvOpen(true);
    setErrorMsg('');
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    if (!primeiraMensagem.trim() || sending) return;

    try {
      setSending(true);
      setErrorMsg('');
      const res = await createSuporteChamado({
        assunto: assunto.trim() || 'Atendimento de Suporte',
        mensagem: primeiraMensagem.trim()
      });
      const novo = res.data.chamado;
      setChamados((prev) => [novo, ...prev]);
      setSelectedId(novo.id);
      setActiveChamado(novo);
      setMensagens([res.data.mensagem]);
      setAssunto('');
      setPrimeiraMensagem('');
      setCreatingNew(false);
      setMobileConvOpen(true);
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Erro ao abrir chamado.');
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    if (!novaMensagem.trim() || !selectedId || sending) return;

    const texto = novaMensagem.trim();
    try {
      setSending(true);
      setErrorMsg('');
      setNovaMensagem('');
      const res = await sendMySuporteMensagem(selectedId, texto);
      setMensagens((prev) => [...prev, res.data.mensagem]);
      setActiveChamado(res.data.chamado);
      setChamados((prev) =>
        prev
          .map((c) => (c.id === selectedId ? { ...c, ...res.data.chamado, nao_lidas: 0 } : c))
          .sort((a, b) => new Date(b.ultima_mensagem_em || b.created_at) - new Date(a.ultima_mensagem_em || a.created_at))
      );
    } catch (err) {
      setNovaMensagem(texto);
      setErrorMsg(err.response?.data?.error || 'Erro ao enviar mensagem.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="suporte-page">
      <div className="suporte-page-header">
        <div className="suporte-page-title">
          <div className="suporte-title-icon">
            <Headphones size={22} strokeWidth={2} />
          </div>
          <div>
            <h1>Suporte Administrativo</h1>
            <p>Fale diretamente com nossa equipe pelo chat. Respondemos o mais rápido possível.</p>
          </div>
        </div>

        <button type="button" className="btn-novo-chamado" onClick={handleOpenNew}>
          <Plus size={18} />
          <span>Novo Chamado</span>
        </button>
      </div>

      {errorMsg && (
        <div style={{ background: '#fef2f2', color: '#b91c1c', padding: '10px 14px', borderRadius: 10, fontSize: '0.85rem' }}>
          {errorMsg}
        </div>
      )}

      <div className={`suporte-chat-shell ${mobileConvOpen ? 'mobile-conv-open' : ''}`}>
        {/* Coluna Esquerda: Meus Chamados */}
        <div className="suporte-sidebar">
          <div className="suporte-sidebar-top">
            <strong style={{ fontSize: '0.9rem', color: 'var(--text-main, #0f172a)' }}>
              Meus Chamados ({chamados.length})
            </strong>
          </div>

          <div className="suporte-ticket-list">
            {loadingList ? (
              <div className="suporte-empty-state">Carregando conversas...</div>
            ) : chamados.length === 0 ? (
              <div className="suporte-empty-state">
                <MessageCircle size={32} opacity={0.4} />
                <span>Você ainda não abriu nenhum chamado.</span>
              </div>
            ) : (
              chamados.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`suporte-ticket-item ${!creatingNew && selectedId === c.id ? 'active' : ''}`}
                  onClick={() => handleSelectChamado(c)}
                >
                  <div className="suporte-ticket-row">
                    <span className="suporte-ticket-title">#{c.id} • {c.assunto}</span>
                    <span className="suporte-ticket-time">{formatHora(c.ultima_mensagem_em || c.created_at)}</span>
                  </div>
                  <div className="suporte-ticket-row">
                    <span className="suporte-ticket-preview">{c.ultima_mensagem || 'Sem mensagens'}</span>
                    {c.nao_lidas > 0 && <span className="suporte-unread-badge">{c.nao_lidas}</span>}
                  </div>
                  <div className="suporte-ticket-row">
                    <span className={`suporte-status-badge ${c.status}`}>
                      {c.status === 'resolvido' ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                      {STATUS_LABELS[c.status] || c.status}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Coluna Direita: Conversa ou Novo Chamado */}
        <div className="suporte-conversation">
          {creatingNew ? (
            <>
              <div className="suporte-conv-header">
                <div className="suporte-conv-header-left">
                  {chamados.length > 0 && (
                    <button
                      type="button"
                      className="suporte-back-mobile"
                      onClick={() => setMobileConvOpen(false)}
                      aria-label="Voltar"
                    >
                      <ArrowLeft size={18} />
                    </button>
                  )}
                  <div className="suporte-conv-info">
                    <h3>Iniciar novo atendimento</h3>
                    <div className="suporte-conv-meta">Envie sua dúvida, sugestão ou relato de problema</div>
                  </div>
                </div>
              </div>

              <div className="suporte-new-ticket-panel">
                <form className="suporte-new-ticket-card" onSubmit={handleCreateTicket}>
                  <h3>Como podemos ajudar?</h3>
                  <p>Descreva o que você precisa e nossa equipe administrativa responderá aqui mesmo neste chat.</p>

                  <div className="suporte-field">
                    <label>Assunto (opcional)</label>
                    <input
                      type="text"
                      value={assunto}
                      onChange={(e) => setAssunto(e.target.value)}
                      placeholder="Ex.: Dúvida sobre fatura, assinatura PRO, sugestão..."
                      maxLength={180}
                    />
                  </div>

                  <div className="suporte-field">
                    <label>Mensagem *</label>
                    <textarea
                      rows={4}
                      value={primeiraMensagem}
                      onChange={(e) => setPrimeiraMensagem(e.target.value)}
                      placeholder="Escreva sua mensagem para o suporte..."
                      required
                    />
                  </div>

                  <button type="submit" className="btn-suporte-send" disabled={sending || !primeiraMensagem.trim()}>
                    <Send size={16} />
                    <span>{sending ? 'Enviando...' : 'Iniciar Conversa'}</span>
                  </button>
                </form>
              </div>
            </>
          ) : activeChamado ? (
            <>
              <div className="suporte-conv-header">
                <div className="suporte-conv-header-left">
                  <button
                    type="button"
                    className="suporte-back-mobile"
                    onClick={() => setMobileConvOpen(false)}
                    aria-label="Voltar"
                  >
                    <ArrowLeft size={18} />
                  </button>
                  <div className="suporte-conv-info">
                    <h3>#{activeChamado.id} • {activeChamado.assunto}</h3>
                    <div className="suporte-conv-meta">
                      <span className={`suporte-status-badge ${activeChamado.status}`}>
                        {STATUS_LABELS[activeChamado.status] || activeChamado.status}
                      </span>
                      <span>Aberto em {formatHora(activeChamado.created_at)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="suporte-messages-area">
                {mensagens.map((m) => {
                  const isMine = m.remetente_tipo === 'usuario';
                  return (
                    <div key={m.id} className={`suporte-msg-row ${isMine ? 'mine' : 'other'}`}>
                      <span className="suporte-msg-sender">
                        {isMine ? 'Você' : 'Suporte Administrativo'}
                      </span>
                      <div className="suporte-msg-bubble">{m.mensagem}</div>
                      <span className="suporte-msg-time">{formatHora(m.created_at)}</span>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {activeChamado.status === 'resolvido' && (
                <div className="suporte-resolved-banner">
                  Este chamado foi marcado como resolvido. Se ainda precisar de ajuda, basta enviar uma nova mensagem para reabri-lo.
                </div>
              )}

              <form className="suporte-composer" onSubmit={handleSendMessage}>
                <textarea
                  rows={1}
                  value={novaMensagem}
                  onChange={(e) => setNovaMensagem(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Digite sua mensagem... (Enter para enviar)"
                />
                <button type="submit" className="btn-suporte-send" disabled={sending || !novaMensagem.trim()}>
                  <Send size={16} />
                  <span>{sending ? '...' : 'Enviar'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="suporte-empty-state">
              <MessageCircle size={40} opacity={0.35} />
              <span>Selecione um chamado ou clique em "Novo Chamado" para começar.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Suporte;
