import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  TrendingUp,
  Sparkles,
  Mic,
  FileSpreadsheet,
  PieChart,
  Bell,
  Smartphone,
  ShieldCheck,
  Check,
  ArrowRight,
  ChevronDown,
  Wallet,
  CreditCard,
  Crown
} from 'lucide-react';
import { getPublicSubscriptionConfig } from '../services/api';
import './LandingPage.css';

const FAQ_ITEMS = [
  {
    q: 'Preciso cadastrar cartão de crédito para testar os 7 dias grátis?',
    a: 'Não! Você cria sua conta com e-mail ou Google em segundos e já ganha 7 dias completos no plano PRO sem informar nenhum dado de pagamento.'
  },
  {
    q: 'O que acontece após os 7 dias se eu não quiser assinar o PRO?',
    a: 'Nada é cobrado automaticamente. Sua conta volta automaticamente para o Plano Normal (gratuito) e todos os seus lançamentos continuam salvos com segurança.'
  },
  {
    q: 'Funciona no celular Android e iPhone?',
    a: 'Sim! O Prospera Conta foi desenhado primeiro para o celular e pode ser instalado na tela inicial (PWA) para abrir em tela cheia como um aplicativo nativo — além de funcionar no computador.'
  },
  {
    q: 'Como funciona o Consultor Financeiro IA por voz?',
    a: 'Basta tocar no microfone e falar algo como "Gastei 85 reais no mercado no Nubank". A IA identifica conta, categoria e subcategoria e mostra um card pronto para você confirmar em 1 toque.'
  },
  {
    q: 'Como funciona o pagamento do Plano PRO?',
    a: 'O pagamento é feito via PIX com ativação instantânea em segundos, sem fidelidade e sem cobranças surpresa no cartão.'
  }
];

function LandingPage() {
  const navigate = useNavigate();
  const [proPrice, setProPrice] = useState('9.99');
  const [openFaq, setOpenFaq] = useState(0);

  // Se o usuário já estiver autenticado, vai direto para o painel
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      try {
        const user = JSON.parse(localStorage.getItem('user') || '{}');
        navigate(user.is_admin ? '/manager' : '/dashboard', { replace: true });
      } catch {
        navigate('/dashboard', { replace: true });
      }
    }
  }, [navigate]);

  useEffect(() => {
    getPublicSubscriptionConfig()
      .then((res) => {
        if (res.data?.preco_assinatura) {
          setProPrice(String(res.data.preco_assinatura));
        }
      })
      .catch(() => {});
  }, []);

  const precoFormatado = parseFloat(proPrice || 9.99).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  return (
    <div className="lp-page">
      {/* Navbar fixa translúcida */}
      <header className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <a href="#topo" className="lp-brand">
            <span className="lp-brand-mark">
              <TrendingUp size={19} strokeWidth={2.4} />
            </span>
            <span className="lp-brand-text">Prospera Conta</span>
          </a>

          <nav className="lp-nav-links" aria-label="Navegação principal">
            <a href="#recursos">Recursos</a>
            <a href="#como-funciona">Como funciona</a>
            <a href="#planos">Planos</a>
            <a href="#duvidas">Dúvidas</a>
          </nav>

          <div className="lp-nav-actions">
            <button type="button" className="lp-btn-ghost" onClick={() => navigate('/login')}>
              Entrar
            </button>
            <button type="button" className="lp-btn-primary" onClick={() => navigate('/cadastro')}>
              <span>7 dias grátis</span>
              <ArrowRight size={15} strokeWidth={2.3} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="topo" className="lp-hero">
        <div className="lp-container lp-hero-grid">
          <div className="lp-hero-copy">
            <div className="lp-hero-pill">
              <Sparkles size={14} strokeWidth={2.2} />
              <span>7 dias GRÁTIS no plano PRO • Sem cartão de crédito</span>
            </div>

            <h1>
              Clareza total sobre o seu dinheiro, <span>direto no celular.</span>
            </h1>

            <p className="lp-hero-sub">
              Chega de planilhas complicadas. Controle contas, cartões de crédito, faturas em CSV/PDF, metas e carteira B3 — e lance gastos falando por voz com seu <strong>Consultor Financeiro IA</strong>.
            </p>

            <div className="lp-hero-ctas">
              <button
                type="button"
                className="lp-btn-primary lp-btn-lg"
                onClick={() => navigate('/cadastro')}
              >
                <span>Começar 7 dias grátis</span>
                <ArrowRight size={18} strokeWidth={2.3} />
              </button>
              <button
                type="button"
                className="lp-btn-outline lp-btn-lg"
                onClick={() => navigate('/login')}
              >
                Já tenho conta
              </button>
            </div>

            <div className="lp-trust-row">
              <span><Check size={15} /> Sem cadastrar cartão</span>
              <span><Check size={15} /> Login com Google em 1 clique</span>
              <span><Check size={15} /> App instalável (Android e iOS)</span>
            </div>
          </div>

          {/* Showcase interativo Clean Fintech (dados fictícios) */}
          <div className="lp-hero-visual" aria-hidden="true">
            <div className="lp-phone-frame">
              <div className="lp-phone-notch" />
              <div className="lp-phone-topbar">
                <span className="lp-mini-brand">Prospera Conta</span>
                <span className="lp-mini-pro">PRO</span>
              </div>

              <div className="lp-mock-hero-card">
                <span className="lp-mock-label">PATRIMÔNIO TOTAL</span>
                <strong className="lp-mock-total">R$ 48.750,00</strong>
                <div className="lp-mock-subrow">
                  <div className="lp-mock-subpill">
                    <span>Conta Corrente</span>
                    <strong>R$ 12.400,00</strong>
                  </div>
                  <div className="lp-mock-subpill">
                    <span>Investimentos B3</span>
                    <strong>R$ 36.350,00</strong>
                  </div>
                </div>
              </div>

              <div className="lp-mock-kpis">
                <div className="lp-mock-kpi green">
                  <span>Entradas</span>
                  <strong>R$ 9.850,00</strong>
                </div>
                <div className="lp-mock-kpi red">
                  <span>Saídas</span>
                  <strong>R$ 5.420,00</strong>
                </div>
              </div>

              <div className="lp-mock-chart-card">
                <div className="lp-mock-chart-head">
                  <span>Balanço Mensal</span>
                  <span className="lp-mock-score">Saúde: 92 pts</span>
                </div>
                <div className="lp-mock-bars">
                  {[
                    [52, 34],
                    [68, 42],
                    [61, 48],
                    [78, 40],
                    [86, 45],
                    [94, 50]
                  ].map(([ent, sai], idx) => (
                    <div key={idx} className="lp-bar-pair">
                      <span className="lp-bar ent" style={{ height: `${ent}%` }} />
                      <span className="lp-bar sai" style={{ height: `${sai}%` }} />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Card flutuante do Consultor IA por voz */}
            <div className="lp-floating-ai">
              <div className="lp-floating-ai-head">
                <span className="lp-floating-mic"><Mic size={14} strokeWidth={2.2} /></span>
                <span>Consultor IA por voz</span>
              </div>
              <p className="lp-floating-quote">“Gastei 85 reais no mercado no Nubank”</p>
              <div className="lp-floating-confirm">
                <div>
                  <strong>Mercado • R$ 85,00</strong>
                  <span>Nubank • Alimentação</span>
                </div>
                <span className="lp-floating-ok">Confirmar</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Recursos Principais */}
      <section id="recursos" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">TUDO EM UM SÓ LUGAR</span>
            <h2>Ferramentas reais para fazer o dinheiro sobrar todo mês</h2>
            <p>
              Do controle diário no mercado até a sua carteira de ações na B3, pensado para ser rápido no celular.
            </p>
          </div>

          <div className="lp-features-grid">
            <article className="lp-feature-card">
              <span className="lp-feature-icon indigo"><Mic size={20} strokeWidth={2} /></span>
              <h3>Consultor IA por Voz e Texto</h3>
              <p>
                Fale seus gastos no microfone e confirme o lançamento em 1 toque, ou tire dúvidas sobre faturas e onde economizar com base nos seus dados reais.
              </p>
            </article>

            <article className="lp-feature-card">
              <span className="lp-feature-icon emerald"><FileSpreadsheet size={20} strokeWidth={2} /></span>
              <h3>Importação de Fatura (CSV e PDF)</h3>
              <p>
                Suba ou cole o CSV da fatura do Nubank/banco ou envie o PDF. O sistema detecta duplicatas, estornos e sugere categorias pelo seu histórico.
              </p>
            </article>

            <article className="lp-feature-card">
              <span className="lp-feature-icon sky"><PieChart size={20} strokeWidth={2} /></span>
              <h3>Carteira B3 &amp; Renda Fixa</h3>
              <p>
                Acompanhe ações, FIIs, ETFs, Tesouro e CDBs com cotações atualizadas da B3, importação de extrato em PDF e sincronização automática do saldo.
              </p>
            </article>

            <article className="lp-feature-card">
              <span className="lp-feature-icon violet"><CreditCard size={20} strokeWidth={2} /></span>
              <h3>Cartões, Contas &amp; Metas</h3>
              <p>
                Veja o limite usado de cada cartão, parcelas, lançamentos fixos/recorrentes e metas mensais por categoria e subcategoria com alertas visuais.
              </p>
            </article>

            <article className="lp-feature-card">
              <span className="lp-feature-icon amber"><Bell size={20} strokeWidth={2} /></span>
              <h3>Lembretes no WhatsApp e E-mail</h3>
              <p>
                Programe alertas recorrentes e avisos de vencimento diretamente no seu WhatsApp para nunca mais esquecer uma conta ou pagar juros à toa.
              </p>
            </article>

            <article className="lp-feature-card">
              <span className="lp-feature-icon slate"><Smartphone size={20} strokeWidth={2} /></span>
              <h3>App no Celular &amp; Computador</h3>
              <p>
                Experiência Clean Fintech com barra inferior estilo app nativo, instalação na tela inicial (PWA) e privacidade com ocultação rápida de valores.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Como Funciona */}
      <section id="como-funciona" className="lp-section lp-section-alt">
        <div className="lp-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">SIMPLES DE COMEÇAR</span>
            <h2>Organize suas finanças em menos de 3 minutos</h2>
          </div>

          <div className="lp-steps-grid">
            <div className="lp-step-card">
              <span className="lp-step-num">01</span>
              <h3>Crie sua conta grátis</h3>
              <p>Entre com e-mail ou Google. Você recebe automaticamente 7 dias completos no plano PRO sem cartão de crédito.</p>
            </div>
            <div className="lp-step-card">
              <span className="lp-step-num">02</span>
              <h3>Importe ou fale seus gastos</h3>
              <p>Cadastre suas contas, importe a fatura do cartão em CSV/PDF ou fale no microfone para o Consultor IA lançar por você.</p>
            </div>
            <div className="lp-step-card">
              <span className="lp-step-num">03</span>
              <h3>Acompanhe sua evolução</h3>
              <p>Veja seu Score de Saúde Financeira, fluxo de caixa diário, metas e rentabilidade da carteira B3 em tempo real.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Planos e Preços */}
      <section id="planos" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">PREÇO JUSTO E TRANSPARENTE</span>
            <h2>Comece grátis por 7 dias no PRO e decida depois</h2>
            <p>Menos que um café por mês — pagamento instantâneo via PIX, sem fidelidade.</p>
          </div>

          <div className="lp-pricing-grid">
            {/* Plano Gratuito */}
            <div className="lp-price-card">
              <div className="lp-price-head">
                <span className="lp-plan-tag free"><Wallet size={14} /> Plano Normal</span>
                <h3>Grátis</h3>
                <div className="lp-price-value">
                  <strong>R$ 0</strong>
                  <span>/mês</span>
                </div>
                <p>Para organizar o básico sem pressa após o período de teste.</p>
              </div>
              <ul className="lp-price-list">
                <li><Check size={16} /> Controle de contas e lançamentos essenciais</li>
                <li><Check size={16} /> Categorias e subcategorias organizadas</li>
                <li><Check size={16} /> Acesso pelo celular (PWA) e computador</li>
                <li><Check size={16} /> Privacidade com ocultação de saldos</li>
              </ul>
              <button
                type="button"
                className="lp-btn-outline lp-btn-full"
                onClick={() => navigate('/cadastro')}
              >
                Criar conta grátis
              </button>
            </div>

            {/* Plano PRO */}
            <div className="lp-price-card featured">
              <div className="lp-featured-ribbon">7 DIAS GRÁTIS AO CADASTRAR</div>
              <div className="lp-price-head">
                <span className="lp-plan-tag pro"><Crown size={14} /> Plano PRO</span>
                <h3>Completo com IA</h3>
                <div className="lp-price-value">
                  <strong>R$ {precoFormatado}</strong>
                  <span>/mês via PIX</span>
                </div>
                <p>Todos os recursos liberados para controle total das suas finanças.</p>
              </div>
              <ul className="lp-price-list">
                <li><Check size={16} /> <strong>Consultor Financeiro IA</strong> por voz e texto (com histórico)</li>
                <li><Check size={16} /> <strong>Saúde Financeira</strong> + dicas personalizadas por IA</li>
                <li><Check size={16} /> <strong>Importação de faturas</strong> em CSV, PDF e imagem</li>
                <li><Check size={16} /> <strong>Carteira B3</strong> com cotações automáticas e importação de PDF</li>
                <li><Check size={16} /> <strong>Gráficos completos</strong> (balanço mensal + fluxo diário projetivo)</li>
                <li><Check size={16} /> <strong>Lembretes no WhatsApp</strong> e contas/lançamentos ilimitados</li>
              </ul>
              <button
                type="button"
                className="lp-btn-primary lp-btn-full lp-btn-lg"
                onClick={() => navigate('/cadastro')}
              >
                <span>Começar 7 dias grátis no PRO</span>
                <ArrowRight size={17} strokeWidth={2.3} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="duvidas" className="lp-section lp-section-alt">
        <div className="lp-container lp-faq-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">PERGUNTAS FREQUENTES</span>
            <h2>Tire suas dúvidas antes de começar</h2>
          </div>

          <div className="lp-faq-list">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className={`lp-faq-item ${isOpen ? 'open' : ''}`}>
                  <button
                    type="button"
                    className="lp-faq-trigger"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    <ChevronDown size={18} className="lp-faq-chevron" />
                  </button>
                  {isOpen && <p className="lp-faq-answer">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA Final */}
      <section className="lp-final-cta">
        <div className="lp-container">
          <div className="lp-final-cta-card">
            <div className="lp-final-badge">
              <ShieldCheck size={15} /> Dados isolados e protegidos por conta
            </div>
            <h2>Comece hoje a ter paz com o seu dinheiro.</h2>
            <p>
              Crie sua conta gratuita agora, aproveite 7 dias liberados no plano PRO e veja na prática como fica simples controlar suas finanças.
            </p>
            <button
              type="button"
              className="lp-btn-white lp-btn-lg"
              onClick={() => navigate('/cadastro')}
            >
              <span>Criar minha conta com 7 dias grátis</span>
              <ArrowRight size={18} strokeWidth={2.3} />
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <div className="lp-footer-brand">
            <span className="lp-brand-mark small">
              <TrendingUp size={15} strokeWidth={2.4} />
            </span>
            <span>© {new Date().getFullYear()} Prospera Conta • prosperaconta.com.br</span>
          </div>
          <div className="lp-footer-links">
            <button type="button" onClick={() => navigate('/login')}>Entrar</button>
            <button type="button" onClick={() => navigate('/cadastro')}>Criar conta grátis</button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
