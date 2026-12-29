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
  AutomationProfileId,
  InterestLevel,
  AILearningSummary,
  Lead,
  IndustrialLead,
} from '@/types';
import { formatPhoneDisplay, isSamePhone } from '@/lib/phone';
import { soundEngine } from '@/lib/sound-effects';
import {
  AUTOMATION_PROFILES,
  ECOPREV_URL,
  resolveAutomationProfileId,
} from '@/lib/automationProfiles';
import { COMMERCIAL_SKILL_METADATA } from '@/lib/commercialSkill';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { CopyButton } from '@/components/ui/CopyButton';
import { BarrasRankingSvg } from '@/components/charts/PortalCharts';
import {
  getAutomationStatusVisual,
  getInterestLevelVisual,
  nomeProprio,
  pluralizar,
} from '@/lib/formatters';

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
    title: 'Social & Direto (Google e WhatsApp)',
    badge: '94% RESP.',
    description:
      'Abertura leve, humana e curta puxando assunto sem parecer robô ou textão.',
    template:
      'Opa, tudo bem? 😊 Aqui é da equipe do Gustavo.\n\nVi o trabalho da {empresa} em {cidade} e curti bastante! A gente ajuda empresas de {segmento} a aparecerem melhor no Google e trazerem mais clientes pro WhatsApp. É você que cuida dessa parte por aí?',
  },
  {
    id: 'short_question',
    category: 'Quebra de Padrão',
    title: 'Pergunta Curta & Social',
    badge: '96% RESP.',
    description:
      'Micro-validação bem natural que gera resposta rápida do decisor.',
    template:
      'E aí, tudo bem? 😊 Vi o contato da {empresa} aqui em {cidade}.\n\nVocês ainda estão pegando novos clientes de {segmento} esse mês?',
  },
  {
    id: 'competitor_alert',
    category: 'Competitividade',
    title: 'Toque Rápido (Google & IAs)',
    badge: '91% RESP.',
    description: 'Pede permissão de forma leve para mandar um print rápido de 1 minuto.',
    template:
      'Opa, tudo bem? Aqui é da equipe do Gustavo 😊\n\nDei uma olhada na {empresa} em {cidade} e vi uns concorrentes de {segmento} aparecendo na frente no Google e no ChatGPT. Posso te mandar um print rapidinho do que eu vi?',
  },
  {
    id: 'referral_partnership',
    category: 'Parceria',
    title: 'Bate-papo de Parceria',
    badge: '89% RESP.',
    description: 'Abertura leve e social perguntando sobre espaço para novas indicações.',
    template:
      'Oi, pessoal da {empresa}! Tudo bem? 😊\n\nAqui é da equipe do Gustavo. Volta e meia chega gente procurando {segmento} em {cidade} — vocês estão pegando clientes novos por aí ou falo com outra pessoa?',
  },
  {
    id: 'mobile_conversion',
    category: 'Conversão Mobile',
    title: 'Site & WhatsApp no Celular',
    badge: '87% RESP.',
    description: 'Mostra de forma simples como melhorar contatos pelo celular.',
    template:
      'Opa, tudo bem? 😊 Aqui é da equipe do Gustavo.\n\nOlhei o site da {empresa} no celular e vi um detalhe simples que pode trazer bem mais gente chamando no WhatsApp de vocês. Posso te mostrar rapidinho?',
  },
  {
    id: 'ecoprev_trabalhista_direto',
    category: 'EcoPrev · Trabalhista',
    title: 'Parceria Medicina Ocupacional (Social)',
    badge: 'TRABALHISTA',
    description:
      'Abertura curta, social e didática propondo parceria entre a clínica de medicina ocupacional e escritórios trabalhistas.',
    template: AUTOMATION_PROFILES.gustavo_ecoprev.initial_message_template,
  },
  {
    id: 'ecoprev_trabalhista_consultivo',
    category: 'EcoPrev · Trabalhista',
    title: 'EcoPrev Quebra-Gelo Super Curto',
    badge: 'SOCIAL',
    description:
      'Duas frases leves para puxar conversa natural antes de explicar a parceria e enviar o link.',
    template:
      'E aí, tudo bem? 😊 Aqui é da equipe do Gustavo, da Ecoclinic.\n\nVi que vocês atuam na área trabalhista em {cidade}. Hoje vocês já têm algum médico do trabalho parceiro pros laudos periciais e previdenciários?',
  },
  {
    id: 'ecoprev_trabalhista_com_link',
    category: 'EcoPrev · Trabalhista',
    title: 'Parceria EcoPrev (Com Link Curto)',
    badge: 'COM LINK',
    description:
      'Versão curta e didática já enviando o site da plataforma EcoPrev.',
    template:
      'Opa, tudo bem? 😊 Aqui é da equipe do Gustavo, da Ecoclinic.\n\nA gente tá fechando parceria com escritórios trabalhistas em {cidade} pra disponibilizar médicos do trabalho pra laudos periciais e previdenciários pelo EcoPrev (https://ecoprev-ecosafety-4rh1.vercel.app/). Vocês costumam precisar disso por aí?',
  },
  {
    id: 'industrial_quote',
    category: 'Pecuária & Sal (Sérgio)',
    title: 'Sal Pecuário & Fazendas (Direto & Social)',
    badge: 'MG · GO · MA',
    description: 'Abertura curta e natural para fazendas de gado, criação de boi e compradores de sal.',
    template: AUTOMATION_PROFILES.sergio.initial_message_template,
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
  const [isMiningQueue, setIsMiningQueue] = useState(false);
  const [miningProgressLabel, setMiningProgressLabel] = useState<string | null>(null);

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

  const localTypingLockRef = useRef<boolean>(false);
  const lastSettingsSaveAtRef = useRef<number>(0);
  const isSavingTargetsRef = useRef<boolean>(false);
  const [targetsSaveStatus, setTargetsSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const fetchStatus = useCallback(async () => {
    const requestStartedAt = Date.now();
    try {
      const res = await fetch('/api/automation/status', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const isStaleComparedToSave =
          isSavingTargetsRef.current || requestStartedAt < lastSettingsSaveAtRef.current;

        if (!isStaleComparedToSave && data.settings) {
          setSettings(data.settings);
        }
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
        if (data.currently_typing) {
          setCurrentlyTyping(data.currently_typing);
        } else if (!localTypingLockRef.current) {
          setCurrentlyTyping(null);
        }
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
        if (!isSettingsOpen && !isStaleComparedToSave && data.settings) {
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

  const lastChatMetaRef = useRef<{ phone: string; count: number }>({ phone: '', count: 0 });
  const selectedChatPhone = selectedLeadForChat?.phone || null;
  const isSelectedLeadTyping = Boolean(
    selectedLeadForChat &&
      ((currentlyTyping && isSamePhone(currentlyTyping.phone, selectedLeadForChat.phone)) ||
        isSendingManual)
  );

  const isAnyTyping = Boolean(currentlyTyping);
  useEffect(() => {
    fetchStatus();
    const pollMs = selectedChatPhone || isAnyTyping ? 2000 : 4500;
    const interval = setInterval(fetchStatus, pollMs);
    return () => clearInterval(interval);
  }, [fetchStatus, selectedChatPhone, isAnyTyping]);

  const fetchLeadMessages = useCallback(async (phone: string) => {
    try {
      const res = await fetch(`/api/automation/messages?phone=${encodeURIComponent(phone)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        const rawList: AutomationMessage[] = Array.isArray(data.messages) ? data.messages : [];
        const seenIds = new Set<string>();
        const cleanList = rawList.filter((m) => {
          if (!m || !m.id) return false;
          if (seenIds.has(m.id)) return false;
          seenIds.add(m.id);
          return true;
        });

        setChatMessages(cleanList);

        const prevMeta = lastChatMetaRef.current;
        const switchedChat = prevMeta.phone !== phone;
        const hasNewMessages = cleanList.length > prevMeta.count;
        lastChatMetaRef.current = { phone, count: cleanList.length };

        if (switchedChat || hasNewMessages) {
          setTimeout(() => {
            chatBottomRef.current?.scrollIntoView({ behavior: switchedChat ? 'auto' : 'smooth' });
          }, 80);
        }
      }
    } catch {
      // silencioso
    }
  }, []);

  useEffect(() => {
    if (!selectedChatPhone) {
      lastChatMetaRef.current = { phone: '', count: 0 };
      return;
    }
    fetchLeadMessages(selectedChatPhone);
    const interval = setInterval(() => fetchLeadMessages(selectedChatPhone), 2500);
    return () => clearInterval(interval);
  }, [selectedChatPhone, fetchLeadMessages]);

  useEffect(() => {
    if (!isSelectedLeadTyping) return;
    const timer = setTimeout(() => {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(timer);
  }, [isSelectedLeadTyping]);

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
    lastSettingsSaveAtRef.current = Date.now();
    try {
      const res = await fetch('/api/automation/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextState }),
      });
      if (res.ok) {
        const updated = await res.json();
        lastSettingsSaveAtRef.current = Date.now();
        setSettings(updated);
        setEditSettings(updated);
        toast({
          title: nextState ? 'Piloto Automático ativado' : 'Piloto Automático pausado',
          variant: nextState ? 'success' : 'info',
        });
        notifyTelemetryRefresh();
      }
    } catch {
      toast({ title: 'Falha ao alternar status do robô', variant: 'error' });
    }
  };

  const handleMineQueue = async () => {
    if (isMiningQueue || isCycling) return;
    soundEngine.playMechanicalClick('primary');
    setIsMiningQueue(true);
    const targetLimit = settings?.daily_limit || 10;
    setMiningProgressLabel(`Minerando (0/${targetLimit})...`);

    let totalMined = 0;
    let lastMessage = '';
    let finalPending = 0;

    try {
      const MAX_PASSES = 3;
      for (let pass = 1; pass <= MAX_PASSES; pass++) {
        const res = await fetch('/api/automation/run-cycle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force: true, mineOnly: true, skipSearch: false }),
        });
        const data = await res.json();
        const minedInPass = Number(data.minedCount || 0);
        totalMined += minedInPass;
        lastMessage = data.message || lastMessage;
        if (typeof data.pendingInQueue === 'number') {
          finalPending = data.pendingInQueue;
        }

        await fetchStatus();
        notifyTelemetryRefresh();

        const remaining = Number(data.remainingToMine || 0);
        if (remaining > 0 && minedInPass > 0 && pass < MAX_PASSES) {
          setMiningProgressLabel(`Minerando (${finalPending}/${targetLimit})...`);
          continue;
        }
        break;
      }

      if (totalMined > 0) {
        soundEngine.playSentNotification();
        toast({
          title: `${pluralizar(totalMined, 'novo contato minerado', 'novos contatos minerados')} para a fila`,
          description: lastMessage || `Fila atualizada (${finalPending} na fila · meta ${targetLimit}/dia).`,
          variant: 'success',
        });
      } else {
        toast({
          title: 'Fila verificada',
          description: lastMessage || `Fila já preparada para a meta de ${targetLimit}/dia.`,
          variant: 'info',
        });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro de rede';
      toast({ title: 'Erro ao minerar fila', description: msg, variant: 'error' });
    } finally {
      setMiningProgressLabel(null);
      setIsMiningQueue(false);
    }
  };

  const handleRunCycleNow = async (skipSearchParam?: boolean | React.MouseEvent) => {
    const hasPending = leads.some((l) => l.status === 'pending' && !l.dispatched_at);
    const skipSearch = typeof skipSearchParam === 'boolean' ? skipSearchParam : hasPending;
    soundEngine.playMechanicalClick('primary');
    setIsCycling(true);
    const nextPending = leads.find((l) => l.status === 'pending' && !l.dispatched_at);
    if (nextPending) {
      localTypingLockRef.current = true;
      setCurrentlyTyping({
        phone: nextPending.phone,
        company_name: nextPending.company_name,
        started_at: new Date().toISOString(),
        estimated_duration_sec: 25,
        message_preview: 'Digitando mensagem humanizada...',
      });
    }
    try {
      const res = await fetch('/api/automation/run-cycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true, skipSearch }),
      });
      const data = await res.json();
      if (data.leadDispatched) {
        const dispatched: AutomationLead = data.leadDispatched;
        setLeads((prev) =>
          prev.map((l) =>
            l.id === dispatched.id || isSamePhone(l.phone, dispatched.phone)
              ? { ...l, status: 'sent', dispatched_at: dispatched.dispatched_at || new Date().toISOString() }
              : l
          )
        );
      }
      toast({
        title: data.executed ? 'Disparo concluído' : 'Aviso do ciclo',
        description: data.message || (data.executed ? 'Ação concluída com sucesso.' : 'Nenhuma ação executada.'),
        variant: data.executed ? 'success' : 'info',
      });
      localTypingLockRef.current = false;
      await fetchStatus();
      notifyTelemetryRefresh();
    } catch (e: unknown) {
      localTypingLockRef.current = false;
      setCurrentlyTyping(null);
      const msg = e instanceof Error ? e.message : 'Erro de rede';
      toast({ title: 'Erro ao executar ciclo', description: msg, variant: 'error' });
    } finally {
      localTypingLockRef.current = false;
      setIsCycling(false);
    }
  };

  const handleDispatchSingleLead = async (lead: AutomationLead) => {
    soundEngine.playMechanicalClick('primary');
    setDispatchingLeadId(lead.id);
    localTypingLockRef.current = true;
    setCurrentlyTyping({
      phone: lead.phone,
      company_name: lead.company_name,
      started_at: new Date().toISOString(),
      estimated_duration_sec: 25,
      message_preview: 'Digitando mensagem humanizada...',
    });
    try {
      const res = await fetch('/api/automation/run-cycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true, skipSearch: true, targetLeadId: lead.id }),
      });
      const data = await res.json();
      if (data.executed) {
        const nowIso = data.leadDispatched?.dispatched_at || new Date().toISOString();
        setLeads((prev) =>
          prev.map((l) =>
            l.id === lead.id || isSamePhone(l.phone, lead.phone)
              ? { ...l, status: 'sent', dispatched_at: nowIso }
              : l
          )
        );
        soundEngine.playSentNotification();
        toast({
          title: `Disparo enviado para ${lead.company_name}`,
          description: 'Status movido para Disparado (aguardando resposta).',
          variant: 'success',
        });
      } else {
        toast({
          title: 'Disparo não realizado',
          description: data.message || data.error || 'Verifique a conexão WhatsApp.',
          variant: 'warning',
        });
      }
      localTypingLockRef.current = false;
      await fetchStatus();
      notifyTelemetryRefresh();
    } catch (err: unknown) {
      localTypingLockRef.current = false;
      setCurrentlyTyping(null);
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Erro no disparo', description: msg, variant: 'error' });
    } finally {
      localTypingLockRef.current = false;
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
    const repliedLead = leads.find((l) => isSamePhone(l.phone, recordReplyForm.phone.trim()));
    if (repliedLead) {
      localTypingLockRef.current = true;
      setCurrentlyTyping({
        phone: repliedLead.phone,
        company_name: repliedLead.company_name,
        started_at: new Date().toISOString(),
        estimated_duration_sec: 25,
        message_preview: 'IA SDR digitando resposta...',
      });
    }
    try {
      const res = await fetch('/api/whatsapp/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: recordReplyForm.phone.trim(),
          message: recordReplyForm.message.trim(),
          simulated: true,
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
        localTypingLockRef.current = false;
        await fetchStatus();
        notifyTelemetryRefresh();
        const target = leads.find((l) => isSamePhone(l.phone, repliedPhone));
        if (target) {
          setSelectedLeadForChat(target);
          fetchLeadMessages(target.phone);
        }
      } else {
        localTypingLockRef.current = false;
        setCurrentlyTyping(null);
        toast({
          title: 'Erro ao registrar resposta',
          description: data.error || 'Falha no webhook',
          variant: 'error',
        });
      }
    } catch (err: unknown) {
      localTypingLockRef.current = false;
      setCurrentlyTyping(null);
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Falha de comunicação', description: msg, variant: 'error' });
    } finally {
      localTypingLockRef.current = false;
      setIsSubmittingReply(false);
    }
  };

  const dedupeTargetItems = (items: string[]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of items) {
      const clean = raw.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  };

  const splitBulkTargetInput = (rawInput: string) =>
    rawInput
      .split(/[;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const persistTargetsImmediately = async (nextSegments: string[], nextCities: string[]) => {
    if (!editSettings) return;
    const cleanSegments = dedupeTargetItems(nextSegments);
    const cleanCities = dedupeTargetItems(nextCities);

    // Atualização otimista imediata no formulário e no estado principal
    setEditSettings((prev) =>
      prev
        ? { ...prev, target_segments: cleanSegments, target_cities: cleanCities }
        : prev
    );
    setSettings((prev) =>
      prev
        ? { ...prev, target_segments: cleanSegments, target_cities: cleanCities }
        : prev
    );

    isSavingTargetsRef.current = true;
    lastSettingsSaveAtRef.current = Date.now();
    setTargetsSaveStatus('saving');

    try {
      const res = await fetch('/api/automation/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: editSettings.profile,
          target_segments: cleanSegments,
          target_cities: cleanCities,
        }),
      });
      if (res.ok) {
        const savedData: AutomationSettings = await res.json();
        lastSettingsSaveAtRef.current = Date.now();
        setSettings(savedData);
        setEditSettings((prev) =>
          prev
            ? {
                ...prev,
                target_segments: savedData.target_segments,
                target_cities: savedData.target_cities,
                targets_by_profile: savedData.targets_by_profile,
              }
            : savedData
        );
        setTargetsSaveStatus('saved');
      } else {
        setTargetsSaveStatus('error');
        toast({ title: 'Não foi possível salvar os alvos', variant: 'error' });
      }
    } catch {
      setTargetsSaveStatus('error');
      toast({ title: 'Falha de conexão ao salvar os alvos', variant: 'error' });
    } finally {
      isSavingTargetsRef.current = false;
    }
  };

  const handleSaveSettings = async () => {
    if (!editSettings) return;
    soundEngine.playMechanicalClick('primary');
    setIsSavingSettings(true);
    isSavingTargetsRef.current = true;
    lastSettingsSaveAtRef.current = Date.now();
    try {
      const finalSegments = dedupeTargetItems([
        ...editSettings.target_segments,
        ...splitBulkTargetInput(newSegmentInput),
      ]);
      const finalCities = dedupeTargetItems([
        ...editSettings.target_cities,
        ...splitBulkTargetInput(newCityInput),
      ]);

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
        const data: AutomationSettings = await res.json();
        lastSettingsSaveAtRef.current = Date.now();
        soundEngine.playSentNotification();
        setSettings(data);
        setEditSettings(data);
        setNewSegmentInput('');
        setNewCityInput('');
        setTargetsSaveStatus('saved');
        fetch('/api/whatsapp/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ daily_limit: data.daily_limit }),
        }).catch(() => {});
        setIsSettingsOpen(false);

        const currentPending = leads.filter((l) => l.status === 'pending' && !l.dispatched_at).length;
        const currentDispatched = metrics?.dispatchedToday ?? 0;
        const needsMoreInQueue = (data.daily_limit || 10) > currentPending + currentDispatched;

        toast({
          title: 'Configurações e alvos salvos',
          description: `${data.target_segments.length} seg · ${data.target_cities.length} cidades · Meta ${data.daily_limit}/dia${
            data.is_active && needsMoreInQueue ? ' · Completando fila...' : ''
          }`,
          variant: 'success',
        });

        // Em produção serverless (Vercel), dispara mineração em HTTP real caso o robô esteja ativo e falte preencher a fila
        if (data.is_active && needsMoreInQueue) {
          fetch('/api/automation/run-cycle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ force: false, mineOnly: true, skipSearch: false }),
          })
            .then(() => fetchStatus())
            .catch(() => {});
        }
        notifyTelemetryRefresh();
      } else {
        toast({ title: 'Erro ao salvar configurações', variant: 'error' });
      }
    } catch {
      toast({ title: 'Falha de conexão ao salvar configurações', variant: 'error' });
    } finally {
      isSavingTargetsRef.current = false;
      setIsSavingSettings(false);
    }
  };

  const handleSwitchProfile = async (profileId: AutomationProfileId) => {
    soundEngine.playMechanicalClick('primary');
    setIsSwitchingProfile(true);
    isSavingTargetsRef.current = true;
    lastSettingsSaveAtRef.current = Date.now();
    try {
      const res = await fetch('/api/automation/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: profileId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        lastSettingsSaveAtRef.current = Date.now();
        soundEngine.playTemplateFlash();
        setSettings(data.settings);
        setEditSettings(data.settings);
        setTargetsSaveStatus('idle');
        toast({
          title: `Perfil ativo: ${data.profile_details.name}`,
          description: `Alvos carregados (${data.settings.target_segments.length} seg · ${data.settings.target_cities.length} cidades).`,
          variant: 'success',
        });
        notifyTelemetryRefresh();
      } else {
        toast({ title: 'Erro ao alternar perfil', description: data.error, variant: 'error' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Falha ao alternar perfil', description: msg, variant: 'error' });
    } finally {
      isSavingTargetsRef.current = false;
      setIsSwitchingProfile(false);
    }
  };

  const handleApplyProfilePresetToForm = (profileId: AutomationProfileId) => {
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

  const handleReclassifyLead = async (
    lead: AutomationLead,
    nextStatus: AutomationLeadStatus,
    nextInterest: InterestLevel,
    label: string
  ) => {
    soundEngine.playMechanicalClick('secondary');
    try {
      const res = await fetch('/api/automation/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: lead.id,
          phone: lead.phone,
          status: nextStatus,
          interest_level: nextInterest,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.lead) {
        const updatedLead: AutomationLead = data.lead;
        setLeads((prev) =>
          prev.map((l) => (l.id === lead.id || isSamePhone(l.phone, lead.phone) ? updatedLead : l))
        );
        if (selectedLeadForChat && (selectedLeadForChat.id === lead.id || isSamePhone(selectedLeadForChat.phone, lead.phone))) {
          setSelectedLeadForChat(updatedLead);
        }
        toast({
          title: `Lead classificado como ${label}`,
          description: `${nomeProprio(lead.company_name)} atualizado no pipeline.`,
          variant: 'success',
        });
        notifyTelemetryRefresh();
      } else {
        toast({ title: 'Erro ao classificar lead', description: data.error, variant: 'error' });
      }
    } catch {
      toast({ title: 'Falha de conexão ao classificar lead', variant: 'error' });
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
        const data = await res.json().catch(() => null);
        soundEngine.playSentNotification();
        setManualMessageText('');
        if (data?.lead) {
          const updatedLead: AutomationLead = data.lead;
          setLeads((prev) =>
            prev.map((l) =>
              l.id === updatedLead.id || isSamePhone(l.phone, updatedLead.phone) ? updatedLead : l
            )
          );
          setSelectedLeadForChat(updatedLead);
        }
        await fetchLeadMessages(selectedLeadForChat.phone);
        await fetchStatus();
        notifyTelemetryRefresh();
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
      // Leads ainda "Na fila" ('pending' sem disparo) pertencem sempre à fila ativa de Hoje
      if (filter === 'today' && lead.status === 'pending' && !lead.dispatched_at && !lead.last_reply_at) {
        return true;
      }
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
      const isPendingQueue = l.status === 'pending' && !l.dispatched_at && !l.last_reply_at;
      const raw = getLeadEffectiveDate(l);
      if (!raw) {
        if (isPendingQueue) today++;
        continue;
      }
      const d = new Date(raw);
      if (isNaN(d.getTime())) continue;
      const str = getLocalDateString(d);
      if (str === todayStr || isPendingQueue) today++;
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
      const isSentOnly = !isDisq && !isQual && !isChat && (lead.status === 'sent' || Boolean(lead.dispatched_at));
      const isPending = !isDisq && !isQual && !isChat && !isSentOnly && lead.status === 'pending';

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
  const totalPendingInQueue = useMemo(
    () => leads.filter((l) => matchesKanbanStage(l, 'pending')).length,
    [leads, matchesKanbanStage]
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
  const leadsDispatchedToday = metrics?.dispatchedToday ?? 0;
  const dailyQuota = settings?.daily_limit || 10;
  const queueDeficit = Math.max(0, dailyQuota - (leadsDispatchedToday + totalPendingInQueue));
  const intelligenceLevel = aiLearning?.intelligenceLevel ?? 20;

  const rankingChartItems = useMemo(
    () =>
      (aiLearning?.topSegments || []).map((seg) => ({
        rotulo: nomeProprio(seg.segment),
        valor: seg.priorityScore,
        detalhe: `${pluralizar(seg.dispatchedCount, 'abordado')} · ${pluralizar(seg.repliedCount, 'resposta')} (${seg.replyRate}%) · ${pluralizar(seg.qualifiedCount, 'qualificado')}`,
      })),
    [aiLearning]
  );

  const activeProfileId = resolveAutomationProfileId(settings?.profile);

  return (
    <div className="flex flex-col gap-5">
      {/* 1. CABEÇALHO DE COMANDO UNIFICADO */}
      <div className="pt-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 min-w-0">
          {/* Chave Mestra do Robô */}
          <button
            type="button"
            onClick={toggleMasterSwitch}
            disabled={isLoading}
            aria-pressed={Boolean(settings?.is_active)}
            className={`pt-btn min-h-[48px] px-5 py-2.5 rounded-[12px] font-semibold text-sm flex items-center justify-center gap-2.5 border transition-colors cursor-pointer shrink-0 ${
              settings?.is_active
                ? 'bg-[#0f6b43] text-white border-[#0f6b43] hover:bg-[#0c4f36]'
                : 'bg-[#f6f9f7] text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43] hover:text-[#0a3d2a]'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                settings?.is_active ? 'bg-[#7fe0b0] animate-pulse' : 'bg-[#94a39a]'
              }`}
            />
            <span>{settings?.is_active ? 'Robô ativo' : 'Robô pausado'}</span>
            {settings?.is_active ? (
              <Play className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Pause className="w-3.5 h-3.5 fill-current" />
            )}
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-[#5e6e64]">
                Piloto Automático e IA SDR
              </span>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  activeProfileId === 'sergio'
                    ? 'bg-[#fdf6e7] text-[#7a4b06] border-[#f2d9a2]'
                    : activeProfileId === 'gustavo_ecoprev'
                      ? 'bg-[#edf4fd] text-[#1d4c91] border-[#c9ddf8]'
                      : 'bg-[#e3f1e8] text-[#0a3d2a] border-[#b8dec9]'
                }`}
              >
                {AUTOMATION_PROFILES[activeProfileId].shortLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#5e6e64] mt-1 tabular-nums">
              <span>
                Expediente:{' '}
                <strong className="font-mono text-[#111815]">
                  {settings?.start_hour || '09:00'}–{settings?.end_hour || '17:30'}
                </strong>
              </span>
              <span aria-hidden="true" className="text-[#cdd9d1]">·</span>
              <span>
                Meta: <strong className="font-mono text-[#111815]">{dailyQuota}/dia</strong>
              </span>
              <span aria-hidden="true" className="text-[#cdd9d1]">·</span>
              <span>
                Minerados hoje:{' '}
                <strong className="font-mono text-[#111815]">{metrics?.minedToday || 0}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Barra Única de Ações do Comando */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRunCycleNow()}
            disabled={isCycling || isMiningQueue}
            className="pt-btn flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Disparar imediatamente para o próximo contato da fila (ou minerar se a fila estiver vazia)"
          >
            <Zap className={`w-3.5 h-3.5 shrink-0 ${isCycling ? 'animate-spin' : ''}`} />
            <span>{isCycling ? 'Disparando...' : 'Disparar agora'}</span>
          </button>

          <button
            type="button"
            onClick={handleMineQueue}
            disabled={isMiningQueue || isCycling}
            className="pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#f1f8f3] hover:bg-[#e3f1e8] text-[#0a3d2a] border border-[#b8dec9] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            title={`Minerar contatos até preencher a fila conforme a meta diária (${dailyQuota}/dia)`}
          >
            <Search className={`w-3.5 h-3.5 shrink-0 ${isMiningQueue ? 'animate-pulse' : ''}`} />
            <span>
              {miningProgressLabel ||
                (queueDeficit > 0 ? `Minerar fila (+${queueDeficit})` : 'Minerar fila')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playMechanicalClick('secondary');
              setIsManualLeadModalOpen(true);
            }}
            className="pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] bg-white hover:bg-[#f1f8f3] text-[#2b3a31] border border-[#cdd9d1] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo lead</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playMechanicalClick('secondary');
              const lastLead = leads.find((l) => l.status === 'sent' || l.status === 'chatting') || leads[0];
              setRecordReplyForm({ phone: lastLead?.phone || '', message: '' });
              setIsRecordReplyModalOpen(true);
            }}
            className="pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#e3f1e8] hover:bg-[#d2e9db] text-[#0a3d2a] border border-[#b8dec9] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Registrar ou simular resposta de contato recebida no WhatsApp"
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
            className="pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] bg-white hover:bg-[#0a3d2a] text-[#2b3a31] hover:text-white border border-[#cdd9d1] hover:border-[#0a3d2a] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
            className={`pt-btn min-h-[44px] min-w-[44px] p-2 rounded-[10px] border flex items-center justify-center cursor-pointer ${
              isSoundMuted
                ? 'bg-white text-[#5e6e64] border-[#cdd9d1] hover:text-[#111815]'
                : 'bg-[#e3f1e8] text-[#0f6b43] border-[#b8dec9]'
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
            className="pt-btn min-h-[44px] min-w-[44px] p-2 rounded-[10px] bg-white hover:bg-[#f1f8f3] text-[#2b3a31] border border-[#cdd9d1] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BANNER DE IMPORTAÇÃO QUANDO EXISTEM LEADS EXTRAÍDOS NAS OUTRAS ABAS */}
      {initialLeads && initialLeads.length > 0 && (
        <div className="bg-[#f1f8f3] border border-[#b8dec9] rounded-[16px] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0f6b43] shrink-0" />
            <p className="text-xs sm:text-sm text-[#0a3d2a]">
              <strong>{pluralizar(initialLeads.length, 'contato com WhatsApp', 'contatos com WhatsApp')}</strong> disponíveis da sua última busca para importar na esteira da IA.
            </p>
          </div>
          <button
            type="button"
            onClick={handleImportInitialLeads}
            disabled={isImporting}
            className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isImporting ? 'Importando...' : `Importar ${initialLeads.length} contatos`}
          </button>
        </div>
      )}

      {/* 2. FAIXA OPERACIONAL: PRÓXIMO DISPARO / DIGITAÇÃO AO VIVO + CÉREBRO IA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card Esquerdo (7 cols): Digitação Ao Vivo OU Programação do Próximo Disparo */}
        <div className="lg:col-span-7 pt-card p-4 sm:p-5 flex flex-col justify-between gap-3">
          {currentlyTyping ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#e3f1e8] border border-[#b8dec9] border-l-4 border-l-[#0f6b43] rounded-[14px] p-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1e9e63] animate-ping shrink-0" />
                  <span className="text-xs font-semibold text-[#0a3d2a]">
                    Digitando em tempo real (proteção anti-ban)
                  </span>
                </div>
                <p className="text-sm font-semibold text-[#111815] mt-1 truncate">
                  {nomeProprio(currentlyTyping.company_name)} ·{' '}
                  <span className="font-mono text-[#0f6b43] tabular-nums">
                    {formatPhoneDisplay(currentlyTyping.phone)}
                  </span>
                </p>
                {currentlyTyping.message_preview && (
                  <p className="text-xs text-[#5e6e64] italic mt-0.5 line-clamp-1">
                    &ldquo;{currentlyTyping.message_preview}...&rdquo;
                  </p>
                )}
              </div>
              <div className="inline-flex items-center gap-1.5 bg-[#0a3d2a] text-[#7fe0b0] px-3 py-1.5 rounded-full font-mono text-xs font-semibold shrink-0 self-start sm:self-center">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7fe0b0] animate-sine-dot-1" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#7fe0b0] animate-sine-dot-2" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#7fe0b0] animate-sine-dot-3" />
                <span className="ml-1">Enviando</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-[12px] bg-[#f1f8f3] border border-[#b8dec9] flex items-center justify-center text-[#0f6b43] shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium text-[#5e6e64]">
                      Próximo disparo agendado
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                        nextSchedule?.is_window_active
                          ? 'bg-[#e3f1e8] border-[#b8dec9] text-[#0a3d2a]'
                          : 'bg-[#fdf6e7] border-[#f2d9a2] text-[#7a4b06]'
                      }`}
                    >
                      {nextSchedule?.is_window_active ? '✓ Expediente ativo' : '! Janela pausada'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2.5 mt-1.5 flex-wrap">
                    <span className="font-mono text-2xl font-semibold text-[#111815] tabular-nums leading-none">
                      {nextSchedule?.formatted_time || '09:00:00'}
                    </span>
                    {liveCountdown !== null && liveCountdown > 0 && (
                      <span className="font-mono text-xs font-semibold text-[#0a3d2a] bg-[#f1f8f3] border border-[#b8dec9] px-2.5 py-0.5 rounded-full tabular-nums">
                        em {formattedCountdown}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#5e6e64] mt-1.5 line-clamp-1">
                    {nextSchedule?.reason || 'Intervalo inteligente anti-ban entre envios.'}
                  </p>
                </div>
              </div>

              <div className="sm:border-l sm:border-[#e1e8e3] sm:pl-4 min-w-0 sm:max-w-[235px]">
                <span className="text-[11px] font-medium text-[#5e6e64] block">
                  Próximo da fila
                </span>
                {nextSchedule?.next_lead ? (
                  <>
                    <p className="text-sm font-semibold text-[#111815] truncate mt-0.5">
                      {nomeProprio(nextSchedule.next_lead.company_name)}
                    </p>
                    <p className="font-mono text-[11px] text-[#5e6e64] tabular-nums truncate mt-0.5">
                      {formatPhoneDisplay(nextSchedule.next_lead.phone)} ·{' '}
                      {nomeProprio(nextSchedule.next_lead.city || 'SP')}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[#5e6e64] mt-0.5">
                    Fila vazia — mineração automática pronta.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Card Direito (5 cols): Resumo do Cérebro Evolutivo da IA */}
        <div className="lg:col-span-5 pt-card p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-[#0f6b43] shrink-0" />
                <span className="text-sm font-semibold text-[#111815]">
                  Cérebro evolutivo IA
                </span>
              </div>
              <p className="text-xs text-[#5e6e64] mt-1 tabular-nums">
                {pluralizar(aiLearning?.totalInteractionsAnalyzed ?? 0, 'interação', 'interações')} ·{' '}
                {pluralizar(aiLearning?.winningPatternsCount ?? 0, 'padrão vencedor', 'padrões vencedores')} ·{' '}
                {pluralizar(aiLearning?.humanStyleCount ?? 0, 'estilo humano', 'estilos humanos')}
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-[#0a3d2a] bg-[#e3f1e8] border border-[#b8dec9] px-2.5 py-0.5 rounded-full tabular-nums shrink-0">
              {intelligenceLevel}%
            </span>
          </div>

          <div className="space-y-3">
            <progress
              className="pt-progress w-full"
              value={Math.min(100, intelligenceLevel)}
              max={100}
              aria-label="Nível de aprendizado do cérebro evolutivo da IA"
            />

            <button
              type="button"
              aria-expanded={isBrainExpanded}
              onClick={() => {
                soundEngine.playMechanicalClick('secondary');
                setIsBrainExpanded((prev) => !prev);
              }}
              className="pt-btn w-full min-h-[40px] px-3.5 py-1.5 rounded-[10px] bg-[#f6f9f7] hover:bg-[#e3f1e8] text-[#0a3d2a] border border-[#cdd9d1] hover:border-[#0f6b43] text-xs font-semibold flex items-center justify-between cursor-pointer"
            >
              <span>
                {isBrainExpanded
                  ? 'Ocultar aprendizados e ranking'
                  : 'Explorar aprendizados e ensinar IA'}
              </span>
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
            className="overflow-hidden pt-card border-[#b8dec9] p-4 sm:p-5 space-y-4"
          >
            {/* Skill Comercial Ativa (Persuasão Discreta) */}
            <div className="rounded-[14px] border border-[#b8dec9] bg-[#f1f8f3] p-3.5 sm:p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[#0a3d2a] flex items-center gap-1.5">
                  <Sparkles size={14} className="text-[#0f6b43] shrink-0" />
                  <span>{COMMERCIAL_SKILL_METADATA.name}</span>
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-[#0f6b43] border border-[#b8dec9]">
                  Ativa automaticamente na IA SDR
                </span>
              </div>
              <p className="text-[11px] text-[#2b3a31] leading-relaxed">
                {activeProfileId === 'sergio'
                  ? 'Usa de forma sutil e consultiva (máx. 1 argumento por mensagem, sem pressionar) os diferenciais do sal marinho e sal mineral branco direto de Mossoró - RN: maior polo salineiro do Brasil (+95%), altíssima pureza por evaporação solar, alto valor nutricional pro rebanho, constância na entrega e compra direta sem atravessadores.'
                  : 'Conduz conversas com persuasão discreta e consultiva: responde primeiro a dúvida do contato, encaixa no máximo 1 micro-prova de valor por turno e respeita recusas com elegância.'}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {COMMERCIAL_SKILL_METADATA.principles.slice(0, 4).map((rule) => (
                  <span
                    key={rule}
                    className="text-[10px] bg-white/90 text-[#2b3a31] border border-[#d6e7dd] px-2 py-0.5 rounded-full"
                  >
                    ✓ {rule}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Ranking Adaptativo com Gráfico BarrasRankingSvg + Ver em tabela */}
              <div className="border border-[#e1e8e3] rounded-[14px] p-4 space-y-3 bg-[#f6f9f7]">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815] flex items-center gap-1.5">
                    <Target size={14} className="text-[#0f6b43]" /> Ranking adaptativo de nichos
                  </span>
                  <span className="text-[11px] font-medium text-[#5e6e64]">Prioridade IA</span>
                </div>
                <div className="max-h-72 overflow-y-auto pr-1 custom-scrollbar">
                  <BarrasRankingSvg
                    itens={rankingChartItems}
                    unidade="pts"
                    vazioTexto="Os scores por segmento aparecem automaticamente conforme os leads respondem."
                  />
                </div>
              </div>

              {/* Sub-Queries Expandidas */}
              <div className="border border-[#e1e8e3] rounded-[14px] p-4 space-y-3 bg-[#f6f9f7]">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815] flex items-center gap-1.5">
                    <Sparkles size={14} className="text-[#0f6b43]" /> Rotação anti-repetição de buscas
                  </span>
                  <span className="text-[11px] font-medium text-[#5e6e64]">Sub-queries</span>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1 custom-scrollbar">
                  {(aiLearning?.activeQueryExpansions || []).length === 0 ? (
                    <p className="text-xs text-[#5e6e64] py-4">
                      Nenhuma expansão de busca registrada ainda.
                    </p>
                  ) : (
                    (aiLearning?.activeQueryExpansions || []).map((exp) => (
                      <div
                        key={exp.baseSegment}
                        className="bg-white border border-[#e1e8e3] rounded-[10px] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[#5e6e64] truncate">{nomeProprio(exp.baseSegment)}</span>
                        <span className="font-mono text-[11px] text-[#0f6b43] font-semibold truncate">
                          → &ldquo;{exp.nextExpandedQuery}&rdquo; (#{exp.variantIndex + 1})
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Lições Aprendidas */}
              <div className="border border-[#e1e8e3] rounded-[14px] p-4 space-y-3 bg-[#f6f9f7]">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815]">
                    Lições aprendidas ativas
                  </span>
                  <span className="font-mono text-[11px] text-[#5e6e64] tabular-nums">
                    {pluralizar(aiLearning?.recentInsights?.length || 0, 'registrada')}
                  </span>
                </div>
                {!aiLearning?.recentInsights || aiLearning.recentInsights.length === 0 ? (
                  <p className="text-xs text-[#5e6e64] py-4 text-center">
                    Padrões vencedores aparecem automaticamente conforme os contatos respondem ou você atua no chat.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                    {aiLearning.recentInsights.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white border border-[#e1e8e3] rounded-[12px] p-3 text-xs flex items-start justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                            <span className="px-2 py-0.5 rounded-full bg-[#e3f1e8] border border-[#b8dec9] font-semibold text-[#0a3d2a]">
                              {item.type === 'winning_dialog'
                                ? 'Conversão'
                                : item.type === 'human_style'
                                ? 'Estilo humano'
                                : item.type === 'custom_rule'
                                ? 'Regra ensinada'
                                : 'Insight'}
                            </span>
                            <span className="text-[#5e6e64]">{nomeProprio(item.segment)}</span>
                          </div>
                          <p className="text-[#111815] text-xs leading-snug">{item.lesson}</p>
                          {item.effectiveResponse && (
                            <p className="text-[11px] text-[#0f6b43] italic">
                              Modelo: &ldquo;{item.effectiveResponse}&rdquo;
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
                          className="p-1.5 rounded-[8px] text-[#5e6e64] hover:text-[#cf4a48] hover:bg-[#fdeeee] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Ensinar Nova Diretriz */}
              <div className="border border-[#e1e8e3] rounded-[14px] p-4 space-y-3 bg-[#f6f9f7]">
                <div className="pb-2.5 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815]">
                    Ensinar nova diretriz permanente
                  </span>
                </div>
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={customRuleSegment}
                    onChange={(e) => setCustomRuleSegment(e.target.value)}
                    placeholder="Segmento (ou deixe vazio para todos)"
                    className="w-full min-h-[42px] rounded-[10px] bg-white border border-[#cdd9d1] focus:border-[#0f6b43] px-3 py-1.5 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customRuleLesson}
                    onChange={(e) => setCustomRuleLesson(e.target.value)}
                    placeholder="Regra (ex: Pedido mínimo é de 1 tonelada)"
                    className="w-full min-h-[42px] rounded-[10px] bg-white border border-[#cdd9d1] focus:border-[#0f6b43] px-3 py-1.5 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customRuleReply}
                    onChange={(e) => setCustomRuleReply(e.target.value)}
                    placeholder="Exemplo de resposta ideal (opcional)"
                    className="w-full min-h-[42px] rounded-[10px] bg-white border border-[#cdd9d1] focus:border-[#0f6b43] px-3 py-1.5 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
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
                            profile: resolveAutomationProfileId(settings?.profile),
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
                    className="pt-btn w-full min-h-[44px] rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {isSavingCustomRule ? 'Salvando...' : 'Salvar diretriz na IA'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. FUNIL INTERATIVO DE MÉTRICAS (4 KPIs ORGÂNICOS) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          aria-pressed={activeKanbanTab === 'pending'}
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'pending' ? 'all' : 'pending');
          }}
          className={`pt-btn text-left pt-card p-4 transition-all cursor-pointer ${
            activeKanbanTab === 'pending'
              ? 'border-[#0f6b43] bg-[#f1f8f3] ring-1 ring-[#0f6b43]/15'
              : 'hover:border-[#0f6b43]/50'
          }`}
        >
          <div className="flex items-center justify-between text-[#5e6e64]">
            <span className="text-xs font-medium">… Na fila</span>
            <Building2 className="w-4 h-4 text-[#5e6e64] shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-[#111815] tabular-nums">
              {totalPendingInQueue}
            </span>
            <span className="text-xs text-[#5e6e64]">prontos</span>
          </div>
          <p className="text-[11px] text-[#5e6e64] mt-1 tabular-nums">
            Meta: {dailyQuota}/dia · +{metrics?.minedToday || 0} minerados hoje
          </p>
        </button>

        <button
          type="button"
          aria-pressed={activeKanbanTab === 'sent'}
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'sent' ? 'all' : 'sent');
          }}
          className={`pt-btn text-left pt-card p-4 transition-all cursor-pointer ${
            activeKanbanTab === 'sent'
              ? 'border-[#1d4c91] bg-[#edf4fd] ring-1 ring-[#1d4c91]/15'
              : 'hover:border-[#1d4c91]/50'
          }`}
        >
          <div className="flex items-center justify-between text-[#1d4c91]">
            <span className="text-xs font-medium">✓ Disparados hoje</span>
            <Send className="w-4 h-4 text-[#1d4c91] shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold text-[#111815] tabular-nums">
              {leadsDispatchedToday}
            </span>
            <span className="font-mono text-xs text-[#5e6e64] tabular-nums">/ {dailyQuota}</span>
          </div>
          <progress
            className="pt-progress w-full mt-2"
            value={Math.min(leadsDispatchedToday, Math.max(1, dailyQuota))}
            max={Math.max(1, dailyQuota)}
            aria-label="Progresso diário de disparos da automação"
          />
          <p className="text-[11px] text-[#5e6e64] mt-1 tabular-nums">
            {pluralizar(sentWaitCount, 'aguardando resposta', 'aguardando resposta')}
          </p>
        </button>

        <button
          type="button"
          aria-pressed={activeKanbanTab === 'chatting'}
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'chatting' ? 'all' : 'chatting');
          }}
          className={`pt-btn text-left pt-card p-4 transition-all cursor-pointer ${
            activeKanbanTab === 'chatting'
              ? 'border-[#f0b040] bg-[#fdf6e7] ring-1 ring-[#f0b040]/25'
              : 'hover:border-[#f0b040]'
          }`}
        >
          <div className="flex items-center justify-between text-[#7a4b06]">
            <span className="text-xs font-medium">! Em conversa</span>
            <MessageSquare className="w-4 h-4 text-[#f0b040] shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-[#7a4b06] tabular-nums">
              {chattingCount}
            </span>
            <span className="text-xs text-[#5e6e64] tabular-nums">
              {pluralizar(totalRepliedCount, 'resposta')}
            </span>
          </div>
          <p className="text-[11px] text-[#5e6e64] mt-1">Responderam · atendimento IA SDR</p>
        </button>

        <button
          type="button"
          aria-pressed={activeKanbanTab === 'qualified'}
          onClick={() => {
            soundEngine.playMechanicalClick('secondary');
            setActiveKanbanTab(activeKanbanTab === 'qualified' ? 'all' : 'qualified');
          }}
          className={`pt-btn text-left pt-card p-4 transition-all cursor-pointer ${
            activeKanbanTab === 'qualified'
              ? 'border-[#0f6b43] bg-[#e3f1e8] ring-1 ring-[#0f6b43]/20'
              : 'hover:border-[#34b27b]'
          }`}
        >
          <div className="flex items-center justify-between text-[#0a3d2a]">
            <span className="text-xs font-medium">✓ Qualificados</span>
            <Flame className="w-4 h-4 text-[#0f6b43] shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-[#0a3d2a] tabular-nums">
              {qualifiedCount}
            </span>
            {disqualifiedCount > 0 && (
              <span className="text-xs text-[#5e6e64] tabular-nums">
                · {disqualifiedCount} sem interesse
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#5e6e64] mt-1">Prontos para fechamento</p>
        </button>
      </div>

      {/* 4. PIPELINE DE LEADS (COM BUSCA INSTANTÂNEA, FILTRO DE DATA E ESTÁGIOS) */}
      <div className="pt-card overflow-hidden">
        {/* Cabeçalho + Filtros do Pipeline */}
        <div className="p-4 sm:p-5 border-b border-[#e1e8e3] flex flex-col gap-3.5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Layers className="w-4 h-4 text-[#0f6b43] shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-[#111815]">
                Pipeline de contatos
              </h2>
              <span className="font-mono text-xs font-semibold bg-[#f1f8f3] border border-[#b8dec9] px-2.5 py-0.5 rounded-full text-[#0a3d2a] tabular-nums">
                {filteredLeads.length}
                {activeDateFilter !== 'all' || pipelineSearch ? ` / ${leads.length}` : ''}
              </span>
            </div>

            {/* Busca Instantânea no Pipeline */}
            <div className="relative w-full md:w-80">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5e6e64] pointer-events-none"
              />
              <input
                type="text"
                value={pipelineSearch}
                onChange={(e) => setPipelineSearch(e.target.value)}
                aria-label="Buscar leads no pipeline da automação"
                placeholder="Buscar empresa, telefone, cidade..."
                className="w-full min-h-[42px] pl-10 pr-9 py-1.5 rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white text-[16px] sm:text-xs text-[#111815] placeholder:text-[#5e6e64] focus:outline-none"
              />
              {pipelineSearch && (
                <button
                  type="button"
                  onClick={() => setPipelineSearch('')}
                  aria-label="Limpar busca do pipeline"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5e6e64] hover:text-[#111815] cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Filtro por Data */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-[#e1e8e3]">
            <div className="pt-chips">
              <span className="text-xs font-medium text-[#5e6e64] flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5" /> Período:
              </span>
              {(
                [
                  { id: 'today', label: 'Hoje', count: dateCounts.today },
                  { id: 'yesterday', label: 'Ontem', count: dateCounts.yesterday },
                  { id: '7days', label: '7 dias', count: dateCounts.sevenDays },
                  { id: 'all', label: 'Todos', count: dateCounts.all },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={activeDateFilter === d.id}
                  onClick={() => {
                    soundEngine.playMechanicalClick('secondary');
                    setActiveDateFilter(d.id);
                  }}
                  className={`pt-btn min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    activeDateFilter === d.id
                      ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                      : 'bg-white text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43]'
                  }`}
                >
                  <span>{d.label}</span>
                  <span
                    className={`font-mono text-[11px] ${
                      activeDateFilter === d.id ? 'text-[#7fe0b0]' : 'text-[#5e6e64]'
                    }`}
                  >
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
                className="min-h-[38px] px-3 py-1 rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] font-mono text-xs text-[#111815] focus:outline-none cursor-pointer"
              />
              {activeDateFilter === 'custom' && customFilterDate && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomFilterDate('');
                    setActiveDateFilter('today');
                  }}
                  aria-label="Voltar para Hoje"
                  className="pt-btn min-h-[38px] min-w-[38px] rounded-[10px] border border-[#cdd9d1] text-[#5e6e64] hover:text-[#cf4a48] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Fluxo do Funil + Abas de Estágio em chips edge-to-edge */}
          <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-[#5e6e64]">
            <span className="font-semibold text-[#2b3a31]">Fluxo:</span>
            <span className="px-2 py-0.5 rounded-full bg-[#eef3f0] text-[#4f5d55] font-medium">
              Na fila
            </span>
            <span aria-hidden="true">→</span>
            <span className="px-2 py-0.5 rounded-full bg-[#edf4fd] text-[#1d4c91] font-medium">
              Disparado (aguardando)
            </span>
            <span aria-hidden="true">→</span>
            <span className="px-2 py-0.5 rounded-full bg-[#fdf6e7] text-[#7a4b06] font-medium">
              Em conversa (respondeu)
            </span>
            <span aria-hidden="true">→</span>
            <span className="px-2 py-0.5 rounded-full bg-[#e3f1e8] text-[#0a3d2a] font-medium">
              Qualificado
            </span>
          </div>

          <div className="pt-chips">
            {(
              [
                { id: 'all', label: 'Todos', count: leadsFilteredByDate.length },
                { id: 'pending', label: '… Na fila', count: pendingCount },
                { id: 'sent', label: '✓ Disparados', count: sentWaitCount },
                { id: 'chatting', label: '! Em conversa', count: chattingCount },
                { id: 'qualified', label: '✓ Qualificados', count: qualifiedCount },
                { id: 'disqualified', label: '– Sem interesse', count: disqualifiedCount },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeKanbanTab === tab.id}
                onClick={() => {
                  soundEngine.playMechanicalClick('secondary');
                  setActiveKanbanTab(tab.id);
                }}
                className={`pt-btn min-h-[38px] px-3.5 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 tabular-nums ${
                  activeKanbanTab === tab.id
                    ? 'bg-[#0f6b43] text-white border-[#0f6b43]'
                    : 'bg-[#f6f9f7] text-[#2b3a31] border-[#e1e8e3] hover:border-[#0f6b43]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] px-1.5 py-0.2 rounded-full ${
                    activeKanbanTab === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-[#5e6e64]'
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
                className="pt-btn sm:ml-auto min-h-[38px] px-3 py-1 rounded-full bg-white hover:bg-[#fdeeee] text-[#5e6e64] hover:text-[#8a1f1d] border border-[#cdd9d1] hover:border-[#f3c9c6] text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar ({disqualifiedCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Grade de Leads do Pipeline */}
        <div className="p-4 sm:p-5">
          {filteredLeads.length === 0 ? (
            <div className="py-12 px-4 rounded-[16px] border border-dashed border-[#cdd9d1] bg-[#f6f9f7] text-center flex flex-col items-center gap-3">
              <div className="w-11 h-11 rounded-[14px] bg-[#e3f1e8] text-[#0f6b43] flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#111815]">
                  {leads.length === 0
                    ? 'Nenhum contato na esteira da automação'
                    : pipelineSearch
                    ? `Nenhum contato encontrado para "${pipelineSearch}"`
                    : leadsFilteredByDate.length === 0
                    ? 'Nenhum contato registrado neste período'
                    : 'Nenhum contato neste estágio'}
                </h3>
                <p className="text-xs text-[#5e6e64] mt-1 max-w-md mx-auto leading-relaxed">
                  {leads.length === 0
                    ? 'Importe contatos das buscas Locais ou Indústrias, cadastre manualmente ou clique abaixo para minerar a fila.'
                    : leadsFilteredByDate.length === 0
                    ? `Existem ${pluralizar(leads.length, 'contato')} distribuídos em outros períodos.`
                    : 'Altere o estágio ou limpe os filtros para visualizar outros contatos.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {leadsFilteredByDate.length === 0 && leads.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveDateFilter('all')}
                    className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-[#0a3d2a] hover:bg-[#0c4f36] text-white text-xs font-semibold cursor-pointer"
                  >
                    Ver todos ({leads.length})
                  </button>
                )}
                {pipelineSearch && (
                  <button
                    type="button"
                    onClick={() => setPipelineSearch('')}
                    className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-white border border-[#cdd9d1] text-[#2b3a31] text-xs font-semibold cursor-pointer"
                  >
                    Limpar busca
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleMineQueue}
                  disabled={isMiningQueue || isCycling}
                  className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{miningProgressLabel || 'Minerar fila agora'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredLeads.map((lead) => {
                const isDisq = lead.status === 'disqualified' || lead.interest_level === 'none';
                const isQualified =
                  !isDisq && (lead.status === 'qualified' || lead.interest_level === 'high');
                const isBeingTyped = Boolean(
                  currentlyTyping && isSamePhone(currentlyTyping.phone, lead.phone)
                );
                const hasReplied =
                  !isDisq && !isQualified && (lead.status === 'chatting' || Boolean(lead.last_reply_at));
                const isDispatchedWaiting =
                  !isDisq &&
                  !isQualified &&
                  !hasReplied &&
                  (lead.status === 'sent' || Boolean(lead.dispatched_at));
                const isPending =
                  !isDisq && !isQualified && !hasReplied && !isDispatchedWaiting && lead.status === 'pending';

                const visual = getAutomationStatusVisual(
                  isDispatchedWaiting ? 'sent' : lead.status,
                  {
                    isBeingTyped,
                    isQualified,
                    hasReplied,
                  }
                );
                const interestVisual = !isDisq && (hasReplied || isQualified)
                  ? getInterestLevelVisual(lead.interest_level)
                  : null;

                const displayCompany = nomeProprio(lead.company_name);
                const timestampRaw = lead.last_reply_at || lead.dispatched_at || lead.created_at;
                const timestampPrefix = lead.last_reply_at
                  ? 'Respondeu em'
                  : lead.dispatched_at
                  ? 'Disparado em'
                  : 'Na fila desde';

                const cardAccent = isBeingTyped
                  ? 'border-[#1e9e63] bg-[#f1f8f3]/80'
                  : isQualified
                  ? 'border-[#34b27b] bg-[#f1f8f3]/55'
                  : hasReplied
                  ? 'border-[#f2d9a2] bg-white'
                  : isDispatchedWaiting
                  ? 'border-[#c9ddf8] bg-white'
                  : 'border-[#e1e8e3] hover:border-[#0f6b43]/50 bg-white';

                return (
                  <article
                    key={lead.id}
                    className={`rounded-[16px] border p-4 transition-colors flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(16,40,28,0.03)] ${cardAccent}`}
                  >
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-[15px] text-[#111815] leading-snug line-clamp-1">
                            {displayCompany}
                          </h3>
                          <div className="flex items-center gap-1.5 text-xs text-[#5e6e64] mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0 text-[#5e6e64]" />
                            <span className="truncate">
                              {nomeProprio(lead.city || 'São Paulo')} ·{' '}
                              {nomeProprio(lead.segment || 'Indústria')}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            style={{
                              backgroundColor: visual.fundo,
                              color: visual.tinta,
                              borderColor: visual.borda,
                            }}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1.5 ${
                              isBeingTyped ? 'animate-typing-border-pulse' : ''
                            }`}
                          >
                            {isBeingTyped ? (
                              <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#0f6b43] animate-sine-dot-1" />
                                <span className="w-1.5 h-1.5 rounded-full bg-[#0f6b43] animate-sine-dot-2" />
                                <span className="w-1.5 h-1.5 rounded-full bg-[#0f6b43] animate-sine-dot-3" />
                              </span>
                            ) : (
                              <span aria-hidden="true">{visual.icone}</span>
                            )}
                            <span>{visual.rotulo}</span>
                          </span>
                          {interestVisual && (
                            <span
                              style={{
                                backgroundColor: interestVisual.fundo,
                                color: interestVisual.tinta,
                                borderColor: interestVisual.borda,
                              }}
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1"
                            >
                              <span aria-hidden="true">{interestVisual.simbolo}</span>
                              <span>{interestVisual.rotulo}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Telefone + Cópia 1-Clique + Timestamp semântico */}
                      <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[12px] px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <a
                            href={`https://wa.me/${lead.phone.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-xs font-semibold text-[#0a3d2a] hover:text-[#0f6b43] inline-flex items-center gap-1 tabular-nums"
                          >
                            <span>{formatPhoneDisplay(lead.phone)}</span>
                            <ExternalLink className="w-3 h-3 text-[#5e6e64]" />
                          </a>
                          <div className="font-mono text-[11px] text-[#5e6e64] mt-0.5 tabular-nums">
                            {timestampPrefix}{' '}
                            {timestampRaw ? (
                              <time dateTime={timestampRaw}>
                                {new Date(timestampRaw).toLocaleDateString('pt-BR')}
                                {(lead.last_reply_at || lead.dispatched_at) &&
                                  ` ${new Date(timestampRaw).toLocaleTimeString('pt-BR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}`}
                              </time>
                            ) : (
                              '–'
                            )}
                          </div>
                        </div>
                        <CopyButton value={lead.phone} toastMessage="Telefone copiado" compact />
                      </div>

                      {isDispatchedWaiting && !isBeingTyped && (
                        <span className="self-start text-[11px] font-medium bg-[#edf4fd] text-[#1d4c91] border border-[#c9ddf8] px-2.5 py-0.5 rounded-full">
                          ✓ Disparado · vai para Em conversa ao responder
                        </span>
                      )}

                      {lead.human_takeover && (
                        <span className="self-start text-[11px] font-semibold bg-[#fdeeee] text-[#8a1f1d] border border-[#f3c9c6] px-2.5 py-0.5 rounded-full">
                          ! Operador no controle (IA pausada)
                        </span>
                      )}

                      {lead.qualification_notes && (
                        <p className="text-xs text-[#2b3a31] bg-[#f6f9f7] border-l-2 border-[#0f6b43] rounded-r-[8px] pl-2.5 pr-2 py-1.5 line-clamp-2 leading-relaxed">
                          {lead.qualification_notes}
                        </p>
                      )}
                    </div>

                    {/* Ações com toque confortável (>= 42px) */}
                    <div className="pt-2.5 border-t border-[#e1e8e3] flex items-center gap-1.5">
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => handleDispatchSingleLead(lead)}
                          disabled={dispatchingLeadId === lead.id}
                          className="pt-btn min-h-[42px] px-3 py-1.5 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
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
                        className="pt-btn flex-1 min-h-[42px] px-3 py-1.5 rounded-[10px] bg-[#0a3d2a] hover:bg-[#0c4f36] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#7fe0b0]" />
                        <span>Conversa</span>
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
                        className={`pt-btn min-h-[42px] min-w-[42px] p-2 rounded-[10px] border flex items-center justify-center cursor-pointer ${
                          lead.human_takeover
                            ? 'bg-[#fdeeee] text-[#8a1f1d] border-[#f3c9c6] hover:bg-[#f9dede]'
                            : 'bg-white text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43]'
                        }`}
                      >
                        <UserCheck className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteLead(lead)}
                        aria-label={`Excluir ${displayCompany}`}
                        title="Excluir contato e histórico"
                        className="pt-btn min-h-[42px] min-w-[42px] p-2 rounded-[10px] bg-white hover:bg-[#fdeeee] text-[#5e6e64] hover:text-[#cf4a48] border border-[#e1e8e3] hover:border-[#f3c9c6] flex items-center justify-center cursor-pointer shrink-0"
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

      {/* 5. CONSOLE DE AUDITORIA RECOLHÍVEL */}
      <div className="bg-[#0a3d2a] border border-[#0c4f36] rounded-[16px] text-white overflow-hidden shadow-[0_8px_20px_-14px_rgba(10,61,42,0.3)]">
        <button
          type="button"
          aria-expanded={isConsoleOpen}
          onClick={() => setIsConsoleOpen((prev) => !prev)}
          className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/5 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Terminal className="w-4 h-4 text-[#7fe0b0] shrink-0" />
            <span className="text-xs font-semibold text-white shrink-0">
              Registro técnico de eventos ({logs.length})
            </span>
            {!isConsoleOpen && logs[0] && (
              <span className="hidden sm:inline font-mono text-[11px] text-white/65 truncate">
                — {logs[0].details}
              </span>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#7fe0b0] shrink-0 transition-transform ${
              isConsoleOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isConsoleOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-white/10 font-mono text-xs space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar">
            {logs.length === 0 ? (
              <div className="text-white/60">Aguardando eventos do robô...</div>
            ) : (
              logs.map((log) => {
                const time = new Date(log.created_at).toLocaleTimeString('pt-BR');
                const isError = log.event_type === 'error';
                const isQual = log.event_type === 'qualified';
                const isDispatch = log.event_type === 'dispatch';

                return (
                  <div key={log.id} className="flex items-start gap-2 text-[11px] leading-relaxed">
                    <time dateTime={log.created_at} className="text-white/55 shrink-0 tabular-nums">
                      [{time}]
                    </time>
                    <span
                      className={`shrink-0 uppercase font-semibold ${
                        isError
                          ? 'text-[#fca5a5]'
                          : isQual
                          ? 'text-[#f0b040]'
                          : isDispatch
                          ? 'text-[#7fe0b0]'
                          : 'text-white/70'
                      }`}
                    >
                      {log.event_type}:
                    </span>
                    <span
                      className={
                        isError
                          ? 'text-[#fdeeee]'
                          : isQual
                          ? 'text-[#fdf6e7] font-semibold'
                          : 'text-white/85'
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
            className="fixed inset-0 z-50 bg-[#0a2319]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setSelectedLeadForChat(null)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#e1e8e3] rounded-t-[20px] sm:rounded-[18px] overflow-hidden w-full max-w-2xl h-[90dvh] sm:h-[620px] flex flex-col shadow-[0_24px_48px_-16px_rgba(10,61,42,0.35)] pb-safe"
            >
              {/* Header do Chat */}
              {(() => {
                const modalIsDisq =
                  selectedLeadForChat.status === 'disqualified' ||
                  selectedLeadForChat.interest_level === 'none';
                const modalIsQualified =
                  !modalIsDisq &&
                  (selectedLeadForChat.status === 'qualified' ||
                    selectedLeadForChat.interest_level === 'high');
                const modalHasReplied =
                  !modalIsDisq &&
                  !modalIsQualified &&
                  (selectedLeadForChat.status === 'chatting' ||
                    Boolean(selectedLeadForChat.last_reply_at));
                const modalIsDispatched =
                  !modalIsDisq &&
                  !modalIsQualified &&
                  !modalHasReplied &&
                  (selectedLeadForChat.status === 'sent' ||
                    Boolean(selectedLeadForChat.dispatched_at));
                const modalVisual = getAutomationStatusVisual(
                  modalIsDispatched ? 'sent' : selectedLeadForChat.status,
                  {
                    isBeingTyped: isSelectedLeadTyping,
                    isQualified: modalIsQualified,
                    hasReplied: modalHasReplied,
                  }
                );

                return (
                  <div className="px-4 py-3.5 border-b border-[#e1e8e3] flex items-center justify-between gap-2 bg-[#f6f9f7]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-[10px] bg-[#0a3d2a] text-[#7fe0b0] flex items-center justify-center font-mono font-semibold text-xs shrink-0">
                        {selectedLeadForChat.company_name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3 id="chat-modal-title" className="font-semibold text-sm text-[#111815] truncate">
                            {nomeProprio(selectedLeadForChat.company_name)}
                          </h3>
                          <span
                            style={{
                              backgroundColor: modalVisual.fundo,
                              color: modalVisual.tinta,
                              borderColor: modalVisual.borda,
                            }}
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1 shrink-0"
                          >
                            <span aria-hidden="true">{modalVisual.icone}</span>
                            <span>{modalVisual.rotulo}</span>
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-[#5e6e64] tabular-nums truncate">
                          {formatPhoneDisplay(selectedLeadForChat.phone)} ·{' '}
                          {nomeProprio(selectedLeadForChat.city)}
                        </p>
                        {isSelectedLeadTyping && (
                          <p className="text-[11px] font-medium text-[#0f6b43] flex items-center gap-1.5 mt-0.5">
                            <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#1e9e63] animate-sine-dot-1" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#1e9e63] animate-sine-dot-2" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#1e9e63] animate-sine-dot-3" />
                            </span>
                            <span>digitando...</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleTakeover(selectedLeadForChat)}
                        className={`pt-btn min-h-[38px] px-3 py-1 rounded-[10px] text-xs font-semibold border cursor-pointer ${
                          selectedLeadForChat.human_takeover
                            ? 'bg-[#fdeeee] text-[#8a1f1d] border-[#f3c9c6]'
                            : 'bg-white text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43]'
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
                        className="hidden sm:inline-flex pt-btn min-h-[38px] px-3 py-1 rounded-[10px] bg-[#e3f1e8] text-[#0a3d2a] border border-[#b8dec9] text-xs font-semibold items-center cursor-pointer"
                      >
                        + Simular resp.
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLead(selectedLeadForChat)}
                        aria-label="Excluir lead"
                        className="pt-btn min-h-[38px] min-w-[38px] rounded-[10px] flex items-center justify-center bg-white hover:bg-[#fdeeee] text-[#5e6e64] hover:text-[#cf4a48] border border-[#e1e8e3] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedLeadForChat(null)}
                        aria-label="Fechar chat"
                        className="pt-btn min-h-[38px] min-w-[38px] rounded-[10px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] border border-[#e1e8e3] bg-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Barra de Classificação Rápida do Lead */}
              <div className="px-4 py-2 bg-white border-b border-[#e1e8e3] flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-semibold text-[#5e6e64]">
                  Estágio / Classificação:
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      {
                        id: 'disparado',
                        label: '✓ Disparado',
                        status: 'sent' as AutomationLeadStatus,
                        interest: 'unknown' as InterestLevel,
                        isActive:
                          selectedLeadForChat.status === 'sent' &&
                          !selectedLeadForChat.last_reply_at,
                        activeClass: 'bg-[#edf4fd] text-[#1d4c91] border-[#1d4c91]',
                      },
                      {
                        id: 'frio',
                        label: '○ Em conversa · Frio',
                        status: 'chatting' as AutomationLeadStatus,
                        interest: 'low' as InterestLevel,
                        isActive:
                          selectedLeadForChat.status === 'chatting' &&
                          selectedLeadForChat.interest_level === 'low',
                        activeClass: 'bg-[#edf4fd] text-[#1d4c91] border-[#1d4c91]',
                      },
                      {
                        id: 'morno',
                        label: '◐ Em conversa · Morno',
                        status: 'chatting' as AutomationLeadStatus,
                        interest: 'medium' as InterestLevel,
                        isActive:
                          selectedLeadForChat.status === 'chatting' &&
                          selectedLeadForChat.interest_level !== 'low',
                        activeClass: 'bg-[#fdf6e7] text-[#7a4b06] border-[#f0b040]',
                      },
                      {
                        id: 'qualificado',
                        label: '✓ Qualificado',
                        status: 'qualified' as AutomationLeadStatus,
                        interest: 'high' as InterestLevel,
                        isActive:
                          selectedLeadForChat.status === 'qualified' ||
                          selectedLeadForChat.interest_level === 'high',
                        activeClass: 'bg-[#e3f1e8] text-[#0a3d2a] border-[#0f6b43]',
                      },
                      {
                        id: 'desqualificado',
                        label: '– Sem interesse',
                        status: 'disqualified' as AutomationLeadStatus,
                        interest: 'none' as InterestLevel,
                        isActive:
                          selectedLeadForChat.status === 'disqualified' ||
                          selectedLeadForChat.interest_level === 'none',
                        activeClass: 'bg-[#eef3f0] text-[#4f5d55] border-[#94a39a]',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        handleReclassifyLead(
                          selectedLeadForChat,
                          opt.status,
                          opt.interest,
                          opt.label.replace(/^[○◐✓–]\s*/, '')
                        )
                      }
                      className={`pt-btn min-h-[30px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        opt.isActive
                          ? opt.activeClass
                          : 'bg-[#f6f9f7] text-[#5e6e64] border-[#e1e8e3] hover:border-[#0f6b43] hover:text-[#111815]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Briefing IA */}
              {selectedLeadForChat.qualification_notes && (
                <div className="px-4 py-2.5 bg-[#fdf6e7] border-b border-[#f2d9a2] text-xs text-[#7a4b06]">
                  <strong className="font-semibold mr-1.5">Resumo IA:</strong>
                  {selectedLeadForChat.qualification_notes}
                </div>
              )}

              {/* Mensagens */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-[#f6f9f7] custom-scrollbar">
                {chatMessages.length === 0 ? (
                  <div className="text-center py-16 text-[#5e6e64] text-xs">
                    Nenhuma mensagem registrada para este contato.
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
                          className={`max-w-[82%] p-3 rounded-[14px] border text-xs ${
                            isLead
                              ? 'bg-white text-[#111815] border-[#e1e8e3] rounded-tl-none'
                              : isHuman
                              ? 'bg-[#fdf6e7] text-[#111815] border-[#f2d9a2] rounded-tr-none'
                              : 'bg-[#0a3d2a] text-white border-[#0c4f36] rounded-tr-none'
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-1 font-mono text-[10px] opacity-75">
                            <span className="font-semibold uppercase">
                              {isLead ? 'Contato' : isHuman ? 'Operador' : 'IA SDR'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <time dateTime={msg.created_at} className="tabular-nums">
                              {new Date(msg.created_at).toLocaleTimeString('pt-BR')}
                            </time>
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                {isSelectedLeadTyping && (
                  <div className="flex flex-col items-end" aria-live="polite">
                    <div className="px-3.5 py-2.5 rounded-[14px] rounded-tr-none bg-[#e3f1e8] text-[#0a3d2a] border border-[#b8dec9] text-xs inline-flex items-center gap-2 shadow-xs">
                      <span className="inline-flex items-center gap-1" aria-hidden="true">
                        <span className="w-2 h-2 rounded-full bg-[#0f6b43] animate-sine-dot-1" />
                        <span className="w-2 h-2 rounded-full bg-[#0f6b43] animate-sine-dot-2" />
                        <span className="w-2 h-2 rounded-full bg-[#0f6b43] animate-sine-dot-3" />
                      </span>
                      <span className="text-[11px] font-medium">
                        {isSendingManual ? 'Enviando...' : 'Digitando...'}
                      </span>
                    </div>
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Input Manual */}
              <form
                onSubmit={handleSendManualMessage}
                className="p-3 border-t border-[#e1e8e3] bg-white flex gap-2"
              >
                <input
                  type="text"
                  value={manualMessageText}
                  onChange={(e) => setManualMessageText(e.target.value)}
                  placeholder="Digite sua mensagem manual..."
                  className="flex-1 min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSendingManual || !manualMessageText.trim()}
                  className="pt-btn min-h-[44px] px-4 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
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
            className="fixed inset-0 z-50 bg-[#0a2319]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsSettingsOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#e1e8e3] rounded-t-[20px] sm:rounded-[18px] overflow-hidden w-full max-w-4xl max-h-[92dvh] sm:max-h-[86vh] flex flex-col shadow-[0_24px_48px_-16px_rgba(10,61,42,0.35)] pb-safe"
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-[#e1e8e3] flex items-center justify-between bg-[#f6f9f7]">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#0f6b43]" />
                  <h3 id="settings-modal-title" className="text-base font-semibold text-[#111815]">
                    Configurações da automação
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  aria-label="Fechar configurações"
                  className="pt-btn min-h-[38px] min-w-[38px] rounded-[10px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] border border-[#e1e8e3] bg-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Abas Internas do Modal de Configurações */}
              <div
                role="tablist"
                aria-label="Categorias de configuração"
                className="px-5 border-b border-[#e1e8e3] bg-white flex items-center gap-1 overflow-x-auto"
              >
                {(
                  [
                    { id: 'cadence', label: '1. Perfil e cadência' },
                    { id: 'targets', label: '2. Alvos' },
                    { id: 'message', label: '3. Mensagem' },
                    { id: 'ai', label: '4. Cérebro IA' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={settingsTab === t.id}
                    onClick={() => setSettingsTab(t.id)}
                    className={`relative min-h-[44px] px-3.5 py-2 text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                      settingsTab === t.id
                        ? 'text-[#0a3d2a] font-semibold'
                        : 'text-[#5e6e64] hover:text-[#111815]'
                    }`}
                  >
                    {t.label}
                    {settingsTab === t.id && (
                      <span className="absolute bottom-0 inset-x-2 h-[2.5px] rounded-full bg-[#0f6b43]" />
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
                      <span className="text-xs font-semibold text-[#2b3a31] block">
                        Perfil operacional
                      </span>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {/* Gustavo */}
                        {(() => {
                          const isSelected = resolveAutomationProfileId(editSettings.profile) === 'gustavo';
                          const preset = AUTOMATION_PROFILES.gustavo;
                          return (
                            <div
                              className={`p-4 rounded-[14px] border flex flex-col justify-between gap-3 ${
                                isSelected
                                  ? 'border-[#0f6b43] bg-[#f1f8f3]'
                                  : 'border-[#e1e8e3] bg-white'
                              }`}
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-semibold text-sm text-[#111815]">
                                    {preset.cardTitle}
                                  </span>
                                  {isSelected && (
                                    <span className="text-[10px] bg-[#0f6b43] text-white font-semibold px-2 py-0.5 rounded-full shrink-0">
                                      ✓ Ativo
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#5e6e64] mt-1 leading-relaxed">
                                  {preset.cardDescription}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#e1e8e3]">
                                <button
                                  type="button"
                                  onClick={() => handleApplyProfilePresetToForm('gustavo')}
                                  className="text-xs font-medium underline text-[#5e6e64] hover:text-[#0a3d2a] cursor-pointer"
                                >
                                  Carregar no formulário
                                </button>
                                <button
                                  type="button"
                                  disabled={isSwitchingProfile}
                                  onClick={async () => {
                                    await handleSwitchProfile('gustavo');
                                    setIsSettingsOpen(false);
                                  }}
                                  className="pt-btn min-h-[36px] px-3.5 py-1 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Ativar agora
                                </button>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Gustavo EcoPrev */}
                        {(() => {
                          const isSelected = resolveAutomationProfileId(editSettings.profile) === 'gustavo_ecoprev';
                          const preset = AUTOMATION_PROFILES.gustavo_ecoprev;
                          return (
                            <div
                              className={`p-4 rounded-[14px] border flex flex-col justify-between gap-3 ${
                                isSelected
                                  ? 'border-[#1d4c91] bg-[#edf4fd]'
                                  : 'border-[#e1e8e3] bg-white'
                              }`}
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-semibold text-sm text-[#111815]">
                                    {preset.cardTitle}
                                  </span>
                                  {isSelected && (
                                    <span className="text-[10px] bg-[#1d4c91] text-white font-semibold px-2 py-0.5 rounded-full shrink-0">
                                      ✓ Ativo
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#5e6e64] mt-1 leading-relaxed">
                                  {preset.cardDescription}
                                </p>
                                <a
                                  href={ECOPREV_URL}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1d4c91] hover:underline mt-2"
                                >
                                  <span>Abrir EcoPrev</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#e1e8e3]">
                                <button
                                  type="button"
                                  onClick={() => handleApplyProfilePresetToForm('gustavo_ecoprev')}
                                  className="text-xs font-medium underline text-[#5e6e64] hover:text-[#1d4c91] cursor-pointer"
                                >
                                  Carregar no formulário
                                </button>
                                <button
                                  type="button"
                                  disabled={isSwitchingProfile}
                                  onClick={async () => {
                                    await handleSwitchProfile('gustavo_ecoprev');
                                    setIsSettingsOpen(false);
                                  }}
                                  className="pt-btn min-h-[36px] px-3.5 py-1 rounded-[10px] bg-[#1d4c91] hover:bg-[#163b73] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Ativar agora
                                </button>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Sérgio */}
                        {(() => {
                          const isSelected = resolveAutomationProfileId(editSettings.profile) === 'sergio';
                          const preset = AUTOMATION_PROFILES.sergio;
                          return (
                            <div
                              className={`p-4 rounded-[14px] border flex flex-col justify-between gap-3 ${
                                isSelected
                                  ? 'border-[#f0b040] bg-[#fdf6e7]'
                                  : 'border-[#e1e8e3] bg-white'
                              }`}
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-semibold text-sm text-[#111815]">
                                    {preset.cardTitle}
                                  </span>
                                  {isSelected && (
                                    <span className="text-[10px] bg-[#7a4b06] text-white font-semibold px-2 py-0.5 rounded-full shrink-0">
                                      ✓ Ativo
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#5e6e64] mt-1 leading-relaxed">
                                  {preset.cardDescription}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#e1e8e3]">
                                <button
                                  type="button"
                                  onClick={() => handleApplyProfilePresetToForm('sergio')}
                                  className="text-xs font-medium underline text-[#5e6e64] hover:text-[#7a4b06] cursor-pointer"
                                >
                                  Carregar no formulário
                                </button>
                                <button
                                  type="button"
                                  disabled={isSwitchingProfile}
                                  onClick={async () => {
                                    await handleSwitchProfile('sergio');
                                    setIsSettingsOpen(false);
                                  }}
                                  className="pt-btn min-h-[36px] px-3.5 py-1 rounded-[10px] bg-[#7a4b06] hover:bg-[#5e3804] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Ativar agora
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#e1e8e3]">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#2b3a31] block">
                          Disparos por dia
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
                          className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono font-semibold text-[16px] sm:text-xs text-[#111815] tabular-nums focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#2b3a31] block">
                          Horário de início
                        </label>
                        <input
                          type="text"
                          value={editSettings.start_hour}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, start_hour: e.target.value })
                          }
                          placeholder="09:00"
                          className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono text-[16px] sm:text-xs text-[#111815] tabular-nums focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#2b3a31] block">
                          Horário de término
                        </label>
                        <input
                          type="text"
                          value={editSettings.end_hour}
                          onChange={(e) =>
                            setEditSettings({ ...editSettings, end_hour: e.target.value })
                          }
                          placeholder="17:30"
                          className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono text-[16px] sm:text-xs text-[#111815] tabular-nums focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#2b3a31] block">
                          Intervalo mínimo (min)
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
                          className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono font-semibold text-[16px] sm:text-xs text-[#111815] tabular-nums focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#2b3a31] block">
                          Intervalo máximo (min)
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
                          className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono font-semibold text-[16px] sm:text-xs text-[#111815] tabular-nums focus:outline-none"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 p-3.5 rounded-[12px] bg-[#f6f9f7] border border-[#e1e8e3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editSettings.work_days_only}
                        onChange={(e) =>
                          setEditSettings({ ...editSettings, work_days_only: e.target.checked })
                        }
                        className="accent-[#0f6b43] w-4 h-4 rounded cursor-pointer"
                      />
                      <span className="font-medium text-[#111815]">
                        Operar apenas em dias úteis (segunda a sexta)
                      </span>
                    </label>
                  </>
                )}

                {/* ABA 02: ALVOS DE MINERAÇÃO */}
                {settingsTab === 'targets' && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e1e8e3]">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-[#5e6e64]">
                          Alvos do perfil{' '}
                          <strong className="text-[#111815]">
                            {AUTOMATION_PROFILES[resolveAutomationProfileId(editSettings.profile)].shortLabel}
                          </strong>
                        </span>
                        {targetsSaveStatus === 'saving' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#fdf6e7] text-[#7a4b06] border border-[#f0d399]">
                            Salvando...
                          </span>
                        )}
                        {targetsSaveStatus === 'saved' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#e3f1e8] text-[#0a3d2a] border border-[#b8dec9]">
                            ✓ Salvo automaticamente
                          </span>
                        )}
                        {targetsSaveStatus === 'error' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#fdeeee] text-[#8a1f1d] border border-[#f3c9c6]">
                            Erro ao salvar
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const preset =
                            AUTOMATION_PROFILES[resolveAutomationProfileId(editSettings.profile)];
                          if (!preset) return;
                          persistTargetsImmediately(
                            [...preset.target_segments],
                            [...preset.target_cities]
                          );
                          toast({
                            title: `Alvos padrão de ${preset.shortLabel} restaurados e salvos`,
                            variant: 'info',
                          });
                        }}
                        className="text-[11px] font-medium underline text-[#5e6e64] hover:text-[#0a3d2a] cursor-pointer"
                      >
                        Restaurar alvos padrão do perfil
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <label className="text-xs font-semibold text-[#111815] block">
                        Segmentos alvo ({editSettings.target_segments.length})
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {editSettings.target_segments.map((seg) => (
                          <span
                            key={seg}
                            className="px-3 py-1 rounded-full bg-[#f1f8f3] border border-[#b8dec9] text-[#0a3d2a] text-xs font-medium flex items-center gap-1.5"
                          >
                            <span>{seg}</span>
                            <button
                              type="button"
                              onClick={() =>
                                persistTargetsImmediately(
                                  editSettings.target_segments.filter((s) => s !== seg),
                                  editSettings.target_cities
                                )
                              }
                              aria-label={`Remover segmento ${seg}`}
                              className="text-[#5e6e64] hover:text-[#cf4a48] cursor-pointer"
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
                              const added = splitBulkTargetInput(newSegmentInput);
                              if (added.length > 0) {
                                persistTargetsImmediately(
                                  [...editSettings.target_segments, ...added],
                                  editSettings.target_cities
                                );
                              }
                              setNewSegmentInput('');
                            }
                          }}
                          placeholder="Adicionar segmento (ex: Fazenda de Gado) e pressionar Enter..."
                          className="flex-1 min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const added = splitBulkTargetInput(newSegmentInput);
                            if (added.length === 0) return;
                            persistTargetsImmediately(
                              [...editSettings.target_segments, ...added],
                              editSettings.target_cities
                            );
                            setNewSegmentInput('');
                          }}
                          className="pt-btn min-h-[44px] px-4 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold cursor-pointer"
                        >
                          Adicionar
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-3 border-t border-[#e1e8e3]">
                      <label className="text-xs font-semibold text-[#111815] block">
                        Cidades e regiões alvo ({editSettings.target_cities.length})
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {editSettings.target_cities.map((cit) => (
                          <span
                            key={cit}
                            className="px-3 py-1 rounded-full bg-[#f1f8f3] border border-[#b8dec9] text-[#0a3d2a] text-xs font-medium flex items-center gap-1.5"
                          >
                            <span>{cit}</span>
                            <button
                              type="button"
                              onClick={() =>
                                persistTargetsImmediately(
                                  editSettings.target_segments,
                                  editSettings.target_cities.filter((c) => c !== cit)
                                )
                              }
                              aria-label={`Remover cidade ${cit}`}
                              className="text-[#5e6e64] hover:text-[#cf4a48] cursor-pointer"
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
                              const added = splitBulkTargetInput(newCityInput);
                              if (added.length > 0) {
                                persistTargetsImmediately(
                                  editSettings.target_segments,
                                  [...editSettings.target_cities, ...added]
                                );
                              }
                              setNewCityInput('');
                            }
                          }}
                          placeholder="Adicionar cidade/estado (ex: Uberaba, MG ou Rio Verde, GO)..."
                          className="flex-1 min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const added = splitBulkTargetInput(newCityInput);
                            if (added.length === 0) return;
                            persistTargetsImmediately(
                              editSettings.target_segments,
                              [...editSettings.target_cities, ...added]
                            );
                            setNewCityInput('');
                          }}
                          className="pt-btn min-h-[44px] px-4 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold cursor-pointer"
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
                            className={`pt-btn p-3.5 rounded-[14px] border text-left transition-colors cursor-pointer flex flex-col justify-between gap-1.5 ${
                              isCurrent
                                ? 'bg-[#f1f8f3] border-[#0f6b43]'
                                : 'bg-white border-[#e1e8e3] hover:border-[#0f6b43]/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="text-[11px] font-medium text-[#5e6e64]">
                                {preset.category}
                              </span>
                              <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#e3f1e8] text-[#0a3d2a] border border-[#b8dec9]">
                                {preset.badge}
                              </span>
                            </div>
                            <span className="font-semibold text-xs text-[#111815]">{preset.title}</span>
                            <span className="text-[11px] text-[#5e6e64] line-clamp-2 leading-snug">
                              {preset.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-[#e1e8e3]">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <label className="text-xs font-semibold text-[#111815]">
                          Texto do disparo outbound
                        </label>
                        <div className="flex items-center gap-1.5">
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
                              className="pt-btn px-2.5 py-1 rounded-full bg-[#f6f9f7] hover:bg-[#e3f1e8] border border-[#cdd9d1] hover:border-[#0f6b43] font-mono text-[11px] font-semibold text-[#0a3d2a] cursor-pointer"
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
                        className="w-full rounded-[12px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white p-3 text-[16px] sm:text-xs text-[#111815] leading-relaxed focus:outline-none"
                      />

                      {(() => {
                        const previewProfile = resolveAutomationProfileId(editSettings.profile);
                        const previewSample =
                          previewProfile === 'gustavo_ecoprev'
                            ? {
                                empresa: 'Silva & Costa Advogados',
                                cidade: 'São Paulo, SP',
                                segmento: 'Direito Trabalhista',
                              }
                            : previewProfile === 'sergio'
                              ? {
                                  empresa: 'Fazenda Santa Luzia',
                                  cidade: 'Uberaba, MG',
                                  segmento: 'Fazenda de Gado',
                                }
                              : {
                                  empresa: 'Clínica Sorriso',
                                  cidade: 'Sorocaba, SP',
                                  segmento: 'Clínica Médica',
                                };
                        return (
                          <div className="bg-[#0b141a] p-3.5 rounded-[14px] border border-[#0a3d2a]">
                            <span className="text-[11px] font-medium text-[#8696a0] flex items-center gap-1.5 mb-2">
                              <Smartphone className="w-3.5 h-3.5 text-[#7fe0b0]" /> Prévia WhatsApp ({previewSample.empresa} · {previewSample.cidade})
                            </span>
                            <div className="bg-[#005c4b] text-[#e9edef] p-3 rounded-[12px] rounded-tr-none text-xs leading-relaxed">
                              <p className="whitespace-pre-wrap">
                                {(editSettings.initial_message_template || '')
                                  .replace(/\{empresa\}/g, previewSample.empresa)
                                  .replace(/\{cidade\}/g, previewSample.cidade)
                                  .replace(/\{segmento\}/g, previewSample.segmento)}
                              </p>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* ABA 04: CÉREBRO IA & API */}
                {settingsTab === 'ai' && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#111815] flex items-center gap-1.5">
                        <Bot className="w-4 h-4 text-[#0f6b43]" />
                        <span>Instruções da IA SDR (prompt e regras de qualificação)</span>
                      </label>
                      <textarea
                        rows={7}
                        value={editSettings.ai_prompt || ''}
                        onChange={(e) =>
                          setEditSettings({ ...editSettings, ai_prompt: e.target.value })
                        }
                        placeholder="Instruções para atendimento e qualificação da IA SDR..."
                        className="w-full rounded-[12px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white p-3 font-mono text-[16px] sm:text-xs text-[#111815] leading-relaxed focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#e1e8e3]">
                      <label className="text-xs font-semibold text-[#111815] flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-[#0f6b43]" />
                        <span>Chave de API de IA (Gemini / OpenAI — opcional)</span>
                      </label>
                      <input
                        type="password"
                        value={editSettings.ai_api_key || ''}
                        onChange={(e) =>
                          setEditSettings({ ...editSettings, ai_api_key: e.target.value })
                        }
                        placeholder="Cole sua API Key (AIzaSy... ou sk-...)"
                        className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                      />
                      <p className="text-xs text-[#5e6e64]">
                        Se deixado em branco, o motor heurístico integrado realiza a qualificação em tempo real.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Rodapé Modal Configurações */}
              <div className="px-5 py-3.5 border-t border-[#e1e8e3] bg-[#f6f9f7] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-white hover:bg-[#eef3f0] border border-[#cdd9d1] text-[#2b3a31] text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={isSavingSettings}
                  className="pt-btn min-h-[44px] px-5 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSavingSettings ? 'Salvando...' : 'Salvar alterações'}</span>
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
            className="fixed inset-0 z-50 bg-[#0a2319]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsManualLeadModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#e1e8e3] rounded-t-[20px] sm:rounded-[18px] overflow-hidden w-full max-w-md flex flex-col shadow-[0_24px_48px_-16px_rgba(10,61,42,0.35)] pb-safe"
            >
              <div className="px-5 py-4 border-b border-[#e1e8e3] flex items-center justify-between bg-[#f6f9f7]">
                <h3 id="manual-lead-title" className="text-base font-semibold text-[#111815] flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#0f6b43]" /> Cadastrar contato
                </h3>
                <button
                  type="button"
                  onClick={() => setIsManualLeadModalOpen(false)}
                  aria-label="Fechar modal"
                  className="pt-btn min-h-[38px] min-w-[38px] rounded-[10px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] border border-[#e1e8e3] bg-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => handleAddManualLead(e, false)} className="p-5 space-y-3.5 text-xs">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#2b3a31] block">
                    Nome da empresa *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualLeadForm.company_name}
                    onChange={(e) =>
                      setManualLeadForm({ ...manualLeadForm, company_name: e.target.value })
                    }
                    placeholder="Ex: Laticínio Bela Vista"
                    className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#2b3a31] block">
                    Telefone / WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualLeadForm.phone}
                    onChange={(e) => setManualLeadForm({ ...manualLeadForm, phone: e.target.value })}
                    placeholder="Ex: (15) 99876-5432"
                    className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#2b3a31] block">
                      Cidade / UF
                    </label>
                    <input
                      type="text"
                      value={manualLeadForm.city}
                      onChange={(e) => setManualLeadForm({ ...manualLeadForm, city: e.target.value })}
                      placeholder="Sorocaba, SP"
                      className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#2b3a31] block">
                      Segmento
                    </label>
                    <input
                      type="text"
                      value={manualLeadForm.segment}
                      onChange={(e) =>
                        setManualLeadForm({ ...manualLeadForm, segment: e.target.value })
                      }
                      placeholder="Laticínios"
                      className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#e1e8e3] flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsManualLeadModalOpen(false)}
                    className="pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] bg-white border border-[#cdd9d1] text-[#2b3a31] text-xs font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingManualLead}
                    className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-[#f1f8f3] hover:bg-[#e3f1e8] border border-[#b8dec9] text-[#0a3d2a] text-xs font-semibold cursor-pointer"
                  >
                    Salvar na fila
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleAddManualLead(e, true)}
                    disabled={isSubmittingManualLead}
                    className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{isSubmittingManualLead ? 'Enviando...' : 'Salvar e disparar'}</span>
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
            className="fixed inset-0 z-50 bg-[#0a2319]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsRecordReplyModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#e1e8e3] rounded-t-[20px] sm:rounded-[18px] overflow-hidden w-full max-w-lg flex flex-col shadow-[0_24px_48px_-16px_rgba(10,61,42,0.35)] pb-safe"
            >
              <div className="px-5 py-4 border-b border-[#e1e8e3] flex items-center justify-between bg-[#f6f9f7]">
                <h3 id="record-reply-title" className="text-base font-semibold text-[#111815] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#0f6b43]" />
                  <span>Registrar resposta do contato</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsRecordReplyModalOpen(false)}
                  aria-label="Fechar modal de resposta"
                  className="pt-btn min-h-[38px] min-w-[38px] rounded-[10px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] border border-[#e1e8e3] bg-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleRecordReplySubmit} className="p-5 space-y-4 text-xs">
                <p className="text-[#5e6e64] leading-relaxed">
                  Registre manualmente ou simule uma mensagem recebida no WhatsApp para testar a qualificação e réplica automática da IA SDR.
                </p>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#2b3a31] block">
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
                    className="w-full min-h-[44px] rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white px-3 py-2 font-mono text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#2b3a31] block">
                    Mensagem recebida *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={recordReplyForm.message}
                    onChange={(e) =>
                      setRecordReplyForm({ ...recordReplyForm, message: e.target.value })
                    }
                    placeholder="Ex: Olá, tenho interesse sim! Como funciona e qual o valor?"
                    className="w-full rounded-[12px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white p-3 text-[16px] sm:text-xs text-[#111815] focus:outline-none resize-none"
                  />
                </div>

                <div className="pt-2 border-t border-[#e1e8e3] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsRecordReplyModalOpen(false)}
                    className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-white border border-[#cdd9d1] text-[#2b3a31] text-xs font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingReply}
                    className="pt-btn min-h-[44px] px-5 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isSubmittingReply ? 'Processando...' : 'Confirmar e notificar IA'}</span>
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
