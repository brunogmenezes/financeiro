import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import {
  TrendingUp,
  Sparkles,
  ShieldCheck,
  PieChart,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import { login, register, googleLogin, forgotPassword } from '../services/api';
import './Login.css';

function Login({ initialMode = 'login' }) {
  const [isRegister, setIsRegister] = useState(initialMode === 'register');
  const [isForgot, setIsForgot] = useState(false);

  useEffect(() => {
    setIsRegister(initialMode === 'register');
    setIsForgot(false);
    setError('');
  }, [initialMode]);
  const [forgotSent, setForgotSent] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    nome: '',
    email: '',
    senha: ''
  });
  const [error, setError] = useState('');
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const navigate = useNavigate();

  const triggerToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 4000);
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAuthSuccess = (response) => {
    localStorage.setItem('token', response.data.token);
    localStorage.setItem('user', JSON.stringify(response.data.user));

    const tema = response.data.user.cor_tema || 'roxo';
    document.documentElement.setAttribute('data-theme', tema);

    navigate(response.data.user.is_admin ? '/manager' : '/dashboard');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      if (isForgot) {
        const res = await forgotPassword(formData.email);
        const msg = res.data?.message || 'Se o e-mail estiver cadastrado, enviamos o link de recuperação.';
        setForgotSent(msg);
        triggerToast(msg, 'success');
      } else if (isRegister) {
        await register(formData.nome, formData.email, formData.senha);
        triggerToast('Conta criada com 7 dias grátis no plano PRO! Faça login para começar.');
        setIsRegister(false);
        setFormData({ nome: '', email: formData.email, senha: '' });
      } else {
        const response = await login(formData.email, formData.senha);
        handleAuthSuccess(response);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Erro ao processar requisição');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    try {
      setError('');
      setSubmitting(true);
      const response = await googleLogin(credentialResponse.credential);
      handleAuthSuccess(response);
    } catch (err) {
      setError('Erro ao autenticar com Google');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      {/* Painel esquerdo (Branding & Proposta de Valor - Desktop) */}
      <section className="login-hero">
        <div className="login-hero-inner">
          <div className="login-brand">
            <div className="login-brand-mark">
              <TrendingUp size={22} strokeWidth={2.4} />
            </div>
            <div>
              <span className="login-brand-title">Prospera</span>
              <span className="login-brand-sub">Gestão Financeira Inteligente</span>
            </div>
          </div>

          <div className="login-hero-copy">
            <h2>Clareza total sobre o seu dinheiro, todos os dias.</h2>
            <p>
              Organize contas, cartões de crédito, metas e carteira B3 com ajuda de um Consultor Financeiro IA sempre conectado aos seus números reais.
            </p>
          </div>

          <div className="login-features">
            <div className="login-feature-item">
              <span className="login-feature-icon"><Sparkles size={18} strokeWidth={2} /></span>
              <div>
                <strong>Consultor IA por texto ou voz</strong>
                <span>Lance gastos falando e receba diagnósticos práticos na hora.</span>
              </div>
            </div>
            <div className="login-feature-item">
              <span className="login-feature-icon"><PieChart size={18} strokeWidth={2} /></span>
              <div>
                <strong>Carteira B3 e Renda Fixa</strong>
                <span>Cotações automáticas da B3 e importação de extratos em PDF com IA.</span>
              </div>
            </div>
            <div className="login-feature-item">
              <span className="login-feature-icon"><ShieldCheck size={18} strokeWidth={2} /></span>
              <div>
                <strong>Feito para celular e computador</strong>
                <span>Experiência rápida, segura e sincronizada onde você estiver.</span>
              </div>
            </div>
          </div>

          <div className="login-hero-footer">
            <span>© {new Date().getFullYear()} Prospera • Dados protegidos e isolados por conta</span>
          </div>
        </div>
      </section>

      {/* Painel direito (Formulário Clean Fintech) */}
      <section className="login-form-side">
        <div className="login-card">
          {/* Header mobile da marca */}
          <div className="login-mobile-brand">
            <div className="login-brand-mark">
              <TrendingUp size={20} strokeWidth={2.4} />
            </div>
            <span className="login-mobile-title">Prospera</span>
          </div>

          <div className="login-card-header">
            <h1>{isForgot ? 'Recuperar senha' : isRegister ? 'Crie sua conta' : 'Bem-vindo de volta'}</h1>
            <p>
              {isForgot
                ? 'Informe o e-mail da sua conta para receber o link de redefinição.'
                : isRegister
                ? 'Ganhe 7 dias grátis no plano PRO para testar tudo — sem cartão de crédito.'
                : 'Entre para acessar seu painel financeiro e consultor IA.'}
            </p>
          </div>

          {!isForgot && (
            <div className="login-mode-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={!isRegister}
                className={`login-mode-tab ${!isRegister ? 'active' : ''}`}
                onClick={() => { setIsRegister(false); setError(''); }}
              >
                Entrar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isRegister}
                className={`login-mode-tab ${isRegister ? 'active' : ''}`}
                onClick={() => { setIsRegister(true); setError(''); }}
              >
                Criar conta
              </button>
            </div>
          )}

          {error && (
            <div className="login-error-banner" role="alert">
              <AlertCircle size={17} strokeWidth={2.2} />
              <span>{error}</span>
            </div>
          )}

          {isForgot && forgotSent && (
            <div className="login-success-banner" role="status">
              <CheckCircle2 size={17} strokeWidth={2.2} />
              <span>{forgotSent}</span>
            </div>
          )}

          {!isForgot && (
            <>
              <div className="login-social">
                <GoogleLogin
                  onSuccess={handleGoogleSuccess}
                  onError={() => setError('Falha no login com Google')}
                  useOneTap
                  theme="outline"
                  shape="rectangular"
                  size="large"
                  text={isRegister ? 'signup_with' : 'signin_with'}
                  width="280"
                />
              </div>

              <div className="login-divider">
                <span>ou continue com e-mail</span>
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="login-form">
            {!isForgot && isRegister && (
              <div className="login-field">
                <label htmlFor="login-nome">Nome completo</label>
                <div className="login-input-wrap">
                  <User size={17} className="login-input-icon" />
                  <input
                    id="login-nome"
                    type="text"
                    name="nome"
                    value={formData.nome}
                    onChange={handleChange}
                    placeholder="Seu nome completo"
                    autoComplete="name"
                    required
                  />
                </div>
              </div>
            )}

            <div className="login-field">
              <label htmlFor="login-email">{isForgot || isRegister ? 'E-mail' : 'E-mail ou usuário'}</label>
              <div className="login-input-wrap">
                <Mail size={17} className="login-input-icon" />
                <input
                  id="login-email"
                  type={isForgot || isRegister ? 'email' : 'text'}
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="voce@email.com"
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            {!isForgot && (
              <div className="login-field">
                <div className="login-label-row">
                  <label htmlFor="login-senha">Senha</label>
                  {!isRegister && (
                    <button
                      type="button"
                      className="login-forgot-link"
                      onClick={() => { setIsForgot(true); setError(''); setForgotSent(''); }}
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>
                <div className="login-input-wrap">
                  <Lock size={17} className="login-input-icon" />
                  <input
                    id="login-senha"
                    type={showPassword ? 'text' : 'password'}
                    name="senha"
                    value={formData.senha}
                    onChange={handleChange}
                    placeholder="••••••••"
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    required
                  />
                  <button
                    type="button"
                    className="login-eye-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
            )}

            <button type="submit" className="login-submit-btn" disabled={submitting}>
              <span>
                {submitting
                  ? 'Processando...'
                  : isForgot
                  ? 'Enviar link de recuperação'
                  : isRegister
                  ? 'Criar conta grátis'
                  : 'Entrar na conta'}
              </span>
              {!submitting && <ArrowRight size={17} strokeWidth={2.2} />}
            </button>
          </form>

          {isForgot ? (
            <p className="login-switch-text">
              Lembrou sua senha?
              <button type="button" onClick={() => { setIsForgot(false); setError(''); setForgotSent(''); }}>
                Voltar para o login
              </button>
            </p>
          ) : (
            <p className="login-switch-text">
              {isRegister ? 'Já possui uma conta?' : 'Ainda não tem conta?'}
              <button type="button" onClick={() => { setIsRegister(!isRegister); setError(''); }}>
                {isRegister ? 'Fazer login' : 'Cadastre-se grátis'}
              </button>
            </p>
          )}
        </div>
      </section>

      {toast.show && (
        <div className={`login-toast ${toast.type}`}>
          {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default Login;
