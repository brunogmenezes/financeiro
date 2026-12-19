import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  TrendingUp,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck
} from 'lucide-react';
import { resetPassword } from '../services/api';
import './Login.css';

function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!token) {
      setError('Link de recuperação inválido. Solicite um novo link na tela de login.');
      return;
    }
    if (novaSenha.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setError('As senhas digitadas não conferem.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPassword(token, novaSenha);
      setSuccess(res.data?.message || 'Senha redefinida com sucesso!');
      setTimeout(() => navigate('/login'), 2500);
    } catch (err) {
      setError(err.response?.data?.error || 'Não foi possível redefinir a senha. Solicite um novo link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="login-hero-inner">
          <div className="login-brand">
            <div className="login-brand-mark">
              <TrendingUp size={22} strokeWidth={2.4} />
            </div>
            <div>
              <span className="login-brand-title">Prospera Conta</span>
              <span className="login-brand-sub">Gestão Financeira Inteligente</span>
            </div>
          </div>

          <div className="login-hero-copy">
            <h2>Segurança total para a sua conta financeira.</h2>
            <p>
              Crie uma nova senha forte para voltar a acessar suas contas, cartões, metas e Consultor IA com tranquilidade.
            </p>
          </div>

          <div className="login-features">
            <div className="login-feature-item">
              <span className="login-feature-icon"><ShieldCheck size={18} strokeWidth={2} /></span>
              <div>
                <strong>Link criptografado de uso único</strong>
                <span>Expira automaticamente em 1 hora após a solicitação.</span>
              </div>
            </div>
          </div>

          <div className="login-hero-footer">
            <span>© {new Date().getFullYear()} Prospera Conta • prosperaconta.com.br</span>
          </div>
        </div>
      </section>

      <section className="login-form-side">
        <div className="login-card">
          <div className="login-mobile-brand">
            <div className="login-brand-mark">
              <TrendingUp size={20} strokeWidth={2.4} />
            </div>
            <span className="login-mobile-title">Prospera Conta</span>
          </div>

          <div className="login-card-header">
            <h1>Definir nova senha</h1>
            <p>Escolha uma nova senha com pelo menos 6 caracteres.</p>
          </div>

          {error && (
            <div className="login-error-banner" role="alert">
              <AlertCircle size={17} strokeWidth={2.2} />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="login-success-banner" role="status">
              <CheckCircle2 size={17} strokeWidth={2.2} />
              <span>{success} Redirecionando para o login...</span>
            </div>
          )}

          {!success && (
            <form onSubmit={handleSubmit} className="login-form">
              <div className="login-field">
                <label htmlFor="reset-nova-senha">Nova senha</label>
                <div className="login-input-wrap">
                  <Lock size={17} className="login-input-icon" />
                  <input
                    id="reset-nova-senha"
                    type={showPass ? 'text' : 'password'}
                    value={novaSenha}
                    onChange={(e) => setNovaSenha(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="login-eye-btn"
                    onClick={() => setShowPass(!showPass)}
                    aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="reset-confirmar-senha">Confirmar nova senha</label>
                <div className="login-input-wrap">
                  <Lock size={17} className="login-input-icon" />
                  <input
                    id="reset-confirmar-senha"
                    type={showPass ? 'text' : 'password'}
                    value={confirmarSenha}
                    onChange={(e) => setConfirmarSenha(e.target.value)}
                    placeholder="Digite novamente"
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>

              <button type="submit" className="login-submit-btn" disabled={submitting}>
                <span>{submitting ? 'Salvando...' : 'Salvar nova senha'}</span>
                {!submitting && <ArrowRight size={17} strokeWidth={2.2} />}
              </button>
            </form>
          )}

          <p className="login-switch-text">
            Voltar para a tela inicial?
            <button type="button" onClick={() => navigate('/login')}>Ir para o login</button>
          </p>
        </div>
      </section>
    </div>
  );
}

export default ResetPassword;
