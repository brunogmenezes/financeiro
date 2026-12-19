import React, { useEffect, useState } from 'react';
import { Download, Share, X, Smartphone } from 'lucide-react';
import './PwaInstallBanner.css';

const DISMISS_KEY = 'prospera_pwa_dismissed_until';

function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Não exibe se já está rodando instalado (standalone)
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (isStandalone) return;

    // Respeitar dispensa por 7 dias
    try {
      const dismissedUntil = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (dismissedUntil > Date.now()) return;
    } catch {
      // ignore
    }

    // Android / Chrome / Edge: captura evento nativo de instalação
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // iOS Safari (não dispara beforeinstallprompt)
    const ua = window.navigator.userAgent || '';
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const isSafari = /safari/i.test(ua) && !/crios|fxios|opios/i.test(ua);
    if (isIos && isSafari) {
      setShowIosHint(true);
      setVisible(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000));
    } catch {
      // ignore
    }
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setVisible(false);
      }
    } finally {
      setDeferredPrompt(null);
    }
  };

  if (!visible) return null;

  return (
    <div className="pwa-install-banner" role="region" aria-label="Instalar aplicativo">
      <div className="pwa-banner-left">
        <span className="pwa-banner-icon">
          <Smartphone size={18} strokeWidth={2.1} />
        </span>
        <div className="pwa-banner-copy">
          <strong>Instale o Prospera Conta no celular</strong>
          {showIosHint ? (
            <span>
              Toque em <Share size={13} style={{ verticalAlign: 'middle' }} /> <strong>Compartilhar</strong> e depois em <strong>"Adicionar à Tela de Início"</strong>.
            </span>
          ) : (
            <span>Acesse em 1 toque como um aplicativo nativo, em tela cheia.</span>
          )}
        </div>
      </div>

      <div className="pwa-banner-actions">
        {!showIosHint && deferredPrompt && (
          <button type="button" className="pwa-btn-install" onClick={handleInstallClick}>
            <Download size={14} strokeWidth={2.2} />
            <span>Instalar</span>
          </button>
        )}
        <button
          type="button"
          className="pwa-btn-close"
          onClick={handleDismiss}
          aria-label="Dispensar aviso de instalação"
          title="Agora não"
        >
          <X size={16} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}

export default PwaInstallBanner;
