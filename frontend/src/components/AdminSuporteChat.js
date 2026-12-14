import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, Send, ArrowLeft, CheckCircle2, Clock, MessageSquare, Mail, Phone } from 'lucide-react';
import {
  getAdminSuporteChamados,
  getAdminSuporteMensagens,
  sendAdminSuporteReply,
  updateAdminSuporteStatus
} from '../services/api';
import '../pages/Suporte.css';

const STATUS_LABELS = {
  aberto: 'Aberto',
  em_atendimento: 'Em atendimento',
  resolvido: 'Resolvido'
};

const formatHora = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) {
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const getInitials = (name) => {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name[0].toUpperCase();
};

function AdminSuporteChat({ onUnreadChange = () => {} }) {
  const [chamados, setChamados] = useState([]);
  const [statusFilter, setStatusFilter] = useState('todos');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [activeChamado, setActiveChamado] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [resposta, setResposta] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [mobileConvOpen, setMobileConvOpen] = useState(false);
  const messagesEndRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  const loadChamados = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await getAdminSuporteChamados({ status: statusFilter, search });
      const lista = res.data || [];
      setChamados(lista);
      const totalUnread = lista.reduce((acc, c) => acc + (Number(c.nao_lidas) || 0), 0);
      onUnreadChange(totalUnread);

      if (!silent && lista.length > 0) {
        setSelectedId((prev) => prev || lista[0].id);
      }
    } catch (err) {
      console.error('Erro ao carregar chamados:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter, search, onUnreadChange]);

  const loadMensagens = useCallback(async (id) => {
    if (!id) return;
    try {
      const res = await getAdminSuporteMensagens(id);
      setActiveChamado(res.data.chamado);
      setMensagens(res.data.mensagens || []);
      setChamados((prev) => {
        const updated = prev.map((c) => (c.id === id ? { ...c, nao_lidas: 0 } : c));
        const totalUnread = updated.reduce((acc, c) => acc + (Number(c.nao_lidas) || 0), 0);
        onUnreadChange(totalUnread);
        return updated;
      });
      window.dispatchEvent(new CustomEvent('prospera:suporte-updated'));
    } catch (err) {
      console.error('Erro ao carregar mensagens:', err);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    loadChamados(false);
  }, [loadChamados]);

  useEffect(() => {
    if (selectedId) {
      loadMensagens(selectedId);
    }
  }, [selectedId, loadMensagens]);

  // Polling a cada 5s para receber novos chamados e mensagens em tempo real
  useEffect(() => {
    const interval = setInterval(() => {
      loadChamados(true);
      if (selectedId) {
        loadMensagens(selectedId);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [selectedId, loadChamados, loadMensagens]);

  useEffect(() => {
    if (mensagens.length > prevMsgCountRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevMsgCountRef.current = mensagens.length;
  }, [mensagens]);

  const handleSelect = (chamado) => {
    setSelectedId(chamado.id);
    setMobileConvOpen(true);
  };

  const handleSendReply = async (e) => {
    if (e) e.preventDefault();
    if (!resposta.trim() || !selectedId || sending) return;

    const texto = resposta.trim();
    try {
      setSending(true);
      setResposta('');
      const res = await sendAdminSuporteReply(selectedId, texto);
      setMensagens((prev) => [...prev, res.data.mensagem]);
      setActiveChamado((prev) => (prev ? { ...prev, ...res.data.chamado } : res.data.chamado));
      setChamados((prev) =>
        prev.map((c) => (c.id === selectedId ? { ...c, ...res.data.chamado, nao_lidas: 0 } : c))
      );
      window.dispatchEvent(new CustomEvent('prospera:suporte-updated'));
    } catch (err) {
      setResposta(texto);
      console.error('Erro ao responder chamado:', err);
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (novoStatus) => {
    if (!selectedId) return;
    try {
      const res = await updateAdminSuporteStatus(selectedId, novoStatus);
      setActiveChamado((prev) => (prev ? { ...prev, status: res.data.status } : prev));
      setChamados((prev) => prev.map((c) => (c.id === selectedId ? { ...c, status: res.data.status } : c)));
    } catch (err) {
      console.error('Erro ao alterar status:', err);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  };

  return (
    <div className={`suporte-chat-shell admin-mode ${mobileConvOpen ? 'mobile-conv-open' : ''}`}>
      {/* Coluna Esquerda: Fila de Chamados */}
      <div className="suporte-sidebar">
        <div className="suporte-sidebar-top">
          <div className="suporte-search-box">
            <Search size={15} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente, e-mail ou assunto..."
            />
          </div>

          <div className="suporte-filter-pills">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'aberto', label: 'Abertos' },
              { id: 'em_atendimento', label: 'Atendendo' },
              { id: 'resolvido', label: 'Resolvidos' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`suporte-filter-pill ${statusFilter === f.id ? 'active' : ''}`}
                onClick={() => setStatusFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="suporte-ticket-list">
          {loading ? (
            <div className="suporte-empty-state">Carregando chamados...</div>
          ) : chamados.length === 0 ? (
            <div className="suporte-empty-state">
              <MessageSquare size={32} opacity={0.35} />
              <span>Nenhum chamado encontrado.</span>
            </div>
          ) : (
            chamados.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`suporte-ticket-item ${selectedId === c.id ? 'active' : ''}`}
                onClick={() => handleSelect(c)}
              >
                <div className="suporte-ticket-row">
                  <div className="suporte-ticket-user">
                    <div className="suporte-avatar">{getInitials(c.usuario_nome)}</div>
                    <div style={{ minWidth: 0 }}>
                      <div className="suporte-ticket-title">{c.usuario_nome}</div>
                      <div className="suporte-ticket-sub">#{c.id} • {c.assunto}</div>
                    </div>
                  </div>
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
                  {c.usuario_is_pro && (
                    <span className="suporte-pro-tag">{c.usuario_is_trial ? 'TRIAL' : 'PRO'}</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Coluna Direita: Conversa com o Cliente */}
      <div className="suporte-conversation">
        {activeChamado ? (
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
                <div className="suporte-avatar">{getInitials(activeChamado.usuario_nome)}</div>
                <div className="suporte-conv-info">
                  <h3>
                    {activeChamado.usuario_nome}
                    {' '}
                    <span style={{ fontWeight: 500, color: 'var(--text-muted, #64748b)', fontSize: '0.85rem' }}>
                      — #{activeChamado.id} {activeChamado.assunto}
                    </span>
                  </h3>
                  <div className="suporte-conv-meta">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Mail size={12} /> {activeChamado.usuario_email}
                    </span>
                    {activeChamado.usuario_whatsapp && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Phone size={12} /> {activeChamado.usuario_whatsapp}
                      </span>
                    )}
                    {activeChamado.usuario_is_pro && (
                      <span className="suporte-pro-tag">{activeChamado.usuario_is_trial ? 'TRIAL' : 'PRO'}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="suporte-conv-actions">
                <select
                  className="suporte-status-select"
                  value={activeChamado.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                >
                  <option value="aberto">Aberto</option>
                  <option value="em_atendimento">Em atendimento</option>
                  <option value="resolvido">Resolvido</option>
                </select>

                {activeChamado.status !== 'resolvido' && (
                  <button
                    type="button"
                    className="btn-suporte-resolve"
                    onClick={() => handleStatusChange('resolvido')}
                  >
                    <CheckCircle2 size={15} />
                    <span>Resolver</span>
                  </button>
                )}
              </div>
            </div>

            <div className="suporte-messages-area">
              {mensagens.map((m) => {
                const isMine = m.remetente_tipo === 'admin';
                return (
                  <div key={m.id} className={`suporte-msg-row ${isMine ? 'mine' : 'other'}`}>
                    <span className="suporte-msg-sender">
                      {isMine ? 'Você (Suporte)' : activeChamado.usuario_nome}
                    </span>
                    <div className="suporte-msg-bubble">{m.mensagem}</div>
                    <span className="suporte-msg-time">{formatHora(m.created_at)}</span>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            <form className="suporte-composer" onSubmit={handleSendReply}>
              <textarea
                rows={1}
                value={resposta}
                onChange={(e) => setResposta(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`Responder para ${activeChamado.usuario_nome}... (Enter para enviar)`}
              />
              <button type="submit" className="btn-suporte-send" disabled={sending || !resposta.trim()}>
                <Send size={16} />
                <span>{sending ? '...' : 'Responder'}</span>
              </button>
            </form>
          </>
        ) : (
          <div className="suporte-empty-state">
            <MessageSquare size={42} opacity={0.35} />
            <span>Selecione um chamado à esquerda para ver a conversa e responder.</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default AdminSuporteChat;
