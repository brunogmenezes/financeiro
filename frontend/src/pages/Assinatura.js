import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crown, Clock, CreditCard, Sparkles, Copy, CheckCircle2, Loader2 } from 'lucide-react';
import {
  getSubscriptionHistory,
  getPublicSubscriptionConfig,
  generatePixSubscription,
  checkSubscriptionStatus
} from '../services/api';
import './Assinatura.css';

function Assinatura() {
  const [history, setHistory] = useState([]);
  const [expiresAt, setExpiresAt] = useState(null);
  const [isPro, setIsPro] = useState(false);
  const [isTrial, setIsTrial] = useState(false);
  const [loading, setLoading] = useState(true);
  const [subscriptionPrice, setSubscriptionPrice] = useState('9.99');
  const [pixData, setPixData] = useState(null);
  const [isGeneratingPix, setIsGeneratingPix] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const pollingRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const loggedUser = JSON.parse(localStorage.getItem('user') || 'null');
    if (!loggedUser) {
      navigate('/');
      return;
    }
    loadHistory();
    loadSubPrice();
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
    // eslint-disable-next-line
  }, []);

  const loadSubPrice = async () => {
    try {
      const response = await getPublicSubscriptionConfig();
      setSubscriptionPrice(response.data.preco_assinatura);
    } catch (e) {
      console.error('Erro ao carregar preço:', e);
    }
  };

  const loadHistory = async () => {
    try {
      setLoading(true);
      const response = await getSubscriptionHistory();
      const data = response.data || {};
      setHistory(data.history || []);
      setExpiresAt(data.expiresAt || null);
      setIsPro(Boolean(data.isPro));
      setIsTrial(Boolean(data.isTrial));

      // Sincroniza localStorage com o status mais recente do backend
      const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
      const updatedUser = {
        ...storedUser,
        is_pro: Boolean(data.isPro),
        is_trial: Boolean(data.isTrial),
        pro_expires_at: data.expiresAt || null
      };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      window.dispatchEvent(new CustomEvent('prospera:user-updated'));
    } catch (error) {
      console.error('Erro ao carregar histórico:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleStartPix = async () => {
    try {
      setErrorMsg('');
      setIsGeneratingPix(true);
      const response = await generatePixSubscription();
      setPixData(response.data);
      setPaymentStatus('PENDING');
      startPolling(response.data.txid);
    } catch (error) {
      setErrorMsg(error.response?.data?.error || 'Não foi possível gerar o PIX agora. Tente novamente.');
    } finally {
      setIsGeneratingPix(false);
    }
  };

  const startPolling = (txid) => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    pollingRef.current = setInterval(async () => {
      try {
        const res = await checkSubscriptionStatus(txid);
        if (res.data.status === 'PAID') {
          clearInterval(pollingRef.current);
          setPaymentStatus('PAID');
          setPixData(null);
          await loadHistory();
        }
      } catch (e) {
        console.error('Erro ao verificar status PIX:', e);
      }
    }, 5000);
  };

  const handleCopyPix = () => {
    if (!pixData?.qrcode) return;
    navigator.clipboard.writeText(pixData.qrcode);
    setCopiedPix(true);
    setTimeout(() => setCopiedPix(false), 2500);
  };

  const calculateDaysRemaining = () => {
    if (!expiresAt) return 0;
    const now = new Date();
    const expiry = new Date(expiresAt);
    const diffTime = expiry - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 0;
  };

  const formatarData = (dataStr) => {
    const data = new Date(dataStr);
    return data.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (loading) {
    return (
      <div className="page-container">
        <div className="loading-container">
          <div className="spinner"></div>
          <p>Carregando informações da assinatura...</p>
        </div>
      </div>
    );
  }

  const daysRemaining = calculateDaysRemaining();
  const planBadgeText = isPro && isTrial ? 'Teste Grátis (7 dias)' : isPro ? 'Plano PRO' : 'Plano Normal';
  const statusText = isPro && isTrial ? 'Em Teste Grátis' : isPro && daysRemaining > 0 ? 'Ativa' : 'Plano Normal';

  return (
    <div className="page-container">
      <div className="content subscription-page">
        <div className="header-subscription">
          <h2>Minha Assinatura</h2>
          <span className={`plan-badge-v2 ${isPro && isTrial ? 'trial' : !isPro ? 'free' : ''}`}>
            {planBadgeText}
          </span>
        </div>

        <div className="subscription-summary">
          <div className="summary-card status-card">
            <div className="card-icon status-icon"><Crown size={24} strokeWidth={2} /></div>
            <div className="card-info">
              <h3>Status da Conta</h3>
              <p className={isPro ? 'status-active' : 'status-expired'}>
                {statusText}
              </p>
            </div>
          </div>

          <div className="summary-card days-card">
            <div className="card-icon days-icon"><Clock size={24} strokeWidth={2} /></div>
            <div className="card-info">
              <h3>{isPro && isTrial ? 'Teste Restante' : 'Dias Restantes'}</h3>
              <p className="days-count">{isPro ? `${daysRemaining} dias` : '0 dias'}</p>
              {expiresAt && (
                <span className="expiry-date">
                  {isPro ? 'Expira em: ' : 'Expirou em: '}
                  {new Date(expiresAt).toLocaleDateString('pt-BR')}
                </span>
              )}
            </div>
          </div>

          <div className="summary-card info-card">
            <div className="card-icon price-icon"><CreditCard size={24} strokeWidth={2} /></div>
            <div className="card-info">
              <h3>Valor Mensal</h3>
              <p className="price">R$ {parseFloat(subscriptionPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
              <span className="billing-type">Pagamento via PIX • Sem renovação automática</span>
            </div>
          </div>
        </div>

        {/* Seção de Assinatura / Renovação PIX */}
        {(!isPro || isTrial || daysRemaining <= 5) && (
          <div className="subscription-cta-card">
            <div className="subscription-cta-copy">
              <h3>
                {isPro && isTrial
                  ? 'Garanta seu acesso PRO sem interrupções'
                  : !isPro
                  ? 'Ative o Plano PRO e desbloqueie tudo'
                  : 'Renove sua assinatura PRO por mais 30 dias'}
              </h3>
              <p>
                {isPro && isTrial
                  ? 'Ao assinar agora, seus 30 dias pagos são somados aos dias restantes do seu teste grátis. Se não assinar, a conta volta ao plano normal automaticamente ao fim dos 7 dias.'
                  : 'Tenha Consultor Financeiro IA por texto e voz, gráficos avançados, contas e lançamentos ilimitados, lembretes no WhatsApp e carteira B3.'}
              </p>
              {errorMsg && <div className="subscription-error-msg">{errorMsg}</div>}
              {paymentStatus === 'PAID' && (
                <div className="subscription-paid-msg">
                  <CheckCircle2 size={17} /> Pagamento confirmado! Seu Plano PRO já está ativo.
                </div>
              )}
            </div>

            {!pixData ? (
              <button
                type="button"
                className="btn-primary subscription-pix-btn"
                onClick={handleStartPix}
                disabled={isGeneratingPix}
              >
                {isGeneratingPix ? <Loader2 size={16} className="spin-icon" /> : <Sparkles size={16} />}
                <span>
                  {isGeneratingPix
                    ? 'Gerando PIX...'
                    : `Assinar PRO via PIX — R$ ${parseFloat(subscriptionPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                </span>
              </button>
            ) : (
              <div className="subscription-pix-box">
                <p className="pix-box-title">Escaneie o QR Code ou copie o código PIX abaixo (aprovação instantânea):</p>
                {pixData.imagemQrcode && (
                  <img src={pixData.imagemQrcode} alt="QR Code PIX" className="subscription-pix-qr" />
                )}
                <div className="subscription-pix-copy-row">
                  <input type="text" readOnly value={pixData.qrcode || ''} />
                  <button type="button" className="btn-primary" onClick={handleCopyPix}>
                    <Copy size={15} />
                    <span>{copiedPix ? 'Copiado!' : 'Copiar PIX'}</span>
                  </button>
                </div>
                <span className="pix-waiting-note">Aguardando confirmação automática do pagamento...</span>
              </div>
            )}
          </div>
        )}

        <div className="history-section">
          <h3>Histórico de Pagamentos</h3>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Data do Pagamento</th>
                  <th>Valor</th>
                  <th>ID da Transação (TXID)</th>
                  <th>Válido até</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty-history">Nenhum pagamento registrado ainda.</td>
                  </tr>
                ) : (
                  history.map((pay) => (
                    <tr key={pay.id}>
                      <td>{formatarData(pay.data_pagamento)}</td>
                      <td>R$ {parseFloat(pay.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                      <td className="txid-cell" title={pay.txid}>{pay.txid.substring(0, 15)}...</td>
                      <td>{new Date(pay.validate_ate || pay.validade_ate).toLocaleDateString('pt-BR')}</td>
                      <td>
                        <span className="badge-pago pago">Confirmado</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Assinatura;
