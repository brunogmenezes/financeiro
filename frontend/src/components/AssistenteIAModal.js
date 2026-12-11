import React, { useState, useEffect, useRef } from 'react';
import { sendChatIA, clearHistoricoChatIA } from '../services/api';
import './AssistenteIAModal.css';

const SUGESTOES_PADRAO = [
  'Consigo quitar minhas contas pendentes com o saldo atual?',
  'Onde estou gastando mais e onde posso economizar?',
  'Como estão as faturas dos meus cartões de crédito?',
  'Avalie minha carteira de investimentos atual.'
];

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
  onToast = () => {}
}) {
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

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

  const listaSugestoes = sugestoes && sugestoes.length > 0 ? sugestoes : SUGESTOES_PADRAO;

  const enviarPergunta = async (textoPergunta) => {
    const pergunta = String(textoPergunta || '').trim();
    if (!pergunta || sending) return;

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
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: resposta,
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

  // Foca o input ao abrir
  useEffect(() => {
    if (isOpen) {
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
            <div className="ia-chat-avatar">🤖</div>
            <div>
              <h3>Consultor Financeiro IA</h3>
              <p className="ia-chat-context-badge">
                Base real: <strong>{mesLabel}</strong> + últimos 3 meses, saldos das contas, faturas e investimentos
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
                {clearing ? '...' : '🗑️ Limpar'}
              </button>
            )}
            <button type="button" className="ia-chat-close-btn" onClick={onClose} title="Fechar">✕</button>
          </div>
        </div>

        {/* Área de mensagens rolável */}
        <div className="ia-chat-messages">
          {messages.length === 0 ? (
            <div className="ia-chat-welcome">
              <div className="ia-chat-welcome-icon">✨</div>
              <h4>Como posso ajudar nas suas finanças hoje?</h4>
              <p>
                Tenho acesso seguro apenas aos seus dados (contas, lançamentos dos últimos 3 meses + {mesLabel}, faturas de cartão e carteira de investimentos). Pergunte o que quiser ou escolha uma sugestão abaixo:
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
                    💬 {sug}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg, idx) => (
                <div key={idx} className={`ia-chat-row ${msg.role}`}>
                  {msg.role === 'assistant' && <div className="ia-bubble-icon">🤖</div>}
                  <div className={`ia-chat-bubble ${msg.role} ${msg.isError ? 'error' : ''}`}>
                    <div className="ia-bubble-content">
                      {msg.role === 'assistant' ? renderMensagemFormatada(msg.content) : msg.content}
                    </div>
                    {msg.time && <span className="ia-bubble-time">{msg.time}</span>}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="ia-chat-row assistant">
                  <div className="ia-bubble-icon">🤖</div>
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

        {/* Composer fixo no rodapé */}
        <form
          className="ia-chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            enviarPergunta(inputText);
          }}
        >
          <textarea
            ref={inputRef}
            className="ia-chat-input"
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Pergunte sobre gastos, contas, faturas ou investimentos... (Enter para enviar)"
            disabled={sending}
          />
          <button
            type="submit"
            className="ia-chat-send-btn"
            disabled={sending || !inputText.trim()}
          >
            {sending ? '...' : 'Enviar ➤'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default AssistenteIAModal;
