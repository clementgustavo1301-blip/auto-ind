'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  RefreshCw,
  Settings as SettingsIcon,
  Bot,
  Send,
  CheckCircle2,
  Flame,
  UserCheck,
  Clock,
  Sparkles,
  Terminal,
  Sliders,
  MessageSquare,
  Building2,
  MapPin,
  ExternalLink,
  X,
  ChevronDown,
  Zap,
  Check,
  Plus,
  Trash2,
  Calendar,
  Layers,
  Smartphone,
  Volume2,
  VolumeX,
  Search,
  Brain,
  Target,
} from 'lucide-react';
import {
  AutomationSettings,
  AutomationLead,
  AutomationLog,
  AutomationMetrics,
  AutomationMessage,
  AutomationLeadStatus,
  AILearningSummary,
  Lead,
  IndustrialLead,
} from '@/types';
import { formatPhoneDisplay, isSamePhone } from '@/lib/phone';
import { soundEngine } from '@/lib/sound-effects';
import { AUTOMATION_PROFILES } from '@/lib/automationProfiles';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { CopyButton } from '@/components/ui/CopyButton';

export type DateFilterType = 'today' | 'yesterday' | '7days' | 'all' | 'custom';
type SettingsTabId = 'cadence' | 'targets' | 'message' | 'ai';

function getLocalDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLeadEffectiveDate(lead: AutomationLead): string | null {
  const timestamps: number[] = [];
  if (lead.last_reply_at) {
    const t = new Date(lead.last_reply_at).getTime();
    if (!isNaN(t)) timestamps.push(t);
  }
  if (lead.dispatched_at) {
    const t = new Date(lead.dispatched_at).getTime();
    if (!isNaN(t)) timestamps.push(t);
  }
  if (timestamps.length > 0) {
    return new Date(Math.max(...timestamps)).toISOString();
  }
  return lead.created_at || null;
}

function getStatusLabelPt(status: AutomationLeadStatus): string {
  switch (status) {
    case 'pending':
      return 'Na Fila';
    case 'sent':
      return 'Enviado';
    case 'chatting':
      return 'Em Conversa';
    case 'qualified':
      return 'Qualificado';
    case 'disqualified':
      return 'Sem Interesse';
    case 'no_reply':
      return 'Sem Resposta';
    default:
      return status;
  }
}

function notifyTelemetryRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('leadcore:refresh-telemetry'));
  }
}

export interface CopywritingPreset {
  id: string;
  category: string;
  title: string;
  badge: string;
  description: string;
  template: string;
}

export const COPYWRITING_PRESETS: CopywritingPreset[] = [
  {
    id: 'curiosity_ia',
    category: 'Sites & Google/IA',
    title: 'Curiosidade Extrema (Google & IAs)',
    badge: '94% RESP.',
    description:
      'Ativa curiosidade e aversão à perda apontando um detalhe pontual na presença digital.',
    template:
      'Olá, tudo bem? Notei o trabalho da {empresa} no setor de {segmento} em {cidade}. Estava analisando a presença de vocês no Google e em buscas por IA (como ChatGPT) e reparei num detalhe bem pontual que pode estar custando clientes. É você quem cuida dessa parte digital por aí?',
  },
  {
    id: 'short_question',
    category: 'Quebra de Padrão',
    title: 'Pergunta Curta & Direta',
    badge: '96% RESP.',
    description:
      'Micro-validação natural que soa como cliente real, gerando resposta rápida do decisor.',
    template:
      'Oi, tudo bem? Vi o contato da {empresa} aqui em {cidade}. Vocês ainda estão atendendo novos clientes no segmento de {segmento} este mês?',
  },
  {
    id: 'competitor_alert',
    category: 'Competitividade',
    title: 'Alerta Construtivo (Concorrência)',
    badge: '91% RESP.',
    description: 'Pede permissão para enviar um diagnóstico rápido de 1 minuto.',
    template:
      'Olá! Dei uma olhada no posicionamento da {empresa} em {cidade}. Vi que alguns concorrentes de {segmento} começaram a se posicionar no topo das IAs e buscas locais recentemente. Posso te enviar um print rápido de 1 minuto do que identifiquei sobre vocês?',
  },
  {
    id: 'referral_partnership',
    category: 'Parceria',
    title: 'Indicação de Clientes & Parceria',
    badge: '89% RESP.',
    description: 'Ativa reciprocidade perguntando sobre capacidade para novas indicações.',
    template:
      'Olá, equipe da {empresa}! Tudo bem? Frequentemente recebo demandas de clientes buscando serviços de {segmento} em {cidade}. Queria confirmar se vocês têm estrutura para receber novas indicações ou se o contato principal é outro?',
  },
  {
    id: 'mobile_conversion',
    category: 'Conversão Mobile',
    title: 'Modernização Mobile & WhatsApp',
    badge: '87% RESP.',
    description: 'Aponta oportunidade prática de conversão no celular direto para o WhatsApp.',
    template:
      'Olá! Estava navegando em busca de referências em {segmento} aqui em {cidade} e encontrei a {empresa}. Reparei que a experiência no celular poderia converter muito mais contatos direto no WhatsApp de vocês. Tem 2 minutinhos para eu te mostrar como?',
  },
  {
    id: 'industrial_quote',
    category: 'B2B Industrial (Sérgio)',
    title: 'Cotação Fabril & Insumos',
    badge: '82% RESP.',
    description: 'Ideal para compradores industriais com foco em custo direto por tonelada.',
    template:
      'Olá, tudo bem? Notei que a {empresa} atua no setor de {segmento} em {cidade}. Vocês utilizam sal industrial ou insumos químicos no processo produtivo? Tenho uma cotação direta de fábrica para comparar custos.',
  },
];

interface AutomationPanelProps {
  initialLeads?: (Lead | IndustrialLead)[];
  focusQualifiedPhone?: string | null;
}

export function AutomationPanel({
  initialLeads = [],
  focusQualifiedPhone,
}: AutomationPanelProps) {
  const { toast, confirm } = useFeedback();

  const [settings, setSettings] = useState<AutomationSettings | null>(null);
  const [metrics, setMetrics] = useState<AutomationMetrics | null>(null);
  const [leads, setLeads] = useState<AutomationLead[]>([]);
  const [logs, setLogs] = useState<AutomationLog[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isCycling, setIsCycling] = useState(false);

  // Importação e cadastro manual
  const [isImporting, setIsImporting] = useState(false);
  const [isManualLeadModalOpen, setIsManualLeadModalOpen] = useState(false);
  const [manualLeadForm, setManualLeadForm] = useState({
    company_name: '',
    phone: '',
    city: '',
    segment: '',
  });
  const [isSubmittingManualLead, setIsSubmittingManualLead] = useState(false);

  // Modais, abas de configurações e gavetas
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('cadence');
  const [isSoundMuted, setIsSoundMuted] = useState(() => soundEngine.getMuted());
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);

  // Próximo disparo e digitação em tempo real
  const [nextSchedule, setNextSchedule] = useState<{
    status: string;
    scheduled_at: string;
    formatted_time: string;
    countdown_seconds: number;
    reason: string;
    is_window_active: boolean;
    next_lead: AutomationLead | null;
  } | null>(null);
  const [liveCountdown, setLiveCountdown] = useState<number | null>(null);
  const [currentlyTyping, setCurrentlyTyping] = useState<{
    phone: string;
    company_name: string;
    started_at: string;
    estimated_duration_sec: number;
    message_preview?: string;
  } | null>(null);

  // Registrar resposta de lead
  const [isRecordReplyModalOpen, setIsRecordReplyModalOpen] = useState(false);
  const [recordReplyForm, setRecordReplyForm] = useState({ phone: '', message: '' });
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);

  // Chat do lead
  const [selectedLeadForChat, setSelectedLeadForChat] = useState<AutomationLead | null>(null);
  const [chatMessages, setChatMessages] = useState<AutomationMessage[]>([]);
  const [manualMessageText, setManualMessageText] = useState('');
  const [isSendingManual, setIsSendingManual] = useState(false);

  const [settingsDrafts, setSettingsDrafts] = useState<Record<string, string>>({});
  const selectedLeadForChatRef = useRef<AutomationLead | null>(null);

  useEffect(() => {
    selectedLeadForChatRef.current = selectedLeadForChat;
  }, [selectedLeadForChat]);

  // Filtros do pipeline (Busca + Data + Estágio)
  const [pipelineSearch, setPipelineSearch] = useState('');
  const [activeKanbanTab, setActiveKanbanTab] = useState<AutomationLeadStatus | 'all'>('all');
  const [activeDateFilter, setActiveDateFilter] = useState<DateFilterType>('today');
  const [customFilterDate, setCustomFilterDate] = useState<string>('');

  // Rascunho de configurações
  const [editSettings, setEditSettings] = useState<AutomationSettings | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isSwitchingProfile, setIsSwitchingProfile] = useState(false);
  const [newSegmentInput, setNewSegmentInput] = useState('');
  const [newCityInput, setNewCityInput] = useState('');

  // Cérebro Evolutivo da IA
  const [aiLearning, setAiLearning] = useState<AILearningSummary | null>(null);
  const [isBrainExpanded, setIsBrainExpanded] = useState(false);
  const [customRuleSegment, setCustomRuleSegment] = useState('');
  const [customRuleLesson, setCustomRuleLesson] = useState('');
  const [customRuleReply, setCustomRuleReply] = useState('');
  const [isSavingCustomRule, setIsSavingCustomRule] = useState(false);

  const [dispatchingLeadId, setDispatchingLeadId] = useState<string | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Fechar modais com tecla Escape
  useEffect(() => {
    const anyModalOpen =
      Boolean(selectedLeadForChat) ||
      isSettingsOpen ||
      isManualLeadModalOpen ||
      isRecordReplyModalOpen;
    if (!anyModalOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isRecordReplyModalOpen) setIsRecordReplyModalOpen(false);
      else if (isManualLeadModalOpen) setIsManualLeadModalOpen(false);
      else if (isSettingsOpen) setIsSettingsOpen(false);
      else if (selectedLeadForChat) setSelectedLeadForChat(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedLeadForChat, isSettingsOpen, isManualLeadModalOpen, isRecordReplyModalOpen]);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/automation/status', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setSettings(data.settings);
        setMetrics(data.metrics);
        setLeads(data.leads || []);
        setLogs(data.logs || []);

        if (selectedLeadForChatRef.current) {
          const currentPhone = selectedLeadForChatRef.current.phone;
          const currentId = selectedLeadForChatRef.current.id;
          const updated = (data.leads || []).find(
            (l: AutomationLead) => l.id === currentId || isSamePhone(l.phone, currentPhone)
          );
          if (updated) setSelectedLeadForChat(updated);
        }

        if (data.next_schedule) {
          setNextSchedule(data.next_schedule);
          if (data.next_schedule.countdown_seconds !== undefined) {
            setLiveCountdown(data.next_schedule.countdown_seconds);
          }
        }
        setCurrentlyTyping(data.currently_typing || null);
        if (data.ai_learning) setAiLearning(data.ai_learning);

        if (
          Array.isArray(data.qualified_alerts) &&
          data.qualified_alerts.length > 0 &&
          typeof window !== 'undefined'
        ) {
          window.dispatchEvent(
            new CustomEvent('leadcore:qualified-alerts', { detail: data.qualified_alerts })
          );
        }
        if (!isSettingsOpen && data.settings) {
          setEditSettings(data.settings);
          setSettingsDrafts({});
        }
      }
    } catch {
      // silencioso no polling
    } finally {
      setIsLoading(false);
    }
  }, [isSettingsOpen]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 4500);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  // Foco automático no lead qualificado vindo da notificação
  const lastFocusedPhoneRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focusQualifiedPhone || leads.length === 0) return;
    if (lastFocusedPhoneRef.current === focusQualifiedPhone) return;
    lastFocusedPhoneRef.current = focusQualifiedPhone;
    setActiveDateFilter('all');
    setActiveKanbanTab('qualified');
    const matched = leads.find((l) => isSamePhone(l.phone, focusQualifiedPhone));
    if (matched) setSelectedLeadForChat(matched);
  }, [focusQualifiedPhone, leads]);

  const fetchLeadMessages = useCallback(async (phone: string) => {
    try {
      const res = await fetch(`/api/automation/messages?phone=${encodeURIComponent(phone)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setChatMessages(data.messages || []);
        setTimeout(() => {
          chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      }
    } catch {
      // silencioso
    }
  }, []);

  useEffect(() => {
    if (!selectedLeadForChat) return;
    fetchLeadMessages(selectedLeadForChat.phone);
    const interval = setInterval(() => fetchLeadMessages(selectedLeadForChat.phone), 4000);
    return () => clearInterval(interval);
  }, [selectedLeadForChat, fetchLeadMessages]);

  // Contagem regressiva local
  useEffect(() => {
    if (liveCountdown === null || liveCountdown <= 0) return;
    const timer = setInterval(() => {
      setLiveCountdown((prev) => {
        if (prev === null || prev <= 1) {
          fetchStatus();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [liveCountdown, fetchStatus]);

  const formattedCountdown = useMemo(() => {
    if (liveCountdown === null || liveCountdown <= 0) return '00m 00s';
    const m = Math.floor(liveCountdown / 60);
    const s = liveCountdown % 60;
    return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }, [liveCountdown]);

  const toggleMasterSwitch = async () => {
    if (!settings) return;
    soundEngine.playMechanicalClick('primary');
    const nextState = !settings.is_active;
    try {
      const res = await fetch('/api/automation/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextState }),
      });
      if (res.ok) {
        const updated = await res.json();
        setSettings(updated);
        setEditSettings(updated);
        toast({
          title: nextState ? 'Piloto Automático ativado' : 'Piloto Automático pausado',
          variant: nextState ? 'success' : 'info',
        });
        fetchStatus();
        notifyTelemetryRefresh();
      }
    } catch {
      toast({ title: 'Falha ao alternar status do robô', variant: 'error' });
    }
  };

  const handleRunCycleNow = async (skipSearchParam?: boolean | React.MouseEvent) => {
    const skipSearch = typeof skipSearchParam === 'boolean' ? skipSearchParam : true;
    soundEngine.playMechanicalClick('primary');
    setIsCycling(true);
    try {
      const res = await fetch('/api/automation/run-cycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true, skipSearch }),
      });
      const data = await res.json();
      toast({
        title: data.executed ? 'Ciclo executado' : 'Aviso do ciclo',
        description: data.message || (data.executed ? 'Ação concluída com sucesso.' : 'Nenhuma ação executada.'),
        variant: data.executed ? 'success' : 'info',
      });
      await fetchStatus();
      notifyTelemetryRefresh();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro de rede';
      toast({ title: 'Erro ao executar ciclo', description: msg, variant: 'error' });
    } finally {
      setIsCycling(false);
    }
  };

  const handleDispatchSingleLead = async (lead: AutomationLead) => {
    soundEngine.playMechanicalClick('primary');
    setDispatchingLeadId(lead.id);
    try {
      const res = await fetch('/api/automation/run-cycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true, skipSearch: true, targetLeadId: lead.id }),
      });
      const data = await res.json();
      if (data.executed) {
        soundEngine.playSentNotification();
        toast({ title: `Disparo enviado para ${lead.company_name}`, variant: 'success' });
      } else {
        toast({
          title: 'Disparo não realizado',
          description: data.message || data.error || 'Verifique a conexão WhatsApp.',
          variant: 'warning',
        });
      }
      await fetchStatus();
      notifyTelemetryRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Erro no disparo', description: msg, variant: 'error' });
    } finally {
      setDispatchingLeadId(null);
    }
  };

  const handleDeleteLead = async (lead: AutomationLead) => {
    const ok = await confirm({
      title: 'Excluir Lead do Pipeline',
      description: `Remover "${lead.company_name}" (${formatPhoneDisplay(lead.phone)}) e todo o histórico de mensagens?`,
      confirmLabel: 'Excluir Lead',
      destructive: true,
    });
    if (!ok) return;

    soundEngine.playMechanicalClick('secondary');
    try {
      const res = await fetch(
        `/api/automation/leads?id=${lead.id}&phone=${encodeURIComponent(lead.phone)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        soundEngine.playSentNotification();
        setLeads((prev) => prev.filter((l) => l.id !== lead.id && l.phone !== lead.phone));
        if (selectedLeadForChat?.id === lead.id || selectedLeadForChat?.phone === lead.phone) {
          setSelectedLeadForChat(null);
        }
        toast({ title: `Lead "${lead.company_name}" excluído`, variant: 'info' });
        await fetchStatus();
        notifyTelemetryRefresh();
      } else {
        toast({ title: 'Erro ao excluir lead', variant: 'error' });
      }
    } catch {
      toast({ title: 'Erro de conexão ao excluir lead', variant: 'error' });
    }
  };

  const handleDeleteDisqualified = async () => {
    const disqualifiedTotal = leads.filter(
      (l) => l.status === 'disqualified' || l.interest_level === 'none'
    ).length;
    if (disqualifiedTotal === 0) return;

    const ok = await confirm({
      title: 'Limpar Desqualificados',
      description: `Excluir permanentemente todos os ${disqualifiedTotal} leads desqualificados do pipeline?`,
      confirmLabel: `Excluir ${disqualifiedTotal} Leads`,
      destructive: true,
    });
    if (!ok) return;

    soundEngine.playMechanicalClick('secondary');
    try {
      const res = await fetch('/api/automation/leads?disqualified=true', { method: 'DELETE' });
      if (res.ok) {
        soundEngine.playSentNotification();
        toast({ title: `${disqualifiedTotal} leads desqualificados removidos`, variant: 'success' });
        await fetchStatus();
        notifyTelemetryRefresh();
      }
    } catch {
      toast({ title: 'Erro ao remover desqualificados', variant: 'error' });
    }
  };

  const handleImportInitialLeads = async () => {
    if (!initialLeads || initialLeads.length === 0) return;
    soundEngine.playMechanicalClick('primary');
    setIsImporting(true);

    try {
      const formatted = initialLeads
        .map((l) => ({
          company_name: l.name,
          phone: l.whatsapp || '',
          city: l.city,
          state: 'state' in l && l.state ? l.state : 'SP',
          segment:
            l.category || ('mainActivity' in l && l.mainActivity ? l.mainActivity : '') || 'Indústria',
          source: 'cnpj' in l && l.cnpj ? 'industries_search' : 'local_search',
        }))
        .filter((l) => Boolean(l.phone));

      if (formatted.length === 0) {
        toast({ title: 'Nenhum lead com WhatsApp válido para importar', variant: 'warning' });
        return;
      }

      const res = await fetch('/api/automation/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leads: formatted }),
      });

      if (res.ok) {
        const data = await res.json();
        soundEngine.playSentNotification();
        toast({
          title: `${data.added} leads importados para a fila`,
          description: `${data.duplicates} duplicados ignorados.`,
          variant: 'success',
        });
        await fetchStatus();
        notifyTelemetryRefresh();
      } else {
        const err = await res.json();
        toast({ title: 'Erro ao importar leads', description: err.error, variant: 'error' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Erro ao importar', description: msg, variant: 'error' });
    } finally {
      setIsImporting(false);
    }
  };

  const handleAddManualLead = async (e?: React.FormEvent, dispatchNow = false) => {
    if (e) e.preventDefault();
    if (!manualLeadForm.company_name.trim() || !manualLeadForm.phone.trim()) {
      toast({ title: 'Preencha empresa e telefone', variant: 'warning' });
      return;
    }

    soundEngine.playMechanicalClick('primary');
    setIsSubmittingManualLead(true);
    try {
      const res = await fetch('/api/automation/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dispatchImmediately: dispatchNow,
          leads: [
            {
              company_name: manualLeadForm.company_name.trim(),
              phone: manualLeadForm.phone.trim(),
              city: manualLeadForm.city.trim() || 'São Paulo',
              segment: manualLeadForm.segment.trim() || 'Indústria',
              source: 'manual_entry',
            },
          ],
        }),
      });
      const data = await res.json();
      if (res.ok) {
        soundEngine.playSentNotification();
        setIsManualLeadModalOpen(false);
        setManualLeadForm({ company_name: '', phone: '', city: '', segment: '' });
        toast({
          title: dispatchNow ? 'Lead cadastrado e disparo iniciado' : 'Lead adicionado à fila',
          variant: 'success',
        });
        await fetchStatus();
        notifyTelemetryRefresh();
      } else {
        toast({ title: 'Erro ao adicionar lead', description: data.error, variant: 'error' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Erro de conexão', description: msg, variant: 'error' });
    } finally {
      setIsSubmittingManualLead(false);
    }
  };

  const handleRecordReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordReplyForm.phone.trim() || !recordReplyForm.message.trim()) {
      toast({ title: 'Informe telefone e mensagem recebida', variant: 'warning' });
      return;
    }
    soundEngine.playMechanicalClick('primary');
    setIsSubmittingReply(true);
    try {
      const res = await fetch('/api/whatsapp/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: recordReplyForm.phone.trim(),
          message: recordReplyForm.message.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        soundEngine.playSentNotification();
        const repliedPhone = recordReplyForm.phone.trim();
        toast({
          title: 'Resposta registrada na IA SDR',
          description: `Estágio: ${data.qualification?.qualificationStatus?.toUpperCase() || 'EM CONVERSA'}`,
          variant: 'success',
        });
        setIsRecordReplyModalOpen(false);
        setRecordReplyForm({ phone: '', message: '' });
        await fetchStatus();
        notifyTelemetryRefresh();
        const target = leads.find((l) => isSamePhone(l.phone, repliedPhone));
        if (target) {
          setSelectedLeadForChat(target);
          fetchLeadMessages(target.phone);
        }
      } else {
        toast({
          title: 'Erro ao registrar resposta',
          description: data.error || 'Falha no webhook',
          variant: 'error',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Falha de comunicação', description: msg, variant: 'error' });
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!editSettings) return;
    soundEngine.playMechanicalClick('primary');
    setIsSavingSettings(true);
    try {
      const finalSegments =
        newSegmentInput.trim() && !editSettings.target_segments.includes(newSegmentInput.trim())
          ? [...editSettings.target_segments, newSegmentInput.trim()]
          : editSettings.target_segments;
      const finalCities =
        newCityInput.trim() && !editSettings.target_cities.includes(newCityInput.trim())
          ? [...editSettings.target_cities, newCityInput.trim()]
          : editSettings.target_cities;

      const payloadToSave: AutomationSettings = {
        ...editSettings,
        is_active: settings?.is_active ?? editSettings.is_active,
        target_segments: finalSegments,
        target_cities: finalCities,
      };

      const res = await fetch('/api/automation/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadToSave),
      });
      if (res.ok) {
        const data = await res.json();
        soundEngine.playSentNotification();
        setSettings(data);
        setEditSettings(data);
        setNewSegmentInput('');
        setNewCityInput('');
        fetch('/api/whatsapp/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ daily_limit: data.daily_limit }),
        }).catch(() => {});
        setIsSettingsOpen(false);
        toast({
          title: 'Configurações salvas e ativas',
          description: `Meta ${data.daily_limit}/dia · ${data.start_hour}–${data.end_hour} · ${data.min_interval_mins}–${data.max_interval_mins} min`,
          variant: 'success',
        });
        await fetchStatus();
        notifyTelemetryRefresh();
      } else {
        toast({ title: 'Erro ao salvar configurações', variant: 'error' });
      }
    } catch {
      toast({ title: 'Falha de conexão ao salvar configurações', variant: 'error' });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSwitchProfile = async (profileId: 'gustavo' | 'sergio') => {
    soundEngine.playMechanicalClick('primary');
    setIsSwitchingProfile(true);
    try {
      const res = await fetch('/api/automation/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: profileId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        soundEngine.playTemplateFlash();
        setSettings(data.settings);
        setEditSettings(data.settings);
        toast({
          title: `Perfil ativo: ${data.profile_details.name}`,
          description: 'Template, nichos e instruções da IA SDR atualizados.',
          variant: 'success',
        });
        await fetchStatus();
        notifyTelemetryRefresh();
      } else {
        toast({ title: 'Erro ao alternar perfil', description: data.error, variant: 'error' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Falha ao alternar perfil', description: msg, variant: 'error' });
    } finally {
      setIsSwitchingProfile(false);
    }
  };

  const handleApplyProfilePresetToForm = (profileId: 'gustavo' | 'sergio') => {
    soundEngine.playTemplateFlash();
    const preset = AUTOMATION_PROFILES[profileId];
    if (!preset) return;
    setEditSettings((prev) =>
      prev
        ? {
            ...prev,
            profile: profileId,
            initial_message_template: preset.initial_message_template,
            ai_prompt: preset.ai_prompt,
            target_segments: [...preset.target_segments],
            target_cities: [...preset.target_cities],
          }
        : null
    );
    toast({ title: `Preset "${preset.name}" carregado no formulário`, variant: 'info' });
  };

  const handleToggleTakeover = async (lead: AutomationLead) => {
    const nextTakeover = !lead.human_takeover;
    soundEngine.playMechanicalClick('secondary');
    try {
      const res = await fetch('/api/automation/takeover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: lead.phone, takeover: nextTakeover }),
      });
      if (res.ok) {
        setLeads((prev) =>
          prev.map((l) => (l.phone === lead.phone ? { ...l, human_takeover: nextTakeover } : l))
        );
        if (selectedLeadForChat?.phone === lead.phone) {
          setSelectedLeadForChat({ ...selectedLeadForChat, human_takeover: nextTakeover });
        }
        toast({
          title: nextTakeover ? 'Controle manual assumido (IA pausada)' : 'Conversa devolvida para IA SDR',
          variant: 'info',
        });
      }
    } catch {
      toast({ title: 'Erro ao alterar controle da conversa', variant: 'error' });
    }
  };

  const handleSendManualMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLeadForChat || !manualMessageText.trim() || isSendingManual) return;

    soundEngine.playMechanicalClick('primary');
    setIsSendingManual(true);
    try {
      const res = await fetch('/api/automation/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: selectedLeadForChat.phone,
          content: manualMessageText.trim(),
        }),
      });
      if (res.ok) {
        soundEngine.playSentNotification();
        setManualMessageText('');
        await fetchLeadMessages(selectedLeadForChat.phone);
      } else {
        toast({ title: 'Falha ao enviar mensagem manual', variant: 'error' });
      }
    } catch {
      toast({ title: 'Erro de conexão ao enviar mensagem', variant: 'error' });
    } finally {
      setIsSendingManual(false);
    }
  };

  // Marcos temporais
  const todayStr = useMemo(() => getLocalDateString(new Date()), []);
  const yesterdayStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return getLocalDateString(d);
  }, []);
  const sevenDaysAgoStart = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  const matchesDateFilter = useCallback(
    (lead: AutomationLead, filter: DateFilterType, customDate: string) => {
      if (filter === 'all') return true;
      const raw = getLeadEffectiveDate(lead);
      if (!raw) return false;
      const d = new Date(raw);
      if (isNaN(d.getTime())) return false;
      const leadDateStr = getLocalDateString(d);

      if (filter === 'today') return leadDateStr === todayStr;
      if (filter === 'yesterday') return leadDateStr === yesterdayStr;
      if (filter === '7days') return d.getTime() >= sevenDaysAgoStart;
      if (filter === 'custom') return !customDate || leadDateStr === customDate;
      return true;
    },
    [todayStr, yesterdayStr, sevenDaysAgoStart]
  );

  const dateCounts = useMemo(() => {
    let today = 0;
    let yesterday = 0;
    let sevenDays = 0;
    for (const l of leads) {
      const raw = getLeadEffectiveDate(l);
      if (!raw) continue;
      const d = new Date(raw);
      if (isNaN(d.getTime())) continue;
      const str = getLocalDateString(d);
      if (str === todayStr) today++;
      if (str === yesterdayStr) yesterday++;
      if (d.getTime() >= sevenDaysAgoStart) sevenDays++;
    }
    return { today, yesterday, sevenDays, all: leads.length };
  }, [leads, todayStr, yesterdayStr, sevenDaysAgoStart]);

  const leadsFilteredByDate = useMemo(
    () => leads.filter((lead) => matchesDateFilter(lead, activeDateFilter, customFilterDate)),
    [leads, activeDateFilter, customFilterDate, matchesDateFilter]
  );

  const matchesKanbanStage = useCallback(
    (lead: AutomationLead, stage: AutomationLeadStatus | 'all') => {
      if (stage === 'all') return true;
      const isDisq = lead.status === 'disqualified' || lead.interest_level === 'none';
      const isQual = !isDisq && (lead.status === 'qualified' || lead.interest_level === 'high');
      const isChat = !isDisq && !isQual && (lead.status === 'chatting' || Boolean(lead.last_reply_at));
      const isSentOnly = !isDisq && !isQual && !isChat && lead.status === 'sent';
      const isPending = lead.status === 'pending';

      if (stage === 'pending') return isPending;
      if (stage === 'sent') return isSentOnly;
      if (stage === 'chatting') return isChat;
      if (stage === 'qualified') return isQual;
      if (stage === 'disqualified') return isDisq;
      return lead.status === stage;
    },
    []
  );

  const filteredLeads = useMemo(() => {
    const q = pipelineSearch.trim().toLowerCase();
    return leadsFilteredByDate.filter((lead) => {
      if (!matchesKanbanStage(lead, activeKanbanTab)) return false;
      if (!q) return true;
      return (
        lead.company_name.toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        (lead.city || '').toLowerCase().includes(q) ||
        (lead.segment || '').toLowerCase().includes(q) ||
        (lead.qualification_notes || '').toLowerCase().includes(q)
      );
    });
  }, [leadsFilteredByDate, activeKanbanTab, matchesKanbanStage, pipelineSearch]);

  const pendingCount = useMemo(
    () => leadsFilteredByDate.filter((l) => matchesKanbanStage(l, 'pending')).length,
    [leadsFilteredByDate, matchesKanbanStage]
  );
  const sentWaitCount = useMemo(
    () => leadsFilteredByDate.filter((l) => matchesKanbanStage(l, 'sent')).length,
    [leadsFilteredByDate, matchesKanbanStage]
  );
  const chattingCount = useMemo(
    () => leadsFilteredByDate.filter((l) => matchesKanbanStage(l, 'chatting')).length,
    [leadsFilteredByDate, matchesKanbanStage]
  );
  const qualifiedCount = useMemo(
    () => leadsFilteredByDate.filter((l) => matchesKanbanStage(l, 'qualified')).length,
    [leadsFilteredByDate, matchesKanbanStage]
  );
  const disqualifiedCount = useMemo(
    () => leadsFilteredByDate.filter((l) => matchesKanbanStage(l, 'disqualified')).length,
    [leadsFilteredByDate, matchesKanbanStage]
  );

  const totalRepliedCount = chattingCount + qualifiedCount;
  const leadsDispatchedToday = dateCounts.today > 0 ? dateCounts.today : metrics?.dispatchedToday ?? 0;
  const dailyQuota = settings?.daily_limit || 10;
  const dispatchProgress = Math.min(100, Math.round((leadsDispatchedToday / Math.max(1, dailyQuota)) * 100));
  const intelligenceLevel = aiLearning?.intelligenceLevel ?? 20;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. CABEÇALHO DE COMANDO UNIFICADO (SEM BOTÕES DUPLICADOS) */}
      <div className="bg-white border border-zinc-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 min-w-0">
          {/* Chave Mestra do Robô */}
          <button
            type="button"
            onClick={toggleMasterSwitch}
            disabled={isLoading}
            className={`btn-swiss min-h-[48px] px-5 py-2.5 font-mono font-bold text-xs uppercase tracking-[0.1em] flex items-center justify-center gap-2.5 border transition-colors cursor-pointer shrink-0 ${
              settings?.is_active
                ? 'bg-zinc-950 text-[#d9f500] border-zinc-950 hover:bg-zinc-800'
                : 'bg-[#f5f5f3] text-zinc-700 border-zinc-300 hover:border-zinc-950 hover:text-zinc-950'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 shrink-0 ${
                settings?.is_active ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-400'
              }`}
            />
            <span>{settings?.is_active ? 'Robô Ativo' : 'Robô Pausado'}</span>
            {settings?.is_active ? (
              <Play className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Pause className="w-3.5 h-3.5 fill-current" />
            )}
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                04 // Piloto Automático & IA SDR
              </span>
              <span
                className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 border ${
                  settings?.profile === 'sergio'
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-[#d9f500]/30 text-zinc-950 border-zinc-300'
                }`}
              >
                {settings?.profile === 'sergio'
                  ? 'Sérgio · Sal Industrial'
                  : 'Gustavo · Sites & SEO'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-600 mt-1 font-mono tabular-nums">
              <span>
                Janela:{' '}
                <strong className="text-zinc-950">
                  {settings?.start_hour || '09:00'}–{settings?.end_hour || '17:30'}
                </strong>
              </span>
              <span className="text-zinc-300">·</span>
              <span>
                Meta: <strong className="text-zinc-950">{dailyQuota}/dia</strong>
              </span>
              <span className="text-zinc-300">·</span>
              <span>
                Minerados: <strong className="text-zinc-950">{metrics?.minedToday || 0}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Barra Única de Ações do Comando */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRunCycleNow(true)}
            disabled={isCycling}
            className="btn-swiss flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 bg-[#d9f500] hover:bg-[#cbe600] text-zinc-950 border border-zinc-950 font-mono text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Disparar imediatamente para o próximo lead da fila"
          >
            <Zap className={`w-3.5 h-3.5 shrink-0 ${isCycling ? 'animate-spin' : ''}`} />
            <span>{isCycling ? 'Executando...' : 'Disparar Agora'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playMechanicalClick('secondary');
              setIsManualLeadModalOpen(true);
            }}
            className="btn-swiss min-h-[42px] px-3 py-2 bg-white hover:bg-zinc-100 text-zinc-800 border border-zinc-300 font-mono text-xs font-semibold uppercase flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Lead</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playMechanicalClick('secondary');
              const lastLead = leads.find((l) => l.status === 'sent' || l.status === 'chatting') || leads[0];
              setRecordReplyForm({ phone: lastLead?.phone || '', message: '' });
              setIsRecordReplyModalOpen(true);
            }}
            className="btn-swiss min-h-[42px] px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-mono text-xs font-semibold uppercase flex items-center gap-1.5 cursor-pointer"
            title="Registrar ou simular resposta de lead recebida no WhatsApp"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Resposta IA</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playMechanicalClick('secondary');
              if (settings) {
                setEditSettings({ ...settings });
                setSettingsDrafts({});
              }
              setSettingsTab('cadence');
              setIsSettingsOpen(true);
            }}
            className="btn-swiss min-h-[42px] px-3 py-2 bg-white hover:bg-zinc-950 text-zinc-800 hover:text-white border border-zinc-300 hover:border-zinc-950 font-mono text-xs font-semibold uppercase flex items-center gap-1.5 cursor-pointer"
          >
            <SettingsIcon className="w-3.5 h-3.5" />
            <span>Configurar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = soundEngine.toggleMute();
              setIsSoundMuted(next);
            }}
            aria-label={isSoundMuted ? 'Ativar som' : 'Silenciar som'}
            className={`btn-swiss min-h-[42px] min-w-[42px] p-2 border flex items-center justify-center cursor-pointer ${
              isSoundMuted
                ? 'bg-white text-zinc-400 border-zinc-300 hover:text-zinc-900'
                : 'bg-emerald-50 text-emerald-700 border-emerald-300'
            }`}
          >
            {isSoundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playMechanicalClick('secondary');
              fetchStatus();
              notifyTelemetryRefresh();
            }}
            aria-label="Atualizar painel da automação"
            className="btn-swiss min-h-[42px] min-w-[42px] p-2 bg-white hover:bg-zinc-100 text-zinc-700 border border-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BANNER DE IMPORTAÇÃO QUANDO EXISTEM LEADS EXTRAÍDOS NAS OUTRAS ABAS */}
      {initialLeads && initialLeads.length > 0 && (
        <div className="bg-[#d9f500]/25 border border-zinc-950 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 bg-zinc-950 shrink-0" />
            <p className="text-xs font-mono text-zinc-900">
              <strong>{initialLeads.length} leads com WhatsApp</strong> disponíveis da sua última extração para importar na esteira da IA.
            </p>
          </div>
          <button
            type="button"
            onClick={handleImportInitialLeads}
            disabled={isImporting}
            className="btn-swiss min-h-[40px] px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-mono text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isImporting ? 'Importando...' : `Importar ${initialLeads.length} Leads`}
          </button>
        </div>
      )}

      {/* 2. FAIXA OPERACIONAL COMPACTA: PRÓXIMO DISPARO / DIGITAÇÃO AO VIVO + CÉREBRO IA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card Esquerdo (7 cols): Digitação Ao Vivo OU Programação do Próximo Disparo */}
        <div className="lg:col-span-7 bg-white border border-zinc-200 p-4 flex flex-col justify-between gap-3">
          {currentlyTyping ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50 border border-emerald-400 border-l-4 border-l-emerald-600 p-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 bg-emerald-600 animate-ping shrink-0" />
                  <span className="font-mono text-[11px] font-bold uppercase text-emerald-900">
                    Digitando em Tempo Real (Anti-Ban)
                  </span>
                </div>
                <p className="text-sm font-extrabold text-zinc-950 mt-1 truncate">
                  {currentlyTyping.company_name} ·{' '}
                  <span className="font-mono text-emerald-800 tabular-nums">
                    {formatPhoneDisplay(currentlyTyping.phone)}
                  </span>
                </p>
                {currentlyTyping.message_preview && (
                  <p className="text-xs text-zinc-600 italic mt-0.5 line-clamp-1">
                    &quot;{currentlyTyping.message_preview}...&quot;
                  </p>
                )}
              </div>
              <div className="inline-flex items-center gap-1.5 bg-zinc-950 text-[#d9f500] px-3 py-1.5 font-mono text-xs font-bold shrink-0 self-start sm:self-center">
                <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-sine-dot-1" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-sine-dot-2" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-sine-dot-3" />
                <span className="ml-1">Enviando</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 bg-[#f5f5f3] border border-zinc-200 flex items-center justify-center text-zinc-900 shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-500 font-semibold">
                      Próximo Disparo
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 border ${
                        nextSchedule?.is_window_active
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-amber-50 border-amber-300 text-amber-800'
                      }`}
                    >
                      {nextSchedule?.is_window_active ? 'Expediente Ativo' : 'Janela Pausada'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2.5 mt-1 flex-wrap">
                    <span className="font-mono text-2xl font-extrabold text-zinc-950 tabular-nums leading-none">
                      {nextSchedule?.formatted_time || '09:00:00'}
                    </span>
                    {liveCountdown !== null && liveCountdown > 0 && (
                      <span className="font-mono text-xs font-semibold text-zinc-600 bg-[#f5f5f3] border border-zinc-200 px-2 py-0.5 tabular-nums">
                        em {formattedCountdown}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 mt-1 line-clamp-1">
                    {nextSchedule?.reason || 'Intervalo inteligente anti-ban entre disparos.'}
                  </p>
                </div>
              </div>

              <div className="sm:border-l sm:border-zinc-200 sm:pl-4 min-w-0 sm:max-w-[230px]">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 block">
                  Próximo da Fila
                </span>
                {nextSchedule?.next_lead ? (
                  <>
                    <p className="text-xs font-bold text-zinc-950 truncate mt-0.5">
                      {nextSchedule.next_lead.company_name}
                    </p>
                    <p className="font-mono text-[11px] text-zinc-500 tabular-nums truncate">
                      {formatPhoneDisplay(nextSchedule.next_lead.phone)} ·{' '}
                      {nextSchedule.next_lead.city || 'SP'}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Fila vazia — mineração automática pronta.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Card Direito (5 cols): Resumo do Cérebro Evolutivo da IA */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-zinc-900 shrink-0" />
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-900">
                  Cérebro Evolutivo IA
                </span>
              </div>
              <p className="text-xs text-zinc-500 mt-1 tabular-nums">
                {aiLearning?.totalInteractionsAnalyzed ?? 0} interações ·{' '}
                {aiLearning?.winningPatternsCount ?? 0} padrões vencedores ·{' '}
                {aiLearning?.humanStyleCount ?? 0} estilos humanos
              </p>
            </div>
            <span className="font-mono text-sm font-extrabold text-zinc-950 bg-[#d9f500] border border-zinc-950 px-2 py-0.5 tabular-nums shrink-0">
              {intelligenceLevel}%
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="w-full h-1.5 bg-zinc-200 overflow-hidden">
              <div
                className="h-full bg-zinc-950 transition-all duration-300"
                style={{ width: `${Math.min(100, intelligenceLevel)}%` }}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playMechanicalClick('secondary');
                setIsBrainExpanded((prev) => !prev);
              }}
              className="btn-swiss w-full min-h-[38px] px-3 py-1.5 bg-[#f5f5f3] hover:bg-zinc-950 text-zinc-800 hover:text-[#d9f500] border border-zinc-200 hover:border-zinc-950 font-mono text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between cursor-pointer"
            >
              <span>{isBrainExpanded ? 'Ocultar Aprendizados & Ranking' : 'Explorar Aprendizados & Ensinar IA'}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${isBrainExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* PAINEL EXPANSÍVEL DO CÉREBRO EVOLUTIVO */}
      <AnimatePresence>
        {isBrainExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden bg-white border border-zinc-900 p-4 sm:p-5 space-y-4"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Ranking Adaptativo */}
              <div className="border border-zinc-200 p-3.5 space-y-2.5 bg-[#fafaf9]">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
                  <span className="font-mono text-xs font-bold uppercase text-zinc-900 flex items-center gap-1.5">
                    <Target size={13} /> Ranking Adaptativo de Nichos
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500 uppercase">Score IA</span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                  {(aiLearning?.topSegments || []).length === 0 ? (
                    <p className="text-xs text-zinc-500 py-3">
                      Os scores por segmento são calculados conforme os leads respondem.
                    </p>
                  ) : (
                    (aiLearning?.topSegments || []).map((seg) => (
                      <div
                        key={seg.segment}
                        className="bg-white border border-zinc-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-zinc-950 truncate">{seg.segment}</div>
                          <div className="font-mono text-[10px] text-zinc-500 tabular-nums">
                            {seg.dispatchedCount} abordados · {seg.repliedCount} resp ({seg.replyRate}%) ·{' '}
                            <strong className="text-amber-700">{seg.qualifiedCount} qualif.</strong>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 bg-zinc-950 text-[#d9f500] font-mono text-[10px] font-bold shrink-0 tabular-nums">
                          {seg.priorityScore}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Sub-Queries Expandidas */}
              <div className="border border-zinc-200 p-3.5 space-y-2.5 bg-[#fafaf9]">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
                  <span className="font-mono text-xs font-bold uppercase text-zinc-900 flex items-center gap-1.5">
                    <Sparkles size={13} /> Rotação Anti-Repetição de Buscas
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500 uppercase">Sub-Queries</span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                  {(aiLearning?.activeQueryExpansions || []).map((exp) => (
                    <div
                      key={exp.baseSegment}
                      className="bg-white border border-zinc-200 px-2.5 py-1.5 flex items-center justify-between gap-2 font-mono text-[11px]"
                    >
                      <span className="text-zinc-500 truncate">{exp.baseSegment}</span>
                      <span className="text-emerald-800 font-semibold truncate">
                        → &quot;{exp.nextExpandedQuery}&quot; (#{exp.variantIndex + 1})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Lições Aprendidas */}
              <div className="border border-zinc-200 p-3.5 space-y-2.5 bg-[#fafaf9]">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
                  <span className="font-mono text-xs font-bold uppercase text-zinc-900">
                    Lições Aprendidas Ativas
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                    {aiLearning?.recentInsights?.length || 0} registradas
                  </span>
                </div>
                {!aiLearning?.recentInsights || aiLearning.recentInsights.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4 text-center">
                    Padrões vencedores aparecem automaticamente conforme leads respondem ou você atua no chat.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1 custom-scrollbar">
                    {aiLearning.recentInsights.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white border border-zinc-200 p-2.5 text-xs flex items-start justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap font-mono text-[10px]">
                            <span className="px-1.5 py-0.5 bg-[#f5f5f3] border border-zinc-300 font-bold uppercase text-zinc-800">
                              {item.type === 'winning_dialog'
                                ? 'Conversão'
                                : item.type === 'human_style'
                                ? 'Estilo Humano'
                                : item.type === 'custom_rule'
                                ? 'Regra Ensinada'
                                : 'Insight'}
                            </span>
                            <span className="text-zinc-500">{item.segment}</span>
                          </div>
                          <p className="text-zinc-800 text-xs leading-snug">{item.lesson}</p>
                          {item.effectiveResponse && (
                            <p className="text-[11px] text-emerald-800 italic">
                              Modelo: &quot;{item.effectiveResponse}&quot;
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/automation/learning?id=${encodeURIComponent(item.id)}`, {
                              method: 'DELETE',
                            });
                            toast({ title: 'Aprendizado removido', variant: 'info' });
                            fetchStatus();
                          }}
                          aria-label="Remover aprendizado"
                          className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Ensinar Nova Diretriz */}
              <div className="border border-zinc-200 p-3.5 space-y-2.5 bg-[#fafaf9]">
                <div className="pb-2 border-b border-zinc-200">
                  <span className="font-mono text-xs font-bold uppercase text-zinc-900">
                    Ensinar Nova Diretriz Permanente
                  </span>
                </div>
                <div className="space-y-2">
                  <input
                    type="text"
                    value={customRuleSegment}
                    onChange={(e) => setCustomRuleSegment(e.target.value)}
                    placeholder="Segmento (ou deixe vazio para todos)"
                    className="w-full min-h-[38px] bg-white border border-zinc-300 focus:border-zinc-950 px-3 py-1.5 text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customRuleLesson}
                    onChange={(e) => setCustomRuleLesson(e.target.value)}
                    placeholder="Regra (ex: Pedido mínimo é de 1 tonelada)"
                    className="w-full min-h-[38px] bg-white border border-zinc-300 focus:border-zinc-950 px-3 py-1.5 text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customRuleReply}
                    onChange={(e) => setCustomRuleReply(e.target.value)}
                    placeholder="Exemplo de resposta ideal (opcional)"
                    className="w-full min-h-[38px] bg-white border border-zinc-300 focus:border-zinc-950 px-3 py-1.5 text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isSavingCustomRule || !customRuleLesson.trim()}
                    onClick={async () => {
                      if (!customRuleLesson.trim()) return;
                      setIsSavingCustomRule(true);
                      try {
                        const res = await fetch('/api/automation/learning', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            profile: settings?.profile === 'sergio' ? 'sergio' : 'gustavo',
                            segment: customRuleSegment.trim() || 'Todos os segmentos',
                            lesson: customRuleLesson.trim(),
                            effectiveResponse: customRuleReply.trim() || undefined,
                          }),
                        });
                        if (res.ok) {
                          const data = await res.json();
                          if (data.summary) setAiLearning(data.summary);
                          setCustomRuleSegment('');
                          setCustomRuleLesson('');
                          setCustomRuleReply('');
                          toast({ title: 'Diretriz salva no cérebro da IA', variant: 'success' });
                        }
                      } finally {
                        setIsSavingCustomRule(false);
                      }
                    }}
                    className="btn-swiss w-full min-h-[40px] bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-mono text-xs font-bold uppercase cursor-pointer disabled:opacity-50"
                  >
                    {isSavingCustomRule ? 'Salvando...' : 'Salvar Diretriz na IA'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. FUNIL INTERATIVO DE MÉTRICAS (4 KPIs SUÍÇOS) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'pending' ? 'all' : 'pending');
          }}
          className={`text-left bg-white border p-4 transition-colors cursor-pointer ${
            activeKanbanTab === 'pending'
              ? 'border-zinc-950 border-t-2 border-t-zinc-950 bg-[#fafaf9]'
              : 'border-zinc-200 hover:border-zinc-900'
          }`}
        >
          <div className="flex items-center justify-between text-zinc-500">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold">
              Na Fila
            </span>
            <Building2 className="w-4 h-4 text-zinc-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-zinc-950 tabular-nums">
              {pendingCount}
            </span>
            <span className="font-mono text-[11px] text-zinc-500">prontos</span>
          </div>
          <p className="font-mono text-[10px] text-zinc-400 mt-1 tabular-nums">
            +{metrics?.minedToday || 0} minerados hoje
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'sent' ? 'all' : 'sent');
          }}
          className={`text-left bg-white border p-4 transition-colors cursor-pointer ${
            activeKanbanTab === 'sent'
              ? 'border-zinc-950 border-t-2 border-t-zinc-950 bg-[#fafaf9]'
              : 'border-zinc-200 hover:border-zinc-900'
          }`}
        >
          <div className="flex items-center justify-between text-zinc-500">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold">
              Disparados Hoje
            </span>
            <Send className="w-4 h-4 text-zinc-700 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-extrabold text-zinc-950 tabular-nums">
              {leadsDispatchedToday}
            </span>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">/ {dailyQuota}</span>
          </div>
          <div className="w-full h-1 bg-zinc-200 mt-2 overflow-hidden">
            <div
              className="h-full bg-zinc-950 transition-all"
              style={{ width: `${dispatchProgress}%` }}
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'chatting' ? 'all' : 'chatting');
          }}
          className={`text-left bg-white border p-4 transition-colors cursor-pointer ${
            activeKanbanTab === 'chatting'
              ? 'border-emerald-600 border-t-2 border-t-emerald-600 bg-emerald-50/30'
              : 'border-zinc-200 border-t-2 border-t-emerald-600 hover:border-emerald-600'
          }`}
        >
          <div className="flex items-center justify-between text-emerald-800">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold">
              Em Conversa
            </span>
            <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-emerald-700 tabular-nums">
              {chattingCount}
            </span>
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
              {totalRepliedCount} resp.
            </span>
          </div>
          <p className="font-mono text-[10px] text-zinc-400 mt-1">Atendimento ativo IA SDR</p>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'qualified' ? 'all' : 'qualified');
          }}
          className={`text-left bg-white border p-4 transition-colors cursor-pointer ${
            activeKanbanTab === 'qualified'
              ? 'border-amber-600 border-t-2 border-t-amber-500 bg-amber-50/40'
              : 'border-zinc-200 border-t-2 border-t-amber-500 hover:border-amber-500'
          }`}
        >
          <div className="flex items-center justify-between text-amber-800">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold">
              Qualificados
            </span>
            <Flame className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-amber-700 tabular-nums">
              {qualifiedCount}
            </span>
            {disqualifiedCount > 0 && (
              <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                · {disqualifiedCount} desc.
              </span>
            )}
          </div>
          <p className="font-mono text-[10px] text-zinc-400 mt-1">Prontos para fechamento</p>
        </button>
      </div>

      {/* 4. PIPELINE DE LEADS (COM BUSCA INSTANTÂNEA, FILTRO DE DATA E ESTÁGIOS) */}
      <div className="bg-white border border-zinc-200">
        {/* Cabeçalho + Filtros do Pipeline */}
        <div className="p-4 border-b border-zinc-200 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Layers className="w-4 h-4 text-zinc-900 shrink-0" />
              <h2 className="text-base font-extrabold tracking-tight text-zinc-950">
                Pipeline de Leads
              </h2>
              <span className="font-mono text-xs font-bold bg-[#f5f5f3] border border-zinc-200 px-2 py-0.5 text-zinc-700 tabular-nums">
                {filteredLeads.length}
                {activeDateFilter !== 'all' || pipelineSearch ? ` / ${leads.length}` : ''}
              </span>
            </div>

            {/* Busca Instantânea no Pipeline */}
            <div className="relative w-full md:w-80">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="text"
                value={pipelineSearch}
                onChange={(e) => setPipelineSearch(e.target.value)}
                aria-label="Buscar leads no pipeline da automação"
                placeholder="Buscar empresa, telefone, cidade..."
                className="w-full min-h-[38px] pl-9 pr-8 py-1.5 bg-[#f5f5f3] border border-zinc-200 focus:border-zinc-950 focus:bg-white text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none"
              />
              {pipelineSearch && (
                <button
                  type="button"
                  onClick={() => setPipelineSearch('')}
                  aria-label="Limpar busca do pipeline"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Filtro por Data */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-zinc-100">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5" /> Período:
              </span>
              {(
                [
                  { id: 'today', label: 'Hoje', count: dateCounts.today },
                  { id: 'yesterday', label: 'Ontem', count: dateCounts.yesterday },
                  { id: '7days', label: '7 Dias', count: dateCounts.sevenDays },
                  { id: 'all', label: 'Todos', count: dateCounts.all },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playMechanicalClick('secondary');
                    setActiveDateFilter(d.id);
                  }}
                  className={`min-h-[34px] px-2.5 py-1 font-mono text-[11px] font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    activeDateFilter === d.id
                      ? 'bg-zinc-950 text-[#d9f500] border-zinc-950'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-900'
                  }`}
                >
                  <span>{d.label}</span>
                  <span className={activeDateFilter === d.id ? 'text-zinc-300' : 'text-zinc-400'}>
                    {d.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customFilterDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomFilterDate(val);
                  if (val) {
                    soundEngine.playMechanicalClick('secondary');
                    setActiveDateFilter('custom');
                  }
                }}
                aria-label="Selecionar data específica"
                className="min-h-[34px] px-2.5 py-1 bg-[#f5f5f3] border border-zinc-200 focus:border-zinc-950 font-mono text-[11px] text-zinc-800 focus:outline-none cursor-pointer"
              />
              {activeDateFilter === 'custom' && customFilterDate && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomFilterDate('');
                    setActiveDateFilter('today');
                  }}
                  aria-label="Voltar para Hoje"
                  className="p-1.5 border border-zinc-200 text-zinc-500 hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Abas de Estágio */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap font-mono text-[11px]">
            {(
              [
                { id: 'all', label: 'Todos', count: leadsFilteredByDate.length },
                { id: 'pending', label: 'Na Fila', count: pendingCount },
                { id: 'sent', label: 'Aguardando', count: sentWaitCount },
                { id: 'chatting', label: 'Em Conversa', count: chattingCount },
                { id: 'qualified', label: 'Qualificados', count: qualifiedCount },
                { id: 'disqualified', label: 'Sem Interesse', count: disqualifiedCount },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundEngine.playMechanicalClick('secondary');
                  setActiveKanbanTab(tab.id);
                }}
                className={`min-h-[36px] px-3 py-1 border transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 tabular-nums ${
                  activeKanbanTab === tab.id
                    ? 'bg-[#d9f500] text-zinc-950 border-zinc-950 font-bold'
                    : 'bg-[#fafaf9] text-zinc-600 border-zinc-200 hover:border-zinc-900 hover:text-zinc-950'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-1 py-0.2 ${
                    activeKanbanTab === tab.id
                      ? 'bg-zinc-950 text-[#d9f500]'
                      : 'bg-zinc-200/80 text-zinc-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}

            {disqualifiedCount > 0 && (
              <button
                type="button"
                onClick={handleDeleteDisqualified}
                className="ml-auto min-h-[36px] px-2.5 py-1 bg-white hover:bg-red-50 text-zinc-500 hover:text-red-700 border border-zinc-200 hover:border-red-300 transition-colors cursor-pointer flex items-center gap-1 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar ({disqualifiedCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Grade de Leads do Pipeline */}
        <div className="p-4">
          {filteredLeads.length === 0 ? (
            <div className="py-12 px-4 border border-dashed border-zinc-300 bg-[#fafaf9] text-center flex flex-col items-center gap-3">
              <Calendar className="w-6 h-6 text-zinc-400" />
              <div>
                <h3 className="text-sm font-bold text-zinc-950">
                  {leads.length === 0
                    ? 'Nenhum lead na esteira da automação'
                    : pipelineSearch
                    ? `Nenhum lead encontrado para "${pipelineSearch}"`
                    : leadsFilteredByDate.length === 0
                    ? 'Nenhum lead registrado neste período'
                    : 'Nenhum lead neste estágio'}
                </h3>
                <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                  {leads.length === 0
                    ? 'Importe leads das buscas Locais/Indústrias, cadastre um lead manual ou rode um ciclo de mineração.'
                    : leadsFilteredByDate.length === 0
                    ? `Existem ${leads.length} lead(s) distribuídos em outros períodos.`
                    : 'Altere o estágio ou limpe os filtros para visualizar outros contatos.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {leadsFilteredByDate.length === 0 && leads.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveDateFilter('all')}
                    className="btn-swiss min-h-[40px] px-4 py-2 bg-zinc-950 text-[#d9f500] font-mono text-xs font-bold uppercase cursor-pointer"
                  >
                    Ver Todos ({leads.length})
                  </button>
                )}
                {pipelineSearch && (
                  <button
                    type="button"
                    onClick={() => setPipelineSearch('')}
                    className="btn-swiss min-h-[40px] px-4 py-2 bg-white border border-zinc-300 text-zinc-800 font-mono text-xs font-semibold uppercase cursor-pointer"
                  >
                    Limpar Busca
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRunCycleNow(false)}
                  disabled={isCycling}
                  className="btn-swiss min-h-[40px] px-4 py-2 bg-[#d9f500] text-zinc-950 border border-zinc-950 font-mono text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{isCycling ? 'Minerando...' : 'Minerar Leads Agora'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredLeads.map((lead) => {
                const isDisq = lead.status === 'disqualified' || lead.interest_level === 'none';
                const isQualified =
                  !isDisq && (lead.status === 'qualified' || lead.interest_level === 'high');
                const isBeingTyped =
                  currentlyTyping && isSamePhone(currentlyTyping.phone, lead.phone);
                const hasReplied = !isDisq && (lead.status === 'chatting' || Boolean(lead.last_reply_at));

                const cardAccent = isBeingTyped
                  ? 'border-emerald-500 border-t-2 border-t-emerald-600 bg-emerald-50/40'
                  : isQualified
                  ? 'border-amber-400 border-t-2 border-t-amber-500 bg-amber-50/20'
                  : hasReplied
                  ? 'border-emerald-300 border-t-2 border-t-emerald-600 bg-white'
                  : 'border-zinc-200 hover:border-zinc-900 bg-white';

                return (
                  <article
                    key={lead.id}
                    className={`border p-4 transition-colors flex flex-col justify-between gap-3 ${cardAccent}`}
                  >
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-bold text-sm text-zinc-950 leading-snug line-clamp-1">
                            {lead.company_name}
                          </h3>
                          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0 text-zinc-400" />
                            <span className="truncate">
                              {lead.city || 'São Paulo'} · {lead.segment || 'Indústria'}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase border shrink-0 ${
                            isBeingTyped
                              ? 'bg-emerald-600 border-emerald-600 text-white animate-pulse'
                              : isQualified
                              ? 'bg-amber-50 border-amber-400 text-amber-800'
                              : hasReplied
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                              : isDisq
                              ? 'bg-zinc-100 border-zinc-300 text-zinc-500'
                              : 'bg-[#f5f5f3] border-zinc-200 text-zinc-700'
                          }`}
                        >
                          {isBeingTyped
                            ? 'Digitando'
                            : isQualified
                            ? 'Qualificado'
                            : hasReplied
                            ? 'Respondeu'
                            : getStatusLabelPt(lead.status)}
                        </span>
                      </div>

                      {/* Telefone + Cópia 1-Clique + Timestamp */}
                      <div className="bg-[#f5f5f3] border border-zinc-200 px-2.5 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <a
                            href={`https://wa.me/${lead.phone.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-xs font-bold text-zinc-900 hover:text-emerald-700 inline-flex items-center gap-1 tabular-nums"
                          >
                            <span>{formatPhoneDisplay(lead.phone)}</span>
                            <ExternalLink className="w-3 h-3 text-zinc-400" />
                          </a>
                          <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">
                            {lead.last_reply_at
                              ? `Resp. ${new Date(lead.last_reply_at).toLocaleDateString('pt-BR')} ${new Date(lead.last_reply_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                              : lead.dispatched_at
                              ? `Disp. ${new Date(lead.dispatched_at).toLocaleDateString('pt-BR')} ${new Date(lead.dispatched_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                              : `Cad. ${new Date(lead.created_at).toLocaleDateString('pt-BR')}`}
                          </div>
                        </div>
                        <CopyButton value={lead.phone} toastMessage="Telefone copiado" compact />
                      </div>

                      {lead.human_takeover && (
                        <span className="self-start font-mono text-[10px] font-bold uppercase bg-red-50 text-red-700 border border-red-300 px-2 py-0.5">
                          Operador no Controle (IA Pausada)
                        </span>
                      )}

                      {lead.qualification_notes && (
                        <p className="text-xs text-zinc-600 bg-[#fafaf9] border-l-2 border-zinc-400 pl-2.5 py-1 line-clamp-2 leading-relaxed">
                          {lead.qualification_notes}
                        </p>
                      )}
                    </div>

                    {/* Ações Fitts' Law (>= 40px) */}
                    <div className="pt-2.5 border-t border-zinc-100 flex items-center gap-1.5">
                      {lead.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleDispatchSingleLead(lead)}
                          disabled={dispatchingLeadId === lead.id}
                          className="btn-swiss min-h-[40px] px-3 py-1.5 bg-[#d9f500] hover:bg-[#cbe600] text-zinc-950 border border-zinc-950 font-mono text-[11px] font-bold uppercase flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>{dispatchingLeadId === lead.id ? '...' : 'Disparar'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playMechanicalClick('secondary');
                          setSelectedLeadForChat(lead);
                        }}
                        className="btn-swiss flex-1 min-h-[40px] px-3 py-1.5 bg-zinc-950 hover:bg-zinc-800 text-white font-mono text-[11px] font-semibold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#d9f500]" />
                        <span>Chat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleTakeover(lead)}
                        aria-label={
                          lead.human_takeover ? 'Devolver conversa para IA' : 'Assumir conversa'
                        }
                        title={
                          lead.human_takeover ? 'Devolver conversa para IA' : 'Assumir conversa (pausar IA)'
                        }
                        className={`btn-swiss min-h-[40px] min-w-[40px] p-2 border flex items-center justify-center cursor-pointer ${
                          lead.human_takeover
                            ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                            : 'bg-white text-zinc-700 border-zinc-300 hover:border-zinc-950'
                        }`}
                      >
                        <UserCheck className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteLead(lead)}
                        aria-label={`Excluir ${lead.company_name}`}
                        title="Excluir lead e histórico"
                        className="btn-swiss min-h-[40px] min-w-[40px] p-2 bg-white hover:bg-red-50 text-zinc-400 hover:text-red-600 border border-zinc-200 hover:border-red-300 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 5. CONSOLE DE AUDITORIA RECOLHÍVEL (TELEMETRIA TÉCNICA) */}
      <div className="bg-zinc-950 border border-zinc-900 text-zinc-100">
        <button
          type="button"
          onClick={() => setIsConsoleOpen((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-900 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Terminal className="w-4 h-4 text-[#d9f500] shrink-0" />
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-100 shrink-0">
              Console de Auditoria ({logs.length})
            </span>
            {!isConsoleOpen && logs[0] && (
              <span className="hidden sm:inline font-mono text-[11px] text-zinc-400 truncate">
                — {logs[0].details}
              </span>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${
              isConsoleOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isConsoleOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-zinc-800 font-mono text-xs space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar">
            {logs.length === 0 ? (
              <div className="text-zinc-500">Aguardando eventos do robô...</div>
            ) : (
              logs.map((log) => {
                const time = new Date(log.created_at).toLocaleTimeString('pt-BR');
                const isError = log.event_type === 'error';
                const isQual = log.event_type === 'qualified';
                const isDispatch = log.event_type === 'dispatch';

                return (
                  <div key={log.id} className="flex items-start gap-2 text-[11px] leading-relaxed">
                    <span className="text-zinc-500 shrink-0 tabular-nums">[{time}]</span>
                    <span
                      className={`shrink-0 uppercase font-bold ${
                        isError
                          ? 'text-red-400'
                          : isQual
                          ? 'text-amber-400'
                          : isDispatch
                          ? 'text-[#d9f500]'
                          : 'text-zinc-400'
                      }`}
                    >
                      {log.event_type}:
                    </span>
                    <span
                      className={
                        isError
                          ? 'text-red-300'
                          : isQual
                          ? 'text-amber-200 font-semibold'
                          : 'text-zinc-300'
                      }
                    >
                      {log.details}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* 6. MODAL DE CHAT COM O LEAD */}
      <AnimatePresence>
        {selectedLeadForChat && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-modal-title"
            className="fixed inset-0 z-50 bg-zinc-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setSelectedLeadForChat(null)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border-t-2 sm:border border-zinc-900 w-full max-w-2xl h-[90dvh] sm:h-[620px] flex flex-col shadow-2xl pb-safe"
            >
              {/* Header do Chat */}
              <div className="px-4 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-2 bg-[#fafaf9]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 bg-zinc-950 text-[#d9f500] flex items-center justify-center font-mono font-bold text-xs shrink-0">
                    {selectedLeadForChat.company_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 id="chat-modal-title" className="font-bold text-sm text-zinc-950 truncate">
                      {selectedLeadForChat.company_name}
                    </h3>
                    <p className="font-mono text-[11px] text-zinc-500 tabular-nums truncate">
                      {formatPhoneDisplay(selectedLeadForChat.phone)} · {selectedLeadForChat.city}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleTakeover(selectedLeadForChat)}
                    className={`min-h-[36px] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase border cursor-pointer ${
                      selectedLeadForChat.human_takeover
                        ? 'bg-red-50 text-red-700 border-red-300'
                        : 'bg-white text-zinc-700 border-zinc-300 hover:border-zinc-950'
                    }`}
                  >
                    {selectedLeadForChat.human_takeover ? 'Devolver IA' : 'Assumir'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecordReplyForm({ phone: selectedLeadForChat.phone, message: '' });
                      setIsRecordReplyModalOpen(true);
                    }}
                    className="hidden sm:inline-flex min-h-[36px] px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-300 font-mono text-[11px] font-semibold uppercase items-center cursor-pointer"
                  >
                    + Simular Resp.
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLead(selectedLeadForChat)}
                    aria-label="Excluir lead"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center bg-white hover:bg-red-50 text-zinc-400 hover:text-red-600 border border-zinc-200 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedLeadForChat(null)}
                    aria-label="Fechar chat"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-500 hover:text-zinc-950 border border-zinc-200 bg-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Briefing IA */}
              {selectedLeadForChat.qualification_notes && (
                <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-950">
                  <strong className="font-mono uppercase text-[10px] mr-1.5">Resumo IA:</strong>
                  {selectedLeadForChat.qualification_notes}
                </div>
              )}

              {/* Mensagens */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-[#f5f5f3] custom-scrollbar">
                {chatMessages.length === 0 ? (
                  <div className="text-center py-16 text-zinc-500 font-mono text-xs">
                    Nenhuma mensagem registrada para este lead.
                  </div>
                ) : (
                  chatMessages.map((msg) => {
                    const isLead = msg.sender === 'lead';
                    const isHuman = msg.sender === 'human';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isLead ? 'items-start' : 'items-end'}`}
                      >
                        <div
                          className={`max-w-[82%] p-3 border text-xs ${
                            isLead
                              ? 'bg-white text-zinc-900 border-zinc-200'
                              : isHuman
                              ? 'bg-amber-50 text-zinc-950 border-amber-300'
                              : 'bg-zinc-950 text-zinc-100 border-zinc-950'
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-1 font-mono text-[10px] opacity-70">
                            <span className="font-bold uppercase">
                              {isLead ? 'Lead' : isHuman ? 'Operador' : 'IA SDR'}
                            </span>
                            <span>·</span>
                            <span className="tabular-nums">
                              {new Date(msg.created_at).toLocaleTimeString('pt-BR')}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Input Manual */}
              <form
                onSubmit={handleSendManualMessage}
                className="p-3 border-t border-zinc-200 bg-white flex gap-2"
              >
                <input
                  type="text"
                  value={manualMessageText}
                  onChange={(e) => setManualMessageText(e.target.value)}
                  placeholder="Digite sua mensagem manual..."
                  className="flex-1 min-h-[44px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 text-xs text-zinc-950 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSendingManual || !manualMessageText.trim()}
                  className="btn-swiss min-h-[44px] px-4 bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-mono font-bold text-xs uppercase flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar</span>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 7. MODAL DE CONFIGURAÇÕES ORGANIZADO EM 4 ABAS INTERNAS */}
      <AnimatePresence>
        {isSettingsOpen && editSettings && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            className="fixed inset-0 z-50 bg-zinc-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsSettingsOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border-t-2 sm:border border-zinc-900 w-full max-w-3xl max-h-[92dvh] sm:max-h-[86vh] flex flex-col shadow-2xl pb-safe"
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between bg-[#fafaf9]">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-zinc-900" />
                  <h3 id="settings-modal-title" className="text-sm font-extrabold uppercase tracking-wider text-zinc-950">
                    Configurações da Automação
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  aria-label="Fechar configurações"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-500 hover:text-zinc-950 border border-zinc-200 bg-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Abas Internas do Modal de Configurações */}
              <div className="px-5 border-b border-zinc-200 bg-white flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { id: 'cadence', label: '01 Perfil & Cadência' },
                    { id: 'targets', label: '02 Alvos' },
                    { id: 'message', label: '03 Mensagem' },
                    { id: 'ai', label: '04 Cérebro IA' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSettingsTab(t.id)}
                    className={`relative min-h-[42px] px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wide shrink-0 cursor-pointer transition-colors ${
                      settingsTab === t.id
                        ? 'text-zinc-950 font-bold'
                        : 'text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    {t.label}
                    {settingsTab === t.id && (
                      <span className="absolute bottom-0 inset-x-0 h-[2px] bg-zinc-950" />
                    )}
                  </button>
                ))}
              </div>

              {/* Conteúdo da Aba Selecionada */}
              <div className="flex-1 p-5 overflow-y-auto space-y-5 text-xs custom-scrollbar">
                {/* ABA 01: PERFIL & CADÊNCIA */}
                {settingsTab === 'cadence' && (
                  <>
                    <div className="space-y-2.5">
                      <span className="font-mono text-[11px] font-bold uppercase text-zinc-700 block">
                        Perfil Operacional
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Gustavo */}
                        <div
                          className={`p-3.5 border flex flex-col justify-between gap-3 ${
                            editSettings.profile !== 'sergio'
                              ? 'border-zinc-950 bg-[#fafaf9]'
                              : 'border-zinc-200 bg-white'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-xs text-zinc-950">
                                Perfil Gustavo · Sites &amp; SEO
                              </span>
                              {editSettings.profile !== 'sergio' && (
                                <span className="font-mono text-[9px] bg-[#d9f500] text-zinc-950 font-bold px-1.5 py-0.5 uppercase">
                                  Ativo
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-500 mt-1">
                              Clínicas, escritórios e empresas locais para criação de sites e posicionamento em IA.
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200">
                            <button
                              type="button"
                              onClick={() => handleApplyProfilePresetToForm('gustavo')}
                              className="font-mono text-[11px] underline text-zinc-600 hover:text-zinc-950 cursor-pointer"
                            >
                              Carregar no form
                            </button>
                            <button
                              type="button"
                              disabled={isSwitchingProfile}
                              onClick={async () => {
                                await handleSwitchProfile('gustavo');
                                setIsSettingsOpen(false);
                              }}
                              className="min-h-[34px] px-3 py-1 bg-zinc-950 text-[#d9f500] font-mono text-[10px] font-bold uppercase cursor-pointer"
                            >
                              Ativar Agora
                            </button>
                          </div>
                        </div>

                        {/* Sérgio */}
                        <div
                          className={`p-3.5 border flex flex-col justify-between gap-3 ${
                            editSettings.profile === 'sergio'
                              ? 'border-amber-500 bg-amber-50/40'
                              : 'border-zinc-200 bg-white'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-xs text-zinc-950">
                                Perfil Sérgio · Sal Industrial
                              </span>
                              {editSettings.profile === 'sergio' && (
                                <span className="font-mono text-[9px] bg-amber-500 text-zinc-950 font-bold px-1.5 py-0.5 uppercase">
                                  Ativo
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-500 mt-1">
                              Indústrias químicas, laticínios, curtumes, frigoríficos e tratamento de água B2B.
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200">
                            <button
                              type="button"
                              onClick={() => handleApplyProfilePresetToForm('sergio')}
                              className="font-mono text-[11px] underline text-zinc-600 hover:text-zinc-950 cursor-pointer"
                            >
                              Carregar no form
                            </button>
                            <button
                              type="button"
                              disabled={isSwitchingProfile}
                              onClick={async () => {
                                await handleSwitchProfile('sergio');
                                setIsSettingsOpen(false);
                              }}
                              className="min-h-[34px] px-3 py-1 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-mono text-[10px] font-bold uppercase cursor-pointer"
                            >
                              Ativar Agora
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-200">
                      <div className="space-y-1">
                        <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                          Disparos / Dia
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={500}
                          value={
                            settingsDrafts.daily_limit !== undefined
                              ? settingsDrafts.daily_limit
                              : String(editSettings.daily_limit)
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            setSettingsDrafts((prev) => ({ ...prev, daily_limit: raw }));
                            const parsed = parseInt(raw, 10);
                            if (!Number.isNaN(parsed) && parsed > 0) {
                              setEditSettings({ ...editSettings, daily_limit: parsed });
                            }
                          }}
                          onBlur={() => {
                            const raw = settingsDrafts.daily_limit;
                            setSettingsDrafts((prev) => {
                              const n = { ...prev };
                              delete n.daily_limit;
                              return n;
                            });
                            const parsed =
                              raw !== undefined && raw.trim() !== ''
                                ? parseInt(raw, 10)
                                : editSettings.daily_limit;
                            setEditSettings({
                              ...editSettings,
                              daily_limit: Number.isNaN(parsed) || parsed < 1 ? 10 : Math.min(500, parsed),
                            });
                          }}
                          className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono font-bold tabular-nums focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                          Horário Início
                        </label>
                        <input
                          type="text"
                          value={editSettings.start_hour}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, start_hour: e.target.value })
                          }
                          placeholder="09:00"
                          className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono tabular-nums focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                          Horário Término
                        </label>
                        <input
                          type="text"
                          value={editSettings.end_hour}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, end_hour: e.target.value })
                          }
                          placeholder="17:30"
                          className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono tabular-nums focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                          Intervalo Mínimo (min)
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={180}
                          value={
                            settingsDrafts.min_interval_mins !== undefined
                              ? settingsDrafts.min_interval_mins
                              : String(editSettings.min_interval_mins)
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            setSettingsDrafts((prev) => ({ ...prev, min_interval_mins: raw }));
                            const parsed = parseInt(raw, 10);
                            if (!Number.isNaN(parsed) && parsed > 0) {
                              setEditSettings({ ...editSettings, min_interval_mins: parsed });
                            }
                          }}
                          onBlur={() => {
                            const raw = settingsDrafts.min_interval_mins;
                            setSettingsDrafts((prev) => {
                              const n = { ...prev };
                              delete n.min_interval_mins;
                              return n;
                            });
                            const parsed =
                              raw !== undefined && raw.trim() !== ''
                                ? parseInt(raw, 10)
                                : editSettings.min_interval_mins;
                            const safeVal = Number.isNaN(parsed) || parsed < 1 ? 15 : Math.min(180, parsed);
                            setEditSettings({
                              ...editSettings,
                              min_interval_mins: safeVal,
                              max_interval_mins: Math.max(safeVal, editSettings.max_interval_mins || 35),
                            });
                          }}
                          className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono font-bold tabular-nums focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                          Intervalo Máximo (min)
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={240}
                          value={
                            settingsDrafts.max_interval_mins !== undefined
                              ? settingsDrafts.max_interval_mins
                              : String(editSettings.max_interval_mins)
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            setSettingsDrafts((prev) => ({ ...prev, max_interval_mins: raw }));
                            const parsed = parseInt(raw, 10);
                            if (!Number.isNaN(parsed) && parsed > 0) {
                              setEditSettings({ ...editSettings, max_interval_mins: parsed });
                            }
                          }}
                          onBlur={() => {
                            const raw = settingsDrafts.max_interval_mins;
                            setSettingsDrafts((prev) => {
                              const n = { ...prev };
                              delete n.max_interval_mins;
                              return n;
                            });
                            const parsed =
                              raw !== undefined && raw.trim() !== ''
                                ? parseInt(raw, 10)
                                : editSettings.max_interval_mins;
                            const safeVal =
                              Number.isNaN(parsed) || parsed < 1
                                ? 35
                                : Math.max(editSettings.min_interval_mins || 1, Math.min(240, parsed));
                            setEditSettings({ ...editSettings, max_interval_mins: safeVal });
                          }}
                          className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono font-bold tabular-nums focus:outline-none"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 p-3 bg-[#fafaf9] border border-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editSettings.work_days_only}
                        onChange={(e) =>
                          setEditSettings({ ...editSettings, work_days_only: e.target.checked })
                        }
                        className="accent-zinc-950 w-4 h-4 cursor-pointer"
                      />
                      <span className="font-semibold text-zinc-800">
                        Operar apenas em dias úteis (Segunda a Sexta)
                      </span>
                    </label>
                  </>
                )}

                {/* ABA 02: ALVOS DE MINERAÇÃO */}
                {settingsTab === 'targets' && (
                  <div className="space-y-5">
                    <div className="space-y-2">
                      <label className="font-mono text-[11px] font-bold uppercase text-zinc-700 block">
                        Segmentos Alvo ({editSettings.target_segments.length})
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {editSettings.target_segments.map((seg) => (
                          <span
                            key={seg}
                            className="px-2.5 py-1 bg-[#f5f5f3] border border-zinc-300 text-zinc-900 font-mono text-[11px] flex items-center gap-1.5"
                          >
                            <span>{seg}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditSettings({
                                  ...editSettings,
                                  target_segments: editSettings.target_segments.filter((s) => s !== seg),
                                })
                              }
                              aria-label={`Remover segmento ${seg}`}
                              className="text-zinc-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newSegmentInput}
                          onChange={(e) => setNewSegmentInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newSegmentInput.trim()) {
                              e.preventDefault();
                              setEditSettings({
                                ...editSettings,
                                target_segments: [...editSettings.target_segments, newSegmentInput.trim()],
                              });
                              setNewSegmentInput('');
                            }
                          }}
                          placeholder="Adicionar segmento e pressionar Enter..."
                          className="flex-1 min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newSegmentInput.trim()) return;
                            setEditSettings({
                              ...editSettings,
                              target_segments: [...editSettings.target_segments, newSegmentInput.trim()],
                            });
                            setNewSegmentInput('');
                          }}
                          className="min-h-[42px] px-4 bg-zinc-950 text-[#d9f500] font-mono text-xs font-bold uppercase cursor-pointer"
                        >
                          Adicionar
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 pt-3 border-t border-zinc-200">
                      <label className="font-mono text-[11px] font-bold uppercase text-zinc-700 block">
                        Cidades / Regiões Alvo ({editSettings.target_cities.length})
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {editSettings.target_cities.map((cit) => (
                          <span
                            key={cit}
                            className="px-2.5 py-1 bg-[#f5f5f3] border border-zinc-300 text-zinc-900 font-mono text-[11px] flex items-center gap-1.5"
                          >
                            <span>{cit}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditSettings({
                                  ...editSettings,
                                  target_cities: editSettings.target_cities.filter((c) => c !== cit),
                                })
                              }
                              aria-label={`Remover cidade ${cit}`}
                              className="text-zinc-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newCityInput}
                          onChange={(e) => setNewCityInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newCityInput.trim()) {
                              e.preventDefault();
                              setEditSettings({
                                ...editSettings,
                                target_cities: [...editSettings.target_cities, newCityInput.trim()],
                              });
                              setNewCityInput('');
                            }
                          }}
                          placeholder="Adicionar cidade (ex: Campinas, SP)..."
                          className="flex-1 min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newCityInput.trim()) return;
                            setEditSettings({
                              ...editSettings,
                              target_cities: [...editSettings.target_cities, newCityInput.trim()],
                            });
                            setNewCityInput('');
                          }}
                          className="min-h-[42px] px-4 bg-zinc-950 text-[#d9f500] font-mono text-xs font-bold uppercase cursor-pointer"
                        >
                          Adicionar
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ABA 03: MENSAGEM INICIAL & COPYWRITING */}
                {settingsTab === 'message' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                      {COPYWRITING_PRESETS.map((preset) => {
                        const isCurrent =
                          editSettings.initial_message_template?.trim() === preset.template.trim();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              soundEngine.playTemplateFlash();
                              setEditSettings((prev) =>
                                prev ? { ...prev, initial_message_template: preset.template } : null
                              );
                            }}
                            className={`p-3 border text-left transition-colors cursor-pointer flex flex-col justify-between gap-1.5 ${
                              isCurrent
                                ? 'bg-[#f5f5f3] border-zinc-950'
                                : 'bg-white border-zinc-200 hover:border-zinc-900'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="font-mono text-[10px] uppercase text-zinc-500">
                                {preset.category}
                              </span>
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200">
                                {preset.badge}
                              </span>
                            </div>
                            <span className="font-bold text-xs text-zinc-950">{preset.title}</span>
                            <span className="text-[11px] text-zinc-500 line-clamp-2">
                              {preset.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-zinc-200">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <label className="font-mono text-[11px] font-bold uppercase text-zinc-700">
                          Texto do Disparo Outbound
                        </label>
                        <div className="flex items-center gap-1">
                          {(['{empresa}', '{cidade}', '{segmento}'] as const).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() =>
                                setEditSettings((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        initial_message_template: `${prev.initial_message_template?.trim() || ''} ${tag}`.trim(),
                                      }
                                    : null
                                )
                              }
                              className="px-2 py-1 bg-[#f5f5f3] hover:bg-[#d9f500] border border-zinc-300 font-mono text-[10px] font-semibold cursor-pointer"
                            >
                              +{tag}
                            </button>
                          ))}
                        </div>
                      </div>

                      <textarea
                        rows={4}
                        value={editSettings.initial_message_template}
                        onChange={(e) =>
                          setEditSettings({
                            ...editSettings,
                            initial_message_template: e.target.value,
                          })
                        }
                        className="w-full bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white p-3 font-mono text-xs leading-relaxed focus:outline-none"
                      />

                      <div className="bg-[#0b141a] p-3 border border-zinc-900">
                        <span className="font-mono text-[10px] text-zinc-400 uppercase flex items-center gap-1.5 mb-2">
                          <Smartphone className="w-3 h-3 text-[#25D366]" /> Prévia WhatsApp (Clínica Sorriso · Sorocaba, SP)
                        </span>
                        <div className="bg-[#005c4b] text-zinc-100 p-3 rounded-lg rounded-tr-none text-xs leading-relaxed">
                          <p className="whitespace-pre-wrap">
                            {(editSettings.initial_message_template || '')
                              .replace(/\{empresa\}/g, 'Clínica Sorriso')
                              .replace(/\{cidade\}/g, 'Sorocaba, SP')
                              .replace(/\{segmento\}/g, 'Clínica Médica')}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ABA 04: CÉREBRO IA & API */}
                {settingsTab === 'ai' && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="font-mono text-[11px] font-bold uppercase text-zinc-700 flex items-center gap-1.5">
                        <Bot className="w-3.5 h-3.5" />
                        <span>Instruções da IA SDR (Prompt &amp; Regras de Qualificação)</span>
                      </label>
                      <textarea
                        rows={7}
                        value={editSettings.ai_prompt || ''}
                        onChange={(e) =>
                          setEditSettings({ ...editSettings, ai_prompt: e.target.value })
                        }
                        placeholder="Instruções para atendimento e qualificação da IA SDR..."
                        className="w-full bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white p-3 font-mono text-xs leading-relaxed focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-zinc-200">
                      <label className="font-mono text-[11px] font-bold uppercase text-zinc-700 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Chave de API de IA (Gemini / OpenAI — Opcional)</span>
                      </label>
                      <input
                        type="password"
                        value={editSettings.ai_api_key || ''}
                        onChange={(e) =>
                          setEditSettings({ ...editSettings, ai_api_key: e.target.value })
                        }
                        placeholder="Cole sua API Key (AIzaSy... ou sk-...)"
                        className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono text-xs focus:outline-none"
                      />
                      <p className="text-[11px] text-zinc-500">
                        Se deixado em branco, o motor heurístico integrado realiza a qualificação em tempo real.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Rodapé Modal Configurações */}
              <div className="px-5 py-3.5 border-t border-zinc-200 bg-[#fafaf9] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="btn-swiss min-h-[42px] px-4 py-2 bg-white hover:bg-zinc-100 border border-zinc-300 text-zinc-700 font-mono text-xs font-semibold uppercase cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={isSavingSettings}
                  className="btn-swiss min-h-[42px] px-5 py-2 bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-mono font-bold text-xs uppercase flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSavingSettings ? 'Salvando...' : 'Salvar Alterações'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 8. MODAL: CADASTRAR LEAD MANUAL */}
      <AnimatePresence>
        {isManualLeadModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-lead-title"
            className="fixed inset-0 z-50 bg-zinc-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsManualLeadModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border-t-2 sm:border border-zinc-900 w-full max-w-md flex flex-col shadow-2xl pb-safe"
            >
              <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between bg-[#fafaf9]">
                <h3 id="manual-lead-title" className="text-sm font-extrabold uppercase tracking-wider text-zinc-950 flex items-center gap-2">
                  <Plus className="w-4 h-4" /> Cadastrar Lead na Automação
                </h3>
                <button
                  type="button"
                  onClick={() => setIsManualLeadModalOpen(false)}
                  aria-label="Fechar modal"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-500 hover:text-zinc-950 border border-zinc-200 bg-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => handleAddManualLead(e, false)} className="p-5 space-y-3.5 text-xs">
                <div className="space-y-1">
                  <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                    Nome da Empresa *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualLeadForm.company_name}
                    onChange={(e) =>
                      setManualLeadForm({ ...manualLeadForm, company_name: e.target.value })
                    }
                    placeholder="Ex: Laticínio Bela Vista"
                    className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                    Telefone / WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualLeadForm.phone}
                    onChange={(e) => setManualLeadForm({ ...manualLeadForm, phone: e.target.value })}
                    placeholder="Ex: (15) 99876-5432"
                    className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                      Cidade / UF
                    </label>
                    <input
                      type="text"
                      value={manualLeadForm.city}
                      onChange={(e) => setManualLeadForm({ ...manualLeadForm, city: e.target.value })}
                      placeholder="Sorocaba, SP"
                      className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                      Segmento
                    </label>
                    <input
                      type="text"
                      value={manualLeadForm.segment}
                      onChange={(e) =>
                        setManualLeadForm({ ...manualLeadForm, segment: e.target.value })
                      }
                      placeholder="Laticínios"
                      className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-zinc-200 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsManualLeadModalOpen(false)}
                    className="btn-swiss min-h-[42px] px-3.5 py-2 bg-white border border-zinc-300 text-zinc-700 font-mono text-xs font-semibold uppercase cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingManualLead}
                    className="btn-swiss min-h-[42px] px-4 py-2 bg-white hover:bg-zinc-100 border border-zinc-950 text-zinc-950 font-mono text-xs font-bold uppercase cursor-pointer"
                  >
                    Salvar Fila
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleAddManualLead(e, true)}
                    disabled={isSubmittingManualLead}
                    className="btn-swiss min-h-[42px] px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-mono text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{isSubmittingManualLead ? 'Enviando...' : 'Salvar & Disparar'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 9. MODAL: REGISTRAR / SIMULAR RESPOSTA DE LEAD */}
      <AnimatePresence>
        {isRecordReplyModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="record-reply-title"
            className="fixed inset-0 z-50 bg-zinc-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsRecordReplyModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border-t-2 sm:border border-zinc-900 w-full max-w-lg flex flex-col shadow-2xl pb-safe"
            >
              <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between bg-[#fafaf9]">
                <h3 id="record-reply-title" className="text-sm font-extrabold uppercase tracking-wider text-zinc-950 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Registrar Resposta do Lead</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsRecordReplyModalOpen(false)}
                  aria-label="Fechar modal de resposta"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-500 hover:text-zinc-950 border border-zinc-200 bg-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleRecordReplySubmit} className="p-5 space-y-4 text-xs">
                <p className="text-zinc-600 leading-relaxed">
                  Registre manualmente ou simule uma mensagem recebida no WhatsApp para testar a qualificação e réplica automática da IA SDR.
                </p>

                <div className="space-y-1">
                  <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                    Telefone / WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    value={recordReplyForm.phone}
                    onChange={(e) =>
                      setRecordReplyForm({ ...recordReplyForm, phone: e.target.value })
                    }
                    placeholder="Ex: 5516991440456"
                    className="w-full min-h-[42px] bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white px-3 py-2 font-mono focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-mono text-[11px] font-semibold uppercase text-zinc-600 block">
                    Mensagem Recebida *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={recordReplyForm.message}
                    onChange={(e) =>
                      setRecordReplyForm({ ...recordReplyForm, message: e.target.value })
                    }
                    placeholder="Ex: Olá, tenho interesse sim! Como funciona e qual o valor?"
                    className="w-full bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white p-3 focus:outline-none resize-none"
                  />
                </div>

                <div className="pt-2 border-t border-zinc-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsRecordReplyModalOpen(false)}
                    className="btn-swiss min-h-[42px] px-4 py-2 bg-white border border-zinc-300 text-zinc-700 font-mono text-xs font-semibold uppercase cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingReply}
                    className="btn-swiss min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-bold text-xs uppercase flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isSubmittingReply ? 'Processando...' : 'Confirmar & Notificar IA'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
