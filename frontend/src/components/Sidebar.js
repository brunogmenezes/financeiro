import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  TrendingUp,
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Bell,
  FolderKanban,
  Crown,
  History,
  Mail,
  Settings,
  User,
  LogOut,
  ChevronUp,
  Menu,
  X,
  Plus,
  Sparkles,
  Headphones,
  Trophy
} from 'lucide-react';
import ProfileModal from './ProfileModal';
import { getSuporteUnreadCount } from '../services/api';
import './Sidebar.css';

function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || '{}'));
  const [profileOpen, setProfileOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [suporteUnread, setSuporteUnread] = useState(0);
  const profileRef = useRef(null);

  useEffect(() => {
    const loadUnread = async () => {
      if (!localStorage.getItem('token')) return;
      try {
        const res = await getSuporteUnreadCount();
        setSuporteUnread(res.data?.unread || 0);
      } catch {
        // Silencioso para não poluir a navegação
      }
    };
    loadUnread();
    const interval = setInterval(loadUnread, 20000);
    window.addEventListener('prospera:suporte-updated', loadUnread);
    return () => {
      clearInterval(interval);
      window.removeEventListener('prospera:suporte-updated', loadUnread);
    };
  }, [location.pathname]);

  useEffect(() => {
    const syncUser = () => {
      setUser(JSON.parse(localStorage.getItem('user') || '{}'));
    };
    window.addEventListener('prospera:user-updated', syncUser);
    window.addEventListener('storage', syncUser);
    return () => {
      window.removeEventListener('prospera:user-updated', syncUser);
      window.removeEventListener('storage', syncUser);
    };
  }, []);

  const getTrialDaysLeft = () => {
    if (!user.pro_expires_at) return null;
    return Math.max(0, Math.ceil((new Date(user.pro_expires_at) - new Date()) / (1000 * 60 * 60 * 24)));
  };

  const trialDaysLeft = user.is_pro && user.is_trial && !user.is_admin ? getTrialDaysLeft() : null;
  const planPillLabel = user.is_admin
    ? 'ADMIN'
    : user.is_pro && user.is_trial
    ? `TRIAL${trialDaysLeft !== null ? ` ${trialDaysLeft}d` : ''}`
    : 'PRO';

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  const handleNavigate = (path) => {
    navigate(path);
    setIsMobileOpen(false);
  };

  const handleQuickNewLancamento = () => {
    setIsMobileOpen(false);
    if (location.pathname === '/dashboard' || location.pathname === '/lancamentos') {
      window.dispatchEvent(new CustomEvent('prospera:novo-lancamento'));
    } else {
      navigate('/dashboard?novo=1');
    }
  };

  const handleQuickOpenIA = () => {
    setIsMobileOpen(false);
    if (location.pathname === '/dashboard') {
      window.dispatchEvent(new CustomEvent('prospera:abrir-ia'));
    } else {
      navigate('/dashboard?ia=1');
    }
  };

  const handleQuickOpenRetrospectiva = () => {
    setIsMobileOpen(false);
    if (location.pathname === '/dashboard') {
      window.dispatchEvent(new CustomEvent('prospera:abrir-retrospectiva'));
    } else {
      navigate('/dashboard?retrospectiva=1');
    }
  };

  const anoRetroBadge = (() => {
    const now = new Date();
    return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  })();

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileOpen && profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [profileOpen]);

  const isActive = (path) => location.pathname === path;

  const getInitials = (name) => {
    if (!name) return 'U';
    const names = name.trim().split(/\s+/);
    if (names.length >= 2) return (names[0][0] + names[names.length - 1][0]).toUpperCase();
    return name[0].toUpperCase();
  };

  return (
    <>
      {/* Mobile Clean Top Header (<= 768px) */}
      <header className="mobile-topbar">
        <button
          type="button"
          className="mobile-topbar-brand"
          onClick={() => handleNavigate(user.is_admin ? '/manager' : '/dashboard')}
        >
          <span className="mobile-brand-mark">
            <TrendingUp size={17} strokeWidth={2.4} />
          </span>
          <span className="mobile-brand-name">Prospera</span>
          {(user.is_pro || user.is_admin) && (
            <span className={`brand-pro-pill ${user.is_trial && !user.is_admin ? 'trial' : ''}`}>{planPillLabel}</span>
          )}
        </button>

        <div className="mobile-topbar-actions">
          <button
            type="button"
            className="mobile-avatar-btn"
            onClick={() => setShowProfileModal(true)}
            aria-label="Meu Perfil"
            title="Meu Perfil"
          >
            {getInitials(user.nome)}
          </button>
          <button
            type="button"
            className={`mobile-menu-btn ${isMobileOpen ? 'active' : ''}`}
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            aria-label="Abrir Menu"
          >
            {isMobileOpen ? <X size={20} strokeWidth={2.2} /> : <Menu size={20} strokeWidth={2.2} />}
          </button>
        </div>
      </header>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div className="sidebar-overlay" onClick={() => setIsMobileOpen(false)} />
      )}

      {/* Desktop Sidebar & Mobile Slide-over Drawer */}
      <aside className={`sidebar ${isMobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <div className="brand-content" onClick={() => handleNavigate(user.is_admin ? '/manager' : '/dashboard')}>
            <div className="logo-badge">
              <TrendingUp size={20} strokeWidth={2.4} />
            </div>
            <div className="brand-text">
              <div className="brand-title-row">
                <h1 className="brand-name">Prospera</h1>
                {(user.is_pro || user.is_admin) && (
                  <span className={`brand-pro-pill ${user.is_trial && !user.is_admin ? 'trial' : ''}`}>{planPillLabel}</span>
                )}
              </div>
              <span className="brand-tagline">Gestão Inteligente</span>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-mobile-close"
            onClick={() => setIsMobileOpen(false)}
            aria-label="Fechar Menu"
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {!user.is_admin && (
            <div className="nav-group">
              <span className="nav-group-label">Principal</span>
              <div className="nav-section">
                <button onClick={() => handleNavigate('/dashboard')} className={`nav-item ${isActive('/dashboard') ? 'active' : ''}`}>
                  <span className="nav-icon"><LayoutDashboard size={18} strokeWidth={1.9} /></span>
                  <span>Início</span>
                </button>
                <button onClick={() => handleNavigate('/lancamentos')} className={`nav-item ${isActive('/lancamentos') ? 'active' : ''}`}>
                  <span className="nav-icon"><ArrowLeftRight size={18} strokeWidth={1.9} /></span>
                  <span>Lançamentos</span>
                </button>
                <button onClick={() => handleNavigate('/contas')} className={`nav-item ${isActive('/contas') ? 'active' : ''}`}>
                  <span className="nav-icon"><Wallet size={18} strokeWidth={1.9} /></span>
                  <span>Contas</span>
                </button>
                <button onClick={() => handleNavigate('/lembretes')} className={`nav-item ${isActive('/lembretes') ? 'active' : ''}`}>
                  <span className="nav-icon"><Bell size={18} strokeWidth={1.9} /></span>
                  <span>Lembretes</span>
                </button>
                <button onClick={handleQuickOpenRetrospectiva} className="nav-item nav-item-retro">
                  <span className="nav-icon"><Trophy size={18} strokeWidth={1.9} /></span>
                  <span>Retrospectiva</span>
                  <span className="nav-retro-pill">{anoRetroBadge}</span>
                </button>
              </div>
            </div>
          )}

          <div className="nav-group">
            <span className="nav-group-label">{user.is_admin ? 'Administração' : 'Gestão'}</span>
            <div className="nav-section">
              <button onClick={() => handleNavigate('/categorias')} className={`nav-item ${isActive('/categorias') ? 'active' : ''}`}>
                <span className="nav-icon"><FolderKanban size={18} strokeWidth={1.9} /></span>
                <span>Categorias</span>
              </button>

              {!user.is_admin && (
                <>
                  <button onClick={() => handleNavigate('/assinatura')} className={`nav-item ${isActive('/assinatura') ? 'active' : ''}`}>
                    <span className="nav-icon"><Crown size={18} strokeWidth={1.9} /></span>
                    <span>Assinatura</span>
                  </button>
                  <button onClick={() => handleNavigate('/suporte')} className={`nav-item ${isActive('/suporte') ? 'active' : ''}`}>
                    <span className="nav-icon"><Headphones size={18} strokeWidth={1.9} /></span>
                    <span>Suporte</span>
                    {suporteUnread > 0 && <span className="nav-unread-badge">{suporteUnread}</span>}
                  </button>
                </>
              )}

              <button onClick={() => handleNavigate('/logs')} className={`nav-item ${isActive('/logs') ? 'active' : ''}`}>
                <span className="nav-icon"><History size={18} strokeWidth={1.9} /></span>
                <span>Histórico</span>
              </button>

              {user.is_admin && (
                <>
                  <button onClick={() => handleNavigate('/logs-envios')} className={`nav-item ${isActive('/logs-envios') ? 'active' : ''}`}>
                    <span className="nav-icon"><Mail size={18} strokeWidth={1.9} /></span>
                    <span>Logs de Envios</span>
                  </button>
                  <button onClick={() => handleNavigate('/manager?tab=suporte')} className={`nav-item ${location.pathname === '/manager' && location.search.includes('tab=suporte') ? 'active' : ''}`}>
                    <span className="nav-icon"><Headphones size={18} strokeWidth={1.9} /></span>
                    <span>Chamados</span>
                    {suporteUnread > 0 && <span className="nav-unread-badge">{suporteUnread}</span>}
                  </button>
                  <button onClick={() => handleNavigate('/manager')} className={`nav-item ${location.pathname === '/manager' && !location.search.includes('tab=suporte') ? 'active' : ''}`}>
                    <span className="nav-icon"><Settings size={18} strokeWidth={1.9} /></span>
                    <span>Manager</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </nav>

        <div className="sidebar-footer" ref={profileRef}>
          <button className="profile-toggle" onClick={() => setProfileOpen(!profileOpen)}>
            <div className="profile-avatar">{getInitials(user.nome)}</div>
            <div className="profile-info">
              <span className="profile-name">{user.nome || 'Usuário'}</span>
              <span className="profile-role">
                {user.is_admin
                  ? 'Administrador'
                  : user.is_pro && user.is_trial
                  ? `Teste PRO${trialDaysLeft !== null ? ` (${trialDaysLeft}d)` : ''}`
                  : user.is_pro
                  ? 'Plano PRO'
                  : 'Plano Normal'}
              </span>
            </div>
            <ChevronUp size={16} className={`profile-arrow ${profileOpen ? 'open' : ''}`} />
          </button>

          {profileOpen && (
            <div className="profile-dropdown-up">
              <button onClick={() => { setShowProfileModal(true); setProfileOpen(false); setIsMobileOpen(false); }} className="dropdown-item">
                <User size={16} strokeWidth={2} />
                <span>Meu Perfil</span>
              </button>
              <div className="dropdown-divider" />
              <button onClick={handleLogout} className="dropdown-item logout">
                <LogOut size={16} strokeWidth={2} />
                <span>Sair</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Native-Style Bottom Navigation Bar (<= 768px, usuários não-admin) */}
      {!user.is_admin && (
        <nav className="mobile-bottom-nav" aria-label="Navegação principal">
          <button
            type="button"
            className={`bottom-nav-item ${isActive('/dashboard') ? 'active' : ''}`}
            onClick={() => handleNavigate('/dashboard')}
          >
            <LayoutDashboard size={20} strokeWidth={isActive('/dashboard') ? 2.3 : 1.85} />
            <span>Início</span>
          </button>

          <button
            type="button"
            className={`bottom-nav-item ${isActive('/lancamentos') ? 'active' : ''}`}
            onClick={() => handleNavigate('/lancamentos')}
          >
            <ArrowLeftRight size={20} strokeWidth={isActive('/lancamentos') ? 2.3 : 1.85} />
            <span>Extrato</span>
          </button>

          <button
            type="button"
            className="bottom-nav-fab"
            onClick={handleQuickNewLancamento}
            aria-label="Novo Lançamento"
            title="Novo Lançamento"
          >
            <Plus size={24} strokeWidth={2.5} />
          </button>

          <button
            type="button"
            className={`bottom-nav-item ${isActive('/contas') ? 'active' : ''}`}
            onClick={() => handleNavigate('/contas')}
          >
            <Wallet size={20} strokeWidth={isActive('/contas') ? 2.3 : 1.85} />
            <span>Contas</span>
          </button>

          <button
            type="button"
            className="bottom-nav-item bottom-nav-ai"
            onClick={handleQuickOpenIA}
          >
            <Sparkles size={20} strokeWidth={2} />
            <span>IA</span>
          </button>
        </nav>
      )}

      <ProfileModal isOpen={showProfileModal} onClose={() => setShowProfileModal(false)} />
    </>
  );
}

export default Sidebar;
