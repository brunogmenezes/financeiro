import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Sparkles,
  RefreshCw,
  Plus,
  Crown,
  SlidersHorizontal,
  ArrowUp,
  Eye,
  EyeOff,
  CreditCard,
  Landmark,
  PiggyBank,
  TrendingUp,
  Banknote,
  Wallet,
  Calendar,
  FileUp,
  Copy,
  Download,
  BarChart3,
  Target,
  Layers,
  AlertTriangle,
  MessageSquare,
  Send,
  CheckCircle2,
  Lightbulb,
  Loader2,
  X,
  Search,
  FileText,
  Trophy
} from 'lucide-react';
import { Bar, Pie, Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Title,
  Tooltip,
  Legend,
  ArcElement,
} from 'chart.js';
import WelcomeWizard from '../components/WelcomeWizard';
import InvoiceImportModal from '../components/InvoiceImportModal';
import ExportLancamentosModal from '../components/ExportLancamentosModal';
import InvestimentosModal from '../components/InvestimentosModal';
import AssistenteIAModal from '../components/AssistenteIAModal';
import RelatorioMensalModal from '../components/RelatorioMensalModal';
import RetrospectivaAnualModal from '../components/RetrospectivaAnualModal';
import {
  saldosContasMarkdown,
  saldosContasCsv,
  carteiraInvestimentosMarkdown,
  carteiraInvestimentosCsv
} from '../utils/saldosContas';
import { 
  getDashboard, 
  getLancamentos, 
  deleteLancamento, 
  updateLancamento, 
  createLancamento, 
  getContas, 
  getInvestimentos,
  getDicasIA,
  getHistoricoChatIA,
  togglePagoLancamento,
  getCategorias,
  getSubcategorias,
  getEntradasProjetivas,
  createEntradasProjetivasBulk,
  deleteEntradaProjetiva,
  generatePixSubscription,
  checkSubscriptionStatus,
  getPerfil
} from '../services/api';
import './Dashboard.css';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Title,
  Tooltip,
  Legend,
  ArcElement
);

function Dashboard() {
  const [dashboardData, setDashboardData] = useState([]);
  const [lancamentos, setLancamentos] = useState([]);
  const [contas, setContas] = useState([]);
  const [investimentos, setInvestimentos] = useState([]);
  const [contaInvestimentoModal, setContaInvestimentoModal] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showProLimitModal, setShowProLimitModal] = useState(false);
  const [proLimitMessage, setProLimitMessage] = useState('');
  const [itemToDelete, setItemToDelete] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [editingLancamento, setEditingLancamento] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [mostrarValores, setMostrarValores] = useState(true);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [showPagoModal, setShowPagoModal] = useState(false);
  const [pagoItem, setPagoItem] = useState(null);
  const [showWizard, setShowWizard] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showRelatorioModal, setShowRelatorioModal] = useState(false);
  const [showRetrospectivaModal, setShowRetrospectivaModal] = useState(false);
  const [retroBannerDismissed, setRetroBannerDismissed] = useState(false);

  // Consultor Financeiro IA (Card Saúde Financeira + Modal de Chat)
  const [iaInsights, setIaInsights] = useState(null);
  const [loadingIaInsights, setLoadingIaInsights] = useState(false);
  const [iaQuickInput, setIaQuickInput] = useState('');
  const [showIaChatModal, setShowIaChatModal] = useState(false);
  const [iaChatMessages, setIaChatMessages] = useState([]);
  const [iaPendingPrompt, setIaPendingPrompt] = useState('');
  
  // Checkout PRO
  const [pixData, setPixData] = useState(null);
  const [isGeneratingPix, setIsGeneratingPix] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState(null); // 'PENDING', 'PAID', 'EXPIRED'
  const [subscriptionPrice, setSubscriptionPrice] = useState('9.99');
  const pollingRef = useRef(null);
  
  const filterRef = useRef(null);
  const healthCardRef = useRef(null);
  const [highlightHealthCard, setHighlightHealthCard] = useState(false);
  const [entradasProjetivas, setEntradasProjetivas] = useState([]);
  const [showModalProjetivas, setShowModalProjetivas] = useState(false);
  const [modoGraficoProjetivo, setModoGraficoProjetivo] = useState(false);
  const [usarSaldoAnterior, setUsarSaldoAnterior] = useState(false);
  const [projetivasList, setProjetivasList] = useState([{ data: new Date().toLocaleDateString('en-CA'), valor: '', descricao: '' }]);
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(null);
  
  const totalProjetivas = entradasProjetivas.reduce((sum, p) => sum + parseFloat(p.valor || 0), 0);
  
  // Define o mês atual como filtro padrão (YYYY-MM)
  const mesAtual = new Date().toLocaleDateString('en-CA').slice(0, 7);
  const [filterMes, setFilterMes] = useState(mesAtual);
  const [filterTipo, setFilterTipo] = useState('TODOS');
  const [filterCategoria, setFilterCategoria] = useState('TODAS');
  const [filterSubcategoria, setFilterSubcategoria] = useState('TODAS');
  const [filterConta, setFilterConta] = useState('TODAS');
  const [filterAtraso, setFilterAtraso] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [categorias, setCategorias] = useState([]);
  const [subcategorias, setSubcategorias] = useState([]);

  // Custom Month Picker States
  const monthPickerRef = useRef(null);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(new Date().getFullYear());
  
  const [formData, setFormData] = useState({
    descricao: '',
    valor: '',
    tipo: 'saida',
    data: new Date().toLocaleDateString('en-CA'),
    conta_id: '',
    conta_destino_id: '',
    categoria_id: '',
    subcategoria_id: '',
    pago: false,
    parcelado: false,
    recorrente: false,
    num_parcelas: 1
  });
  const [selectedContaInfo, setSelectedContaInfo] = useState(null);
  const [quickAddType, setQuickAddType] = useState(null); // 'entrada' ou 'saida'
  const [selectedContas, setSelectedContas] = useState([]);
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || '{}'));

  useEffect(() => {
    if (formData.conta_id) {
      const conta = contas.find(c => String(c.id) === String(formData.conta_id));
      setSelectedContaInfo(conta || null);
    } else {
      setSelectedContaInfo(null);
    }
  }, [formData.conta_id, contas]);

  // Custom Month Picker logic
  useEffect(() => {
    if (filterMes && filterMes !== 'TODOS') {
      const [year] = filterMes.split('-').map(Number);
      setPickerYear(year);
    } else {
      setPickerYear(new Date().getFullYear());
    }
  }, [filterMes]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (monthPickerRef.current && !monthPickerRef.current.contains(event.target)) {
        setShowMonthPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getFilterMesLabel = () => {
    if (!filterMes || filterMes === 'TODOS') return 'Todos os meses';
    const [year, monthNum] = filterMes.split('-');
    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    return `${meses[parseInt(monthNum, 10) - 1]}/${year}`;
  };

  const handlePrevYear = (e) => {
    e.stopPropagation();
    setPickerYear(prev => prev - 1);
  };

  const handleNextYear = (e) => {
    e.stopPropagation();
    setPickerYear(prev => prev + 1);
  };

  const handleSelectMonth = (monthIndex) => {
    const formattedMonth = String(monthIndex + 1).padStart(2, '0');
    setFilterMes(`${pickerYear}-${formattedMonth}`);
    setShowMonthPicker(false);
  };

  const handleSelectTodos = () => {
    setFilterMes('TODOS');
    setShowMonthPicker(false);
  };

  const triggerToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 4000);
  };

  useEffect(() => {
    checkOnboarding();
    loadDashboard();
    loadLancamentos();
    loadContas();
    loadInvestimentos();
    loadHistoricoChatIA();
    loadCategorias();
    loadEntradasProjetivas();
    loadSubPrice();
    // eslint-disable-next-line
  }, []);

  const checkOnboarding = async () => {
    try {
      const response = await getPerfil();
      const perfil = response.data || {};
      const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
      const wasPro = Boolean(storedUser.is_pro);

      const updatedUser = {
        ...storedUser,
        nome: perfil.nome ?? storedUser.nome,
        email: perfil.email ?? storedUser.email,
        cor_tema: perfil.cor_tema ?? storedUser.cor_tema,
        whatsapp: perfil.whatsapp ?? storedUser.whatsapp,
        is_admin: perfil.is_admin ?? storedUser.is_admin,
        is_pro: Boolean(perfil.is_pro),
        is_trial: Boolean(perfil.is_trial),
        pro_expires_at: perfil.pro_expires_at || null
      };

      localStorage.setItem('user', JSON.stringify(updatedUser));
      setUser(updatedUser);
      window.dispatchEvent(new CustomEvent('prospera:user-updated'));

      if (wasPro && !updatedUser.is_pro && !updatedUser.is_admin) {
        triggerToast('Seu período de teste PRO terminou. Você voltou para o plano normal — assine o PRO quando quiser!', 'error');
      }

      if (!perfil.onboarding_completed) {
        setShowWizard(true);
      }
    } catch (e) {
      console.error('Erro ao verificar onboarding:', e);
    }
  };

  const handleFinishWizard = () => {
    setShowWizard(false);
    triggerToast('Onboarding concluído com sucesso! 🎉');
    loadDashboard();
    loadLancamentos();
    loadContas();
    loadEntradasProjetivas();
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingLancamento(null);
    setQuickAddType(null);
    setFormData({
      descricao: '',
      valor: '',
      tipo: 'saida',
      data: new Date().toLocaleDateString('en-CA'),
      conta_id: '',
      conta_destino_id: '',
      categoria_id: '',
      subcategoria_id: '',
      pago: false,
      parcelado: false,
      recorrente: false,
      num_parcelas: 1
    });
    setSubcategorias([]);
  };

  const loadSubPrice = async () => {
    try {
      const { getPublicSubscriptionConfig } = await import('../services/api');
      const response = await getPublicSubscriptionConfig();
      setSubscriptionPrice(response.data.preco_assinatura);
    } catch (e) {
      console.error('Erro ao carregar preço da assinatura:', e);
    }
  };

  const loadEntradasProjetivas = async () => {
    try {
      const response = await getEntradasProjetivas();
      setEntradasProjetivas(response.data);
    } catch (error) {
      console.error('Erro ao carregar entradas projetivas:', error);
    }
  };


  const handleFilterCategoriaChange = (e) => {
    const categId = e.target.value;
    setFilterCategoria(categId);
    setFilterSubcategoria('TODAS');
    
    if (categId === 'TODAS') {
      setSubcategorias([]);
    } else {
      // Extrair subcategorias da categoria selecionada sem duplicatas
      const subCatsMap = new Map();
      lancamentos
        .filter(l => String(l.categoria_id) === String(categId) && l.subcategoria_nome)
        .forEach(l => {
          if (!subCatsMap.has(l.subcategoria_id)) {
            subCatsMap.set(l.subcategoria_id, { id: l.subcategoria_id, nome: l.subcategoria_nome });
          }
        });
      setSubcategorias(Array.from(subCatsMap.values()));
    }
  };

  const handleFilterTipoChange = (e) => {
    setFilterTipo(e.target.value);
    setFilterCategoria('TODAS');
    setFilterSubcategoria('TODAS');
    setSubcategorias([]);
  };

  const getCategoriasDisponiveis = () => {
    let cats = lancamentos;
    
    if (filterTipo !== 'TODOS') {
      cats = cats.filter(l => l.tipo === filterTipo);
    }
    
    const categoriasSet = new Map();
    cats.forEach(l => {
      if (l.categoria_id) {
        categoriasSet.set(l.categoria_id, { id: l.categoria_id, nome: l.categoria_nome });
      }
    });
    
    return Array.from(categoriasSet.values());
  };

  useEffect(() => {
    const handleScroll = () => {
      if (window.pageYOffset > 300) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const toggleFilters = () => {
    const newState = !showFilters;
    setShowFilters(newState);
    
    // Se estiver abrindo, rolar até o filtro após um pequeno delay para o componente renderizar
    if (newState) {
      setTimeout(() => {
        filterRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    }
  };

  const loadCategorias = async () => {
    try {
      const response = await getCategorias();
      setCategorias(response.data);
    } catch (error) {
      console.error('Erro ao carregar categorias:', error);
    }
  };

  const loadSubcategoriasPorCategoria = async (categoriaId) => {
    if (!categoriaId) {
      setSubcategorias([]);
      return;
    }
    try {
      const response = await getSubcategorias(categoriaId);
      setSubcategorias(response.data);
    } catch (error) {
      console.error('Erro ao carregar subcategorias:', error);
      setSubcategorias([]);
    }
  };

  const loadDashboard = async () => {
    try {
      const response = await getDashboard();
      setDashboardData(response.data);
    } catch (error) {
      console.error('Erro ao carregar dashboard:', error);
      if (error.response?.status === 401) {
        navigate('/');
      }
    }
  };

  const handleRefreshData = async () => {
    try {
      triggerToast('Atualizando dados... 🔄');
      await Promise.all([
        loadDashboard(),
        loadLancamentos(),
        loadContas(),
        loadCategorias(),
        loadEntradasProjetivas()
      ]);
      triggerToast('Dados atualizados! 🚀');
    } catch (e) {
      triggerToast('Erro ao atualizar os dados', 'error');
    }
  };

  const handleUpgradeClick = () => {
    setProLimitMessage('Esta funcionalidade de análise avançada está disponível apenas para usuários PRO.');
    setShowProLimitModal(true);
    setPixData(null);
    setPaymentStatus(null);
  };

  const handleStartSubscription = async () => {
    try {
      setIsGeneratingPix(true);
      const response = await generatePixSubscription();
      setPixData(response.data);
      setPaymentStatus('PENDING');
      startPaymentPolling(response.data.txid);
    } catch (error) {
      triggerToast('Erro ao gerar PIX. Verifique se a chave PIX está configurada.', 'error');
    } finally {
      setIsGeneratingPix(false);
    }
  };

  const startPaymentPolling = (txid) => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    
    pollingRef.current = setInterval(async () => {
      try {
        const response = await checkSubscriptionStatus(txid);
        if (response.data.status === 'PAID') {
          setPaymentStatus('PAID');
          clearInterval(pollingRef.current);
          triggerToast('Parabéns! Você agora é PRO!', 'success');
          
          // Atualizar usuário no localStorage
          const updatedUser = { ...user, is_pro: true, is_trial: false };
          localStorage.setItem('user', JSON.stringify(updatedUser));
          setUser(updatedUser);
          window.dispatchEvent(new CustomEvent('prospera:user-updated'));
          
          // Recarregar após 3 segundos
          setTimeout(() => {
            window.location.reload();
          }, 3000);
        }
      } catch (error) {
        console.error('Erro no polling:', error);
      }
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, []);

  const loadLancamentos = async () => {
    try {
      const response = await getLancamentos();
      setLancamentos(response.data);
    } catch (error) {
      console.error('Erro ao carregar lançamentos:', error);
    }
  };

  const loadContas = async () => {
    try {
      const response = await getContas();
      setContas(response.data);
    } catch (error) {
      console.error('Erro ao carregar contas:', error);
    }
  };

  const loadInvestimentos = async () => {
    try {
      const response = await getInvestimentos();
      setInvestimentos(response.data || []);
    } catch (error) {
      console.error('Erro ao carregar investimentos:', error);
    }
  };

  const loadHistoricoChatIA = async () => {
    const userLocal = JSON.parse(localStorage.getItem('user') || '{}');
    if (!userLocal.is_pro && !userLocal.is_admin) return;
    try {
      const res = await getHistoricoChatIA();
      const rows = res.data?.mensagens || [];
      setIaChatMessages(
        rows.map(m => ({
          id: m.id,
          role: m.role,
          content: m.content,
          time: m.created_at
            ? new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
            : ''
        }))
      );
    } catch (error) {
      console.error('Erro ao carregar histórico do Consultor IA:', error);
    }
  };

  // Restaura as últimas dicas da IA salvas localmente para o mês filtrado (evita sumir ao recarregar no celular)
  useEffect(() => {
    try {
      const userLocal = JSON.parse(localStorage.getItem('user') || '{}');
      const cacheKey = `ia_insights_${userLocal.id || 'u'}_${filterMes}`;
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        setIaInsights(JSON.parse(cached));
      } else {
        setIaInsights(null);
      }
    } catch {
      setIaInsights(null);
    }
  }, [filterMes]);

  const handleAnalisarSaudeComIA = async () => {
    if (loadingIaInsights) return;
    try {
      setLoadingIaInsights(true);
      const res = await getDicasIA({ mes: filterMes });
      setIaInsights(res.data);
      try {
        const userLocal = JSON.parse(localStorage.getItem('user') || '{}');
        const cacheKey = `ia_insights_${userLocal.id || 'u'}_${filterMes}`;
        localStorage.setItem(cacheKey, JSON.stringify(res.data));
      } catch {
        // Ignora erro de quota do localStorage
      }
    } catch (error) {
      const msg = error.response?.data?.error || 'Não foi possível gerar a análise com IA agora.';
      triggerToast(msg, 'error');
    } finally {
      setLoadingIaInsights(false);
    }
  };

  const handleAbrirChatIAComPergunta = (perguntaTexto = '') => {
    const texto = String(perguntaTexto || '').trim();
    if (texto) {
      setIaPendingPrompt(texto);
      setIaQuickInput('');
    }
    setShowIaChatModal(true);
  };

  const handleScrollToHealthAI = () => {
    if (healthCardRef.current) {
      healthCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightHealthCard(true);
      setTimeout(() => setHighlightHealthCard(false), 1500);
    }
  };

  // Atalhos vindos da Barra Inferior Mobile (Bottom Nav) via CustomEvent ou query params
  useEffect(() => {
    const abrirNovoLancamento = () => {
      setQuickAddType(null);
      setEditingLancamento(null);
      setFormData(prev => ({
        ...prev,
        descricao: '',
        valor: '',
        tipo: 'saida',
        data: new Date().toLocaleDateString('en-CA'),
        conta_destino_id: '',
        categoria_id: '',
        subcategoria_id: '',
        pago: false,
        parcelado: false,
        recorrente: false,
        num_parcelas: 1
      }));
      setSubcategorias([]);
      setShowModal(true);
    };

    const abrirConsultorIA = () => {
      const userLocal = JSON.parse(localStorage.getItem('user') || '{}');
      if (userLocal.is_pro || userLocal.is_admin) {
        setShowIaChatModal(true);
      } else {
        handleScrollToHealthAI();
      }
    };

    const abrirRetrospectiva = () => {
      setShowRetrospectivaModal(true);
    };

    window.addEventListener('prospera:novo-lancamento', abrirNovoLancamento);
    window.addEventListener('prospera:abrir-ia', abrirConsultorIA);
    window.addEventListener('prospera:abrir-retrospectiva', abrirRetrospectiva);
    return () => {
      window.removeEventListener('prospera:novo-lancamento', abrirNovoLancamento);
      window.removeEventListener('prospera:abrir-ia', abrirConsultorIA);
      window.removeEventListener('prospera:abrir-retrospectiva', abrirRetrospectiva);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('novo') === '1') {
      window.dispatchEvent(new CustomEvent('prospera:novo-lancamento'));
      navigate('/dashboard', { replace: true });
    } else if (params.get('ia') === '1') {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('prospera:abrir-ia'));
      }, 150);
      navigate('/dashboard', { replace: true });
    } else if (params.get('retrospectiva') === '1') {
      setShowRetrospectivaModal(true);
      navigate('/dashboard', { replace: true });
    }
  }, [location.search, navigate]);

  const handleEdit = (lancamento) => {
    setEditingLancamento(lancamento);
    
    if (lancamento.categoria_id) {
      loadSubcategoriasPorCategoria(lancamento.categoria_id);
    } else {
      setSubcategorias([]);
    }

    setFormData({
      descricao: lancamento.descricao,
      valor: lancamento.valor,
      tipo: lancamento.tipo,
      data: lancamento.data.split('T')[0],
      conta_id: lancamento.conta_id,
      conta_destino_id: lancamento.conta_destino_id || '',
      categoria_id: lancamento.categoria_id || '',
      subcategoria_id: lancamento.subcategoria_id || '',
      pago: lancamento.pago,
      parcelado: lancamento.parcelado || false,
      num_parcelas: lancamento.num_parcelas || 1
    });
    setShowModal(true);
  };

  const handleDelete = (lancamento) => {
    setItemToDelete({ type: 'lancamento', item: lancamento });
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    try {
      if (itemToDelete.type === 'lancamento') {
        await deleteLancamento(itemToDelete.item.id);
        triggerToast('Lançamento excluído com sucesso!');
        loadLancamentos();
      } else if (itemToDelete.type === 'projetiva') {
        await deleteEntradaProjetiva(itemToDelete.item.id);
        triggerToast('Entrada projetiva excluída!');
        loadEntradasProjetivas();
      }
      setShowDeleteModal(false);
      setItemToDelete(null);
      loadDashboard();
    } catch (error) {
      triggerToast('Erro ao excluir item', 'error');
      setShowDeleteModal(false);
    }
  };

  const handleTogglePago = (lancamento) => {
    setPagoItem(lancamento);
    setShowPagoModal(true);
  };

  const confirmTogglePago = async () => {
    try {
      await togglePagoLancamento(pagoItem.id);
      triggerToast(`Status alterado: ${!pagoItem.pago ? 'Pago' : 'Pendente'}`);
      setShowPagoModal(false);
      setPagoItem(null);
      loadLancamentos();
      loadDashboard();
      loadContas();
    } catch (error) {
      triggerToast('Erro ao alterar status de pagamento', 'error');
      setShowPagoModal(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingLancamento) {
        await updateLancamento(editingLancamento.id, formData);
      } else {
        await createLancamento(formData);
      }
      
      handleCloseModal();
      triggerToast(editingLancamento ? 'Lançamento atualizado!' : 'Lançamento criado!');
      loadLancamentos();
      loadDashboard();
      loadContas();
    } catch (error) {
      if (error.response?.status === 403) {
        setProLimitMessage(error.response.data.error);
        setShowProLimitModal(true);
        setShowModal(false);
      } else {
        console.error(error);
        triggerToast(editingLancamento ? 'Erro ao atualizar lançamento' : 'Erro ao criar lançamento', 'error');
      }
    }
  };

  // Handlers para Entradas Projetivas
  const handleAddProjetivaRow = () => {
    setProjetivasList([...projetivasList, { data: new Date().toLocaleDateString('en-CA'), valor: '', descricao: '' }]);
  };
  
  const handleRemoveProjetivaRow = (index) => {
    const list = [...projetivasList];
    list.splice(index, 1);
    setProjetivasList(list);
  };

  const handleProjetivaChange = (index, field, value) => {
    const list = [...projetivasList];
    list[index][field] = value;
    setProjetivasList(list);
  };

  const handleCalendarDayClick = (dateString) => {
    if (selectedCalendarDay === dateString) {
      setSelectedCalendarDay(null);
    } else {
      setSelectedCalendarDay(dateString);
      const mesDoDia = dateString.slice(0, 7);
      if (filterMes === 'TODOS') {
        setFilterMes(mesDoDia);
      }
      if (!showFilters) {
        setShowFilters(true);
      }
    }
  };

  const calcularScoreSaudeFinanceira = () => {
    let score = 100;
    const { totalEntradas, totalSaidas } = calcularTotaisFiltrados();
    const emAtraso = calcularEmAtraso();

    if (emAtraso.quantidade > 0) {
      score -= Math.min(40, emAtraso.quantidade * 10);
    }

    if (totalEntradas > 0) {
      const taxaPoupança = ((totalEntradas - totalSaidas) / totalEntradas) * 100;
      if (taxaPoupança < 0) {
        score -= 30;
      } else if (taxaPoupança < 20) {
        score -= 10;
      }
    } else if (totalSaidas > 0) {
      score -= 40;
    }

    const categoriasValores = calcularValoresPorCategoria();
    let categoriasEstouradas = 0;
    categoriasValores.forEach(c => {
      if (c.meta && c.total > c.meta) {
        categoriasEstouradas++;
      }
    });
    if (categoriasEstouradas > 0) {
      score -= Math.min(20, categoriasEstouradas * 10);
    }

    score = Math.max(0, Math.min(100, score));

    let status = 'excelente';
    let cor = '#10b981';
    let recomendacao = 'Excelente! Seu orçamento está sob controle e você está poupando dinheiro. Que tal investir o excedente? 🚀';

    if (score < 50) {
      status = 'critico';
      cor = '#ef4444';
      recomendacao = 'Atenção! Você está gastando mais do que ganha ou tem contas vencidas. É crucial cortar despesas e renegociar metas. ⚠️';
    } else if (score < 80) {
      status = 'alerta';
      cor = '#f59e0b';
      recomendacao = 'Alerta! Suas despesas estão elevadas ou há contas pendentes. Evite compras supérfluas e acompanhe suas metas por categoria. 🔍';
    }

    return { score, status, cor, recomendacao };
  };

  const calcularTaxaPoupanca = () => {
    const { totalEntradas, totalSaidas } = calcularTotaisFiltrados();
    if (totalEntradas <= 0) return 0;
    return ((totalEntradas - totalSaidas) / totalEntradas) * 100;
  };
  
  const handleSaveProjetivas = async () => {
    try {
      const validItems = projetivasList.filter(item => item.descricao && item.valor && item.data);
      if (validItems.length > 0) {
        await createEntradasProjetivasBulk(validItems);
        triggerToast('Entradas projetivas salvas! 📈');
        loadEntradasProjetivas();
      }
      setShowModalProjetivas(false);
      setProjetivasList([{ data: new Date().toLocaleDateString('en-CA'), valor: '', descricao: '' }]);
    } catch (e) {
      triggerToast('Erro ao salvar entradas projetivas', 'error');
    }
  };

  const handleDeleteProjetivaDb = (id) => {
    setItemToDelete({ type: 'projetiva', item: { id } });
    setShowDeleteModal(true);
  };


  const handleLimparFiltros = () => {
    setFilterMes(mesAtual);
    setFilterTipo('TODOS');
    setFilterCategoria('TODAS');
    setFilterSubcategoria('TODAS');
    setFilterConta('TODAS');
    setFilterAtraso(false);
    setSubcategorias([]);
    setSelectedCalendarDay(null);
  };

  const calcularFaturaMes = (contaId, mesFiltro = null) => {
    const mesParaFiltro = mesFiltro || (filterMes !== 'TODOS' ? filterMes : new Date().toLocaleDateString('en-CA').slice(0, 7));
    let totalGasto = 0;
    let totalPago = 0;

    lancamentos
      .filter(l => {
        const data = new Date(l.data);
        const mesLancamento = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
        if (mesLancamento !== mesParaFiltro) return false;
        
        // Se for gasto normal ou entrada direta no cartão
        if (Number(l.conta_id) === Number(contaId)) return true;
        
        // Se for um pagamento de fatura vindo de outra conta para este cartão
        if (l.tipo === 'pagamento_fatura' && Number(l.conta_destino_id) === Number(contaId)) return true;
        
        return false;
      })
      .forEach(l => {
        // Gasto: saídas na conta do cartão
        if (l.tipo === 'saida' && Number(l.conta_id) === Number(contaId)) totalGasto += parseFloat(l.valor);
        
        // Estorno: diminui o gasto do cartão
        if (l.tipo === 'estorno' && Number(l.conta_id) === Number(contaId)) totalGasto -= parseFloat(l.valor);
        
        // Pagamento: entradas na conta do cartão OU pagamento_fatura onde o destino é este cartão
        if (l.tipo === 'entrada' && Number(l.conta_id) === Number(contaId)) totalPago += parseFloat(l.valor);
        if (l.tipo === 'pagamento_fatura' && Number(l.conta_destino_id) === Number(contaId)) totalPago += parseFloat(l.valor);
      });

    return { 
      totalGasto, 
      totalPago, 
      saldoRestante: Math.round((totalGasto - totalPago) * 100) / 100 
    };
  };

  const calcularSaldoTotal = () => {
    return contas.reduce((total, conta) => {
      // Cartão de crédito é passivo/dívida, não entra no cálculo de patrimônio líquido/disponível neste dashboard
      if (conta.tipo === 'Cartão de Crédito') {
        return total;
      }
      return total + (Number(conta.saldo_inicial) || 0);
    }, 0);
  };

  const calcularSaldosPorTipo = () => {
    const tipos = {
      'Conta Corrente': 0,
      'Conta Poupança': 0,
      'Conta Investimento': 0,
      'Cartão de Crédito': 0,
      'Dinheiro': 0
    };

    contas.forEach(conta => {
      const tipo = conta.tipo || 'Conta Corrente';
      if (tipo === 'Cartão de Crédito') {
        tipos[tipo] = (tipos[tipo] || 0) + (Number(conta.saldo_inicial) || 0);
      } else {
        tipos[tipo] = (tipos[tipo] || 0) + (Number(conta.saldo_inicial) || 0);
      }
    });

    return tipos;
  };

  const gerarCalendario = () => {
    const hoje = new Date();
    let ano = hoje.getFullYear();
    let mes = hoje.getMonth();
    
    if (filterMes !== 'TODOS') {
      const [fAno, fMes] = filterMes.split('-');
      ano = parseInt(fAno, 10);
      mes = parseInt(fMes, 10) - 1;
    }
    
    const primeiroDia = new Date(ano, mes, 1).getDay();
    const ultimoDia = new Date(ano, mes + 1, 0).getDate();
    
    const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const mesesNomes = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
                   'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    
    const dias = [];
    
    for (let i = 0; i < primeiroDia; i++) {
      dias.push(<div key={`empty-${i}`} className="calendar-day empty"></div>);
    }
    
    for (let dia = 1; dia <= ultimoDia; dia++) {
      const ehHoje = dia === hoje.getDate() && mes === hoje.getMonth() && ano === hoje.getFullYear();
      const dataChave = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
      const ehSelecionado = selectedCalendarDay === dataChave;

      const lancamentosDoDia = lancamentos.filter(l => l.data.split('T')[0] === dataChave);
      const temEntrada = lancamentosDoDia.some(l => l.tipo === 'entrada');
      const saídas = lancamentosDoDia.filter(l => l.tipo === 'saida');
      const temSaidaPaga = saídas.some(l => l.pago || l.conta_tipo === 'Cartão de Crédito');
      const temSaidaPendente = saídas.some(l => !l.pago && l.conta_tipo !== 'Cartão de Crédito');

      dias.push(
        <div 
          key={dia} 
          className={`calendar-day ${ehHoje ? 'hoje' : ''} ${ehSelecionado ? 'selected' : ''} ${lancamentosDoDia.length > 0 ? 'has-events' : ''}`}
          onClick={() => handleCalendarDayClick(dataChave)}
        >
          <span className="day-number">{dia}</span>
          <div className="day-dots">
            {temEntrada && <span className="dot-green"></span>}
            {temSaidaPaga && <span className="dot-red"></span>}
            {temSaidaPendente && <span className="dot-yellow"></span>}
          </div>
        </div>
      );
    }
    
    return (
      <div className="calendar-widget">
        <div className="calendar-header">
          <span>{mesesNomes[mes]} {ano}</span>
          {selectedCalendarDay && (
            <button 
              className="btn-clear-calendar-filter" 
              onClick={(e) => { 
                e.stopPropagation(); 
                setSelectedCalendarDay(null); 
              }}
              title="Limpar filtro de data"
            >
              Limpar
            </button>
          )}
        </div>
        <div className="calendar-weekdays">
          {diasSemana.map(dia => (
            <div key={dia} className="calendar-weekday">{dia}</div>
          ))}
        </div>
        <div className="calendar-days">
          {dias}
        </div>
        <div className="calendar-legend">
          <div className="legend-item">
            <span className="legend-dot dot-green"></span>
            <span>Receita</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot dot-red"></span>
            <span>Pago</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot dot-yellow"></span>
            <span>Pendente</span>
          </div>
        </div>
      </div>
    );
  };

  const getFiltradosLancamentos = ({ ignorarMes = false, incluirPagamentosFatura = false } = {}) => {
    let filtrados = lancamentos;

    // Aplicar filtro de mês
    if (!ignorarMes && filterMes !== 'TODOS') {
      filtrados = filtrados.filter(l => {
        const data = new Date(l.data);
        const mesLancamento = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
        return mesLancamento === filterMes;
      });
    }

    // Aplicar filtro de tipo
    if (filterTipo !== 'TODOS') {
      filtrados = filtrados.filter(l => l.tipo === filterTipo);
    }

    // Aplicar filtro de categoria
    if (filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => String(l.categoria_id) === String(filterCategoria));
    }

    // Aplicar filtro de subcategoria
    if (filterSubcategoria !== 'TODAS' && filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => String(l.subcategoria_id) === String(filterSubcategoria));
    }

    // Aplicar filtro de conta
    if (filterConta !== 'TODAS') {
      filtrados = filtrados.filter(l => String(l.conta_id) === String(filterConta) || String(l.conta_destino_id) === String(filterConta));
    }

    // Aplicar filtro de atraso
    if (filterAtraso) {
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      filtrados = filtrados.filter(l => {
        if (l.tipo !== 'saida') return false;
        const isCard = l.conta_tipo === 'Cartão de Crédito';
        if (!isCard) {
          return !l.pago && new Date(l.data) < hoje;
        } else {
          const conta = contas.find(c => Number(c.id) === Number(l.conta_id));
          if (!conta || !conta.dia_vencimento) return false;
          
          const dataLancamento = new Date(l.data);
          const mesAno = `${dataLancamento.getFullYear()}-${String(dataLancamento.getMonth() + 1).padStart(2, '0')}`;
          const [year, month] = mesAno.split('-').map(Number);
          const dataVencimento = new Date(year, month - 1, conta.dia_vencimento, 23, 59, 59);
          if (dataVencimento >= hoje) return false;
          
          const { saldoRestante } = calcularFaturaMes(conta.id, mesAno);
          return saldoRestante > 0.01;
        }
      });
    }

    if (selectedCalendarDay) {
      filtrados = filtrados.filter(l => l.data.split('T')[0] === selectedCalendarDay);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      filtrados = filtrados.filter(l => {
        const hay = `${l.descricao || ''} ${l.conta_nome || ''} ${l.categoria_nome || ''} ${l.subcategoria_nome || ''} ${l.valor || ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return hay.includes(q);
      });
    }

    // Para exportações (IA / CSV), garantir inclusão dos pagamentos de fatura do período/conta
    if (incluirPagamentosFatura) {
      const idsExistentes = new Set(filtrados.map(l => l.id));
      const extras = lancamentos.filter(l => {
        if (l.tipo !== 'pagamento_fatura' || idsExistentes.has(l.id)) return false;
        if (!ignorarMes && filterMes !== 'TODOS') {
          const data = new Date(l.data);
          const mesLancamento = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
          if (mesLancamento !== filterMes) return false;
        }
        if (filterConta !== 'TODAS') {
          if (String(l.conta_id) !== String(filterConta) && String(l.conta_destino_id) !== String(filterConta)) return false;
        }
        return true;
      });
      if (extras.length > 0) {
        filtrados = [...filtrados, ...extras].sort((a, b) => new Date(a.data) - new Date(b.data));
      }
    }

    return filtrados;
  };

  const handleQuickCopyAI = async () => {
    const filtrados = getFiltradosLancamentos({ incluirPagamentosFatura: true });
    if (!filtrados || filtrados.length === 0) {
      triggerToast('Nenhum lançamento encontrado para os filtros atuais.', 'error');
      return;
    }

    const dataHoraExtracao = new Date().toLocaleString('pt-BR');
    const totais = calcularTotaisFiltrados();
    const saldo = (totais.totalEntradas || 0) - (totais.totalSaidas || 0);
    const pagamentosFatura = filtrados.filter(l => l.tipo === 'pagamento_fatura');
    const totalPagamentosFatura = pagamentosFatura.reduce((s, l) => s + parseFloat(l.valor || 0), 0);
    const pagamentosPorCartao = new Map();
    pagamentosFatura.forEach(l => {
      const dest = contas.find(c => Number(c.id) === Number(l.conta_destino_id));
      const nome = dest ? dest.nome : 'Cartão de Crédito';
      const atual = pagamentosPorCartao.get(nome) || { cartao: nome, total: 0, qtd: 0 };
      atual.total += parseFloat(l.valor || 0);
      atual.qtd += 1;
      pagamentosPorCartao.set(nome, atual);
    });

    let markdown = `# 📊 RELATÓRIO FINANCEIRO PARA AVALIAÇÃO DE IA\n\n`;
    markdown += `**Data da Extração:** ${dataHoraExtracao}\n`;
    markdown += `**Filtro:** ${getFilterMesLabel()} | ${filterTipo !== 'TODOS' ? `Tipo: ${filterTipo}` : 'Todos os tipos'}\n`;
    markdown += `**Total de Registros:** ${filtrados.length} lançamentos\n\n`;
    markdown += `### 📌 Resumo Financeiro do Período\n`;
    markdown += `- **Total de Entradas:** R$ ${formatarMoeda(totais.totalEntradas)}\n`;
    markdown += `- **Total de Saídas:** R$ ${formatarMoeda(totais.totalSaidas)}\n`;
    markdown += `  - *Saídas Pagas:* R$ ${formatarMoeda(totais.totalSaidasPagos)}\n`;
    markdown += `  - *Saídas Pendentes (Não Pagas):* R$ ${formatarMoeda(totais.totalSaidasPendentes)}\n`;
    if (totalPagamentosFatura > 0) {
      markdown += `- **Pagamentos de Fatura de Cartão no Período:** R$ ${formatarMoeda(totalPagamentosFatura)} *(valores já pagos para abater faturas; não somados em Total de Saídas para evitar duplicidade)*\n`;
      Array.from(pagamentosPorCartao.values()).forEach(p => {
        markdown += `  - *${p.cartao}:* R$ ${formatarMoeda(p.total)} (${p.qtd} ${p.qtd === 1 ? 'pagamento' : 'pagamentos'})\n`;
      });
    }
    markdown += `- **Saldo Líquido:** R$ ${formatarMoeda(saldo)}\n\n`;
    markdown += saldosContasMarkdown(contas);
    if (investimentos.length > 0) {
      markdown += carteiraInvestimentosMarkdown(investimentos);
    }
    markdown += `### 📋 Tabela de Lançamentos\n\n`;
    markdown += `| Data | Tipo | Descrição | Conta | Categoria | Subcategoria | Valor | Situação |\n`;
    markdown += `| :--- | :--- | :-------- | :---- | :-------- | :----------- | ----: | :------- |\n`;

    filtrados.forEach(l => {
      const dataFormatada = new Date(l.data).toLocaleDateString('pt-BR');
      const tipo = l.tipo === 'entrada' ? 'Entrada' : l.tipo === 'saida' ? 'Saída' : l.tipo === 'transferencia' ? 'Transferência' : l.tipo === 'pagamento_fatura' ? 'Pagamento Fatura' : l.tipo === 'estorno' ? 'Estorno' : 'Neutro';
      const desc = (l.descricao || '-').replace(/\|/g, '-');
      let conta = l.conta_nome || '-';
      if ((l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') && l.conta_destino_id) {
        const dest = contas.find(c => Number(c.id) === Number(l.conta_destino_id));
        conta = `${l.conta_nome || 'Conta'} ➔ ${dest ? dest.nome : 'Conta Destino'}`;
      }
      conta = conta.replace(/\|/g, '-');
      const cat = (l.categoria_nome || '-').replace(/\|/g, '-');
      const subCat = (l.subcategoria_nome || '-').replace(/\|/g, '-');
      const valor = `R$ ${formatarMoeda(parseFloat(l.valor || 0))}`;
      let sit = l.pago ? 'Pago' : 'Não Pago';
      if (l.tipo === 'entrada') sit = l.pago ? 'Recebido' : 'A Receber';
      if (l.tipo === 'transferencia') sit = 'Transferido';
      if (l.tipo === 'pagamento_fatura') sit = 'Pago (Fatura)';
      if (l.tipo === 'estorno') sit = 'Estornado';
      if (l.tipo === 'saida' && l.conta_tipo === 'Cartão de Crédito') sit = l.pago ? 'Pago' : 'Fatura Aberta';

      markdown += `| ${dataFormatada} | ${tipo} | ${desc} | ${conta} | ${cat} | ${subCat} | ${valor} | ${sit} |\n`;
    });

    markdown += `\n---\n`;
    markdown += `### 🤖 Instruções para o Consultor IA:\n`;
    markdown += `Por favor, atue como um consultor financeiro especialista. Analise os lançamentos e métricas financeiras acima e responda:\n`;
    markdown += `1. Diagnóstico da saúde financeira atual (equilíbrio receitas x despesas e capacidade de poupança).\n`;
    markdown += `2. Principais categorias de despesa e oportunidades de redução de custos.\n`;
    markdown += `3. Alertas sobre contas pendentes, vencimentos e liquidez (considere lançamentos de Pagamento Fatura como pagamentos já efetuados para abater a fatura de cada cartão).\n`;
    markdown += `4. Plano de ação com 3 a 5 recomendações práticas para otimizar meu orçamento.\n`;
    markdown += `5. Considerando o saldo atual de cada conta, as faturas dos cartões e os pagamentos de fatura já realizados, diga se consigo quitar as pendências, de qual conta pagar cada uma e em que ordem.\n`;
    if (investimentos.length > 0) {
      markdown += `6. Avalie também a composição, diversificação e rentabilidade da minha carteira de investimentos.\n`;
    }

    try {
      await navigator.clipboard.writeText(markdown);
      triggerToast('Dados e prompt copiados para a área de transferência! Cole na sua IA ✨', 'success');
    } catch {
      setShowExportModal(true);
    }
  };

  const handleQuickDownloadCSV = () => {
    const filtrados = getFiltradosLancamentos({ incluirPagamentosFatura: true });
    if (!filtrados || filtrados.length === 0) {
      triggerToast('Nenhum lançamento para exportar.', 'error');
      return;
    }

    const escapeCsv = (val) => {
      const s = String(val || '');
      if (s.includes(';') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const num = (v) => parseFloat(v || 0).toFixed(2).replace('.', ',');
    const isEntrada = (l) => l.tipo === 'entrada' || l.tipo === 'estorno';
    const isSaida = (l) => l.tipo === 'saida';

    let csv = `Data;Tipo;Descrição;Conta;Categoria;Subcategoria;Entrada;Saída;Valor;Situação\n`;
    filtrados.forEach(l => {
      const dataFormatada = new Date(l.data).toLocaleDateString('pt-BR');
      const tipo = l.tipo === 'entrada' ? 'Entrada' : l.tipo === 'saida' ? 'Saída' : l.tipo === 'transferencia' ? 'Transferência' : l.tipo === 'pagamento_fatura' ? 'Pagamento Fatura' : l.tipo === 'estorno' ? 'Estorno' : 'Neutro';
      let conta = l.conta_nome || '-';
      if ((l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') && l.conta_destino_id) {
        const dest = contas.find(c => Number(c.id) === Number(l.conta_destino_id));
        conta = `${l.conta_nome || 'Conta'} -> ${dest ? dest.nome : 'Conta Destino'}`;
      }
      const cat = l.categoria_nome || '-';
      const subCat = l.subcategoria_nome || '-';
      const valor = num(l.valor);
      const entrada = isEntrada(l) ? valor : '';
      const saida = isSaida(l) ? valor : '';
      let sit = l.pago ? 'Pago' : 'Não Pago';
      if (l.tipo === 'entrada') sit = l.pago ? 'Recebido' : 'A Receber';
      if (l.tipo === 'transferencia') sit = 'Transferido';
      if (l.tipo === 'pagamento_fatura') sit = 'Pago (Fatura)';
      if (l.tipo === 'estorno') sit = 'Estornado';
      if (l.tipo === 'saida' && l.conta_tipo === 'Cartão de Crédito') sit = l.pago ? 'Pago' : 'Fatura Aberta';

      csv += `${escapeCsv(dataFormatada)};${escapeCsv(tipo)};${escapeCsv(l.descricao)};${escapeCsv(conta)};${escapeCsv(cat)};${escapeCsv(subCat)};${entrada};${saida};${valor};${escapeCsv(sit)}\n`;
    });

    const soma = (arr) => arr.reduce((s, l) => s + parseFloat(l.valor || 0), 0);
    const totalEntradas = soma(filtrados.filter(isEntrada));
    const totalSaidas = soma(filtrados.filter(isSaida));
    const totalPagamentosFatura = soma(filtrados.filter(l => l.tipo === 'pagamento_fatura'));
    csv += `\n`;
    csv += `RESUMO;${escapeCsv(getFilterMesLabel())}\n`;
    csv += `Total de Entradas;${num(totalEntradas)}\n`;
    csv += `Total de Saídas;${num(totalSaidas)}\n`;
    csv += `Saídas Pagas;${num(soma(filtrados.filter(l => isSaida(l) && l.pago)))}\n`;
    csv += `Saídas Pendentes;${num(soma(filtrados.filter(l => isSaida(l) && !l.pago)))}\n`;
    if (totalPagamentosFatura > 0) {
      csv += `Pagamentos de Fatura (Total);${num(totalPagamentosFatura)}\n`;
    }
    csv += `Saldo (Entradas - Saídas);${num(totalEntradas - totalSaidas)}\n`;

    const blocoSaldos = saldosContasCsv(contas);
    if (blocoSaldos) csv += `\n${blocoSaldos}`;
    if (investimentos.length > 0) {
      const blocoInv = carteiraInvestimentosCsv(investimentos);
      if (blocoInv) csv += `\n${blocoInv}`;
    }

    const filename = `lancamentos_${filterMes === 'TODOS' ? 'geral' : filterMes}_${new Date().toLocaleDateString('en-CA')}.csv`;
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerToast(`Arquivo CSV baixado: ${filename}`, 'success');
  };

  const calcularTotaisFiltrados = () => {
    const filtrados = getFiltradosLancamentos();

    // Calcular totais
    const totalEntradas = filtrados
      .filter(l => l.tipo === 'entrada')
      .reduce((sum, l) => sum + parseFloat(l.valor), 0);

    const totalEstornos = filtrados
      .filter(l => l.tipo === 'estorno')
      .reduce((sum, l) => sum + parseFloat(l.valor), 0);

    const saidas = filtrados.filter(l => l.tipo === 'saida');
    
    const totalSaidas = Math.max(0, saidas.reduce((sum, l) => sum + parseFloat(l.valor), 0) - totalEstornos);

    const totalSaidasPagos = Math.max(0, saidas
      .filter(l => l.pago || l.conta_tipo === 'Cartão de Crédito')
      .reduce((sum, l) => sum + parseFloat(l.valor), 0) - totalEstornos);

    const totalSaidasPendentes = saidas
      .filter(l => !l.pago && l.conta_tipo !== 'Cartão de Crédito')
      .reduce((sum, l) => sum + parseFloat(l.valor), 0);

    return { totalEntradas, totalSaidas, totalSaidasPagos, totalSaidasPendentes };
  };

  const calcularEmAtraso = () => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    let filtrados = lancamentos.filter(l => {
      const dataLancamento = new Date(l.data);
      const isCard = l.conta_tipo === 'Cartão de Crédito';
      return l.tipo === 'saida' && !l.pago && dataLancamento < hoje && !isCard;
    });

    // Aplicar filtro de mês se não for "TODOS"
    if (filterMes !== 'TODOS') {
      filtrados = filtrados.filter(l => {
        const data = new Date(l.data);
        const mesLancamento = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
        return mesLancamento === filterMes;
      });
    }

    let quantidade = filtrados.length;
    let valorTotal = filtrados.reduce((sum, l) => sum + parseFloat(l.valor), 0);

    // Calcular atrasos consolidados por cartão de crédito
    contas.forEach(conta => {
      if (conta.tipo === 'Cartão de Crédito') {
        const mesesComTransacoes = new Set();
        lancamentos.forEach(l => {
          if (Number(l.conta_id) === Number(conta.id) || (l.tipo === 'pagamento_fatura' && Number(l.conta_destino_id) === Number(conta.id))) {
            const data = new Date(l.data);
            const mesAno = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
            mesesComTransacoes.add(mesAno);
          }
        });

        mesesComTransacoes.forEach(mesAno => {
          if (filterMes !== 'TODOS' && mesAno !== filterMes) return;

          const [year, month] = mesAno.split('-').map(Number);
          const dataVencimento = new Date(year, month - 1, conta.dia_vencimento || 1, 23, 59, 59);
          
          if (dataVencimento < hoje) {
            const { saldoRestante } = calcularFaturaMes(conta.id, mesAno);
            if (saldoRestante > 0.01) {
              quantidade += 1;
              valorTotal += saldoRestante;
            }
          }
        });
      }
    });

    return { quantidade, valorTotal };
  };

  const formatarMoeda = (valor) => {
    return valor.toLocaleString('pt-BR', { 
      minimumFractionDigits: 2, 
      maximumFractionDigits: 2 
    });
  };

  const toggleSelectConta = (contaId) => {
    setSelectedContas(prev => 
      prev.includes(contaId) 
        ? prev.filter(id => id !== contaId) 
        : [...prev, contaId]
    );
  };

  const calcularSomaSelecionadas = () => {
    let totalNormal = 0;
    let totalCC = 0;
    let hasNormal = false;
    let hasCC = false;

    contas
      .filter(c => selectedContas.includes(c.id))
      .forEach(conta => {
        if (conta.tipo === 'Cartão de Crédito') {
          totalCC += calcularFaturaMes(conta.id).saldoRestante;
          hasCC = true;
        } else {
          totalNormal += (Number(conta.saldo_inicial) || 0);
          hasNormal = true;
        }
      });

    return { totalNormal, totalCC, hasNormal, hasCC };
  };

  // Calcular valores por categoria e subcategoria com base no filtro
  const calcularValoresPorCategoria = () => {
    let filtrados = lancamentos;

    // Aplicar filtro de mês
    if (filterMes !== 'TODOS') {
      filtrados = filtrados.filter(l => {
        const data = new Date(l.data);
        const mesLancamento = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
        return mesLancamento === filterMes;
      });
    }

    // Aplicar filtro de tipo
    if (filterTipo !== 'TODOS') {
      if (filterTipo === 'saida') {
        filtrados = filtrados.filter(l => l.tipo === 'saida' || l.tipo === 'estorno');
      } else {
        filtrados = filtrados.filter(l => l.tipo === filterTipo);
      }
    } else {
      // Excluir transferências, neutros e pagamentos de fatura por padrão (são neutros no balanço de categorias)
      filtrados = filtrados.filter(l => l.tipo !== 'transferencia' && l.tipo !== 'neutro' && l.tipo !== 'pagamento_fatura');
    }

    // Aplicar filtro de categoria
    if (filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => l.categoria_id == filterCategoria);
    }

    // Aplicar filtro de subcategoria
    if (filterSubcategoria !== 'TODAS' && filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => l.subcategoria_id == filterSubcategoria);
    }

    // Aplicar filtro de conta
    if (filterConta !== 'TODAS') {
      filtrados = filtrados.filter(l => l.conta_id == filterConta || l.conta_destino_id == filterConta);
    }

    // Aplicar filtro de atraso
    if (filterAtraso) {
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      filtrados = filtrados.filter(l => {
        if (l.tipo !== 'saida' || l.pago) return false;
        const dataLancamento = new Date(l.data);
        return dataLancamento < hoje;
      });
    }

    // Aplicar filtro de dia selecionado no calendário
    if (selectedCalendarDay) {
      filtrados = filtrados.filter(l => l.data.split('T')[0] === selectedCalendarDay);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      filtrados = filtrados.filter(l => {
        const hay = `${l.descricao || ''} ${l.conta_nome || ''} ${l.categoria_nome || ''} ${l.subcategoria_nome || ''} ${l.valor || ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return hay.includes(q);
      });
    }

    // Agrupar por categoria e subcategoria
    const grupos = {};

    filtrados.forEach(lancamento => {
      const categoriaNome = lancamento.categoria_nome || 'Sem Categoria';
      const categoriaId = lancamento.categoria_id || 'sem-categoria';
      const categoriaCor = lancamento.categoria_cor || '#999999';
      const subcategoriaNome = lancamento.subcategoria_nome || 'Sem Subcategoria';
      const subcategoriaId = lancamento.subcategoria_id || 'sem-subcategoria';

      if (!grupos[categoriaId]) {
        const catOriginal = categorias.find(c => String(c.id) === String(categoriaId));
        grupos[categoriaId] = {
          id: categoriaId,
          nome: categoriaNome,
          cor: categoriaCor,
          total: 0,
          meta: catOriginal ? catOriginal.meta_mensal : null,
          subcategorias: {}
        };
      }

      const val = lancamento.tipo === 'estorno' ? -parseFloat(lancamento.valor) : parseFloat(lancamento.valor);
      grupos[categoriaId].total += val;

      if (!grupos[categoriaId].subcategorias[subcategoriaId]) {
        grupos[categoriaId].subcategorias[subcategoriaId] = {
          id: subcategoriaId,
          nome: subcategoriaNome,
          total: 0,
          meta: lancamento.subcategoria_meta || null
        };
      }

      grupos[categoriaId].subcategorias[subcategoriaId].total += val;
    });

    // Converter para array e ordenar por valor total
    return Object.values(grupos)
      .sort((a, b) => b.total - a.total)
      .map(categoria => ({
        ...categoria,
        subcategorias: Object.values(categoria.subcategorias)
          .sort((a, b) => b.total - a.total)
      }));
  };

  // Calcular totais de gastos, somatório de metas e economia potencial
  const calcularResumoMetas = () => {
    const catsFiltradas = calcularValoresPorCategoria();
    let totalGasto = 0;
    let somaMetaCategorias = 0;
    let somaMetaSubcategorias = 0;
    let economiaCategorias = 0;
    let economiaSubcategorias = 0;

    catsFiltradas.forEach(categoria => {
      // Procurar categoria original para verificar o tipo
      const catOriginal = categorias.find(c => String(c.id) === String(categoria.id));
      const isSaida = catOriginal ? catOriginal.tipo === 'saida' : true; 

      if (isSaida) {
        totalGasto += categoria.total;
        
        if (categoria.meta && Number(categoria.meta) > 0) {
          somaMetaCategorias += Number(categoria.meta);
          if (categoria.total > Number(categoria.meta)) {
            economiaCategorias += (categoria.total - Number(categoria.meta));
          }
        }
      }

      categoria.subcategorias.forEach(sub => {
        if (sub.meta && Number(sub.meta) > 0 && isSaida) {
          somaMetaSubcategorias += Number(sub.meta);
          if (sub.total > Number(sub.meta)) {
            economiaSubcategorias += (sub.total - Number(sub.meta));
          }
        }
      });
    });

    return {
      totalGasto,
      somaMetaCategorias,
      somaMetaSubcategorias,
      economiaCategorias,
      economiaSubcategorias
    };
  };

  // Processar dados para o gráfico
  const processChartData = () => {
    const target = filterMes && filterMes !== 'TODOS' ? filterMes : mesAtual;
    const [year, month] = target.split('-').map(Number);
    
    const meses = [];
    for (let i = -6; i <= 6; i++) {
      const d = new Date(year, month - 1 + i, 1);
      const yStr = d.getFullYear();
      const mStr = String(d.getMonth() + 1).padStart(2, '0');
      meses.push(`${yStr}-${mStr}`);
    }
    
    const entradas = meses.map(mes => {
      const item = dashboardData.find(d => d.mes === mes && d.tipo === 'entrada');
      return item ? parseFloat(item.total) : 0;
    });

    const saidas = meses.map(mes => {
      const item = dashboardData.find(d => d.mes === mes && d.tipo === 'saida');
      const estorno = dashboardData.find(d => d.mes === mes && d.tipo === 'estorno');
      const valSaida = item ? parseFloat(item.total) : 0;
      const valEstorno = estorno ? parseFloat(estorno.total) : 0;
      return Math.max(0, valSaida - valEstorno);
    });

    const balanco = meses.map((mes, i) => entradas[i] - saidas[i]);

    return {
      labels: meses.map(mes => {
        const [ano, mesNum] = mes.split('-');
        const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
        return `${mesesNomes[parseInt(mesNum)-1]}/${ano.slice(2)}`;
      }),
      datasets: [
        {
          type: 'line',
          label: 'Saldo do Mês',
          data: balanco,
          borderColor: '#4f46e5',
          borderWidth: 2.5,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: '#4f46e5',
          pointBorderWidth: 2,
          pointRadius: 3.5,
          pointHoverRadius: 6,
          tension: 0.38,
          fill: true,
          backgroundColor: 'rgba(79, 70, 229, 0.07)',
          order: 0,
          yAxisID: 'y',
        },
        {
          type: 'bar',
          label: 'Entradas',
          data: entradas,
          backgroundColor: 'rgba(16, 185, 129, 0.82)',
          hoverBackgroundColor: '#059669',
          borderRadius: { topLeft: 6, topRight: 6 },
          borderSkipped: false,
          barPercentage: 0.68,
          categoryPercentage: 0.78,
          order: 1,
          yAxisID: 'y',
        },
        {
          type: 'bar',
          label: 'Saídas',
          data: saidas,
          backgroundColor: 'rgba(244, 63, 94, 0.78)',
          hoverBackgroundColor: '#e11d48',
          borderRadius: { topLeft: 6, topRight: 6 },
          borderSkipped: false,
          barPercentage: 0.68,
          categoryPercentage: 0.78,
          order: 1,
          yAxisID: 'y',
        },
      ],
    };
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 8,
          boxHeight: 8,
          padding: 16,
          color: '#475569',
          font: { family: "'Inter', sans-serif", size: 12, weight: '600' }
        }
      },
      tooltip: {
        backgroundColor: '#0f172a',
        titleColor: '#f8fafc',
        bodyColor: '#e2e8f0',
        borderColor: 'rgba(255, 255, 255, 0.08)',
        borderWidth: 1,
        padding: 12,
        boxPadding: 6,
        usePointStyle: true,
        cornerRadius: 12,
        titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12.5, weight: '700' },
        bodyFont: { family: "'Inter', sans-serif", size: 12, weight: '500' },
        callbacks: {
          label: function(context) {
            let label = context.dataset.label || '';
            if (label) label += ': ';
            if (context.parsed.y !== null) {
              label += new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(context.parsed.y);
            }
            return label;
          }
        }
      }
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          font: { family: "'Inter', sans-serif", size: 11, weight: '600' },
          color: '#64748b',
          maxRotation: 45,
          minRotation: 0,
        },
        border: { display: false },
      },
      y: {
        beginAtZero: true,
        stacked: false,
        grid: { color: 'rgba(15, 23, 42, 0.05)', drawBorder: false },
        border: { display: false },
        ticks: {
          font: { family: "'Inter', sans-serif", size: 11, weight: '500' },
          color: '#94a3b8',
          callback: value => {
            if (Math.abs(value) >= 1000) {
              return 'R$ ' + (value / 1000).toFixed(0) + 'k';
            }
            return 'R$ ' + value.toLocaleString('pt-BR');
          }
        }
      }
    }
  };

  // Processar dados para o gráfico de pizza (saídas por categoria do mês filtrado)
  const processPieChartData = () => {
    const mesParaGrafico = filterMes !== 'TODOS' ? filterMes : new Date().toLocaleDateString('en-CA').slice(0, 7);
    const saidasPorCategoria = {};
    const coresCategoria = {};
    
    let filtrados = lancamentos.filter(l => l.tipo === 'saida' || l.tipo === 'estorno');

    if (filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => l.categoria_id == filterCategoria);
    }
    if (filterSubcategoria !== 'TODAS' && filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => l.subcategoria_id == filterSubcategoria);
    }
    if (filterConta !== 'TODAS') {
      filtrados = filtrados.filter(l => l.conta_id == filterConta);
    }
    
    filtrados.forEach(lancamento => {
      const mesLancamento = new Date(lancamento.data).toISOString().slice(0, 7);
      if (mesLancamento === mesParaGrafico) {
        const categoria = lancamento.categoria_nome || 'Sem Categoria';
        if (!saidasPorCategoria[categoria]) {
          saidasPorCategoria[categoria] = 0;
          coresCategoria[categoria] = lancamento.categoria_cor || '#999999';
        }
        const val = lancamento.tipo === 'estorno' ? -parseFloat(lancamento.valor) : parseFloat(lancamento.valor);
        saidasPorCategoria[categoria] += val;
      }
    });

    // Ordenar categorias por valor (do maior para o menor)
    const sortedCategories = Object.keys(saidasPorCategoria).sort((a, b) => saidasPorCategoria[b] - saidasPorCategoria[a]);
    const sortedData = sortedCategories.map(cat => saidasPorCategoria[cat]);
    const sortedColors = sortedCategories.map(cat => coresCategoria[cat]);
    
    return {
      labels: sortedCategories,
      datasets: [
        {
          data: sortedData,
          backgroundColor: sortedColors,
          borderColor: '#ffffff',
          borderWidth: 2,
          hoverOffset: 8,
          spacing: 3,
        },
      ],
    };
  };

  const pieChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '78%',
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        enabled: false
      }
    }
  };

  // Processar dados para o gráfico de pizza (saídas por conta do mês filtrado)
  const processPieChartDataPorConta = () => {
    const mesParaGrafico = filterMes !== 'TODOS' ? filterMes : new Date().toLocaleDateString('en-CA').slice(0, 7);
    const saidasPorConta = {};
    
    // Paleta Clean Fintech para contas
    const coresDisponiveis = ['#4f46e5', '#10b981', '#0ea5e9', '#f59e0b', '#f43f5e', '#8b5cf6', '#14b8a6', '#ec4899', '#64748b', '#06b6d4'];
    const coresConta = {};
    let colorIndex = 0;

    let filtrados = lancamentos.filter(l => l.tipo === 'saida' || l.tipo === 'estorno');

    if (filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => l.categoria_id == filterCategoria);
    }
    if (filterSubcategoria !== 'TODAS' && filterCategoria !== 'TODAS') {
      filtrados = filtrados.filter(l => l.subcategoria_id == filterSubcategoria);
    }
    if (filterConta !== 'TODAS') {
      filtrados = filtrados.filter(l => l.conta_id == filterConta);
    }

    filtrados.forEach(lancamento => {
      const mesLancamento = new Date(lancamento.data).toISOString().slice(0, 7);
      if (mesLancamento === mesParaGrafico) {
        const contaNome = lancamento.conta_nome || 'Sem Conta';
        if (!saidasPorConta[contaNome]) {
          saidasPorConta[contaNome] = 0;
          coresConta[contaNome] = coresDisponiveis[colorIndex % coresDisponiveis.length];
          colorIndex++;
        }
        const val = lancamento.tipo === 'estorno' ? -parseFloat(lancamento.valor) : parseFloat(lancamento.valor);
        saidasPorConta[contaNome] += val;
      }
    });

    const sortedContas = Object.keys(saidasPorConta).sort((a, b) => saidasPorConta[b] - saidasPorConta[a]);
    const sortedData = sortedContas.map(conta => saidasPorConta[conta]);
    const sortedColors = sortedContas.map(conta => coresConta[conta]);
    
    return {
      labels: sortedContas,
      datasets: [
        {
          data: sortedData,
          backgroundColor: sortedColors,
          borderColor: '#ffffff',
          borderWidth: 2,
          hoverOffset: 8,
          spacing: 3,
        },
      ],
    };
  };

  // Processar dados para o gráfico de Área (Evolução Diária)
  const processAreaChartData = () => {
    const mesParaGrafico = filterMes !== 'TODOS' ? filterMes : new Date().toLocaleDateString('en-CA').slice(0, 7);
    const [ano, mes] = mesParaGrafico.split('-');
    
    // Obter número de dias no mês
    const diasNoMes = new Date(ano, mes, 0).getDate();
    
    const labels = [];
    const saldosAcumulados = [];
    const entradasPorDia = [];
    const saidasPorDia = [];
    
    let saldoAtual = 0;

    if (usarSaldoAnterior) {
      // Calcular saldo de todos os lançamentos anteriores ao mês selecionado
      const lancamentosAnteriores = lancamentos.filter(l => {
        const dataLanc = new Date(l.data).toISOString().slice(0, 7);
        // Consideramos apenas entradas e saídas que já foram liquidadas (pagas) ou todas?
        // Geralmente para saldo real, usamos o que impactou a conta.
        return dataLanc < mesParaGrafico && (l.tipo === 'entrada' || l.tipo === 'saida' || l.tipo === 'estorno');
      });

      const entradasAnteriores = lancamentosAnteriores
        .filter(l => l.tipo === 'entrada')
        .reduce((sum, l) => sum + parseFloat(l.valor), 0);

      const saidasAnteriores = lancamentosAnteriores
        .filter(l => l.tipo === 'saida')
        .reduce((sum, l) => sum + parseFloat(l.valor), 0) -
        lancamentosAnteriores
        .filter(l => l.tipo === 'estorno')
        .reduce((sum, l) => sum + parseFloat(l.valor), 0);

      saldoAtual = entradasAnteriores - saidasAnteriores;
    }
    
    const lancamentosDoMes = lancamentos.filter(l => {
        const dataLanc = new Date(l.data).toISOString().slice(0, 7);
        return dataLanc === mesParaGrafico && (l.tipo === 'entrada' || l.tipo === 'saida' || l.tipo === 'estorno');
    });

    // Para as projetivas, não filtramos por mês/ano, pois elas valem para qualquer mês (apenas o dia importa)
    const entradasProjetivasGlobais = entradasProjetivas;

    for (let dia = 1; dia <= diasNoMes; dia++) {
      labels.push(`${dia}/${mes}`);
      
      const diaFormatado = `${ano}-${mes}-${String(dia).padStart(2, '0')}`;
      
      const lancamentosDoDia = lancamentosDoMes.filter(l => l.data.startsWith(diaFormatado));
      
      let entradasDia = 0;
      
      if (modoGraficoProjetivo) {
        // Filtra projetivas que coincidem com o dia do mês atual (independente de ano/mês do cadastro)
        const projetivasDoDia = entradasProjetivasGlobais.filter(l => {
          // Usamos getUTCDate ou split para pegar o dia exato da string YYYY-MM-DD
          const diaProj = parseInt(l.data.split('-')[2].substring(0, 2), 10);
          return diaProj === dia;
        });
        entradasDia = projetivasDoDia.reduce((sum, l) => sum + parseFloat(l.valor), 0);
      } else {
        entradasDia = lancamentosDoDia
          .filter(l => l.tipo === 'entrada')
          .reduce((sum, l) => sum + parseFloat(l.valor), 0);
      }
        
      const saidasDia = lancamentosDoDia
        .filter(l => l.tipo === 'saida')
        .reduce((sum, l) => sum + parseFloat(l.valor), 0) -
        lancamentosDoDia
        .filter(l => l.tipo === 'estorno')
        .reduce((sum, l) => sum + parseFloat(l.valor), 0);
        
      saldoAtual += (entradasDia - saidasDia);
      saldosAcumulados.push(saldoAtual);
      entradasPorDia.push(entradasDia);
      saidasPorDia.push(saidasDia);
    }

    return {
      labels,
      datasets: [
        {
          fill: true,
          label: modoGraficoProjetivo ? 'Fluxo de Caixa (Projetivo)' : 'Fluxo de Caixa',
          data: saldosAcumulados,
          borderColor: modoGraficoProjetivo ? '#4f46e5' : '#10b981',
          backgroundColor: modoGraficoProjetivo ? 'rgba(79, 70, 229, 0.08)' : 'rgba(16, 185, 129, 0.09)',
          tension: 0.38,
          pointRadius: 2,
          pointHoverRadius: 5,
          pointBackgroundColor: modoGraficoProjetivo ? '#4f46e5' : '#10b981',
          borderWidth: 2.5,
          entradas: entradasPorDia,
          saidas: saidasPorDia,
          order: 1
        },
        {
          label: 'Saídas do Dia',
          data: saidasPorDia,
          borderColor: '#f43f5e',
          backgroundColor: 'transparent',
          tension: 0.35,
          pointRadius: 2,
          pointHoverRadius: 4,
          pointBackgroundColor: '#f43f5e',
          borderWidth: 1.8,
          borderDash: [4, 4],
          fill: false,
          order: 2
        }
      ]
    };
  };

  const areaChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        display: true,
        position: 'top',
        align: 'end',
        labels: {
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 8,
          boxHeight: 8,
          padding: 14,
          color: '#475569',
          font: { family: "'Inter', sans-serif", size: 11.5, weight: '600' }
        }
      },
      tooltip: {
        backgroundColor: '#0f172a',
        titleColor: '#f8fafc',
        titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 13, weight: '700' },
        bodyColor: '#e2e8f0',
        bodyFont: { family: "'Inter', sans-serif", size: 12, weight: '500' },
        borderColor: 'rgba(255, 255, 255, 0.08)',
        borderWidth: 1,
        padding: 13,
        boxPadding: 6,
        usePointStyle: true,
        cornerRadius: 12,
        displayColors: false,
        callbacks: {
          title: function(context) {
            if (!context || !context[0]) return '';
            const dateStr = context[0].label;
            if (!dateStr.includes('/')) return dateStr;
            const [dia, mes] = dateStr.split('/');
            const mesesNomes = [
              'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
              'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
            ];
            const nomeMes = mesesNomes[parseInt(mes, 10) - 1] || mes;
            return `Dia ${dia} de ${nomeMes}`;
          },
          label: function(context) {
            if (context.datasetIndex !== 0) return null;

            const index = context.dataIndex;
            const mainDataset = context.chart.data.datasets[0];
            const entries = mainDataset.entradas[index];
            const exits = mainDataset.saidas[index];
            const cumulative = context.parsed.y;
            
            const format = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);

            return [
              `Saldo acumulado: ${format(cumulative)}`,
              `Entradas do dia: ${format(entries)}`,
              `Saídas do dia: ${format(exits)}`
            ];
          }
        }
      }
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: '#64748b',
          font: { family: "'Inter', sans-serif", size: 11, weight: '500' }
        }
      },
      y: {
        border: { display: false },
        grid: { color: 'rgba(15, 23, 42, 0.05)' },
        ticks: {
          color: '#94a3b8',
          font: { family: "'Inter', sans-serif", size: 11, weight: '500' },
          callback: value => 'R$ ' + value.toLocaleString('pt-BR')
        }
      }
    }
  };

  return (
    <div className="dashboard-container">

      <div className="dashboard-content">
        <div className="dashboard-welcome">
          <div className="welcome-text">
            <h2>Olá, {user.nome}</h2>
            <p>Acompanhe seu patrimônio, fluxo mensal e metas em tempo real.</p>
          </div>
          <div className="quick-actions-btns">
            <button className="btn-quick btn-secondary-action" onClick={() => setShowModalProjetivas(true)}>
              <Calendar size={16} strokeWidth={2.1} />
              <span>Entradas Projetivas</span>
            </button>
            <button className="btn-quick btn-import-action" onClick={() => setShowImportModal(true)}>
              <FileUp size={16} strokeWidth={2.1} />
              <span>Importar Fatura (IA)</span>
            </button>
            <button className="btn-quick btn-primary-action" onClick={() => { setQuickAddType(null); setEditingLancamento(null); setFormData({...formData, tipo: 'saida', categoria_id: '', subcategoria_id: '', conta_destino_id: ''}); setShowModal(true); }}>
              <Plus size={17} strokeWidth={2.4} />
              <span>Novo Lançamento</span>
            </button>
          </div>
        </div>

        {/* Banner de Período de Teste Grátis (7 dias PRO) */}
        {user.is_pro && user.is_trial && !user.is_admin && user.pro_expires_at && (() => {
          const msLeft = new Date(user.pro_expires_at) - new Date();
          const daysLeft = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
          const isUrgent = daysLeft <= 2;
          const expiryStr = new Date(user.pro_expires_at).toLocaleDateString('pt-BR');
          return (
            <div className={`trial-banner ${isUrgent ? 'urgent' : ''}`}>
              <div className="trial-banner-info">
                <span className="trial-banner-icon">
                  <Crown size={18} strokeWidth={2.1} />
                </span>
                <div className="trial-banner-text">
                  <strong>
                    {daysLeft === 0
                      ? 'Seu teste grátis PRO encerra hoje!'
                      : daysLeft === 1
                      ? 'Último dia do seu teste grátis PRO!'
                      : `Teste grátis PRO ativo • ${daysLeft} dias restantes`}
                  </strong>
                  <span>
                    Você está usando todos os recursos PRO até {expiryStr}. Após o prazo, a conta volta ao plano normal se não assinar.
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="btn-trial-upgrade"
                onClick={handleUpgradeClick}
              >
                <Sparkles size={15} strokeWidth={2.2} />
                <span>Assinar PRO — R$ {parseFloat(subscriptionPrice || 9.99).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês</span>
              </button>
            </div>
          );
        })()}

        {/* Banner Celebrativo de Retrospectiva Anual (Dezembro / Janeiro) */}
        {!retroBannerDismissed && lancamentos.length > 0 && (() => {
          const agora = new Date();
          const mesNow = agora.getMonth() + 1;
          if (mesNow !== 12 && mesNow !== 1) return null;
          const anoRetro = mesNow === 1 ? agora.getFullYear() - 1 : agora.getFullYear();
          return (
            <div className="retro-dashboard-banner">
              <div className="retro-banner-left">
                <span className="retro-banner-icon">
                  <Trophy size={20} strokeWidth={2.2} />
                </span>
                <div className="retro-banner-copy">
                  <span className="retro-banner-kicker">
                    <Sparkles size={12} /> ESPECIAL FIM DE ANO
                  </span>
                  <strong>Sua Retrospectiva Financeira {anoRetro} está pronta!</strong>
                  <span>
                    Veja quanto entrou, quanto saiu, seus meses recordistas, a categoria campeã de lançamentos e muito mais.
                  </span>
                </div>
              </div>
              <div className="retro-banner-actions">
                <button
                  type="button"
                  className="btn-retro-banner-cta"
                  onClick={() => setShowRetrospectivaModal(true)}
                >
                  <Sparkles size={15} strokeWidth={2.2} />
                  <span>Ver Retrospectiva {anoRetro}</span>
                </button>
                <button
                  type="button"
                  className="btn-retro-banner-close"
                  onClick={() => setRetroBannerDismissed(true)}
                  title="Dispensar aviso"
                  aria-label="Dispensar aviso de retrospectiva"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          );
        })()}

        <div className="dashboard-main-grid">
          <div className="dashboard-left-column">
            {/* Seção de Contas */}
            <div className="contas-section">
          {/* Card de Saldo Total */}
          <div className="saldo-total-card">

            <div className="saldo-total-content">
              <div className="saldo-total-header">
                <div className="saldo-label-group">
                  <span className="saldo-total-label">Patrimônio Total</span>
                  <span className="saldo-total-subtitle">Consolidado de todas as contas ativas</span>
                </div>
                <button 
                  className="btn-toggle-valores-card"
                  onClick={() => setMostrarValores(!mostrarValores)}
                  title={mostrarValores ? 'Ocultar valores' : 'Mostrar valores'}
                  aria-label={mostrarValores ? 'Ocultar valores' : 'Mostrar valores'}
                >
                  {mostrarValores ? <Eye size={19} strokeWidth={2} /> : <EyeOff size={19} strokeWidth={2} />}
                </button>
              </div>
              {mostrarValores ? (
                <>
                  <span className={`saldo-total-valor ${calcularSaldoTotal() >= 0 ? 'positivo' : 'negativo'}`}>
                    R$ {formatarMoeda(calcularSaldoTotal())}
                  </span>
                  
                  <div className="saldo-por-tipo">
                    {Object.entries(calcularSaldosPorTipo()).map(([tipo, valor]) => (
                      <div key={tipo} className="tipo-item">
                        <span className={`tipo-badge badge-${tipo.toLowerCase().replace(' ', '-')}`}>
                          {tipo}
                        </span>
                        <span className={`tipo-valor ${valor >= 0 ? 'positivo' : 'negativo'}`}>
                          R$ {formatarMoeda(valor)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <span className="saldo-total-valor-oculto">R$ ••••••</span>
              )}
            </div>
          </div>
          
          <div className="contas-grouped-container">
            {Object.entries(contas.reduce((acc, conta) => {
              const tipo = conta.tipo || 'Outros';
              if (!acc[tipo]) acc[tipo] = [];
              acc[tipo].push(conta);
              return acc;
            }, {})).sort(([a], [b]) => {
              const order = { 'Conta Corrente': 1, 'Cartão de Crédito': 2, 'Conta Poupança': 3, 'Conta Investimento': 4, 'Dinheiro': 5 };
              return (order[a] || 99) - (order[b] || 99);
            }).map(([tipo, contasDoTipo]) => {
              const contasOrdenadas = [...contasDoTipo].sort((a, b) => {
                const getSaldo = (conta) => {
                  if (conta.tipo === 'Cartão de Crédito') {
                    return calcularFaturaMes(conta.id).saldoRestante;
                  }
                  return parseFloat(conta.saldo_inicial) || 0;
                };
                return getSaldo(b) - getSaldo(a);
              });

              return (
                <div key={tipo} className="contas-group">
                  <h3 className="group-title">
                    <span className="group-title-icon">
                      {tipo === 'Cartão de Crédito' ? <CreditCard size={15} strokeWidth={2.1} /> :
                       tipo === 'Conta Corrente' ? <Landmark size={15} strokeWidth={2.1} /> :
                       tipo === 'Conta Poupança' ? <PiggyBank size={15} strokeWidth={2.1} /> :
                       tipo === 'Conta Investimento' ? <TrendingUp size={15} strokeWidth={2.1} /> :
                       tipo === 'Dinheiro' ? <Banknote size={15} strokeWidth={2.1} /> :
                       <Wallet size={15} strokeWidth={2.1} />}
                    </span>
                    <span>
                      {tipo === 'Cartão de Crédito' ? 'Cartões de Crédito' : 
                       tipo === 'Conta Corrente' ? 'Contas Correntes' : 
                       tipo === 'Conta Poupança' ? 'Poupança' : 
                       tipo === 'Conta Investimento' ? 'Investimentos' : 
                       tipo === 'Dinheiro' ? 'Dinheiro' : tipo}
                    </span>
                  </h3>
                  <div className="contas-grid">
                    {contasOrdenadas.map(conta => {
                      const isSelected = selectedContas.includes(conta.id);
                      return (
                        <div 
                          key={conta.id} 
                          className={`conta-card ${isSelected ? 'selected' : ''}`} 
                          data-tipo={conta.tipo}
                          onClick={() => toggleSelectConta(conta.id)}
                        >
                          <div className="conta-header">
                            <div className="conta-info">
                              <h4>{conta.nome}</h4>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {isSelected && (
                                <span className="selection-badge">✓</span>
                              )}
                              {conta.tipo && (
                                <span className={`conta-tipo-badge badge-${conta.tipo.toLowerCase().replace(' ', '-')}`}>
                                  {conta.tipo}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="conta-saldo">
                            {mostrarValores ? (
                              <>
                                {conta.tipo === 'Cartão de Crédito' ? (
                                  <div className="cc-invoice-details">
                                    <div className="cc-detail-item">
                                      <span className="cc-detail-label">Gasto:</span>
                                      <span className="cc-detail-valor">R$ {formatarMoeda(calcularFaturaMes(conta.id).totalGasto)}</span>
                                    </div>
                                    <div className="cc-detail-item">
                                      <span className="cc-detail-label">Pago:</span>
                                      <span className="cc-detail-valor pago">R$ {formatarMoeda(calcularFaturaMes(conta.id).totalPago)}</span>
                                    </div>
                                    <div className="cc-detail-item total">
                                      <span className="cc-detail-label">Fatura:</span>
                                      <span className="cc-detail-valor fatura">R$ {formatarMoeda(calcularFaturaMes(conta.id).saldoRestante)}</span>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <span className="label">Saldo:</span>
                                    <span className={`valor ${parseFloat(conta.saldo_inicial) >= 0 ? 'positivo' : 'negativo'}`}>
                                      R$ {formatarMoeda(Number(conta.saldo_inicial) || 0)}
                                    </span>
                                  </>
                                )}
                                
                                {conta.tipo === 'Cartão de Crédito' && (
                                  <div className="limite-container">
                                    <div className="limite-info">
                                      <span>Limite: R$ {formatarMoeda(conta.limite_total)}</span>
                                      <span>{((Math.abs(Number(conta.saldo_inicial)) / Number(conta.limite_total)) * 100).toFixed(1)}%</span>
                                    </div>
                                    <div className="limite-bar-bg">
                                      <div 
                                        className="limite-bar-fill" 
                                        style={{ 
                                          width: `${Math.min(100, (Math.abs(Number(conta.saldo_inicial)) / Number(conta.limite_total)) * 100)}%`,
                                          backgroundColor: (Math.abs(Number(conta.saldo_inicial)) / Number(conta.limite_total)) > 0.8 ? '#ef4444' : '#3b82f6'
                                        }}
                                      ></div>
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="valor-oculto">R$ ••••••</span>
                            )}
                          </div>
                          {conta.descricao && (
                            <div className="conta-descricao">{conta.descricao}</div>
                          )}
                          {conta.tipo === 'Conta Investimento' && (() => {
                            const ativosConta = investimentos.filter(a => Number(a.conta_id) === Number(conta.id));
                            const totalAplic = ativosConta.reduce((s, a) => s + (parseFloat(a.quantidade) || 0) * (parseFloat(a.preco_medio) || 0), 0);
                            const totalAt = ativosConta.reduce((s, a) => {
                              const pm = parseFloat(a.preco_medio) || 0;
                              const pa = parseFloat(a.preco_atual) > 0 ? parseFloat(a.preco_atual) : pm;
                              return s + (parseFloat(a.quantidade) || 0) * pa;
                            }, 0);
                            const rent = totalAplic > 0 ? ((totalAt - totalAplic) / totalAplic) * 100 : null;
                            return (
                              <div className="conta-inv-footer">
                                <span className="conta-inv-summary">
                                  {ativosConta.length === 0
                                    ? 'Sem ativos cadastrados'
                                    : `${ativosConta.length} ${ativosConta.length === 1 ? 'ativo' : 'ativos'}`}
                                  {rent !== null && mostrarValores && (
                                    <strong className={rent >= 0 ? 'positivo' : 'negativo'}>
                                      {' '}• {rent >= 0 ? '+' : ''}{rent.toFixed(1)}%
                                    </strong>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  className="btn-conta-inv-gerenciar"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setContaInvestimentoModal(conta);
                                  }}
                                >
                                  <TrendingUp size={13} strokeWidth={2.2} /> Ativos / B3
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        
        {dashboardData.length > 0 ? (
          <div className="charts-container">
            <div className="chart-container chart-line">
              <div className="chart-wrapper">
                {(!user.is_pro && !user.is_admin) && (
                  <div className="chart-lock-overlay">
                    <div className="modal-icon diamond" style={{ fontSize: '2rem', marginBottom: '10px' }}>💎</div>
                    <h5>Análise Bloqueada</h5>
                    <p>Torne-se PRO para visualizar o balanço mensal de entradas e saídas.</p>
                    <button className="btn-upgrade-chart" onClick={handleUpgradeClick}>
                      <span>✨</span> Seja PRO Agora
                    </button>
                  </div>
                )}
                    <div className="chart-header-compact">
                      <h4>Balanço Mensal — Entradas x Saídas</h4>
                    </div>
                    <div style={{ height: '360px', width: '100%' }}>
                      <Bar data={processChartData()} options={chartOptions} />
                    </div>
              </div>
            </div>

            
            {lancamentos.length > 0 && (
              <div className="chart-container chart-area">
                <div className="chart-header-compact">
                  <h4>Evolução Diária do Fluxo de Caixa {filterMes === 'TODOS' && '(Mês Atual)'}</h4>
                  <div className="chart-controls">
                    <div 
                      className={`toggle-projetivo-container ${modoGraficoProjetivo ? 'projetivo' : 'real'}`}
                      onClick={() => setModoGraficoProjetivo(!modoGraficoProjetivo)}
                      title="Alternar entre dados reais e projetivos"
                    >
                      <div className="toggle-slider"></div>
                      <span className="span-real">Real</span>
                      <span className="span-projetivo">Projetivo</span>
                    </div>

                    <button 
                      className={`btn-saldo-anterior ${usarSaldoAnterior ? 'active' : ''}`}
                      onClick={() => setUsarSaldoAnterior(!usarSaldoAnterior)}
                    >
                      {usarSaldoAnterior ? 'Com Saldo Anterior' : 'Sem Saldo Anterior'}
                    </button>
                  </div>
                </div>
                <div className="chart-content-area" style={{ height: '350px' }}>
                  <div className="chart-wrapper">
                    {(!user.is_pro && !user.is_admin) && (
                      <div className="chart-lock-overlay">
                        <div className="modal-icon diamond" style={{ fontSize: '2rem', marginBottom: '10px' }}>💎</div>
                        <h5>Gráfico de Evolução</h5>
                        <p>Acompanhe sua evolução diária detalhada com o plano PRO.</p>
                        <button className="btn-upgrade-chart" onClick={handleUpgradeClick}>
                          <span>✨</span> Seja PRO Agora
                        </button>
                      </div>
                    )}
                    <Line data={processAreaChartData()} options={areaChartOptions} />
                  </div>
                </div>
              </div>
            )}

            {lancamentos.filter(l => l.tipo === 'saida' || l.tipo === 'estorno').length > 0 && (
              <>
                <div className="chart-pie-section">
                  <div className="chart-container chart-pie">
                    <div className="chart-header-compact">
                      <h4>Distribuição de Gastos</h4>
                    </div>
                    <div className="chart-content-pie">
                      <div className="chart-wrapper-pie">
                        <Pie data={processPieChartData()} options={pieChartOptions} />
                        <div className="chart-center-info">
                          <span className="center-label">Total Gasto</span>
                          <span className="center-value">R$ {formatarMoeda(calcularTotaisFiltrados().totalSaidas)}</span>
                        </div>
                      </div>
                      
                      <div className="custom-chart-legend">
                        {processPieChartData().labels.map((label, index) => {
                          const valor = processPieChartData().datasets[0].data[index];
                          const total = processPieChartData().datasets[0].data.reduce((a, b) => a + b, 0);
                          const percent = ((valor / total) * 100).toFixed(0);
                          return (
                            <div key={index} className="legend-item">
                              <span className="legend-dot" style={{ backgroundColor: processPieChartData().datasets[0].backgroundColor[index] }}></span>
                              <span className="legend-label" title={label}>{label}</span>
                              <span className="legend-value">
                                <span className="val-moeda">R$ {formatarMoeda(valor)}</span>
                                <span className="val-percent">{percent}%</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  
                  <div className="chart-container chart-pie">
                    <div className="chart-header-compact">
                      <h4>Gastos por Conta</h4>
                    </div>
                    <div className="chart-content-pie">
                      <div className="chart-wrapper-pie">
                        <Pie data={processPieChartDataPorConta()} options={pieChartOptions} />
                        <div className="chart-center-info">
                          <span className="center-label">Total Gasto</span>
                          <span className="center-value">R$ {formatarMoeda(calcularTotaisFiltrados().totalSaidas)}</span>
                        </div>
                      </div>

                      <div className="custom-chart-legend">
                        {processPieChartDataPorConta().labels.map((label, index) => {
                          const valor = processPieChartDataPorConta().datasets[0].data[index];
                          const total = processPieChartDataPorConta().datasets[0].data.reduce((a, b) => a + b, 0);
                          const percent = ((valor / total) * 100).toFixed(0);
                          return (
                            <div key={index} className="legend-item">
                              <span className="legend-dot" style={{ backgroundColor: processPieChartDataPorConta().datasets[0].backgroundColor[index] }}></span>
                              <span className="legend-label" title={label}>{label}</span>
                              <span className="legend-value">
                                <span className="val-moeda">R$ {formatarMoeda(valor)}</span>
                                <span className="val-percent">{percent}%</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="right-section">
                    <div className="totals-cards">
                      <div className="total-card total-entradas">
                        <div className="card-label">
                          <span>Total de Entradas</span>
                          <div className="tooltip-container">
                            <span className="tooltip-icon">ⓘ</span>
                            <span className="tooltip-text">Soma de todas as suas receitas (entradas) recebidas no período selecionado.</span>
                          </div>
                        </div>
                        <div className="card-value">
                          {mostrarValores ? `R$ ${formatarMoeda(calcularTotaisFiltrados().totalEntradas)}` : 'R$ ••••••'}
                        </div>
                      </div>
                      <div className="total-card total-saidas">
                        <div className="card-label">
                          <span>Total de Saídas</span>
                          <div className="tooltip-container">
                            <span className="tooltip-icon">ⓘ</span>
                            <span className="tooltip-text">Soma de todas as suas despesas (saídas) liquidadas ou pendentes no período selecionado.</span>
                          </div>
                        </div>
                        <div className="card-value">
                          {mostrarValores ? `R$ ${formatarMoeda(calcularTotaisFiltrados().totalSaidas)}` : 'R$ ••••••'}
                        </div>
                        {mostrarValores && (
                          <div className="card-sub-values">
                            <div className="sub-value-item pagos" title="Total já pago">
                              <span className="dot"></span>
                              <span className="label">Pagos:</span>
                              <span className="value">R$ {formatarMoeda(calcularTotaisFiltrados().totalSaidasPagos)}</span>
                            </div>
                            <div className="sub-value-item pendentes" title="Total pendente de pagamento">
                              <span className="dot"></span>
                              <span className="label">Pendentes:</span>
                              <span className="value">R$ {formatarMoeda(calcularTotaisFiltrados().totalSaidasPendentes)}</span>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="total-card total-atraso">
                        <div className="card-label">
                          <span className="card-label-with-icon">
                            <AlertTriangle size={14} strokeWidth={2.2} />
                            Em Atraso
                          </span>
                          <div className="tooltip-container">
                            <span className="tooltip-icon">ⓘ</span>
                            <span className="tooltip-text">Quantidade e valor total de despesas (saídas) vencidas que ainda não foram pagas.</span>
                          </div>
                        </div>
                        <div className="card-count">{calcularEmAtraso().quantidade} lançamento{calcularEmAtraso().quantidade !== 1 ? 's' : ''}</div>
                        <div className="card-value">
                          {mostrarValores ? `R$ ${formatarMoeda(calcularEmAtraso().valorTotal)}` : 'R$ ••••••'}
                        </div>
                      </div>
                      <div className="total-card total-poupanca">
                        <div className="card-label">
                          <span>Investimento no Período</span>
                          <div className="tooltip-container">
                            <span className="tooltip-icon">ⓘ</span>
                            <span className="tooltip-text">Percentual de dinheiro economizado e investido em relação às receitas totais do período.</span>
                          </div>
                        </div>
                        <div className="card-value">
                          {mostrarValores ? `${calcularTaxaPoupanca().toFixed(1)}%` : '•••%'}
                        </div>
                        <div className="poupanca-progress-container">
                          <div className="poupanca-progress-bar">
                            <div 
                              className="poupanca-progress-fill" 
                              style={{ 
                                width: `${Math.max(0, Math.min(100, calcularTaxaPoupanca()))}%`,
                                backgroundColor: calcularTaxaPoupanca() >= 20 ? '#10b981' : calcularTaxaPoupanca() >= 0 ? '#f59e0b' : '#f43f5e'
                              }}
                            ></div>
                          </div>
                          <span className="poupanca-help-text">
                            {calcularTaxaPoupanca() >= 20 ? 'Excelente taxa de poupança' : 
                             calcularTaxaPoupanca() >= 0 ? 'Bom ritmo — meta ideal: 20%' : 'Atenção: déficit no período'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Barras horizontais por categoria e subcategoria */}
                <div className="category-bars-section">
                  <h3 className="section-heading-with-icon">
                    <BarChart3 size={18} strokeWidth={2.1} />
                    <span>Valores por Categoria</span>
                  </h3>

                  {calcularValoresPorCategoria().length > 0 && (() => {
                    const { totalGasto, somaMetaCategorias, somaMetaSubcategorias, economiaCategorias, economiaSubcategorias } = calcularResumoMetas();
                    return (
                      <div className="metas-summary-grid">
                        <div className="meta-summary-card total-gasto">
                          <div className="card-header">
                            <span className="meta-icon-badge indigo"><Wallet size={15} strokeWidth={2.1} /></span>
                            <span className="card-title">Total Gasto (Filtro)</span>
                          </div>
                          <div className="card-body">
                            <span className="card-amount">
                              {mostrarValores ? `R$ ${formatarMoeda(totalGasto)}` : 'R$ ••••••'}
                            </span>
                            <span className="card-subtitle">Despesas no filtro definido</span>
                          </div>
                        </div>

                        {somaMetaCategorias > 0 && (
                          <div className="meta-summary-card category-metas">
                            <div className="card-header">
                              <span className="meta-icon-badge violet"><Target size={15} strokeWidth={2.1} /></span>
                              <span className="card-title">Meta de Categorias</span>
                            </div>
                            <div className="card-body">
                              <span className="card-amount">
                                {mostrarValores ? `R$ ${formatarMoeda(somaMetaCategorias)}` : 'R$ ••••••'}
                              </span>
                              {mostrarValores && (
                                <span className={`card-badge ${economiaCategorias > 0 ? 'warning' : 'success'}`}>
                                  {economiaCategorias > 0 
                                    ? `Economizaria R$ ${formatarMoeda(economiaCategorias)}` 
                                    : 'Dentro da meta'}
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        {somaMetaSubcategorias > 0 && (
                          <div className="meta-summary-card subcategory-metas">
                            <div className="card-header">
                              <span className="meta-icon-badge sky"><Layers size={15} strokeWidth={2.1} /></span>
                              <span className="card-title">Meta de Subcategorias</span>
                            </div>
                            <div className="card-body">
                              <span className="card-amount">
                                {mostrarValores ? `R$ ${formatarMoeda(somaMetaSubcategorias)}` : 'R$ ••••••'}
                              </span>
                              {mostrarValores && (
                                <span className={`card-badge ${economiaSubcategorias > 0 ? 'warning' : 'success'}`}>
                                  {economiaSubcategorias > 0 
                                    ? `Economizaria R$ ${formatarMoeda(economiaSubcategorias)}` 
                                    : 'Dentro da meta'}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="category-bars-container">
                    {calcularValoresPorCategoria().length > 0 ? (
                      calcularValoresPorCategoria().map((categoria, idx) => {
                        const maxValor = Math.max(...calcularValoresPorCategoria().map(c => c.total));
                        
                        let percentual = 0;
                        let isOverBudget = false;
                        
                        if (categoria.meta) {
                          percentual = (categoria.total / categoria.meta) * 100;
                          if (percentual > 100) {
                            isOverBudget = true;
                            percentual = 100;
                          }
                        } else {
                          percentual = (categoria.total / maxValor) * 100;
                        }
                        
                        return (
                          <div key={idx} className="category-bar-group">
                            <div className="category-bar-main">
                              <div className="bar-label">
                                <div className="bar-label-top">
                                  <span className="bar-categoria" style={{ color: categoria.cor }}>
                                    ● {categoria.nome}
                                    {categoria.meta && (
                                      <span title="Meta Mensal Definida" style={{ marginLeft: '4px', fontSize: '0.75rem' }}>🎯</span>
                                    )}
                                  </span>
                                  <span className="percentage-pill" style={{ backgroundColor: isOverBudget ? '#fef2f2' : `${categoria.cor}22`, color: isOverBudget ? '#ef4444' : categoria.cor }}>
                                    {((categoria.meta ? (categoria.total / categoria.meta) * 100 : (categoria.total / maxValor) * 100)).toFixed(1)}%
                                  </span>
                                </div>
                                <span className="bar-valor">
                                  <span className="val-moeda">
                                    {mostrarValores ? `R$ ${formatarMoeda(categoria.total)}` : 'R$ ••••••'}
                                  </span>
                                  {categoria.meta && mostrarValores && (
                                    <span className="val-meta">/ R$ {formatarMoeda(Number(categoria.meta))}</span>
                                  )}
                                </span>
                              </div>
                              <div className="bar-container">
                                <div 
                                  className="bar-fill" 
                                  style={{ 
                                    width: `${percentual}%`,
                                    background: isOverBudget ? '#ef4444' : categoria.cor
                                  }}
                                >
                                </div>
                              </div>
                            </div>
                            
                            {/* Subcategorias */}
                            {categoria.subcategorias.length > 0 && (
                              <div className="subcategory-bars">
                                {categoria.subcategorias.map((subcategoria, subIdx) => {
                                  let subPercentual = 0;
                                  let isSubOverBudget = false;
                                  
                                  if (subcategoria.meta) {
                                    subPercentual = (subcategoria.total / subcategoria.meta) * 100;
                                    if (subPercentual > 100) {
                                      isSubOverBudget = true;
                                      subPercentual = 100;
                                    }
                                  } else {
                                    subPercentual = (subcategoria.total / categoria.total) * 100;
                                  }
                                  
                                  return (
                                    <div key={subIdx} className="subcategory-bar">
                                      <div className="bar-label subcategory-label">
                                        <div className="bar-label-top">
                                          <span className="bar-subcategoria">
                                            └─ {subcategoria.nome}
                                            {subcategoria.meta && (
                                              <span title="Meta Mensal Definida" style={{ marginLeft: '3px', fontSize: '0.7rem' }}>🎯</span>
                                            )}
                                          </span>
                                          <span className="percentage-pill small" style={{ backgroundColor: isSubOverBudget ? '#fef2f2' : `${categoria.cor}22`, color: isSubOverBudget ? '#ef4444' : categoria.cor }}>
                                            {((subcategoria.meta ? (subcategoria.total / subcategoria.meta) * 100 : (subcategoria.total / categoria.total) * 100)).toFixed(1)}%
                                          </span>
                                        </div>
                                        <span className="bar-valor">
                                          <span className="val-moeda">
                                            {mostrarValores ? `R$ ${formatarMoeda(subcategoria.total)}` : 'R$ ••••••'}
                                          </span>
                                          {subcategoria.meta && mostrarValores && (
                                            <span className="val-meta">/ R$ {formatarMoeda(Number(subcategoria.meta))}</span>
                                          )}
                                        </span>
                                      </div>
                                      <div className="bar-container subcategory-container">
                                        <div 
                                          className="bar-fill subcategory-fill" 
                                          style={{ 
                                            width: `${subPercentual}%`,
                                            background: isSubOverBudget ? '#ef4444' : `${categoria.cor}cc`
                                          }}
                                        >
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <div className="empty-state-card">
                        <div className="empty-state-icon">📊</div>
                        <h4>Sem dados para análise</h4>
                        <p>Nenhum dado encontrado para os filtros selecionados.</p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="empty-state-card">
            <div className="empty-state-icon">🏢</div>
            <h4>Dashboard Vazio</h4>
            <p>Cadastre seus primeiros lançamentos para visualizar o resumo financeiro.</p>
          </div>
        )}

        <div className="lancamentos-section">
          <div className="lancamentos-header">
            <div className="title-with-filter">
              <h3>Lançamentos por Data</h3>
              <div className="dashboard-search-controls">
                <div className="lanc-search-wrap dashboard-lanc-search">
                  <Search size={15} className="lanc-search-icon" />
                  <input
                    type="text"
                    className="lanc-search-input"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar lançamento..."
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      className="lanc-search-clear"
                      onClick={() => setSearchTerm('')}
                      aria-label="Limpar busca"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <button 
                  className={`btn-toggle-filters ${showFilters ? 'active' : ''}`}
                  onClick={toggleFilters}
                >
                  <SlidersHorizontal size={15} strokeWidth={2.1} />
                  <span>{showFilters ? 'Ocultar Filtros' : 'Filtrar'}</span>
                </button>
              </div>
            </div>
          </div>

          {showFilters && (
            <div className="filters-container active" ref={filterRef}>
              <div className="filters-grid">
                <div className="filter-group month-picker-group">
                  <label>Mês</label>
                  <div className="month-picker-wrapper" ref={monthPickerRef}>
                    <button 
                      type="button" 
                      className={`filter-select select-trigger-btn ${showMonthPicker ? 'active' : ''}`}
                      onClick={() => setShowMonthPicker(!showMonthPicker)}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Calendar size={15} strokeWidth={2} /> {getFilterMesLabel()}
                      </span>
                      <span className="dropdown-arrow">▼</span>
                    </button>
                    {showMonthPicker && (
                      <div className="month-picker-popover">
                        <div className="month-picker-header">
                          <button type="button" className="btn-picker-nav" onClick={handlePrevYear}>&lt;</button>
                          <span className="picker-year-label">{pickerYear}</span>
                          <button type="button" className="btn-picker-nav" onClick={handleNextYear}>&gt;</button>
                        </div>
                        <div className="month-picker-grid">
                          {['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'].map((mesNome, index) => {
                            const formattedMonth = `${pickerYear}-${String(index + 1).padStart(2, '0')}`;
                            const isSelected = filterMes === formattedMonth;
                            return (
                              <button
                                key={mesNome}
                                type="button"
                                className={`month-picker-cell ${isSelected ? 'active' : ''}`}
                                onClick={() => handleSelectMonth(index)}
                              >
                                {mesNome}
                              </button>
                            );
                          })}
                        </div>
                        <div className="month-picker-footer">
                          <button 
                            type="button" 
                            className={`btn-picker-all ${filterMes === 'TODOS' ? 'active' : ''}`}
                            onClick={handleSelectTodos}
                          >
                            Todos os meses
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="filter-group">
                  <label>Tipo</label>
                  <select 
                    value={filterTipo} 
                    onChange={handleFilterTipoChange}
                    className="filter-select"
                  >
                    <option value="TODOS">Todos os tipos</option>
                    <option value="entrada">Entradas</option>
                    <option value="estorno">Estornos</option>
                    <option value="neutro">Neutros</option>
                    <option value="pagamento_fatura">Pagamentos de Fatura</option>
                    <option value="saida">Saídas</option>
                    <option value="transferencia">Transferências</option>
                  </select>
                </div>

                <div className="filter-group">
                  <label>Conta</label>
                  <select 
                    value={filterConta} 
                    onChange={(e) => setFilterConta(e.target.value)}
                    className="filter-select"
                  >
                    <option value="TODAS">Todas as contas</option>
                    {[...contas].sort((a, b) => a.nome.localeCompare(b.nome)).map(conta => (
                      <option key={conta.id} value={conta.id}>{conta.nome}</option>
                    ))}
                  </select>
                </div>

                <div className="filter-group">
                  <label>Categoria</label>
                  <select 
                    value={filterCategoria} 
                    onChange={handleFilterCategoriaChange}
                    className="filter-select"
                  >
                    <option value="TODAS">Todas as categorias</option>
                    {[...getCategoriasDisponiveis()].sort((a, b) => a.nome.localeCompare(b.nome)).map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.nome}</option>
                    ))}
                  </select>
                </div>

                {filterCategoria !== 'TODAS' && subcategorias.length > 0 && (
                  <div className="filter-group">
                    <label>Subcategoria</label>
                    <select 
                      value={filterSubcategoria} 
                      onChange={(e) => setFilterSubcategoria(e.target.value)}
                      className="filter-select"
                    >
                      <option value="TODAS">Todas as subcategorias</option>
                      {[...subcategorias].sort((a, b) => a.nome.localeCompare(b.nome)).map(subCat => (
                        <option key={subCat.id} value={subCat.id}>{subCat.nome}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="filters-actions">
                <button 
                  className={`btn-filter-atraso ${filterAtraso ? 'active' : ''}`}
                  onClick={() => setFilterAtraso(!filterAtraso)}
                >
                  <AlertTriangle size={14} strokeWidth={2.1} />
                  <span>{filterAtraso ? 'Exibindo em atraso' : 'Mostrar em atraso'}</span>
                </button>

                <button 
                  onClick={handleLimparFiltros}
                  className="btn-limpar-filtros"
                >
                  <X size={14} strokeWidth={2.2} />
                  <span>Limpar filtros</span>
                </button>
              </div>
            </div>
          )}
          
          {/* Barra de Exportação para IA logo abaixo dos Filtros */}
          {(() => {
            const filtrados = getFiltradosLancamentos();
            return (
              <div className="lancamentos-export-bar">
                <div className="export-bar-left">
                  <span className="export-bar-badge">
                    <BarChart3 size={13} strokeWidth={2.2} /> {filtrados.length} {filtrados.length === 1 ? 'registro' : 'registros'}
                  </span>
                  <span className="export-bar-label">
                    {filterMes !== 'TODOS' ? `Filtro: ${getFilterMesLabel()}` : 'Todos os meses'}
                    {filterTipo !== 'TODOS' ? ` • ${filterTipo === 'entrada' ? 'Entradas' : filterTipo === 'saida' ? 'Saídas' : filterTipo === 'pagamento_fatura' ? 'Pagamentos de Fatura' : filterTipo}` : ''}
                    {filterAtraso ? ' • Em atraso' : ''}
                  </span>
                </div>
                
                <div className="export-bar-actions">
                  <button 
                    type="button" 
                    className="btn-export-quick-copy"
                    onClick={handleQuickCopyAI}
                    title="Copiar prompt com dados formatados para enviar ao ChatGPT, Claude ou Gemini"
                  >
                    <Copy size={14} strokeWidth={2.1} />
                    <span>Copiar p/ IA</span>
                  </button>

                  <button 
                    type="button" 
                    className="btn-export-csv-quick"
                    onClick={handleQuickDownloadCSV}
                    title="Baixar planilha CSV compatível com Excel"
                  >
                    <Download size={14} strokeWidth={2.1} />
                    <span>Baixar CSV</span>
                  </button>

                  <button 
                    type="button" 
                    className="btn-export-csv-quick"
                    onClick={() => setShowRelatorioModal(true)}
                    title="Visualizar relatório mensal na tela ou salvar em PDF"
                  >
                    <FileText size={14} strokeWidth={2.1} />
                    <span>Relatório / PDF</span>
                  </button>

                  <button 
                    type="button" 
                    className="btn-export-csv-quick btn-retro-quick"
                    onClick={() => setShowRetrospectivaModal(true)}
                    title="Abrir Retrospectiva Anual completa (Destaques + PDF)"
                  >
                    <Trophy size={14} strokeWidth={2.1} />
                    <span>Retrospectiva</span>
                  </button>

                  <button 
                    type="button" 
                    className="btn-export-ai-primary"
                    onClick={() => setShowExportModal(true)}
                    title="Abrir opções e visualizador de exportação para IA"
                  >
                    <Sparkles size={14} strokeWidth={2.1} />
                    <span>Exportar p/ IA</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {(() => {
            const filtrados = getFiltradosLancamentos();

            // Agrupar por data
            const agrupadoPorData = {};
            filtrados.forEach(lancamento => {
              const data = new Date(lancamento.data).toLocaleDateString('pt-BR');
              if (!agrupadoPorData[data]) {
                agrupadoPorData[data] = [];
              }
              agrupadoPorData[data].push(lancamento);
            });

            // Ordenar datas em ordem decrescente
            const datasOrdenadas = Object.keys(agrupadoPorData).sort((a, b) => {
              const [diaA, mesA, anoA] = a.split('/');
              const [diaB, mesB, anoB] = b.split('/');
              return new Date(anoB, mesB - 1, diaB) - new Date(anoA, mesA - 1, diaA);
            });

            return datasOrdenadas.length > 0 ? (
              <div className="lancamentos-by-date">
                <div className="lancamentos-list-header">
                  <div className="header-col">Tipo</div>
                  <div className="header-col">Descrição</div>
                  <div className="header-col">Valor</div>
                  <div className="header-col">Status</div>
                  <div className="header-col">Ações</div>
                </div>
                <div className="lancamentos-scroll-area">
                  {datasOrdenadas.map(data => {
                  const lancamentosDoDay = agrupadoPorData[data];
                  const totalEntrada = lancamentosDoDay
                    .filter(l => l.tipo === 'entrada' || l.tipo === 'estorno')
                    .reduce((sum, l) => sum + parseFloat(l.valor), 0);
                  const totalSaida = lancamentosDoDay
                    .filter(l => l.tipo === 'saida')
                    .reduce((sum, l) => sum + parseFloat(l.valor), 0) -
                    lancamentosDoDay
                    .filter(l => l.tipo === 'estorno')
                    .reduce((sum, l) => sum + parseFloat(l.valor), 0);
                  const saldoDia = totalEntrada - totalSaida;

                  return (
                    <div key={data} className="day-group">
                      <div className="day-header">
                        <div className="day-info">
                          <span className="day-date">{data}</span>
                          <span className={`day-balance ${saldoDia >= 0 ? 'positivo' : 'negativo'}`}>
                            Saldo: R$ {formatarMoeda(Math.abs(saldoDia))}
                          </span>
                        </div>
            <div className="day-totals">
                          <span className="entrada">↑ Entrada/Estorno: R$ {formatarMoeda(totalEntrada)}</span>
                          <span className="saida">↓ Saída: R$ {formatarMoeda(totalSaida)}</span>
                        </div>
                      </div>
                      <div className="day-items">
                        {lancamentosDoDay.map(lancamento => (
                          <div key={lancamento.id} className={`lancamento-item ${lancamento.tipo}`}>
                            <div className="item-tipo">
                              <span className={`badge ${lancamento.tipo}`}>
                                {lancamento.tipo === 'entrada' ? '↑ Entrada' : 
                                 lancamento.tipo === 'saida' ? '↓ Saída' : 
                                 lancamento.tipo === 'transferencia' ? '⇄ Transfer' : 
                                 lancamento.tipo === 'pagamento_fatura' ? '💳 Pagar Fatura' : 
                                 lancamento.tipo === 'estorno' ? '↺ Estorno' : '⊝ Neutro'}
                              </span>
                            </div>
                            <div className="item-descricao">
                              <div className="descricao-text">
                                {lancamento.descricao}
                                {(lancamento.tipo === 'transferencia' || lancamento.tipo === 'pagamento_fatura') && (
                                  <span className="transfer-info-small">
                                    ({lancamento.conta_nome} → {contas.find(c => Number(c.id) === Number(lancamento.conta_destino_id))?.nome || 'Conta Destino'})
                                  </span>
                                )}
                              </div>
                              <div className="categoria-badges-inline">
                                {lancamento.categoria_nome && (
                                  <span 
                                    className="categoria-badge-small"
                                    style={{ backgroundColor: lancamento.categoria_cor || '#7c3aed' }}
                                    title={lancamento.categoria_nome}
                                  >
                                    {lancamento.categoria_nome}
                                  </span>
                                )}
                                {lancamento.subcategoria_nome && (
                                  <span 
                                    className="subcategoria-badge-small"
                                    style={{ backgroundColor: lancamento.subcategoria_cor || '#7c3aed' }}
                                    title={lancamento.subcategoria_nome}
                                  >
                                    {lancamento.subcategoria_nome}
                                  </span>
                                )}
                                <span className="conta-badge-inline" title="Conta">
                                  🏦 {lancamento.conta_nome || '-'}
                                </span>
                              </div>
                            </div>
                            <div className={`item-valor ${lancamento.tipo === 'entrada' || lancamento.tipo === 'estorno' ? 'valor-positivo' : lancamento.tipo === 'saida' ? 'valor-negativo' : ''}`}>
                              {mostrarValores ? `R$ ${formatarMoeda(Number(lancamento.valor) || 0)}` : 'R$ ••••'}
                            </div>
                            <div className="item-pago">
                              {lancamento.tipo === 'saida' && lancamento.conta_tipo !== 'Cartão de Crédito' && (
                                <button 
                                  className={`btn-toggle-pago-item ${lancamento.pago ? 'pago' : 'pendente'}`}
                                  onClick={() => handleTogglePago(lancamento)}
                                  title={lancamento.pago ? 'Marcar como não pago' : 'Marcar como pago'}
                                >
                                  <span className={`badge-pago ${lancamento.pago ? 'pago' : 'pendente'}`}>
                                    {lancamento.pago ? (
                                      <>
                                        <span className="status-dot pago"></span>
                                        Pago
                                      </>
                                    ) : (
                                      <>
                                        <span className="status-dot pendente"></span>
                                        Não pago
                                      </>
                                    )}
                                  </span>
                                </button>
                              )}
                              {lancamento.conta_tipo === 'Cartão de Crédito' && (
                                <span className="badge-pago card-cc-badge">
                                  💳 Cartão
                                </span>
                              )}
                            </div>
                            <div className="item-actions">
                              <button className="btn-action-edit" onClick={() => handleEdit(lancamento)} title="Editar">
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M12 20h9"/>
                                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>
                                </svg>
                              </button>
                              <button className="btn-action-delete" onClick={() => handleDelete(lancamento)} title="Excluir">
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M3 6h18"/>
                                  <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                                  <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                                </svg>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                  })}
                </div>
              </div>
            ) : (
              <div className="empty-state-card" style={{ marginTop: '20px' }}>
                <div className="empty-state-icon">🔍</div>
                <h4>Nenhum lançamento</h4>
                <p>Nenhum lançamento encontrado com os filtros selecionados.</p>
                <button className="btn-limpar-filtros" onClick={() => {
                  setFilterMes('TODOS');
                  setFilterTipo('TODOS');
                  setFilterCategoria('TODAS');
                  setFilterSubcategoria('TODAS');
                  setFilterConta('TODAS');
                  setFilterAtraso(false);
                  setSelectedCalendarDay(null);
                }} style={{ marginTop: '10px' }}>
                  Limpar Filtros
                </button>
              </div>
            );
          })()}
          </div> {/* Fim de lancamentos-section */}
          </div> {/* Fim de contas-section */}
          </div> {/* Fim de dashboard-left-column */}
          
          <div className="dashboard-right-sidebar">
            {/* Card de Saúde Financeira */}
            {(() => {
              const scoreData = calcularScoreSaudeFinanceira();
              const radius = 40;
              const circumference = 2 * Math.PI * radius;
              const strokeDashoffset = circumference - (scoreData.score / 100) * circumference;

              const isProUser = user.is_pro || user.is_admin;

              return (
                <div ref={healthCardRef} className={`health-score-card ${highlightHealthCard ? 'health-card-highlight' : ''}`}>
                  <div className="health-score-header">
                    <div className="health-score-title-group">
                      <span className="health-ai-badge-dot"><Sparkles size={14} strokeWidth={2.2} /></span>
                      <h4>Saúde Financeira</h4>
                    </div>
                    {!isProUser ? (
                      <span className="health-status-pill pro-tag">
                        <Crown size={11} strokeWidth={2.3} /> PRO
                      </span>
                    ) : (
                      <span className={`health-status-pill ${scoreData.status}`}>
                        {scoreData.status.toUpperCase()}
                      </span>
                    )}
                  </div>
                  
                  <div className="health-score-content" style={!isProUser ? { filter: 'blur(5px)', pointerEvents: 'none', userSelect: 'none' } : {}}>
                    <div className="score-circle-wrapper">
                      <svg className="score-circle-svg" viewBox="0 0 100 100">
                        <circle className="score-circle-bg" cx="50" cy="50" r={radius} />
                        <circle 
                          className="score-circle-progress" 
                          cx="50" 
                          cy="50" 
                          r={radius} 
                          stroke={scoreData.cor}
                          strokeDasharray={circumference}
                          strokeDashoffset={strokeDashoffset}
                        />
                      </svg>
                      <div className="score-text-overlay">
                        <span className="score-num">{scoreData.score}</span>
                        <span className="score-pts">pontos</span>
                      </div>
                    </div>
                    
                    <p className="health-recommendation">
                      {iaInsights?.resumo || scoreData.recomendacao}
                    </p>

                    {/* Integração rápida com Consultor Financeiro IA */}
                    <div className="health-ai-section">
                      <div className="health-ai-actions-row">
                        <button
                          type="button"
                          className="btn-health-ai-analyze"
                          onClick={handleAnalisarSaudeComIA}
                          disabled={loadingIaInsights}
                        >
                          {loadingIaInsights ? (
                            <Loader2 size={15} className="spin-icon" />
                          ) : iaInsights ? (
                            <RefreshCw size={14} strokeWidth={2.2} />
                          ) : (
                            <Sparkles size={15} strokeWidth={2.2} />
                          )}
                          <span>
                            {loadingIaInsights
                              ? 'Analisando...'
                              : iaInsights
                              ? 'Atualizar dicas'
                              : 'Analisar com IA'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn-health-ai-chat"
                          onClick={() => handleAbrirChatIAComPergunta()}
                          title="Abrir chat completo com o Consultor Financeiro IA"
                        >
                          <MessageSquare size={14} strokeWidth={2.2} />
                          <span>{iaChatMessages.length > 0 ? `Chat (${iaChatMessages.length})` : 'Chat IA'}</span>
                        </button>
                      </div>

                      {iaInsights?.dicas && iaInsights.dicas.length > 0 && (
                        <div className="health-ai-tips-list">
                          {iaInsights.dicas.map((dica, idx) => (
                            <div key={idx} className={`health-ai-tip-item tipo-${dica.tipo || 'oportunidade'}`}>
                              <div className="health-ai-tip-title">
                                {dica.tipo === 'alerta' ? (
                                  <AlertTriangle size={13} strokeWidth={2.2} />
                                ) : dica.tipo === 'positivo' ? (
                                  <CheckCircle2 size={13} strokeWidth={2.2} />
                                ) : (
                                  <Lightbulb size={13} strokeWidth={2.2} />
                                )}
                                <span>{dica.titulo}</span>
                              </div>
                              <p className="health-ai-tip-text">{dica.texto}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        className="health-ai-quick-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (iaQuickInput.trim()) {
                            handleAbrirChatIAComPergunta(iaQuickInput);
                          }
                        }}
                      >
                        <input
                          type="text"
                          className="health-ai-quick-input"
                          value={iaQuickInput}
                          onChange={(e) => setIaQuickInput(e.target.value)}
                          placeholder="Pergunte ou peça um lançamento à IA..."
                        />
                        <button
                          type="submit"
                          className="health-ai-quick-send"
                          disabled={!iaQuickInput.trim()}
                          title="Enviar pergunta para a IA"
                          aria-label="Enviar pergunta para a IA"
                        >
                          <Send size={14} strokeWidth={2.2} />
                        </button>
                      </form>

                      <div className="health-ai-chips">
                        {(iaInsights?.perguntasSugeridas && iaInsights.perguntasSugeridas.length > 0
                          ? iaInsights.perguntasSugeridas.slice(0, 2)
                          : ['Consigo quitar minhas pendências?', 'Onde posso economizar?']
                        ).map((sug, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="health-ai-chip"
                            onClick={() => handleAbrirChatIAComPergunta(sug)}
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {!isProUser && (
                    <div className="health-score-lock-overlay">
                      <div className="lock-icon"><Crown size={28} strokeWidth={2} /></div>
                      <h5>Diagnóstico Bloqueado</h5>
                      <p>Ative o plano PRO para ter acesso ao score e orientações da sua saúde financeira.</p>
                      <button className="btn-upgrade-score" onClick={handleUpgradeClick}>
                        <Sparkles size={15} strokeWidth={2.2} /> Seja PRO Agora
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Calendário Financeiro */}
            {gerarCalendario()}
          </div> {/* Fim de dashboard-right-sidebar */}
        </div> {/* Fim de dashboard-main-grid */}
      </div> {/* Fim de dashboard-content */}

      {showModal && (
        <div className="modal">
          <div className="modal-content modal-lancamento premium-card">
            <button className="btn-close-modal" onClick={handleCloseModal}>✕</button>
            <div className="modal-body">
              <h3>{editingLancamento ? 'Editar Lançamento' : 'Novo Lançamento'}</h3>
            <form onSubmit={handleSubmit}>
              
              <div className="form-group col-span-2">
                <label>Direção do lançamento *</label>
                <div className="btn-group">
                  <button
                    type="button"
                    className={formData.tipo === 'entrada' ? 'active' : ''}
                    onClick={() => {
                      setFormData({...formData, tipo: 'entrada', categoria_id: '', subcategoria_id: '', conta_destino_id: '', pago: false});
                      setQuickAddType(null);
                    }}
                  >
                    Entrada
                  </button>
                  <button
                    type="button"
                    className={formData.tipo === 'saida' ? 'active' : ''}
                    onClick={() => {
                      setFormData({...formData, tipo: 'saida', categoria_id: '', subcategoria_id: '', conta_destino_id: ''});
                      setQuickAddType(null);
                    }}
                  >
                    Saída
                  </button>
                  <button
                    type="button"
                    className={formData.tipo === 'transferencia' ? 'active' : ''}
                    onClick={() => {
                      setFormData({...formData, tipo: 'transferencia', categoria_id: '', subcategoria_id: '', pago: false});
                      setQuickAddType(null);
                    }}
                  >
                    Transfer
                  </button>
                  <button
                    type="button"
                    className={formData.tipo === 'neutro' ? 'active' : ''}
                    onClick={() => {
                      setFormData({...formData, tipo: 'neutro', categoria_id: '', subcategoria_id: '', conta_destino_id: '', pago: false});
                      setQuickAddType(null);
                    }}
                  >
                    Neutro
                  </button>
                  <button
                    type="button"
                    className={formData.tipo === 'pagamento_fatura' ? 'active' : ''}
                    onClick={() => {
                      setFormData({
                        ...formData, 
                        tipo: 'pagamento_fatura', 
                        descricao: 'Pagamento de Fatura',
                        categoria_id: '', 
                        subcategoria_id: '', 
                        conta_destino_id: '', 
                        pago: true
                      });
                      setQuickAddType(null);
                    }}
                    style={{ backgroundColor: formData.tipo === 'pagamento_fatura' ? '#10b981' : '' }}
                  >
                    💳 Pagar Fatura
                  </button>
                  <button
                    type="button"
                    className={formData.tipo === 'estorno' ? 'active' : ''}
                    onClick={() => {
                      const firstCard = contas.find(c => c.tipo === 'Cartão de Crédito');
                      setFormData({
                        ...formData,
                        tipo: 'estorno',
                        categoria_id: '',
                        subcategoria_id: '',
                        conta_id: firstCard ? firstCard.id.toString() : '',
                        conta_destino_id: '',
                        pago: false
                      });
                      setQuickAddType(null);
                    }}
                    style={{ backgroundColor: formData.tipo === 'estorno' ? '#7c3aed' : '' }}
                  >
                    ↺ Estorno
                  </button>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>{formData.parcelado ? 'Valor Total (R$) *' : 'Valor (R$) *'}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.valor}
                    onChange={(e) => setFormData({...formData, valor: e.target.value})}
                    placeholder="0,00"
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Data *</label>
                  <input
                    type="date"
                    value={formData.data}
                    onChange={(e) => setFormData({...formData, data: e.target.value})}
                    required
                  />
                  {formData.tipo === 'saida' && selectedContaInfo?.tipo === 'Cartão de Crédito' && selectedContaInfo?.dia_vencimento && (
                    <small className="help-text" style={{ color: '#7c3aed', fontWeight: 600, marginTop: '4px', display: 'block' }}>
                      💡 A data será ajustada para o dia {selectedContaInfo.dia_vencimento} (vencimento do cartão).
                    </small>
                  )}
                </div>
              </div>

              {formData.tipo === 'saida' && (
                <div className="form-group">
                  <label>Status de Pagamento</label>
                  <div className="btn-group">
                    <button
                      type="button"
                      className={formData.pago ? 'active' : ''}
                      onClick={() => setFormData({...formData, pago: true})}
                    >
                      Pago
                    </button>
                    <button
                      type="button"
                      className={!formData.pago ? 'active' : ''}
                      onClick={() => setFormData({...formData, pago: false})}
                    >
                      Não pago
                    </button>
                  </div>
                </div>
              )}

              {(formData.tipo === 'saida' || formData.tipo === 'entrada' || formData.tipo === 'neutro') && (
                <div className="form-group">
                  <label>Repetição</label>
                  <div className="btn-group">
                    <button
                      type="button"
                      className={(!formData.parcelado && !formData.recorrente) ? 'active' : ''}
                      onClick={() => setFormData({...formData, parcelado: false, recorrente: false, num_parcelas: 1})}
                    >
                      Único
                    </button>
                    {formData.tipo === 'saida' && (
                      <button
                        type="button"
                        className={formData.parcelado ? 'active' : ''}
                        onClick={() => setFormData({...formData, parcelado: true, recorrente: false, num_parcelas: parseInt(formData.num_parcelas) > 1 ? formData.num_parcelas : 2})}
                      >
                        Parcelado
                      </button>
                    )}
                    <button
                      type="button"
                      className={formData.recorrente ? 'active' : ''}
                      onClick={() => setFormData({...formData, recorrente: true, parcelado: false, num_parcelas: 1})}
                    >
                      Fixo/Recorrente
                    </button>
                  </div>
                </div>
              )}

              {formData.tipo === 'saida' && formData.parcelado && (
                <div className="form-group col-span-2">
                  <label>Número de Parcelas *</label>
                  <input
                    type="number"
                    min="2"
                    max="99"
                    step="1"
                    value={formData.num_parcelas}
                    onChange={(e) => {
                      let val = e.target.value;
                      // Remover zeros à esquerda e caracteres não numéricos
                      val = val.replace(/^0+/, '');
                      if (val === '' || (!val.includes('.') && !val.includes(','))) {
                        setFormData({...formData, num_parcelas: val});
                      }
                    }}
                    required
                  />
                  {parseInt(formData.num_parcelas) > 1 && (
                    <small className="help-text" style={{ display: 'block', marginTop: '5px', color: '#666' }}>
                      O valor total (R$ {formData.valor || '0,00'}) será dividido em {formData.num_parcelas} parcelas de R$ {(Math.floor((parseFloat(formData.valor || 0) / (parseInt(formData.num_parcelas) || 1)) * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.
                    </small>
                  )}
                  {(!formData.num_parcelas || parseInt(formData.num_parcelas) < 2) && (
                    <small className="help-text" style={{ display: 'block', marginTop: '5px', color: '#dc2626' }}>
                      ⚠️ Mínimo de 2 parcelas.
                    </small>
                  )}
                </div>
              )}

              <div className={`form-group ${formData.tipo === 'transferencia' || formData.tipo === 'pagamento_fatura' ? 'col-span-2' : ''}`}>
                <label>Descrição *</label>
                <input
                  type="text"
                  value={formData.descricao}
                  onChange={(e) => setFormData({...formData, descricao: e.target.value})}
                  placeholder="Ex: Aluguel, Salário..."
                  required
                />
              </div>

              <div className={`form-group ${formData.tipo !== 'transferencia' && formData.tipo !== 'pagamento_fatura' ? 'col-span-2' : ''}`}>
                <label>
                  {formData.tipo === 'transferencia' ? 'Conta de Origem *' : 
                   formData.tipo === 'pagamento_fatura' ? 'Retirar de qual conta? *' : 'Conta *'}
                </label>
                <select
                  value={formData.conta_id}
                  onChange={(e) => setFormData({...formData, conta_id: e.target.value})}
                  required
                >
                  <option value="">Selecione uma conta</option>
                  {contas
                    .filter(c => {
                      if (formData.tipo === 'estorno') return c.tipo === 'Cartão de Crédito';
                      if (formData.tipo === 'pagamento_fatura') return c.tipo !== 'Cartão de Crédito';
                      return true;
                    })
                    .map(conta => (
                      <option key={conta.id} value={conta.id}>{conta.nome} (R$ {formatarMoeda(Number(conta.saldo_inicial))})</option>
                    ))}
                </select>
              </div>

              {(formData.tipo === 'transferencia' || formData.tipo === 'pagamento_fatura') && (
                <div className="form-group">
                  <label>
                    {formData.tipo === 'transferencia' ? 'Conta de Destino *' : 'Qual Cartão de Crédito? *'}
                  </label>
                  <select
                    value={formData.conta_destino_id}
                    onChange={(e) => setFormData({...formData, conta_destino_id: e.target.value})}
                    required
                  >
                    <option value="">{formData.tipo === 'transferencia' ? 'Selecione a conta de destino' : 'Selecione o cartão'}</option>
                    {contas
                      .filter(c => {
                        if (formData.tipo === 'pagamento_fatura') return c.tipo === 'Cartão de Crédito';
                        return c.id.toString() !== formData.conta_id.toString();
                      })
                      .map(conta => (
                        <option key={conta.id} value={conta.id}>{conta.nome} (R$ {formatarMoeda(Number(conta.saldo_inicial))})</option>
                      ))}
                  </select>
                </div>
              )}

              {formData.tipo !== 'transferencia' && formData.tipo !== 'pagamento_fatura' && (
                <>
                  <div className="form-group col-span-2">
                    <label>Classificação</label>
                    <div className="categoria-buttons">
                      {categorias
                        .filter(cat => formData.tipo === 'estorno' ? cat.tipo === 'saida' : cat.tipo === formData.tipo)
                        .map(categoria => (
                          <button
                            key={categoria.id}
                            type="button"
                            className={String(formData.categoria_id) === String(categoria.id) ? 'active' : ''}
                            onClick={() => {
                              setFormData({...formData, categoria_id: categoria.id.toString(), subcategoria_id: ''});
                              loadSubcategoriasPorCategoria(categoria.id);
                            }}
                          >
                            {categoria.nome}
                          </button>
                        ))}
                    </div>
                  </div>

                  {formData.categoria_id && subcategorias.length > 0 && (
                    <div className="form-group col-span-2">
                      <label>Subcategoria</label>
                      <select
                        value={formData.subcategoria_id}
                        onChange={(e) => setFormData({...formData, subcategoria_id: e.target.value})}
                      >
                        <option value="">Nenhuma</option>
                        {subcategorias.map(sub => (
                          <option key={sub.id} value={sub.id}>{sub.nome}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              <div className="modal-actions">
                <button type="button" className="btn-cancel" onClick={handleCloseModal}>Cancelar</button>
                <button type="submit" className="btn-primary">
                  {editingLancamento ? 'Salvar Alterações' : 'Confirmar Lançamento'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}
      {showModalProjetivas && (
        <div className="modal">
          <div className="modal-content modal-projetivas premium-card" style={{ maxWidth: '750px', width: '95%' }}>
            <button className="btn-close-modal" onClick={() => setShowModalProjetivas(false)}>✕</button>
            <div className="modal-body">
              <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <div className="header-info">
                  <h3 style={{ margin: 0 }}>Gerenciar Entradas Projetivas</h3>
                  <p style={{ margin: 0, color: '#666', fontSize: '0.9rem' }}>Apenas o dia será considerado.</p>
                </div>
              <div className="total-badge-projetivas" style={{ background: '#f5f3ff', padding: '10px 20px', borderRadius: '12px', textAlign: 'right' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase' }}>Total Projetado:</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#5b21b6' }}>R$ {totalProjetivas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>
              </div>
            </div>
            
            {entradasProjetivas.length > 0 && (
              <div className="projetivas-list-container">
                <div className="projetivas-scroll-area">
                  {entradasProjetivas.map(proj => (
                    <div key={proj.id} className="projetiva-item-card">
                      <div className="proj-row-top">
                        <span className="proj-dia-badge">Dia {parseInt(proj.data.split('-')[2].substring(0, 2))}</span>
                        <span className="proj-desc-main">{proj.descricao}</span>
                      </div>
                      <div className="proj-row-bottom">
                        <span className="proj-valor-main">R$ {parseFloat(proj.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                        <button 
                          type="button" 
                          className="btn-delete-proj-v2"
                          onClick={() => handleDeleteProjetivaDb(proj.id)}
                          title="Remover projeção"
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="projetivas-novas" style={{ background: '#f9fafb', padding: '15px', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h4 style={{ margin: 0 }}>Adicionar Novas Projeções</h4>
                <button type="button" className="btn-add-line" onClick={handleAddProjetivaRow}>
                  <span>+</span> Adicionar Linha
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {projetivasList.map((item, index) => (
                  <div key={index} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input type="date" value={item.data} onChange={(e) => handleProjetivaChange(index, 'data', e.target.value)} style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid #ccc' }} />
                    <input type="text" placeholder="Descrição" value={item.descricao} onChange={(e) => handleProjetivaChange(index, 'descricao', e.target.value)} style={{ flex: 2, padding: '8px', borderRadius: '6px', border: '1px solid #ccc' }} />
                    <input type="number" step="0.01" placeholder="Valor" value={item.valor} onChange={(e) => handleProjetivaChange(index, 'valor', e.target.value)} style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid #ccc' }} />
                    {projetivasList.length > 1 && (
                      <button type="button" onClick={() => handleRemoveProjetivaRow(index)} style={{ background: '#fee2e2', color: '#ef4444', border: 'none', borderRadius: '6px', width: '32px', height: '32px', cursor: 'pointer' }}>✕</button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="modal-actions" style={{ marginTop: '20px' }}>
              <button type="button" className="btn-cancel" onClick={() => setShowModalProjetivas(false)}>Fechar</button>
              <button type="button" className="btn-save" onClick={handleSaveProjetivas} style={{ backgroundColor: '#8b5cf6' }}>
                Salvar Projeções
              </button>
            </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal de Confirmação de Pagamento */}
      {showPagoModal && pagoItem && (
        <div className="modal">
          <div className="modal-content payment-modal premium-card">
            <button className="btn-close-modal" onClick={() => setShowPagoModal(false)}>✕</button>
            <div className="modal-body">
              <div className="modal-icon info">💳</div>
              <h3>Confirmar Status?</h3>
            <p className="payment-warning">
              Deseja alterar o status para <strong>{!pagoItem.pago ? 'PAGO' : 'PENDENTE'}</strong>?
            </p>
            
            <div className="payment-details-box">
              <div className="detail-row">
                <span className="detail-label">Lançamento:</span>
                <span className="detail-value">{pagoItem.descricao}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Valor:</span>
                <span className="detail-value highlight">R$ {formatarMoeda(Number(pagoItem.valor))}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Conta:</span>
                <span className="detail-value">{pagoItem.conta_nome}</span>
              </div>
            </div>

            <div className="modal-actions">
              <button className="btn-cancel" onClick={() => setShowPagoModal(false)}>Cancelar</button>
              <button 
                className={`btn-confirm-payment ${!pagoItem.pago ? 'pay' : 'unpay'}`} 
                onClick={confirmTogglePago}
              >
                {!pagoItem.pago ? 'Sim, Marcar como Pago' : 'Sim, Marcar como Pendente'}
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Barra de Resumo de Contas Selecionadas */}
      {selectedContas.length > 0 && (() => {
        const { totalNormal, totalCC, hasNormal, hasCC } = calcularSomaSelecionadas();
        let displaySum = '';
        if (hasNormal && !hasCC) {
          displaySum = `Soma: R$ ${formatarMoeda(totalNormal)}`;
        } else if (!hasNormal && hasCC) {
          displaySum = `Soma Faturas: R$ ${formatarMoeda(totalCC)}`;
        } else {
          const netTotal = totalNormal - totalCC;
          displaySum = `Saldo Líquido: R$ ${formatarMoeda(netTotal)}`;
        }

        return (
          <div className="selected-accounts-summary-bar">
            <div className="summary-bar-content">
              <span className="selected-count-label">
                <strong>{selectedContas.length}</strong> {selectedContas.length === 1 ? 'conta selecionada' : 'contas selecionadas'}
              </span>
              <div className="summary-divider"></div>
              <span className="selected-sum-value">
                {mostrarValores ? (
                  <strong>{displaySum}</strong>
                ) : (
                  <strong>Soma: R$ ••••••</strong>
                )}
              </span>
              <button className="btn-clear-selection" onClick={() => setSelectedContas([])}>
                Desmarcar Tudo
              </button>
            </div>
          </div>
        );
      })()}

      {/* Botões Flutuantes */}
      <div className="fab-container">
        <button
          className="fab-item fab-ai"
          onClick={handleScrollToHealthAI}
          title="Consultor Financeiro IA (Saúde Financeira)"
          aria-label="Ir para o Consultor Financeiro IA"
        >
          <Sparkles size={20} strokeWidth={2.1} />
        </button>
        <button 
          className="fab-item fab-refresh" 
          onClick={handleRefreshData}
          title="Atualizar Dados"
          aria-label="Atualizar Dados"
        >
          <RefreshCw size={19} strokeWidth={2.1} />
        </button>
        <button 
          className="fab-item fab-add" 
          onClick={() => { setQuickAddType(null); setEditingLancamento(null); setFormData({...formData, tipo: 'saida', categoria_id: '', subcategoria_id: '', conta_destino_id: ''}); setShowModal(true); }}
          title="Novo Lançamento"
          aria-label="Novo Lançamento"
        >
          <Plus size={22} strokeWidth={2.4} />
        </button>
        {(!user.is_pro && !user.is_admin) && (
          <button 
            className="fab-item fab-pro-badge" 
            onClick={() => handleUpgradeClick()}
            title="Seja PRO"
            aria-label="Assinar PRO"
          >
            <Crown size={19} strokeWidth={2.1} />
          </button>
        )}
        
        <button 
          className={`fab-item fab-filter ${showFilters ? 'active' : ''}`} 
          onClick={toggleFilters}
          title="Filtros"
          aria-label="Alternar Filtros"
        >
          <SlidersHorizontal size={19} strokeWidth={2.1} />
        </button>
        
        {showScrollTop && (
          <button 
            className="fab-item fab-scroll-top" 
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            title="Voltar ao topo"
            aria-label="Voltar ao topo"
          >
            <ArrowUp size={19} strokeWidth={2.2} />
          </button>
        )}
      </div>

      {/* Modal de Exclusão Global */}
      {showDeleteModal && (
        <div className="modal">
          <div className="modal-content delete-modal">
            <div className="modal-icon warning">⚠️</div>
            <h3>Excluir Item?</h3>
            <p>Deseja realmente excluir este item permanentemente?</p>
            <div className="modal-actions">
              <button className="btn-cancel" onClick={() => setShowDeleteModal(false)}>Cancelar</button>
              <button className="btn-delete-confirm" onClick={confirmDelete}>Sim, Excluir</button>
            </div>
          </div>
        </div>
      )}

      {/* Notificação Toast */}
      {toast.show && (
        <div className={`toast ${toast.type}`}>
          <div className="toast-content">
            <span className="toast-icon">{toast.type === 'success' ? '✅' : '❌'}</span>
            <span className="toast-message">{toast.message}</span>
          </div>
          <div className="toast-progress"></div>
        </div>
      )}
      {/* Modal de Limite PRO / Checkout */}
      {showProLimitModal && (
        <div className="modal">
          <div className="modal-content premium-card pro-limit-modal checkout-modal">
            <button className="btn-close-modal" onClick={() => setShowProLimitModal(false)}>✕</button>
            
            {!pixData ? (
              <>
                <div className="modal-icon diamond">💎</div>
                <h3>Upgrade para o Plano PRO</h3>
                <div className="pro-limit-content">
                  <p>{proLimitMessage || 'Acesse recursos ilimitados e impulsione sua gestão financeira.'}</p>
                  <div className="pro-benefit-box">
                    <p><strong>Benefícios Exclusivos:</strong></p>
                    <ul>
                      <li>✨ Lançamentos e Contas ilimitados</li>
                      <li>📊 Gráficos de Evolução Diária e Fluxo</li>
                      <li>🏦 Gestão de múltiplas contas bancárias</li>
                      <li>🏷️ Categorias globais personalizadas</li>
                    </ul>
                  </div>
                  
                  <div className="price-tag">
                    <span className="currency">R$</span>
                    <span className="amount">{parseFloat(subscriptionPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    <span className="period">/mês</span>
                  </div>

                  <button 
                    className="btn-save btn-upgrade-confirm" 
                    onClick={handleStartSubscription}
                    disabled={isGeneratingPix}
                  >
                    {isGeneratingPix ? 'Gerando PIX...' : 'Assinar Agora via PIX'}
                  </button>
                </div>
              </>
            ) : paymentStatus === 'PAID' ? (
              <div className="success-checkout">
                <div className="success-icon">🎉</div>
                <h3>Pagamento Confirmado!</h3>
                <p>Seu acesso PRO foi liberado por 30 dias. Aproveite todos os recursos!</p>
                <div className="loading-spinner-small"></div>
                <p className="small-text">Recarregando o sistema...</p>
              </div>
            ) : (
              <div className="pix-checkout-area">
                <h3>Finalize seu Pagamento</h3>
                <p>Escaneie o QR Code abaixo ou utilize o Copia e Cola.</p>
                
                <div className="qrcode-container">
                  <img src={pixData.imagemQrcode} alt="QR Code PIX" />
                </div>
                
                <div className="copia-e-cola-box">
                  <label>Código Copia e Cola:</label>
                  <div className="copy-input">
                    <input type="text" readOnly value={pixData.copiaECola} id="pix-copy-input" />
                    <button onClick={() => {
                      const copyText = document.getElementById("pix-copy-input");
                      copyText.select();
                      document.execCommand("copy");
                      triggerToast('Código copiado!');
                    }}>Copiar</button>
                  </div>
                </div>

                <div className="polling-status">
                  <div className="spinner"></div>
                  <span>Aguardando confirmação do pagamento...</span>
                </div>

                <div className="payment-info-footer">
                  <p>Valor: <strong>R$ {parseFloat(subscriptionPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong></p>
                  <p>Validade: 30 dias de acesso PRO</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Wizard de Boas-vindas */}
      {showWizard && <WelcomeWizard onFinish={handleFinishWizard} />}

      {/* Modal de Importação de Fatura */}
      <InvoiceImportModal 
        isOpen={showImportModal} 
        onClose={() => setShowImportModal(false)} 
        onSuccess={(msg) => { triggerToast(msg); loadDashboard(); loadLancamentos(); loadContas(); }} 
      />

      {/* Modal de Exportação para Avaliação de IA */}
      <ExportLancamentosModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        lancamentos={getFiltradosLancamentos({ ignorarMes: true })}
        todosLancamentos={lancamentos}
        filterMes={filterMes}
        filterTipo={filterTipo}
        filterCategoria={filterCategoria}
        filterConta={filterConta}
        filterAtraso={filterAtraso}
        contas={contas}
        investimentos={investimentos}
        onToast={triggerToast}
      />

      {/* Modal de Carteira de Investimentos / B3 */}
      <InvestimentosModal
        isOpen={!!contaInvestimentoModal}
        onClose={() => setContaInvestimentoModal(null)}
        conta={contaInvestimentoModal}
        onUpdated={() => { loadContas(); loadInvestimentos(); }}
        onToast={triggerToast}
      />

      {/* Modal de Relatório Mensal (Visualização na tela + PDF A4) */}
      <RelatorioMensalModal
        isOpen={showRelatorioModal}
        onClose={() => setShowRelatorioModal(false)}
        lancamentos={lancamentos}
        contas={contas}
        categorias={categorias}
        investimentos={investimentos}
        mesInicial={filterMes}
      />

      {/* Modal de Retrospectiva Financeira Anual */}
      <RetrospectivaAnualModal
        isOpen={showRetrospectivaModal}
        onClose={() => setShowRetrospectivaModal(false)}
        lancamentos={lancamentos}
        contas={contas}
        investimentos={investimentos}
        onToast={triggerToast}
      />

      {/* Modal de Chat com Consultor Financeiro IA */}
      <AssistenteIAModal
        isOpen={showIaChatModal}
        onClose={() => setShowIaChatModal(false)}
        mesAtual={filterMes}
        mesLabel={getFilterMesLabel()}
        messages={iaChatMessages}
        setMessages={setIaChatMessages}
        pendingPrompt={iaPendingPrompt}
        onPendingPromptHandled={() => setIaPendingPrompt('')}
        sugestoes={iaInsights?.perguntasSugeridas || []}
        contas={contas}
        categorias={categorias}
        onDataChanged={() => {
          loadDashboard();
          loadLancamentos();
          loadContas();
          loadInvestimentos();
        }}
        onToast={triggerToast}
      />
    </div>
  );
}

export default Dashboard;
