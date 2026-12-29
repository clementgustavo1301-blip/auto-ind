'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Lead, IndustrialLead } from '@/types';
import { toDialablePhone, formatPhoneDisplay } from '@/lib/phone';
import {
  Send,
  Phone,
  Smartphone,
  CheckCheck,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Sliders,
  Search,
  UserCheck,
  ExternalLink,
  ChevronRight,
  Smile,
  Paperclip,
  Mic,
  Camera,
  MoreVertical,
  ArrowLeft,
  QrCode,
  LogOut,
  Zap,
  X,
  Database,
  Download,
  Volume2,
  VolumeX,
  Film,
  Bot,
  FlaskConical,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { WhatsAppLog } from '@/lib/supabase';
import { soundEngine } from '@/lib/sound-effects';
import { PromoVideoStudio } from '@/components/PromoVideoStudio';
import { interpolateVariables } from '@/lib/templateInterpolation';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { CopyButton } from '@/components/ui/CopyButton';
import {
  getCampaignStatusVisual,
  nomeProprio,
  pluralizar,
} from '@/lib/formatters';

function OdometerCounter({ value }: { value: number }) {
  const digits = String(value).split('');
  return (
    <span className="inline-flex items-center font-mono font-semibold text-[#111815] bg-[#f6f9f7] px-2 py-0.5 rounded-[8px] border border-[#e1e8e3] overflow-hidden leading-none tabular-nums">
      {digits.map((digit, index) => (
        <span
          key={index}
          className="relative inline-block h-[14px] w-[8px] text-center overflow-hidden"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={`${index}-${digit}`}
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -12, opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="inline-block"
            >
              {digit}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

interface WhatsAppCampaignPanelProps {
  initialLeads?: (Lead | IndustrialLead)[];
  onBackToSearch?: () => void;
  onOpenAutomation?: () => void;
}

type LeadStatus = 'idle' | 'queued' | 'typing' | 'sent' | 'failed' | 'limit_reached';

interface CampaignLeadItem {
  id: string;
  lead: Lead | IndustrialLead;
  phone: string;
  selected: boolean;
  status: LeadStatus;
  queueId?: string;
  error?: string;
}

const LOGS_SQL_SCRIPT = `CREATE TABLE IF NOT EXISTS public.whatsapp_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    lead_name VARCHAR(255),
    company VARCHAR(255),
    city VARCHAR(100),
    category VARCHAR(100),
    message TEXT NOT NULL,
    status VARCHAR(30) DEFAULT 'queued' NOT NULL,
    queue_id VARCHAR(100),
    error_message TEXT,
    sent_at TIMESTAMP WITH TIME ZONE
);
ALTER TABLE public.whatsapp_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Permitir anon" ON public.whatsapp_logs FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);`;

const HIGH_RESPONSE_TEMPLATES = [
  {
    id: 'salt_direct',
    tag: 'Sal de Mossoró',
    title: 'Sal Marinho / Mineral Branco de Mossoró',
    preview: '"Fornecimento direto de sal marinho e mineral branco de Mossoró (RN)..."',
    body: '{{saudacao}}, tudo bem? 😊 Trabalho com fornecimento direto de sal marinho e sal mineral branco de Mossoró (RN) — grosso, industrial e para criação de gado, ensacado ou a granel — com alta pureza, qualidade nutricional, constância na entrega e boas condições comerciais.\n\nVi o trabalho da {{empresa}} em {{cidade}} — vocês estão cotando ou repondo estoque nos próximos dias? Se fizer sentido, posso te enviar uma tabela/cotação rápida por aqui mesmo.',
  },
  {
    id: 'curiosity',
    tag: 'Curiosidade',
    title: 'Curiosidade & Detalhe',
    preview: '"Reparei em um detalhe específico que me chamou atenção..."',
    body: '{{saudacao}}, {{nome}}! Tudo bem?\n\nEstava dando uma olhada aqui na {{empresa}} em {{cidade}} e reparei em um detalhe bem específico sobre a presença e demanda de vocês em {{categoria}} que me chamou atenção.\n\nÉ você mesmo que cuida dessa parte ou quem seria a melhor pessoa para eu falar?',
  },
  {
    id: 'demand',
    tag: 'Demanda',
    title: 'Pergunta de Demanda',
    preview: '"Ainda têm capacidade para novos clientes ou agenda cheia?"',
    body: '{{saudacao}}, {{nome}}, tudo bom?\n\nVi a {{empresa}} aqui em {{cidade}} e queria tirar uma dúvida rápida sobre {{categoria}} com você: vocês ainda têm capacidade para novos clientes este mês ou a agenda já está cheia?',
  },
  {
    id: 'quick',
    tag: '1 Minuto',
    title: 'Dúvida Rápida',
    preview: '"Encontrei a empresa... teria 1 min para tirar uma dúvida?"',
    body: 'Oi, {{nome}}! {{saudacao}}.\n\nEncontrei a {{empresa}} pesquisando referências em {{categoria}} na região de {{cidade}}.\n\nVocê teria 1 minutinho para me tirar uma dúvida rápida sobre como vocês atendem hoje?',
  },
];

function notifyTelemetryRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('leadcore:refresh-telemetry'));
  }
}

export function WhatsAppCampaignPanel({
  initialLeads = [],
  onBackToSearch,
  onOpenAutomation,
}: WhatsAppCampaignPanelProps) {
  const { toast, confirm } = useFeedback();

  // 1. Lista de Leads
  const [leadItems, setLeadItems] = useState<CampaignLeadItem[]>(() =>
    initialLeads
      .filter((l) => Boolean(l.whatsapp && l.whatsapp.trim().length > 0))
      .map((l) => ({
        id: l.id,
        lead: l,
        phone: toDialablePhone(l.whatsapp || ''),
        selected: true,
        status: 'idle',
      }))
  );

  const [selectedLeadId, setSelectedLeadId] = useState<string>(() =>
    leadItems.length > 0 ? leadItems[0].id : ''
  );

  const [leadSearch, setLeadSearch] = useState('');
  const [mobileSection, setMobileSection] = useState<'queue' | 'compose' | 'preview'>('compose');
  const [activeMainTab, setActiveMainTab] = useState<'campaign' | 'logs' | 'studio'>('campaign');
  const [showQuickTest, setShowQuickTest] = useState(false);

  const [isEnqueuingAutomation, setIsEnqueuingAutomation] = useState(false);
  const [automationEnqueueSuccess, setAutomationEnqueueSuccess] = useState<string | null>(null);

  // 2. Modelo de Mensagem
  const [messageTemplate, setMessageTemplate] = useState<string>(HIGH_RESPONSE_TEMPLATES[0].body);
  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [showSimulatedTyping, setShowSimulatedTyping] = useState<boolean>(false);

  // 3. Status da Conexão WhatsApp
  const [serviceStatus, setServiceStatus] = useState<{
    connected: boolean;
    logged_in: boolean;
    sent_today: number;
    daily_limit: number;
    limit_reached: boolean;
    queue_length: number;
    phone?: string;
    push_name?: string;
    jid?: string;
    is_typing?: boolean;
    typing_phone?: string;
    inbound_count?: number;
  }>({
    connected: false,
    logged_in: false,
    sent_today: 0,
    daily_limit: 15,
    limit_reached: false,
    queue_length: 0,
  });

  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [campaignProgress, setCampaignProgress] = useState<{
    total: number;
    sent: number;
    queued: number;
  }>({ total: 0, sent: 0, queued: 0 });

  useEffect(() => {
    if (initialLeads.length > 0) {
      const filtered = initialLeads
        .filter((l) => Boolean(l.whatsapp && l.whatsapp.trim().length > 0))
        .map((l) => ({
          id: l.id,
          lead: l,
          phone: toDialablePhone(l.whatsapp || ''),
          selected: true,
          status: 'idle' as LeadStatus,
        }));
      setLeadItems(filtered);
      if (filtered.length > 0 && !selectedLeadId) {
        setSelectedLeadId(filtered[0].id);
      }
    }
  }, [initialLeads, selectedLeadId]);

  const fetchStatus = useCallback(async () => {
    try {
      setIsCheckingStatus(true);
      const res = await fetch('/api/whatsapp/status', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.status) {
          setServiceStatus(data.status);
        }

        if (Array.isArray(data.queue)) {
          setLeadItems((prev) => {
            if (prev.length === 0 && data.queue.length > 0) {
              return data.queue.map((q: { id: string; phone?: string; status: LeadStatus; error?: string }) => ({
                id: q.id,
                lead: {
                  id: q.id,
                  name: q.phone ? `Lead ${formatPhoneDisplay(q.phone)}` : 'Destinatário',
                  whatsapp: q.phone || '',
                  city: 'Fila Whatsmeow',
                  country: 'Brasil',
                  category: 'Campanha',
                },
                phone: toDialablePhone(q.phone || ''),
                selected: true,
                status: q.status,
                queueId: q.id,
                error: q.error,
              }));
            }

            return prev.map((item) => {
              const cleanPhone = item.phone.replace(/\D/g, '');
              const foundInQueue = data.queue.find((q: { id: string; phone?: string }) => {
                if (item.queueId && q.id === item.queueId) return true;
                const qPhone = (q.phone || '').replace(/\D/g, '');
                if (
                  qPhone &&
                  (qPhone === cleanPhone ||
                    qPhone === '55' + cleanPhone ||
                    cleanPhone === '55' + qPhone)
                ) {
                  return true;
                }
                return false;
              });

              if (foundInQueue) {
                return {
                  ...item,
                  status: foundInQueue.status as LeadStatus,
                  error: foundInQueue.error,
                  queueId: foundInQueue.id,
                };
              }
              return item;
            });
          });
        }
      } else {
        setServiceStatus((prev) => ({
          ...prev,
          connected: false,
          logged_in: false,
          phone: undefined,
          push_name: undefined,
          jid: undefined,
        }));
      }
    } catch {
      setServiceStatus((prev) => ({
        ...prev,
        connected: false,
        logged_in: false,
        phone: undefined,
        push_name: undefined,
        jid: undefined,
      }));
    } finally {
      setIsCheckingStatus(false);
    }
  }, []);

  // Detalhes da Falha e Reenvio
  const [selectedErrorLead, setSelectedErrorLead] = useState<CampaignLeadItem | null>(null);
  const [editingPhone, setEditingPhone] = useState<string>('');

  // Saudação automática baseada no horário atual
  const currentGreeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return 'Bom dia';
    if (hour >= 12 && hour < 18) return 'Boa tarde';
    return 'Boa noite';
  }, []);

  const handleRetryLead = async (leadToRetry: CampaignLeadItem, customPhone?: string) => {
    const phoneToSend = toDialablePhone(customPhone || leadToRetry.phone);
    if (!phoneToSend) {
      toast({ title: 'Número de telefone inválido', variant: 'error' });
      return;
    }

    const l = leadToRetry.lead;
    const empresaNome = 'razaoSocial' in l && l.razaoSocial ? l.razaoSocial : l.name;
    const primeiroNome = l.name.split(' ')[0] || l.name;
    const categoryValue =
      l.category || ('mainActivity' in l && l.mainActivity ? l.mainActivity : '');

    const finalMsg = interpolateVariables(messageTemplate, {
      nome: primeiroNome,
      primeiro_nome: primeiroNome,
      empresa: empresaNome,
      cidade: l.city,
      categoria: categoryValue,
      segmento: categoryValue,
      telefone: phoneToSend,
      saudacao: currentGreeting,
    });

    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phoneToSend,
          message: finalMsg,
          media_url: mediaUrl.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (data.queued && data.queue_id) {
        setLeadItems((prev) =>
          prev.map((it) =>
            it.id === leadToRetry.id
              ? { ...it, status: 'queued', queueId: data.queue_id, error: undefined, phone: phoneToSend }
              : it
          )
        );
        setSelectedErrorLead(null);
        setEditingPhone('');
        toast({ title: 'Reenvio enfileirado', description: formatPhoneDisplay(phoneToSend), variant: 'success' });
        fetchStatus();
      } else {
        toast({
          title: 'Erro ao reenviar',
          description: data.error || 'Falha no microserviço',
          variant: 'error',
        });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro de rede';
      toast({ title: 'Erro de comunicação', description: msg, variant: 'error' });
    }
  };

  // 4. Configurações Dinâmicas Anti-Ban
  const [antiBanConfig, setAntiBanConfig] = useState({
    daily_limit: 15,
    min_delay_sec: 30,
    max_delay_sec: 70,
    typing_speed_ms: 150,
    min_typing_sec: 3,
    max_typing_sec: 15,
    sent_today: 0,
  });

  const [showConfigPanel, setShowConfigPanel] = useState<boolean>(false);
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);
  const [configSuccessMsg, setConfigSuccessMsg] = useState<string>('');
  const [simulatedCountdown, setSimulatedCountdown] = useState<number | null>(null);
  const [antiBanDrafts, setAntiBanDrafts] = useState<Record<string, string>>({});
  const showConfigPanelRef = useRef<boolean>(false);
  const isConfigDirtyRef = useRef<boolean>(false);

  useEffect(() => {
    showConfigPanelRef.current = showConfigPanel;
  }, [showConfigPanel]);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/whatsapp/config', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setAntiBanConfig((prev) => {
          if (showConfigPanelRef.current || isConfigDirtyRef.current) {
            return { ...prev, sent_today: data.sent_today ?? prev.sent_today };
          }
          return { ...prev, ...data };
        });
      }
    } catch {
      // silencioso
    }
  }, []);

  const persistConfigPayload = async (
    payload: typeof antiBanConfig,
    customSuccessMsg?: string
  ) => {
    setIsSavingConfig(true);
    setConfigSuccessMsg('');

    try {
      const res = await fetch('/api/whatsapp/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        isConfigDirtyRef.current = false;
        setAntiBanDrafts({});
        soundEngine.playSentNotification();
        const message =
          customSuccessMsg || 'Regras anti-ban salvas e aplicadas no microserviço.';
        setConfigSuccessMsg(message);
        toast({ title: message, variant: 'success' });
        fetchStatus();
        notifyTelemetryRefresh();
        setTimeout(() => setConfigSuccessMsg(''), 4000);
      } else {
        toast({ title: 'Erro ao salvar regras anti-ban no microserviço', variant: 'error' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Falha de comunicação', description: msg, variant: 'error' });
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    soundEngine.playMechanicalClick('primary');
    await persistConfigPayload(antiBanConfig);
  };

  const handleResetCounter = async () => {
    const ok = await confirm({
      title: 'Zerar Contador Diário',
      description: 'Deseja reiniciar o contador de mensagens enviadas hoje para 0?',
      confirmLabel: 'Zerar Contador',
      destructive: true,
    });
    if (!ok) return;

    try {
      const res = await fetch('/api/whatsapp/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sent_today: 0 }),
      });
      if (res.ok) {
        setAntiBanConfig((prev) => ({ ...prev, sent_today: 0 }));
        fetchStatus();
        notifyTelemetryRefresh();
        toast({ title: 'Contador diário zerado para 0', variant: 'success' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha de rede';
      toast({ title: 'Erro ao resetar contador', description: msg, variant: 'error' });
    }
  };

  const applyPreset = (preset: 'safe' | 'medium' | 'fast' | 'test') => {
    soundEngine.playMechanicalClick('secondary');
    let nextConfig = { ...antiBanConfig };
    if (preset === 'safe') {
      nextConfig = {
        ...nextConfig,
        daily_limit: 15,
        min_delay_sec: 40,
        max_delay_sec: 80,
        typing_speed_ms: 180,
        min_typing_sec: 4,
        max_typing_sec: 20,
      };
    } else if (preset === 'medium') {
      nextConfig = {
        ...nextConfig,
        daily_limit: 30,
        min_delay_sec: 25,
        max_delay_sec: 50,
        typing_speed_ms: 140,
        min_typing_sec: 3,
        max_typing_sec: 15,
      };
    } else if (preset === 'fast') {
      nextConfig = {
        ...nextConfig,
        daily_limit: 60,
        min_delay_sec: 15,
        max_delay_sec: 30,
        typing_speed_ms: 90,
        min_typing_sec: 2,
        max_typing_sec: 8,
      };
    } else if (preset === 'test') {
      nextConfig = {
        ...nextConfig,
        daily_limit: 100,
        min_delay_sec: 4,
        max_delay_sec: 8,
        typing_speed_ms: 50,
        min_typing_sec: 2,
        max_typing_sec: 5,
      };
    }
    setAntiBanDrafts({});
    setAntiBanConfig(nextConfig);
    void persistConfigPayload(nextConfig, 'Preset anti-ban aplicado e salvo.');
  };

  // 5. Modal de QR Code & Conexão WhatsApp
  const [showQRModal, setShowQRModal] = useState<boolean>(false);
  const [qrCodeData, setQRCodeData] = useState<{
    connected?: boolean;
    logged_in?: boolean;
    has_qr?: boolean;
    qr_base64?: string;
    qr_code?: string;
    status?: string;
    stale_session?: boolean;
  } | null>(null);
  const [isLoadingQR, setIsLoadingQR] = useState<boolean>(false);
  const [isDisconnecting, setIsDisconnecting] = useState<boolean>(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [inputEndpointUrl, setInputEndpointUrl] = useState<string>('');
  const [isUpdatingEndpoint, setIsUpdatingEndpoint] = useState<boolean>(false);
  const [endpointFeedback, setEndpointFeedback] = useState<string>('');

  // Fechar modais com tecla Escape
  useEffect(() => {
    if (!showQRModal && !selectedErrorLead) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedErrorLead) setSelectedErrorLead(null);
        else if (showQRModal) setShowQRModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQRModal, selectedErrorLead]);

  useEffect(() => {
    fetch('/api/whatsapp/endpoint')
      .then((res) => res.json())
      .then((d) => {
        if (d.url) setInputEndpointUrl(d.url);
      })
      .catch(() => {});
  }, []);

  const fetchQR = useCallback(async () => {
    try {
      setIsLoadingQR(true);
      const res = await fetch('/api/whatsapp/qr', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setQRCodeData(data);
        setQrError(null);
        if (data.logged_in && data.connected) {
          fetchStatus();
          notifyTelemetryRefresh();
        }
      } else {
        const errData = await res.json().catch(() => null);
        setQrError(errData?.error || 'Microserviço WhatsApp indisponível na porta 5001.');
      }
    } catch {
      setQrError('Falha ao conectar ao servidor local do WhatsApp.');
    } finally {
      setIsLoadingQR(false);
    }
  }, [fetchStatus]);

  const handleSaveEndpoint = async (customUrl?: string) => {
    const urlToSave = (customUrl || inputEndpointUrl).trim();
    if (!urlToSave) return;
    try {
      setIsUpdatingEndpoint(true);
      setEndpointFeedback('Testando conexão...');
      const res = await fetch('/api/whatsapp/endpoint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlToSave }),
      });
      const data = await res.json();
      if (res.ok && data.reachable) {
        setEndpointFeedback('Conectado com sucesso ao microserviço.');
        setQrError(null);
        toast({ title: 'Endpoint WhatsApp conectado', variant: 'success' });
        await fetchStatus();
        await fetchQR();
        notifyTelemetryRefresh();
      } else if (res.ok) {
        setEndpointFeedback('URL salva, aguardando resposta do microserviço.');
      } else {
        setEndpointFeedback(data.error || 'Falha ao conectar');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      setEndpointFeedback(`Erro na requisição: ${msg}`);
    } finally {
      setIsUpdatingEndpoint(false);
    }
  };

  // 7. Logs Supabase & Sound Design
  const [isSoundMuted, setIsSoundMuted] = useState<boolean>(() => soundEngine.getMuted());
  const [templateFlashKey, setTemplateFlashKey] = useState<number>(0);
  const [jumpingTag, setJumpingTag] = useState<{ id: number; tag: string } | null>(null);
  const [justFinishedTyping, setJustFinishedTyping] = useState<boolean>(false);
  const [cloudLogs, setCloudLogs] = useState<WhatsAppLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState<boolean>(false);
  const [logsSearch, setLogsSearch] = useState<string>('');
  const [logsStatusFilter, setLogsStatusFilter] = useState<string>('all');
  const [logsTableMissing, setLogsTableMissing] = useState<boolean>(false);

  const fetchLogs = useCallback(async () => {
    try {
      setIsLoadingLogs(true);
      const params = new URLSearchParams();
      if (logsStatusFilter !== 'all') params.set('status', logsStatusFilter);
      if (logsSearch.trim()) params.set('search', logsSearch.trim());
      params.set('limit', '100');

      const res = await fetch(`/api/whatsapp/logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCloudLogs(data.logs || []);
        setLogsTableMissing(false);
      } else {
        const err = await res.json().catch(() => null);
        if (err?.error?.includes('whatsapp_logs') || err?.error?.includes('schema cache')) {
          setLogsTableMissing(true);
        }
      }
    } catch {
      // silencioso
    } finally {
      setIsLoadingLogs(false);
    }
  }, [logsSearch, logsStatusFilter]);

  useEffect(() => {
    if (activeMainTab === 'logs') {
      fetchLogs();
    }
  }, [activeMainTab, fetchLogs]);

  const exportLogsToCSV = () => {
    if (cloudLogs.length === 0) {
      toast({ title: 'Nenhum log encontrado para exportar', variant: 'warning' });
      return;
    }
    const headers = [
      'Data_Hora',
      'Telefone',
      'Destinatario',
      'Empresa',
      'Cidade',
      'Setor',
      'Status',
      'Mensagem',
      'Erro',
    ];
    const rows = cloudLogs.map((l) => [
      l.created_at ? new Date(l.created_at).toLocaleString('pt-BR') : '',
      l.phone || '',
      `"${(l.lead_name || '').replace(/"/g, '""')}"`,
      `"${(l.company || '').replace(/"/g, '""')}"`,
      `"${(l.city || '').replace(/"/g, '""')}"`,
      `"${(l.category || '').replace(/"/g, '""')}"`,
      l.status || '',
      `"${(l.message || '').replace(/"/g, '""')}"`,
      `"${(l.error_message || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whatsapp-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: 'CSV exportado com sucesso', description: `${cloudLogs.length} registros`, variant: 'success' });
  };

  const handleDisconnect = async () => {
    const ok = await confirm({
      title: 'Desconectar Sessão WhatsApp',
      description:
        'Deseja desconectar a sessão atual do WhatsApp para parear outro aparelho via QR Code?',
      confirmLabel: 'Desconectar',
      destructive: true,
    });
    if (!ok) return;

    try {
      setIsDisconnecting(true);
      setQRCodeData(null);
      setServiceStatus((prev) => ({
        ...prev,
        connected: false,
        logged_in: false,
        phone: undefined,
        push_name: undefined,
        jid: undefined,
      }));
      await fetch('/api/whatsapp/disconnect', { method: 'POST' });
      setShowQRModal(true);
      await fetchQR();
      await fetchStatus();
      notifyTelemetryRefresh();
      toast({ title: 'Sessão desconectada', description: 'Escaneie um novo QR Code.', variant: 'info' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro de rede';
      toast({ title: 'Falha ao desconectar', description: msg, variant: 'error' });
    } finally {
      setIsDisconnecting(false);
    }
  };

  useEffect(() => {
    if (!showQRModal) return;
    fetchQR();
    const interval = setInterval(fetchQR, 3000);
    return () => clearInterval(interval);
  }, [showQRModal, fetchQR]);

  // 6. Disparo de Teste Rápido
  const [testPhone, setTestPhone] = useState<string>('');
  const [testMessage, setTestMessage] = useState<string>(
    'Olá! Esta é uma mensagem de teste enviada pela automação WhatsApp com digitação humanizada.'
  );
  const [isSendingTest, setIsSendingTest] = useState<boolean>(false);
  const [testFeedback, setTestFeedback] = useState<{
    success: boolean;
    message: string;
    queue_id?: string;
    phone?: string;
    time?: string;
  } | null>(null);

  const handleSendTest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = toDialablePhone(testPhone);
    if (!clean) {
      toast({ title: 'Informe um número de telefone válido para o teste', variant: 'warning' });
      return;
    }

    if (!serviceStatus.logged_in) {
      setShowQRModal(true);
      toast({
        title: 'WhatsApp não conectado',
        description: 'Escaneie o QR Code antes de enviar uma mensagem de teste.',
        variant: 'warning',
      });
      return;
    }

    setIsSendingTest(true);
    setTestFeedback(null);

    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: clean,
          message: testMessage,
          media_url: mediaUrl.trim() || undefined,
        }),
      });

      const data = await res.json();
      const now = new Date().toLocaleTimeString('pt-BR');

      if (data.queued && data.queue_id) {
        setTestFeedback({
          success: true,
          message: 'Mensagem de teste enfileirada! A digitação humanizada começará em instantes.',
          queue_id: data.queue_id,
          phone: clean,
          time: now,
        });
        toast({ title: 'Teste enfileirado', description: formatPhoneDisplay(clean), variant: 'success' });

        const testId = 'test_' + Date.now();
        const testItem: CampaignLeadItem = {
          id: testId,
          lead: {
            id: testId,
            name: `Contato de Teste (${clean})`,
            country: 'Brasil',
            whatsapp: clean,
            city: 'Teste',
            category: 'Validação',
          },
          phone: clean,
          selected: false,
          status: 'queued',
          queueId: data.queue_id,
        };

        setLeadItems((prev) => [testItem, ...prev]);
        setSelectedLeadId(testId);
        fetchStatus();
      } else {
        setTestFeedback({
          success: false,
          message: data.error || 'Erro ao enfileirar mensagem de teste.',
          phone: clean,
          time: now,
        });
        toast({
          title: 'Falha no envio de teste',
          description: data.error || 'Verifique a conexão do WhatsApp.',
          variant: 'error',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      setTestFeedback({
        success: false,
        message: `Falha na requisição: ${msg}`,
        phone: clean,
        time: new Date().toLocaleTimeString('pt-BR'),
      });
    } finally {
      setIsSendingTest(false);
    }
  };

  const [displayedTypingText, setDisplayedTypingText] = useState<string>('');

  const hasActiveQueue = useMemo(
    () => leadItems.some((it) => it.status === 'queued' || it.status === 'typing'),
    [leadItems]
  );

  useEffect(() => {
    fetchStatus();
    fetchConfig();
    const interval = setInterval(fetchStatus, hasActiveQueue ? 1500 : 4500);
    return () => clearInterval(interval);
  }, [hasActiveQueue, fetchStatus, fetchConfig]);

  useEffect(() => {
    const typingLead = leadItems.find((item) => item.status === 'typing');
    if (typingLead && typingLead.id !== selectedLeadId) {
      setSelectedLeadId(typingLead.id);
    }
  }, [leadItems, selectedLeadId]);

  const activeLead = useMemo(
    () => leadItems.find((item) => item.id === selectedLeadId) || leadItems[0],
    [leadItems, selectedLeadId]
  );

  const interpolatedMessage = useMemo(() => {
    if (!activeLead) return messageTemplate;
    const l = activeLead.lead;
    const empresaNome = 'razaoSocial' in l && l.razaoSocial ? l.razaoSocial : l.name;
    const primeiroNome = l.name.split(' ')[0] || l.name;
    const categoryValue =
      l.category || ('mainActivity' in l && l.mainActivity ? l.mainActivity : '');

    return interpolateVariables(messageTemplate, {
      nome: primeiroNome,
      primeiro_nome: primeiroNome,
      empresa: empresaNome,
      cidade: l.city,
      categoria: categoryValue,
      segmento: categoryValue,
      telefone: activeLead.phone || '',
      saudacao: currentGreeting,
    });
  }, [messageTemplate, activeLead, currentGreeting]);

  const estimatedTypingSec = useMemo(() => {
    const chars = interpolatedMessage.length;
    const ms = chars * antiBanConfig.typing_speed_ms;
    const clampedSec = Math.min(
      Math.max(ms / 1000, antiBanConfig.min_typing_sec),
      antiBanConfig.max_typing_sec
    );
    return clampedSec.toFixed(1);
  }, [interpolatedMessage, antiBanConfig]);

  // Efeito Máquina de Escrever Orgânico no Preview
  useEffect(() => {
    const isTyping = activeLead?.status === 'typing' || showSimulatedTyping;
    if (!isTyping) {
      setDisplayedTypingText(interpolatedMessage);
      return;
    }

    setDisplayedTypingText('');
    let currentIdx = 0;
    const fullText = interpolatedMessage;
    const totalChars = fullText.length;
    if (totalChars === 0) return;

    let timeoutId: ReturnType<typeof setTimeout>;
    let isCorrecting = false;

    const typeNextChar = () => {
      if (currentIdx >= totalChars) return;
      const targetChar = fullText[currentIdx];

      const canMakeTypo =
        !isCorrecting &&
        currentIdx > 3 &&
        /[a-zA-Záéíóúãõç]/i.test(targetChar) &&
        Math.random() < 0.035;

      if (canMakeTypo) {
        isCorrecting = true;
        const typoKeys = 'abcdefghijklmnopqrstuvwxyz';
        const randomTypo = typoKeys[Math.floor(Math.random() * typoKeys.length)];
        setDisplayedTypingText(fullText.slice(0, currentIdx) + randomTypo);

        timeoutId = setTimeout(() => {
          setDisplayedTypingText(fullText.slice(0, currentIdx));
          timeoutId = setTimeout(() => {
            currentIdx++;
            setDisplayedTypingText(fullText.slice(0, currentIdx));
            isCorrecting = false;
            timeoutId = setTimeout(typeNextChar, 80 + Math.random() * 60);
          }, 110 + Math.random() * 80);
        }, 180 + Math.random() * 120);
        return;
      }

      currentIdx++;
      setDisplayedTypingText(fullText.slice(0, currentIdx));
      soundEngine.playKeystroke(targetChar === ' ' || targetChar === '\n');

      let nextDelay: number;
      const baseMs = Math.max(30, Math.min(110, antiBanConfig.typing_speed_ms * 0.65));

      if (targetChar === '\n') {
        nextDelay = 550 + Math.random() * 450;
      } else if (targetChar === '.' || targetChar === '!' || targetChar === '?') {
        nextDelay = 400 + Math.random() * 350;
      } else if (targetChar === ',' || targetChar === ';' || targetChar === ':') {
        nextDelay = 220 + Math.random() * 200;
      } else if (targetChar === ' ') {
        nextDelay = 70 + Math.random() * 90;
      } else {
        const jitter = 0.6 + Math.random() * 0.8;
        nextDelay = Math.floor(baseMs * jitter);
        if (Math.random() < 0.04) {
          nextDelay += 250 + Math.random() * 280;
        }
      }

      timeoutId = setTimeout(typeNextChar, nextDelay);
    };

    timeoutId = setTimeout(typeNextChar, 350);
    return () => clearTimeout(timeoutId);
  }, [
    activeLead?.id,
    activeLead?.status,
    showSimulatedTyping,
    interpolatedMessage,
    antiBanConfig.typing_speed_ms,
  ]);

  const runLiveTypingSimulation = () => {
    soundEngine.playMechanicalClick('secondary');
    setJustFinishedTyping(false);
    const totalSec = parseFloat(estimatedTypingSec);
    setShowSimulatedTyping(true);
    setSimulatedCountdown(totalSec);

    const startTime = Date.now();
    const timer = setInterval(() => {
      const elapsed = (Date.now() - startTime) / 1000;
      const remaining = Math.max(0, totalSec - elapsed);
      setSimulatedCountdown(parseFloat(remaining.toFixed(1)));
      if (remaining <= 0) {
        clearInterval(timer);
        setShowSimulatedTyping(false);
        setSimulatedCountdown(null);
        setJustFinishedTyping(true);
        soundEngine.playSentNotification();
      }
    }, 100);
  };

  const handleSimulateQueueFlow = () => {
    soundEngine.playMechanicalClick('primary');
    let targetId = selectedLeadId;

    if (leadItems.length === 0) {
      const demoLeads: CampaignLeadItem[] = [
        {
          id: 'demo_virtuosa',
          lead: {
            id: 'demo_virtuosa',
            name: 'Clínica Virtuosa - Chapecó Passo dos Fortes',
            whatsapp: '5549999123401',
            city: 'Chapecó',
            country: 'Brasil',
            category: 'Clínicas de Estética',
          },
          phone: '5549999123401',
          selected: true,
          status: 'queued',
        },
        {
          id: 'demo_odonto',
          lead: {
            id: 'demo_odonto',
            name: 'Instituto Odonto Excellence Chapecó',
            whatsapp: '5549998451120',
            city: 'Chapecó',
            country: 'Brasil',
            category: 'Odontologia',
          },
          phone: '5549998451120',
          selected: true,
          status: 'queued',
        },
        {
          id: 'demo_derma',
          lead: {
            id: 'demo_derma',
            name: 'Clínica Dermatológica Santa Maria',
            whatsapp: '5549991048892',
            city: 'Chapecó',
            country: 'Brasil',
            category: 'Dermatologia',
          },
          phone: '5549991048892',
          selected: true,
          status: 'queued',
        },
      ];
      setLeadItems(demoLeads);
      targetId = 'demo_virtuosa';
      setSelectedLeadId('demo_virtuosa');
    } else {
      targetId = selectedLeadId || leadItems[0].id;
      setLeadItems((prev) =>
        prev.map((it) => (it.id === targetId ? { ...it, status: 'queued' } : it))
      );
    }

    setTimeout(() => {
      setLeadItems((prev) =>
        prev.map((it) => (it.id === targetId ? { ...it, status: 'typing' } : it))
      );
      setJustFinishedTyping(false);
    }, 800);

    setTimeout(() => {
      setLeadItems((prev) =>
        prev.map((it) => (it.id === targetId ? { ...it, status: 'sent' } : it))
      );
      setJustFinishedTyping(true);
      soundEngine.playSentNotification();
    }, 4200);
  };

  const filteredLeadItems = useMemo(() => {
    if (!leadSearch.trim()) return leadItems;
    const s = leadSearch.toLowerCase();
    return leadItems.filter(
      (item) =>
        item.lead.name.toLowerCase().includes(s) ||
        item.phone.includes(s) ||
        item.lead.city.toLowerCase().includes(s) ||
        item.lead.category.toLowerCase().includes(s)
    );
  }, [leadItems, leadSearch]);

  const selectedCount = useMemo(
    () => leadItems.filter((item) => item.selected).length,
    [leadItems]
  );

  const handleToggleSelectAll = (check: boolean) => {
    soundEngine.playMechanicalClick('checkbox');
    setLeadItems((prev) => prev.map((item) => ({ ...item, selected: check })));
  };

  const handleToggleItem = (id: string) => {
    soundEngine.playMechanicalClick('checkbox');
    setLeadItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  };

  const applyTemplateWithFlash = (tpl: string) => {
    soundEngine.playTemplateFlash();
    setTemplateFlashKey((prev) => prev + 1);
    setMessageTemplate(tpl);
  };

  const insertTag = (tag: string) => {
    soundEngine.playVariableSnap();
    setJumpingTag({ id: Date.now(), tag: `{{${tag}}}` });
    setMessageTemplate((prev) => `${prev} {{${tag}}}`);
    setTimeout(() => setJumpingTag(null), 320);
  };

  const handleStartBatchDispatch = async () => {
    soundEngine.playShockwave();
    const toSend = leadItems.filter((item) => item.selected && item.status !== 'sent');
    if (toSend.length === 0) {
      toast({ title: 'Nenhum lead selecionado para disparo', variant: 'warning' });
      return;
    }

    if (!serviceStatus.logged_in) {
      setShowQRModal(true);
      toast({
        title: 'WhatsApp não autenticado',
        description: 'Escaneie o QR Code para iniciar os disparos.',
        variant: 'warning',
      });
      return;
    }

    setIsSending(true);
    setCampaignProgress({ total: toSend.length, sent: 0, queued: 0 });
    let queuedCount = 0;

    for (const item of toSend) {
      const l = item.lead;
      const empresaNome = 'razaoSocial' in l && l.razaoSocial ? l.razaoSocial : l.name;
      const primeiroNome = l.name.split(' ')[0] || l.name;
      const categoryValue =
        l.category || ('mainActivity' in l && l.mainActivity ? l.mainActivity : '');

      const finalMsg = interpolateVariables(messageTemplate, {
        nome: primeiroNome,
        primeiro_nome: primeiroNome,
        empresa: empresaNome,
        cidade: l.city,
        categoria: categoryValue,
        segmento: categoryValue,
        telefone: item.phone || '',
        saudacao: currentGreeting,
      });

      try {
        const res = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: item.phone,
            message: finalMsg,
            media_url: mediaUrl.trim() || undefined,
            lead_name: l.name,
            company: empresaNome,
            city: l.city,
            category: l.category,
          }),
        });

        const data = await res.json();
        if (data.queued && data.queue_id) {
          queuedCount++;
          setLeadItems((prev) =>
            prev.map((it) =>
              it.id === item.id ? { ...it, status: 'queued', queueId: data.queue_id } : it
            )
          );
        } else {
          setLeadItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? { ...it, status: 'failed', error: data.error || 'Erro ao enfileirar' }
                : it
            )
          );
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Falha de rede';
        setLeadItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, status: 'failed', error: msg } : it))
        );
      }

      setCampaignProgress((prev) => ({ ...prev, queued: queuedCount }));
    }

    setIsSending(false);
    fetchStatus();
    notifyTelemetryRefresh();
    toast({
      title: `${queuedCount} de ${toSend.length} leads enfileirados`,
      description: 'O disparador enviará respeitando os intervalos anti-ban.',
      variant: queuedCount > 0 ? 'success' : 'error',
    });
  };

  const handleEnqueueToAutomation = async () => {
    const selected = leadItems.filter((it) => it.selected);
    if (selected.length === 0) {
      toast({
        title: 'Selecione ao menos um lead na fila',
        description: 'Marque os leads desejados antes de enviá-los ao Robô IA.',
        variant: 'warning',
      });
      return;
    }

    setIsEnqueuingAutomation(true);
    setAutomationEnqueueSuccess(null);
    soundEngine.playMechanicalClick('primary');

    try {
      const formatted = selected.map((it) => {
        const l = it.lead;
        const companyName = 'razaoSocial' in l && l.razaoSocial ? l.razaoSocial : l.name;
        const stateVal = 'state' in l && l.state ? l.state : 'SP';
        const segmentVal =
          l.category || ('mainActivity' in l && l.mainActivity ? l.mainActivity : '') || 'Indústria';
        const hasCnpj = 'cnpj' in l && Boolean(l.cnpj);
        return {
          company_name: companyName,
          phone: it.phone,
          city: l.city || 'São Paulo',
          state: stateVal,
          segment: segmentVal,
          source: hasCnpj ? 'industries_selection' : 'local_selection',
        };
      });

      const res = await fetch('/api/automation/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leads: formatted }),
      });

      if (res.ok) {
        const data = await res.json();
        soundEngine.playSentNotification();
        const msg = `${data.added} leads enviados ao Robô IA (${data.duplicates} duplicados ignorados).`;
        setAutomationEnqueueSuccess(msg);
        toast({ title: 'Leads adicionados ao Piloto Automático', description: msg, variant: 'success' });
        notifyTelemetryRefresh();
      } else {
        const err = await res.json();
        toast({
          title: 'Erro ao enviar para o Robô IA',
          description: err.error || 'Erro desconhecido',
          variant: 'error',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro de rede';
      toast({ title: 'Erro de conexão', description: msg, variant: 'error' });
    } finally {
      setIsEnqueuingAutomation(false);
    }
  };

  const dailyMax = Math.max(1, serviceStatus.daily_limit);

  return (
    <div className="w-full flex flex-col gap-5">
      {/* MODAL DE CONEXÃO QR CODE */}
      <AnimatePresence>
        {showQRModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="qr-modal-title"
            className="fixed inset-0 bg-[#0a2319]/55 backdrop-blur-[2px] z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowQRModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#e1e8e3] rounded-t-[20px] sm:rounded-[18px] max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-[0_24px_48px_-16px_rgba(10,61,42,0.35)] flex flex-col pb-safe"
            >
              <div className="px-5 py-4 border-b border-[#e1e8e3] flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-medium text-[#5e6e64] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#34b27b] inline-block" />
                    Pareamento seguro WhatsApp
                  </span>
                  <h3 id="qr-modal-title" className="text-lg font-semibold tracking-tight text-[#111815] mt-0.5">
                    Conexão do aparelho
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQRModal(false)}
                  aria-label="Fechar modal QR Code"
                  className="pt-btn min-h-[40px] min-w-[40px] rounded-[10px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] hover:bg-[#eef3f0] border border-[#e1e8e3] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 flex flex-col gap-5">
                {serviceStatus.connected && serviceStatus.logged_in ? (
                  <div className="flex flex-col items-center gap-4 py-4 text-center">
                    <div className="w-12 h-12 rounded-[14px] bg-[#e3f1e8] text-[#0f6b43] border border-[#b8dec9] flex items-center justify-center">
                      <CheckCircle2 size={26} />
                    </div>
                    <div>
                      <h4 className="text-base font-semibold text-[#111815]">WhatsApp conectado</h4>
                      <p className="text-xs text-[#5e6e64] mt-1 max-w-sm leading-relaxed">
                        {serviceStatus.push_name && (
                          <strong className="text-[#111815]">{serviceStatus.push_name} </strong>
                        )}
                        {serviceStatus.phone && (
                          <span className="font-mono tabular-nums">(+{serviceStatus.phone}) </span>
                        )}
                        pronto para disparos com cadência humanizada e proteção anti-ban.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => setShowQRModal(false)}
                        className="pt-btn min-h-[44px] px-5 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-sm cursor-pointer"
                      >
                        Concluir
                      </button>
                      <button
                        type="button"
                        onClick={handleDisconnect}
                        disabled={isDisconnecting}
                        className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-[#fdeeee] hover:bg-[#f9dede] text-[#8a1f1d] border border-[#f3c9c6] font-semibold text-sm cursor-pointer"
                      >
                        {isDisconnecting ? 'Desconectando...' : 'Desconectar'}
                      </button>
                    </div>
                  </div>
                ) : qrCodeData?.qr_base64 ? (
                  <div className="flex flex-col items-center gap-4 text-center">
                    <p className="text-sm text-[#5e6e64]">
                      Escaneie o código abaixo com o WhatsApp do seu aparelho:
                    </p>
                    <div className="p-3 bg-white border border-[#cdd9d1] rounded-[16px] shadow-[0_8px_20px_-14px_rgba(16,40,28,0.18)]">
                      <img
                        src={`data:image/png;base64,${qrCodeData.qr_base64}`}
                        alt="WhatsApp QR Code"
                        className="w-52 h-52 sm:w-60 sm:h-60 object-contain rounded-[8px]"
                      />
                    </div>
                    <div className="w-full bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] p-3.5 text-left text-xs text-[#2b3a31] space-y-1.5">
                      <span className="font-semibold text-[#111815] block mb-1">Como parear:</span>
                      <div>1. Abra o WhatsApp no celular</div>
                      <div>2. Acesse Aparelhos conectados → Conectar aparelho</div>
                      <div>3. Aponte a câmera para o QR Code acima</div>
                    </div>
                    <div className="flex items-center justify-between w-full text-xs text-[#5e6e64]">
                      <span className="flex items-center gap-1.5">
                        <RefreshCw size={12} className={isLoadingQR ? 'animate-spin text-[#0f6b43]' : ''} />
                        Atualização automática ativa
                      </span>
                      <button
                        type="button"
                        onClick={fetchQR}
                        className="font-semibold text-[#0f6b43] hover:text-[#0a3d2a] underline cursor-pointer"
                      >
                        Recarregar
                      </button>
                    </div>
                  </div>
                ) : qrError ? (
                  <div className="flex flex-col items-center gap-4 py-2 text-center">
                    <div className="w-12 h-12 rounded-[14px] bg-[#fdeeee] border border-[#f3c9c6] text-[#cf4a48] flex items-center justify-center">
                      <AlertCircle size={24} />
                    </div>
                    <div>
                      <span className="font-semibold text-sm text-[#8a1f1d]">
                        Microserviço WhatsApp indisponível
                      </span>
                      <p className="text-xs text-[#5e6e64] mt-1 max-w-sm leading-relaxed">{qrError}</p>
                    </div>

                    <div className="w-full bg-[#fdf6e7] border border-[#f2d9a2] rounded-[14px] p-3.5 text-left text-xs flex flex-col gap-2.5">
                      <span className="font-semibold text-[#7a4b06]">
                        Rodando no celular via Termux?
                      </span>
                      <p className="text-xs text-[#7a4b06]/90 leading-relaxed">
                        Execute <code className="bg-white/70 px-1.5 py-0.5 rounded font-mono font-semibold text-[#111815]">pm2 logs whatsapp-tunnel</code> no Termux e cole a URL do túnel abaixo:
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          placeholder="https://exemplo.trycloudflare.com"
                          value={inputEndpointUrl}
                          onChange={(e) => setInputEndpointUrl(e.target.value)}
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-[10px] border border-[#cdd9d1] focus:border-[#0f6b43] text-[16px] sm:text-xs font-mono bg-white text-[#111815] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isUpdatingEndpoint}
                          onClick={() => handleSaveEndpoint()}
                          className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs cursor-pointer shrink-0"
                        >
                          {isUpdatingEndpoint ? 'Conectando...' : 'Conectar'}
                        </button>
                      </div>
                      {endpointFeedback && (
                        <span className="text-xs font-medium text-[#2b3a31]">{endpointFeedback}</span>
                      )}
                    </div>

                    <div className="w-full bg-[#f6f9f7] border border-[#e1e8e3] rounded-[12px] p-3 text-left font-mono text-[11px] text-[#2b3a31] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-sans font-semibold text-[#111815] block mb-0.5">No computador:</span>
                        <code className="break-all text-[#5e6e64]">cd whatsapp-service &amp;&amp; .\start.bat</code>
                      </div>
                      <CopyButton value="cd whatsapp-service && .\start.bat" toastMessage="Comando copiado" compact />
                    </div>

                    <button
                      type="button"
                      onClick={fetchQR}
                      className="pt-btn w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-[10px] bg-[#0a3d2a] hover:bg-[#0c4f36] text-white text-sm font-semibold cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3 py-8 text-center">
                    <RefreshCw size={26} className="animate-spin text-[#0f6b43]" />
                    <span className="font-semibold text-sm text-[#111815]">
                      {qrCodeData?.stale_session
                        ? 'Sessão anterior desconectada'
                        : 'Gerando QR Code de pareamento...'}
                    </span>
                    <p className="text-xs text-[#5e6e64] max-w-sm leading-relaxed">
                      {qrCodeData?.stale_session
                        ? 'Se o novo QR não aparecer em instantes, reinicie apenas o motor no Termux (mantém o mesmo túnel):'
                        : 'Aguardando resposta do canal de autenticação do WhatsApp.'}
                    </p>
                    {qrCodeData?.stale_session && (
                      <div className="w-full bg-[#fdf6e7] border border-[#f2d9a2] rounded-[12px] p-3 text-left text-xs flex items-center justify-between gap-2">
                        <code className="font-mono font-semibold text-[#7a4b06]">pm2 restart whatsapp-engine</code>
                        <CopyButton value="pm2 restart whatsapp-engine" toastMessage="Comando copiado" compact />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL DE DETALHES DA FALHA */}
      <AnimatePresence>
        {selectedErrorLead && (
          <div
            id="modal-error-details"
            role="dialog"
            aria-modal="true"
            aria-labelledby="error-modal-title"
            className="fixed inset-0 bg-[#0a2319]/55 backdrop-blur-[2px] z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setSelectedErrorLead(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#e1e8e3] rounded-t-[20px] sm:rounded-[18px] max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-[0_24px_48px_-16px_rgba(10,61,42,0.35)] flex flex-col pb-safe"
            >
              <div className="px-5 py-4 border-b border-[#e1e8e3] flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold text-[#cf4a48]">
                    ✕ Diagnóstico de entrega
                  </span>
                  <h3 id="error-modal-title" className="text-lg font-semibold text-[#111815] flex items-center gap-2 mt-0.5">
                    <AlertCircle size={18} className="text-[#cf4a48] shrink-0" />
                    <span>Detalhes da falha</span>
                  </h3>
                </div>
                <button
                  id="btn-close-error-modal"
                  type="button"
                  onClick={() => setSelectedErrorLead(null)}
                  aria-label="Fechar diagnóstico"
                  className="pt-btn min-h-[40px] min-w-[40px] rounded-[10px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] hover:bg-[#eef3f0] border border-[#e1e8e3] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 flex flex-col gap-4">
                <dl className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] p-3.5 text-xs space-y-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#5e6e64]">Contato</dt>
                    <dd className="font-semibold text-[#111815] text-right truncate">
                      {nomeProprio(selectedErrorLead.lead.name)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#5e6e64]">Telefone</dt>
                    <dd className="font-mono font-semibold text-[#111815] tabular-nums">
                      {formatPhoneDisplay(selectedErrorLead.phone)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#5e6e64]">Cidade</dt>
                    <dd className="text-[#2b3a31]">{nomeProprio(selectedErrorLead.lead.city)}</dd>
                  </div>
                </dl>

                <div className="bg-[#fdeeee] border border-[#f3c9c6] border-l-4 border-l-[#cf4a48] rounded-[12px] p-3.5 text-xs space-y-2">
                  <span className="text-[11px] font-semibold text-[#8a1f1d] block">
                    Resposta do WhatsApp
                  </span>
                  <p className="font-mono font-semibold text-[#8a1f1d] break-words">
                    {selectedErrorLead.error ||
                      'Número não registrado no WhatsApp ou formato inválido'}
                  </p>
                  <p className="text-[#8a1f1d]/90 leading-relaxed pt-2 border-t border-[#f3c9c6]">
                    {/lid|não possui|not registered|não está registrado/i.test(
                      selectedErrorLead.error || ''
                    )
                      ? 'Diagnóstico: conta WhatsApp inexistente neste número (frequentemente linha fixa). Corrija com o celular abaixo para reenviar.'
                      : (selectedErrorLead.error || '').toLowerCase().includes('limit')
                      ? 'Diagnóstico: limite diário anti-ban atingido. Ajuste o limite ou zere o contador em Regras Anti-Ban.'
                      : 'Diagnóstico: verifique DDI (+55 ou internacional) e DDD do número antes de tentar novamente.'}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#e1e8e3] flex flex-col gap-3">
                  <label className="text-xs font-medium text-[#2b3a31]">
                    Corrigir número (DDD ou +DDI)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={editingPhone}
                      onChange={(e) => setEditingPhone(e.target.value)}
                      placeholder="Ex: 11999998888 ou +351912345678"
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white font-mono text-[16px] sm:text-xs font-semibold text-[#111815] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRetryLead(selectedErrorLead, editingPhone)}
                      className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs cursor-pointer shrink-0"
                    >
                      Reenviar corrigido
                    </button>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedErrorLead(null)}
                      className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-white hover:bg-[#eef3f0] border border-[#cdd9d1] text-[#2b3a31] text-xs font-semibold cursor-pointer"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRetryLead(selectedErrorLead)}
                      className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0a3d2a] hover:bg-[#0c4f36] text-white text-xs font-semibold cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* BANNER DE DIGITAÇÃO AO VIVO */}
      {(serviceStatus.is_typing || leadItems.some((it) => it.status === 'typing')) && (
        <div
          role="status"
          className="bg-[#e3f1e8] border border-[#b8dec9] border-l-4 border-l-[#0f6b43] rounded-[14px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1e9e63] animate-ping shrink-0" />
            <span className="text-xs font-semibold text-[#0a3d2a]">
              Digitando mensagem agora
              {serviceStatus.typing_phone
                ? ` para ${formatPhoneDisplay(serviceStatus.typing_phone)}`
                : ''}
              ...
            </span>
          </div>
          <span className="text-[11px] font-semibold bg-[#0f6b43] text-white px-2.5 py-0.5 rounded-full self-start sm:self-auto">
            Simulação humana ativa
          </span>
        </div>
      )}

      {/* CABEÇALHO OPERACIONAL DA ABA CAMPANHA WPP */}
      <div className="pt-card overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5e6e64]">
              <span className="w-2 h-2 rounded-full bg-[#34b27b] inline-block" />
              <span>Campanha WhatsApp &amp; proteção anti-ban</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111815] mt-1">
              Disparador sequencial e preview
            </h1>
          </div>

          {/* Módulos de Telemetria & Ações Rápidas */}
          <div className="flex flex-wrap items-stretch gap-2.5">
            {/* Status Conexão */}
            <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] px-3.5 py-2 flex items-center gap-3 min-w-[196px]">
              <div className="min-w-0 flex-1">
                <span className="block text-[11px] font-medium text-[#5e6e64]">
                  Sessão WhatsApp
                </span>
                {serviceStatus.connected && serviceStatus.logged_in ? (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      aria-hidden="true"
                      className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#34b27b] text-white text-[10px] font-bold shrink-0"
                    >
                      ✓
                    </span>
                    <span className="text-xs font-semibold text-[#0a3d2a] truncate">
                      {serviceStatus.push_name || 'Conectado'}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowQRModal(true)}
                    className="mt-0.5 text-xs font-semibold text-[#7a4b06] hover:text-[#111815] underline flex items-center gap-1 cursor-pointer"
                  >
                    <QrCode size={13} />
                    <span>Conectar QR Code</span>
                  </button>
                )}
              </div>
              {serviceStatus.connected && serviceStatus.logged_in && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQRModal(true)}
                    className="pt-btn min-h-[32px] px-2.5 py-1 rounded-[8px] bg-white border border-[#cdd9d1] hover:border-[#0f6b43] text-[11px] font-semibold text-[#2b3a31] cursor-pointer"
                  >
                    Detalhes
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    disabled={isDisconnecting}
                    title="Desconectar sessão"
                    aria-label="Desconectar sessão"
                    className="pt-btn min-h-[32px] min-w-[32px] p-1.5 rounded-[8px] bg-white border border-[#cdd9d1] hover:border-[#cf4a48] text-[#5e6e64] hover:text-[#cf4a48] flex items-center justify-center cursor-pointer"
                  >
                    <LogOut size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Cota Hoje com <progress> nativo */}
            <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] px-3.5 py-2 flex flex-col justify-between min-w-[148px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#5e6e64]">
                  Envios hoje
                </span>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    serviceStatus.limit_reached ? 'text-[#cf4a48]' : 'text-[#111815]'
                  }`}
                >
                  {serviceStatus.sent_today}/{serviceStatus.daily_limit}
                </span>
              </div>
              <progress
                className="pt-progress w-full mt-2"
                value={Math.min(serviceStatus.sent_today, dailyMax)}
                max={dailyMax}
                aria-label="Cota diária de envios do WhatsApp"
              />
            </div>

            {/* Controles Secundários */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                aria-pressed={showQuickTest}
                onClick={() => {
                  soundEngine.playMechanicalClick('secondary');
                  setShowQuickTest((prev) => !prev);
                }}
                className={`pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  showQuickTest
                    ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                    : 'bg-white text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43] hover:text-[#0a3d2a]'
                }`}
              >
                <FlaskConical size={14} />
                <span>Teste rápido</span>
              </button>

              <button
                type="button"
                aria-pressed={showConfigPanel}
                onClick={() => {
                  soundEngine.playMechanicalClick('secondary');
                  setShowConfigPanel((prev) => !prev);
                }}
                className={`pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  showConfigPanel
                    ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                    : 'bg-white text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43] hover:text-[#0a3d2a]'
                }`}
              >
                <Sliders size={14} />
                <span>Anti-ban</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = soundEngine.toggleMute();
                  setIsSoundMuted(next);
                }}
                aria-label={isSoundMuted ? 'Ativar som' : 'Silenciar som'}
                title={isSoundMuted ? 'Ativar feedback sonoro' : 'Silenciar feedback sonoro'}
                className={`pt-btn min-h-[44px] min-w-[44px] p-2 rounded-[10px] border flex items-center justify-center cursor-pointer ${
                  isSoundMuted
                    ? 'bg-white text-[#5e6e64] border-[#cdd9d1] hover:text-[#111815]'
                    : 'bg-[#e3f1e8] text-[#0f6b43] border-[#b8dec9] hover:border-[#0f6b43]'
                }`}
              >
                {isSoundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playMechanicalClick('secondary');
                  fetchStatus();
                  notifyTelemetryRefresh();
                }}
                disabled={isCheckingStatus}
                aria-label="Atualizar status do WhatsApp"
                title="Atualizar status"
                className="pt-btn min-h-[44px] min-w-[44px] p-2 rounded-[10px] bg-white hover:bg-[#f1f8f3] text-[#2b3a31] border border-[#cdd9d1] flex items-center justify-center cursor-pointer"
              >
                <RefreshCw size={16} className={isCheckingStatus ? 'animate-spin text-[#0f6b43]' : ''} />
              </button>
            </div>
          </div>
        </div>

        {/* SUB-NAVEGAÇÃO LIMPA DENTRO DE CAMPANHA WPP */}
        <div
          role="tablist"
          aria-label="Seções da campanha WhatsApp"
          className="border-t border-[#e1e8e3] px-4 sm:px-5 bg-[#f6f9f7] flex items-center gap-1 overflow-x-auto"
        >
          {[
            { id: 'campaign' as const, label: 'Disparador e fila', icon: <Smartphone size={14} /> },
            {
              id: 'logs' as const,
              label: 'Logs na nuvem',
              icon: <Database size={14} />,
              count: cloudLogs.length,
            },
            { id: 'studio' as const, label: 'Motion Studio (30s)', icon: <Film size={14} /> },
          ].map((sub) => {
            const active = activeMainTab === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  soundEngine.playMechanicalClick('secondary');
                  setActiveMainTab(sub.id);
                  if (sub.id === 'logs') fetchLogs();
                }}
                className={`relative min-h-[44px] px-3.5 py-2 text-xs font-medium flex items-center gap-2 shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-[#0a3d2a] font-semibold' : 'text-[#5e6e64] hover:text-[#111815]'
                }`}
              >
                {sub.icon}
                <span>{sub.label}</span>
                {sub.count !== undefined && sub.count > 0 && (
                  <span className="bg-[#0c4f36] text-white px-2 py-0.5 rounded-full font-mono text-[10px] leading-none tabular-nums">
                    {sub.count}
                  </span>
                )}
                {active && (
                  <span className="absolute bottom-0 inset-x-2 h-[2.5px] rounded-full bg-[#0f6b43]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* PAINEL RECOLHÍVEL: DISPARO DE TESTE RÁPIDO */}
      <AnimatePresence>
        {showQuickTest && activeMainTab === 'campaign' && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="pt-card border-[#b8dec9] p-4 sm:p-5 flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e1e8e3]">
              <div>
                <span className="text-[11px] font-semibold text-[#0f6b43]">
                  Validação imediata
                </span>
                <h3 className="text-base font-semibold text-[#111815] flex items-center gap-2 mt-0.5">
                  <FlaskConical size={16} className="text-[#0f6b43]" />
                  <span>Disparo de teste rápido</span>
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {serviceStatus.phone && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playMechanicalClick('secondary');
                      setTestPhone(serviceStatus.phone || '');
                    }}
                    className="pt-btn min-h-[38px] px-3 py-1 rounded-full bg-[#f1f8f3] hover:bg-[#0c4f36] text-[#0a3d2a] hover:text-white border border-[#b8dec9] text-xs font-semibold cursor-pointer"
                  >
                    Usar meu WhatsApp
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowQuickTest(false)}
                  aria-label="Fechar teste rápido"
                  className="pt-btn min-h-[38px] min-w-[38px] rounded-[10px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] hover:bg-[#eef3f0] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <form onSubmit={handleSendTest} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4 flex flex-col gap-1.5">
                <label className="text-xs font-medium text-[#2b3a31]">
                  Número de teste (DDD ou +DDI)
                </label>
                <input
                  type="text"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="Ex: (11) 99999-8888"
                  className="w-full min-h-[44px] px-3 py-2 rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white font-mono text-[16px] sm:text-xs font-semibold text-[#111815] focus:outline-none"
                />
              </div>

              <div className="md:col-span-5 flex flex-col gap-1.5">
                <label className="text-xs font-medium text-[#2b3a31]">
                  Mensagem de teste
                </label>
                <input
                  type="text"
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={isSendingTest || !testPhone.trim()}
                  className="pt-btn w-full min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSendingTest ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Enviando...</span>
                    </>
                  ) : (
                    <>
                      <Send size={14} strokeWidth={2.2} />
                      <span>Enviar teste</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {testFeedback && (
              <div
                role="status"
                className={`p-3 rounded-[12px] border text-xs flex items-center justify-between gap-2 flex-wrap ${
                  testFeedback.success
                    ? 'bg-[#e3f1e8] border-[#b8dec9] text-[#0a3d2a]'
                    : 'bg-[#fdeeee] border-[#f3c9c6] text-[#8a1f1d]'
                }`}
              >
                <span className="font-medium">
                  {testFeedback.success ? '✓ ' : '✕ '}
                  {testFeedback.message}
                </span>
                {testFeedback.queue_id && (
                  <span className="font-mono text-[11px] text-[#5e6e64] tabular-nums">
                    ID {testFeedback.queue_id} · {testFeedback.time}
                  </span>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* PAINEL RECOLHÍVEL: REGRAS ANTI-BAN */}
      <AnimatePresence>
        {showConfigPanel && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="pt-card border-[#b8dec9] p-4 sm:p-6 flex flex-col gap-5"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#e1e8e3]">
              <div>
                <span className="text-[11px] font-semibold text-[#0f6b43]">
                  Proteção anti-ban e humanização
                </span>
                <h3 className="text-lg font-semibold text-[#111815] mt-0.5">
                  Espaçamento, digitação e cota diária
                </h3>
              </div>

              <div className="pt-chips">
                <span className="text-xs font-medium text-[#5e6e64] mr-1">Perfis prontos:</span>
                {(
                  [
                    { id: 'safe', label: 'Ultra seguro' },
                    { id: 'medium', label: 'Equilibrado' },
                    { id: 'fast', label: 'Acelerado' },
                    { id: 'test', label: 'Teste rápido' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="pt-btn min-h-[38px] px-3.5 py-1 rounded-full bg-[#f6f9f7] hover:bg-[#0c4f36] text-[#2b3a31] hover:text-white border border-[#cdd9d1] hover:border-[#0c4f36] text-xs font-semibold cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {configSuccessMsg && (
              <div
                role="status"
                className="p-3 rounded-[12px] bg-[#e3f1e8] border border-[#b8dec9] text-[#0a3d2a] text-xs font-medium flex items-center gap-2"
              >
                <CheckCircle2 size={15} className="text-[#0f6b43] shrink-0" />
                <span>{configSuccessMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Bloco 1: Espaçamento */}
              <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] p-4 flex flex-col gap-3.5">
                <div className="pb-2 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815] flex items-center gap-1.5">
                    <Clock size={14} className="text-[#0f6b43]" /> 1. Espaçamento entre envios
                  </span>
                  <p className="text-xs text-[#5e6e64] mt-0.5">
                    Intervalo aleatório entre cada contato da fila.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#2b3a31] font-medium">Intervalo mínimo</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={180}
                          value={antiBanDrafts.min_delay_sec ?? String(antiBanConfig.min_delay_sec)}
                          onChange={(e) => {
                            isConfigDirtyRef.current = true;
                            const raw = e.target.value;
                            setAntiBanDrafts((prev) => ({ ...prev, min_delay_sec: raw }));
                            if (raw !== '' && !isNaN(Number(raw)) && Number(raw) >= 1) {
                              const val = Number(raw);
                              setAntiBanConfig((prev) => ({
                                ...prev,
                                min_delay_sec: val,
                                max_delay_sec: Math.max(val, prev.max_delay_sec),
                              }));
                            }
                          }}
                          onBlur={() => {
                            const raw = antiBanDrafts.min_delay_sec;
                            if (raw !== undefined) {
                              const val = Math.max(1, Math.min(180, Number(raw) || 1));
                              setAntiBanConfig((prev) => ({
                                ...prev,
                                min_delay_sec: val,
                                max_delay_sec: Math.max(val, prev.max_delay_sec),
                              }));
                              setAntiBanDrafts((prev) => {
                                const next = { ...prev };
                                delete next.min_delay_sec;
                                return next;
                              });
                            }
                          }}
                          className="w-16 px-2 py-1 rounded-[8px] border border-[#cdd9d1] text-right font-mono font-semibold text-xs bg-white text-[#111815] tabular-nums"
                        />
                        <span className="text-[#5e6e64] font-mono">s</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={120}
                      value={antiBanConfig.min_delay_sec}
                      onChange={(e) => {
                        isConfigDirtyRef.current = true;
                        const val = Number(e.target.value);
                        setAntiBanDrafts((prev) => {
                          const next = { ...prev };
                          delete next.min_delay_sec;
                          return next;
                        });
                        setAntiBanConfig((prev) => ({
                          ...prev,
                          min_delay_sec: val,
                          max_delay_sec: Math.max(val, prev.max_delay_sec),
                        }));
                      }}
                      className="w-full accent-[#0f6b43] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#2b3a31] font-medium">Intervalo máximo</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={300}
                          value={antiBanDrafts.max_delay_sec ?? String(antiBanConfig.max_delay_sec)}
                          onChange={(e) => {
                            isConfigDirtyRef.current = true;
                            const raw = e.target.value;
                            setAntiBanDrafts((prev) => ({ ...prev, max_delay_sec: raw }));
                            if (raw !== '' && !isNaN(Number(raw)) && Number(raw) >= 1) {
                              setAntiBanConfig((prev) => ({ ...prev, max_delay_sec: Number(raw) }));
                            }
                          }}
                          onBlur={() => {
                            const raw = antiBanDrafts.max_delay_sec;
                            if (raw !== undefined) {
                              const val = Math.max(
                                antiBanConfig.min_delay_sec,
                                Math.min(300, Number(raw) || antiBanConfig.min_delay_sec)
                              );
                              setAntiBanConfig((prev) => ({ ...prev, max_delay_sec: val }));
                              setAntiBanDrafts((prev) => {
                                const next = { ...prev };
                                delete next.max_delay_sec;
                                return next;
                              });
                            }
                          }}
                          className="w-16 px-2 py-1 rounded-[8px] border border-[#cdd9d1] text-right font-mono font-semibold text-xs bg-white text-[#111815] tabular-nums"
                        />
                        <span className="text-[#5e6e64] font-mono">s</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={antiBanConfig.min_delay_sec}
                      max={240}
                      value={antiBanConfig.max_delay_sec}
                      onChange={(e) => {
                        isConfigDirtyRef.current = true;
                        setAntiBanDrafts((prev) => {
                          const next = { ...prev };
                          delete next.max_delay_sec;
                          return next;
                        });
                        setAntiBanConfig((prev) => ({ ...prev, max_delay_sec: Number(e.target.value) }));
                      }}
                      className="w-full accent-[#0f6b43] cursor-pointer"
                    />
                  </div>

                  <div className="p-2.5 rounded-[10px] bg-white border border-[#e1e8e3] text-xs text-[#5e6e64] tabular-nums">
                    Média:{' '}
                    <strong className="font-mono text-[#111815]">
                      {Math.round((antiBanConfig.min_delay_sec + antiBanConfig.max_delay_sec) / 2)}s
                    </strong>{' '}
                    · {pluralizar(selectedCount, 'lead')} ≈{' '}
                    <strong className="font-mono text-[#111815]">
                      {selectedCount > 0
                        ? (
                            (selectedCount *
                              ((antiBanConfig.min_delay_sec + antiBanConfig.max_delay_sec) / 2)) /
                            60
                          ).toFixed(1)
                        : 0}{' '}
                      min
                    </strong>
                  </div>
                </div>
              </div>

              {/* Bloco 2: Digitação Humanizada */}
              <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] p-4 flex flex-col gap-3.5">
                <div className="pb-2 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815]">
                    2. Digitação humanizada
                  </span>
                  <p className="text-xs text-[#5e6e64] mt-0.5">
                    Duração do status &ldquo;digitando...&rdquo; antes do envio.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#2b3a31] font-medium">Velocidade por caractere</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={20}
                          max={500}
                          step={10}
                          value={
                            antiBanDrafts.typing_speed_ms ?? String(antiBanConfig.typing_speed_ms)
                          }
                          onChange={(e) => {
                            isConfigDirtyRef.current = true;
                            const raw = e.target.value;
                            setAntiBanDrafts((prev) => ({ ...prev, typing_speed_ms: raw }));
                            if (raw !== '' && !isNaN(Number(raw)) && Number(raw) >= 1) {
                              setAntiBanConfig((prev) => ({
                                ...prev,
                                typing_speed_ms: Number(raw),
                              }));
                            }
                          }}
                          onBlur={() => {
                            const raw = antiBanDrafts.typing_speed_ms;
                            if (raw !== undefined) {
                              const val = Math.max(20, Math.min(500, Number(raw) || 150));
                              setAntiBanConfig((prev) => ({ ...prev, typing_speed_ms: val }));
                              setAntiBanDrafts((prev) => {
                                const next = { ...prev };
                                delete next.typing_speed_ms;
                                return next;
                              });
                            }
                          }}
                          className="w-16 px-2 py-1 rounded-[8px] border border-[#cdd9d1] text-right font-mono font-semibold text-xs bg-white text-[#111815] tabular-nums"
                        />
                        <span className="text-[#5e6e64] font-mono">ms</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={300}
                      step={10}
                      value={antiBanConfig.typing_speed_ms}
                      onChange={(e) => {
                        isConfigDirtyRef.current = true;
                        setAntiBanDrafts((prev) => {
                          const next = { ...prev };
                          delete next.typing_speed_ms;
                          return next;
                        });
                        setAntiBanConfig((prev) => ({
                          ...prev,
                          typing_speed_ms: Number(e.target.value),
                        }));
                      }}
                      className="w-full accent-[#0f6b43] cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-[#5e6e64]">Mínimo (s)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={30}
                        value={antiBanDrafts.min_typing_sec ?? String(antiBanConfig.min_typing_sec)}
                        onChange={(e) => {
                          isConfigDirtyRef.current = true;
                          const raw = e.target.value;
                          setAntiBanDrafts((prev) => ({ ...prev, min_typing_sec: raw }));
                          if (raw !== '' && !isNaN(Number(raw)) && Number(raw) >= 1) {
                            const val = Number(raw);
                            setAntiBanConfig((prev) => ({
                              ...prev,
                              min_typing_sec: val,
                              max_typing_sec: Math.max(val, prev.max_typing_sec),
                            }));
                          }
                        }}
                        onBlur={() => {
                          const raw = antiBanDrafts.min_typing_sec;
                          if (raw !== undefined) {
                            const val = Math.max(1, Math.min(30, Number(raw) || 1));
                            setAntiBanConfig((prev) => ({
                              ...prev,
                              min_typing_sec: val,
                              max_typing_sec: Math.max(val, prev.max_typing_sec),
                            }));
                            setAntiBanDrafts((prev) => {
                              const next = { ...prev };
                              delete next.min_typing_sec;
                              return next;
                            });
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-[8px] border border-[#cdd9d1] font-mono text-xs bg-white font-semibold text-[#111815] tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-[#5e6e64]">Máximo (s)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={60}
                        value={antiBanDrafts.max_typing_sec ?? String(antiBanConfig.max_typing_sec)}
                        onChange={(e) => {
                          isConfigDirtyRef.current = true;
                          const raw = e.target.value;
                          setAntiBanDrafts((prev) => ({ ...prev, max_typing_sec: raw }));
                          if (raw !== '' && !isNaN(Number(raw)) && Number(raw) >= 1) {
                            setAntiBanConfig((prev) => ({ ...prev, max_typing_sec: Number(raw) }));
                          }
                        }}
                        onBlur={() => {
                          const raw = antiBanDrafts.max_typing_sec;
                          if (raw !== undefined) {
                            const val = Math.max(
                              antiBanConfig.min_typing_sec,
                              Math.min(60, Number(raw) || antiBanConfig.min_typing_sec)
                            );
                            setAntiBanConfig((prev) => ({ ...prev, max_typing_sec: val }));
                            setAntiBanDrafts((prev) => {
                              const next = { ...prev };
                              delete next.max_typing_sec;
                              return next;
                            });
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-[8px] border border-[#cdd9d1] font-mono text-xs bg-white font-semibold text-[#111815] tabular-nums"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={runLiveTypingSimulation}
                    className="pt-btn w-full min-h-[40px] rounded-[10px] bg-[#0a3d2a] hover:bg-[#0c4f36] text-[#7fe0b0] text-xs font-semibold cursor-pointer"
                  >
                    Simular digitação ({estimatedTypingSec}s)
                  </button>
                </div>
              </div>

              {/* Bloco 3: Limite Diário */}
              <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] p-4 flex flex-col gap-3.5">
                <div className="pb-2 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815]">
                    3. Cota diária e reinício
                  </span>
                  <p className="text-xs text-[#5e6e64] mt-0.5">
                    Pausa novos envios automaticamente ao atingir o teto.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={500}
                      value={antiBanDrafts.daily_limit ?? String(antiBanConfig.daily_limit)}
                      onChange={(e) => {
                        isConfigDirtyRef.current = true;
                        const raw = e.target.value;
                        setAntiBanDrafts((prev) => ({ ...prev, daily_limit: raw }));
                        if (raw !== '' && !isNaN(Number(raw)) && Number(raw) >= 1) {
                          setAntiBanConfig((prev) => ({ ...prev, daily_limit: Number(raw) }));
                        }
                      }}
                      onBlur={() => {
                        const raw = antiBanDrafts.daily_limit;
                        if (raw !== undefined) {
                          const val = Math.max(1, Math.min(500, Number(raw) || 15));
                          setAntiBanConfig((prev) => ({ ...prev, daily_limit: val }));
                          setAntiBanDrafts((prev) => {
                            const next = { ...prev };
                            delete next.daily_limit;
                            return next;
                          });
                        }
                      }}
                      className="w-20 px-2.5 py-2 rounded-[8px] border border-[#cdd9d1] font-mono text-sm bg-white font-semibold text-[#111815] tabular-nums"
                    />
                    <div className="flex gap-1 flex-wrap">
                      {[15, 30, 50, 100].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            const nextConfig = { ...antiBanConfig, daily_limit: val };
                            setAntiBanDrafts((prev) => {
                              const next = { ...prev };
                              delete next.daily_limit;
                              return next;
                            });
                            setAntiBanConfig(nextConfig);
                            void persistConfigPayload(
                              nextConfig,
                              `Limite diário atualizado para ${val} leads/dia.`
                            );
                          }}
                          className={`pt-btn min-h-[36px] px-2.5 py-1 rounded-full text-xs font-mono font-semibold border transition-colors cursor-pointer tabular-nums ${
                            antiBanConfig.daily_limit === val
                              ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                              : 'bg-white text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43]'
                          }`}
                        >
                          {val}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 rounded-[12px] bg-white border border-[#e1e8e3] flex items-center justify-between gap-2">
                    <div>
                      <span className="block text-[11px] text-[#5e6e64]">
                        Enviadas hoje
                      </span>
                      <span className="font-mono text-sm font-semibold text-[#111815] tabular-nums">
                        {serviceStatus.sent_today} / {antiBanConfig.daily_limit}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetCounter}
                      className="pt-btn min-h-[38px] px-3 py-1 rounded-[10px] bg-[#fdf6e7] hover:bg-[#faeccd] text-[#7a4b06] border border-[#f2d9a2] text-xs font-semibold cursor-pointer"
                    >
                      Zerar hoje
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#e1e8e3]">
              <span className="text-xs text-[#5e6e64]">
                Persistido em <code className="bg-[#f6f9f7] border border-[#e1e8e3] px-1.5 py-0.5 rounded font-mono text-[11px] text-[#2b3a31]">antiban_config.json</code>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfigPanel(false)}
                  className="pt-btn min-h-[44px] px-4 py-2 rounded-[10px] bg-white hover:bg-[#eef3f0] border border-[#cdd9d1] text-[#2b3a31] text-xs font-semibold cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  disabled={isSavingConfig}
                  className="pt-btn min-h-[44px] px-5 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingConfig ? 'Salvando...' : 'Salvar regras'}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SUB-ABA: MOTION STUDIO 30S */}
      {activeMainTab === 'studio' && <PromoVideoStudio />}

      {/* SUB-ABA: DISPARADOR & FILA */}
      {activeMainTab === 'campaign' && (
        <>
          {/* Seletor Mobile Compacto (< 1024px) */}
          <div className="grid grid-cols-3 lg:hidden pt-card p-1.5 gap-1.5">
            {(
              [
                { id: 'compose', label: 'Mensagem', icon: <Sliders size={14} /> },
                { id: 'queue', label: `Fila (${leadItems.length})`, icon: <UserCheck size={14} /> },
                { id: 'preview', label: 'Preview', icon: <Smartphone size={14} /> },
              ] as const
            ).map((sec) => (
              <button
                key={sec.id}
                type="button"
                aria-pressed={mobileSection === sec.id}
                onClick={() => {
                  soundEngine.playMechanicalClick('secondary');
                  setMobileSection(sec.id);
                }}
                className={`pt-btn min-h-[44px] px-2 py-2 rounded-[10px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  mobileSection === sec.id
                    ? 'bg-[#0c4f36] text-white'
                    : 'bg-white text-[#5e6e64] hover:bg-[#f6f9f7]'
                }`}
              >
                {sec.icon}
                <span className="truncate">{sec.label}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* COLUNA ESQUERDA (7 cols): Editor de Mensagem + Fila de Leads */}
            <div
              className={`lg:col-span-7 flex-col gap-5 ${
                mobileSection === 'preview' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Card: Mensagem & Variáveis */}
              <div
                className={`pt-card p-4 sm:p-5 flex-col gap-4 ${
                  mobileSection === 'compose' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#e1e8e3]">
                  <h2 className="text-base font-semibold text-[#111815] flex items-center gap-2">
                    <Sliders size={16} className="text-[#0f6b43]" />
                    <span>Mensagem e variáveis</span>
                  </h2>
                  <span className="font-mono text-xs text-[#5e6e64] bg-[#f6f9f7] border border-[#e1e8e3] px-2.5 py-0.5 rounded-full tabular-nums">
                    ~{estimatedTypingSec}s de digitação
                  </span>
                </div>

                {/* Modelos Prontos */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {HIGH_RESPONSE_TEMPLATES.map((tpl) => {
                    const isSelected = messageTemplate.trim() === tpl.body.trim();
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplateWithFlash(tpl.body)}
                        className={`pt-btn p-3.5 rounded-[14px] border text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#f1f8f3] border-[#0f6b43] ring-1 ring-[#0f6b43]/15'
                            : 'bg-white border-[#e1e8e3] hover:border-[#0f6b43]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[#111815]">{tpl.title}</span>
                          {isSelected && (
                            <span
                              aria-hidden="true"
                              className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#0f6b43] text-white text-[10px] font-bold shrink-0"
                            >
                              ✓
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-[#5e6e64] line-clamp-2 leading-snug">
                          {tpl.preview}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Tags Dinâmicas */}
                <div className="pt-chips relative">
                  <span className="text-xs font-medium text-[#5e6e64] mr-1">
                    Variáveis:
                  </span>
                  {(['nome', 'empresa', 'cidade', 'categoria', 'saudacao', 'telefone'] as const).map(
                    (tagKey) => (
                      <button
                        key={tagKey}
                        type="button"
                        onClick={() => insertTag(tagKey)}
                        className="pt-btn min-h-[36px] px-3 py-1 rounded-full bg-[#f6f9f7] hover:bg-[#e3f1e8] text-[#2b3a31] hover:text-[#0a3d2a] border border-[#cdd9d1] hover:border-[#0f6b43] font-mono text-[11px] font-semibold cursor-pointer"
                      >
                        + {`{{${tagKey}}}`}
                      </button>
                    )
                  )}

                  <AnimatePresence>
                    {jumpingTag && (
                      <motion.div
                        key={jumpingTag.id}
                        initial={{ y: -6, x: 16, scale: 1.08, opacity: 1 }}
                        animate={{ y: 42, x: 32, scale: 0.9, opacity: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="pointer-events-none absolute left-4 top-6 z-20 px-2.5 py-0.5 rounded-full bg-[#0f6b43] text-white font-mono text-[11px] font-semibold shadow-sm"
                      >
                        + {jumpingTag.tag}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Textarea */}
                <div className="flex flex-col gap-2">
                  <motion.div
                    key={templateFlashKey}
                    initial={templateFlashKey > 0 ? { backgroundColor: '#e3f1e8' } : false}
                    animate={{ backgroundColor: '#f6f9f7' }}
                    transition={{ duration: 0.24 }}
                    className="w-full rounded-[12px] border border-[#cdd9d1] focus-within:border-[#0f6b43] focus-within:bg-white transition-colors overflow-hidden"
                  >
                    <textarea
                      rows={5}
                      value={messageTemplate}
                      onChange={(e) => setMessageTemplate(e.target.value)}
                      placeholder="Escreva a mensagem utilizando as variáveis dinâmicas..."
                      className={`w-full p-3.5 text-[16px] sm:text-[13.5px] leading-relaxed text-[#111815] focus:outline-none bg-transparent block ${
                        templateFlashKey > 0 ? 'animate-template-flash' : ''
                      }`}
                    />
                  </motion.div>
                  <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-[#5e6e64]">
                    <span className="flex items-center gap-1.5">
                      <OdometerCounter value={messageTemplate.length} />
                      <span>caracteres</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">
                      Intervalo anti-ban: {antiBanConfig.min_delay_sec}s–{antiBanConfig.max_delay_sec}s
                    </span>
                  </div>
                </div>

                {/* URL de Mídia Opcional */}
                <div className="pt-3 border-t border-[#e1e8e3] flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[#2b3a31] flex items-center gap-1.5">
                    <ImageIcon size={14} className="text-[#5e6e64]" />
                    <span>URL de imagem ou documento (opcional)</span>
                  </label>
                  <input
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://exemplo.com/catalogo.jpg"
                    className="w-full min-h-[44px] px-3 py-2 rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white font-mono text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                  />
                </div>
              </div>

              {/* Card: Fila de Leads */}
              <div
                className={`pt-card p-4 sm:p-5 flex-col gap-4 ${
                  mobileSection === 'queue' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e1e8e3]">
                  <div>
                    <h2 className="text-base font-semibold text-[#111815] flex items-center gap-2">
                      <UserCheck size={16} className="text-[#0f6b43]" />
                      <span>Fila de envio ({leadItems.length})</span>
                    </h2>
                    <span className="text-xs text-[#5e6e64] tabular-nums">
                      {pluralizar(selectedCount, 'contato selecionado', 'contatos selecionados')}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSimulateQueueFlow}
                      className="pt-btn min-h-[38px] px-3 py-1 rounded-full bg-[#e3f1e8] hover:bg-[#0f6b43] text-[#0a3d2a] hover:text-white border border-[#b8dec9] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Zap size={12} /> Simular
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSelectAll(true)}
                      className="pt-btn min-h-[38px] px-3 py-1 rounded-full bg-white hover:bg-[#f1f8f3] border border-[#cdd9d1] text-xs font-medium text-[#2b3a31] cursor-pointer"
                    >
                      Marcar todos
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSelectAll(false)}
                      className="pt-btn min-h-[38px] px-3 py-1 rounded-full bg-white hover:bg-[#f1f8f3] border border-[#cdd9d1] text-xs font-medium text-[#2b3a31] cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                {/* Busca na Fila */}
                <div className="relative">
                  <Search
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5e6e64] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    aria-label="Buscar leads na fila de envio"
                    placeholder="Buscar na fila por empresa, cidade ou telefone..."
                    className="w-full min-h-[44px] pl-10 pr-9 py-2 rounded-[10px] bg-[#f6f9f7] border border-[#cdd9d1] focus:border-[#0f6b43] focus:bg-white text-[16px] sm:text-xs text-[#111815] focus:outline-none"
                  />
                  {leadSearch && (
                    <button
                      type="button"
                      onClick={() => setLeadSearch('')}
                      aria-label="Limpar busca da fila"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5e6e64] hover:text-[#111815] cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Lista de Itens */}
                <div className="max-h-[400px] overflow-y-auto flex flex-col divide-y divide-[#e1e8e3] border border-[#e1e8e3] rounded-[14px] custom-scrollbar">
                  {filteredLeadItems.length === 0 ? (
                    <div className="p-8 text-center text-[#5e6e64] text-sm flex flex-col items-center gap-3">
                      <div className="w-11 h-11 rounded-[14px] bg-[#f1f8f3] text-[#0f6b43] flex items-center justify-center">
                        <Phone size={20} />
                      </div>
                      <p className="max-w-xs">
                        {leadItems.length === 0
                          ? 'Nenhum contato com WhatsApp carregado na fila ainda.'
                          : 'Nenhum contato corresponde ao termo buscado.'}
                      </p>
                      {leadItems.length === 0 && (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={handleSimulateQueueFlow}
                            className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs cursor-pointer"
                          >
                            Carregar leads de exemplo
                          </button>
                          {onBackToSearch && (
                            <button
                              type="button"
                              onClick={onBackToSearch}
                              className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-[#f1f8f3] hover:bg-[#e3f1e8] text-[#0a3d2a] border border-[#b8dec9] font-semibold text-xs cursor-pointer"
                            >
                              Extrair contatos
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    filteredLeadItems.map((item) => {
                      const isCurrentActive = item.id === selectedLeadId;
                      const l = item.lead;
                      const visual = getCampaignStatusVisual(item.status);
                      const displayName = nomeProprio(l.name);

                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            soundEngine.playMechanicalClick('secondary');
                            setSelectedLeadId(item.id);
                          }}
                          className={`px-3.5 py-3 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            item.status === 'sent'
                              ? 'bg-[#f1f8f3]/75'
                              : item.status === 'typing'
                              ? 'bg-[#e3f1e8]/70'
                              : isCurrentActive
                              ? 'bg-[#f6f9f7] border-l-[3px] border-l-[#0f6b43]'
                              : 'bg-white hover:bg-[#f6f9f7]/60'
                          }`}
                        >
                          <div className="flex items-start sm:items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) => {
                                e.stopPropagation();
                                handleToggleItem(item.id);
                              }}
                              aria-label={`Selecionar ${displayName}`}
                              className="w-4 h-4 mt-0.5 sm:mt-0 accent-[#0f6b43] rounded cursor-pointer shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="block font-semibold text-sm text-[#111815] truncate">
                                {displayName}
                              </span>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#5e6e64] mt-0.5">
                                <span className="font-mono text-[#0f6b43] font-medium tabular-nums">
                                  {formatPhoneDisplay(item.phone)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{nomeProprio(l.city)}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-7 sm:pl-0">
                            <CopyButton
                              value={item.phone}
                              toastMessage="Telefone copiado"
                              compact
                            />

                            {item.status === 'failed' ? (
                              <button
                                id={`btn-view-error-${item.id}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedErrorLead(item);
                                  setEditingPhone(item.phone);
                                }}
                                style={{
                                  backgroundColor: visual.fundo,
                                  color: visual.tinta,
                                  borderColor: visual.borda,
                                }}
                                className="pt-btn min-h-[30px] px-2.5 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <span aria-hidden="true">{visual.icone}</span>
                                <span>Ver falha</span>
                              </button>
                            ) : item.status === 'limit_reached' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedErrorLead({
                                    ...item,
                                    error:
                                      'Limite diário atingido. Aumente a cota ou zere o contador em Anti-Ban.',
                                  });
                                }}
                                style={{
                                  backgroundColor: visual.fundo,
                                  color: visual.tinta,
                                  borderColor: visual.borda,
                                }}
                                className="pt-btn min-h-[30px] px-2.5 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <span aria-hidden="true">{visual.icone}</span>
                                <span>{visual.rotulo}</span>
                              </button>
                            ) : (
                              <span
                                style={{
                                  backgroundColor: visual.fundo,
                                  color: visual.tinta,
                                  borderColor: visual.borda,
                                }}
                                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 ${
                                  item.status === 'sent'
                                    ? 'animate-sent-bounce'
                                    : item.status === 'typing'
                                    ? 'animate-typing-border-pulse'
                                    : ''
                                }`}
                              >
                                <span aria-hidden="true">{visual.icone}</span>
                                <span>{visual.rotulo}</span>
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedLeadId(item.id);
                                setMobileSection('preview');
                              }}
                              className="lg:hidden min-h-[32px] px-2.5 py-1 rounded-full bg-[#f6f9f7] border border-[#cdd9d1] text-[11px] font-semibold text-[#2b3a31]"
                            >
                              Preview
                            </button>
                            <ChevronRight
                              size={15}
                              className={`hidden sm:block ${
                                isCurrentActive ? 'text-[#0f6b43]' : 'text-[#cdd9d1]'
                              }`}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Ações de Disparo */}
                <div className="pt-2 flex flex-col gap-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleStartBatchDispatch}
                      disabled={isSending || selectedCount === 0 || serviceStatus.limit_reached}
                      className="pt-btn min-h-[48px] px-4 py-3 rounded-[12px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isSending ? (
                        <>
                          <RefreshCw className="animate-spin shrink-0" size={16} />
                          <span>Enfileirando...</span>
                        </>
                      ) : (
                        <>
                          <Send size={15} strokeWidth={2.2} className="shrink-0" />
                          <span>Disparar campanha ({selectedCount})</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleEnqueueToAutomation}
                      disabled={isEnqueuingAutomation || selectedCount === 0}
                      className="pt-btn min-h-[48px] px-4 py-3 rounded-[12px] bg-[#0a3d2a] hover:bg-[#0c4f36] text-[#7fe0b0] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isEnqueuingAutomation ? (
                        <>
                          <RefreshCw className="animate-spin shrink-0" size={16} />
                          <span>Enviando ao robô...</span>
                        </>
                      ) : (
                        <>
                          <Bot size={16} strokeWidth={2.2} className="shrink-0" />
                          <span>Enviar p/ Robô IA ({selectedCount})</span>
                        </>
                      )}
                    </button>
                  </div>

                  {automationEnqueueSuccess && (
                    <div
                      role="status"
                      className="p-3.5 rounded-[12px] bg-[#e3f1e8] border border-[#b8dec9] text-xs text-[#0a3d2a] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <span className="font-medium">✓ {automationEnqueueSuccess}</span>
                      {onOpenAutomation && (
                        <button
                          type="button"
                          onClick={onOpenAutomation}
                          className="pt-btn min-h-[36px] px-3.5 py-1 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          Abrir Piloto Automático →
                        </button>
                      )}
                    </div>
                  )}

                  {isSending && (
                    <progress
                      className="pt-progress w-full"
                      value={campaignProgress.queued}
                      max={Math.max(1, campaignProgress.total)}
                      aria-label="Progresso de enfileiramento da campanha"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* COLUNA DIREITA (5 cols): Simulador Live WhatsApp */}
            <div
              className={`lg:col-span-5 flex-col items-center ${
                mobileSection === 'preview' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="w-full max-w-[388px] lg:sticky lg:top-32 pt-card p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#e1e8e3]">
                  <span className="text-xs font-semibold text-[#111815] flex items-center gap-1.5">
                    <Smartphone size={15} className="text-[#0f6b43]" /> Preview em tempo real
                  </span>
                  <button
                    type="button"
                    onClick={runLiveTypingSimulation}
                    className={`pt-btn min-h-[36px] px-3 py-1 rounded-full border text-xs font-semibold cursor-pointer ${
                      showSimulatedTyping
                        ? 'bg-[#0f6b43] text-white border-[#0f6b43]'
                        : 'bg-[#f6f9f7] text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43]'
                    }`}
                  >
                    {simulatedCountdown !== null
                      ? `${simulatedCountdown}s digitando`
                      : 'Simular digitação'}
                  </button>
                </div>

                {/* Mockup Smartphone WhatsApp Dark Mode */}
                <div className="w-full bg-[#111b21] rounded-[28px] p-2 border border-[#0a3d2a]/30 relative overflow-hidden shadow-[0_14px_30px_-16px_rgba(10,61,42,0.4)]">
                  <div className="absolute top-3.5 left-1/2 -translate-x-1/2 w-24 h-3.5 bg-[#0a1014] rounded-full z-20" />
                  <div className="w-full bg-[#0b141a] rounded-[22px] overflow-hidden flex flex-col h-[500px] sm:h-[580px] relative border border-[#222e35]">
                    {/* Status Bar */}
                    <div className="h-8 bg-[#202c33] px-5 pt-1.5 flex items-center justify-between text-[#d1d7db] text-[10px] font-sans font-semibold select-none z-10">
                      <span>14:32</span>
                      <div className="flex items-center gap-1.5">
                        <span>5G</span>
                        <div className="w-4 h-2 border border-[#d1d7db] rounded-[2px] p-0.5 flex items-center">
                          <div className="w-full h-full bg-[#d1d7db] rounded-[1px]" />
                        </div>
                      </div>
                    </div>

                    {/* App Bar */}
                    <div className="bg-[#202c33] px-3 py-2 flex items-center justify-between border-b border-[#222e35] select-none z-10">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ArrowLeft size={16} className="text-[#aebac1]" />
                        <div className="w-8 h-8 rounded-full bg-[#00a884] flex items-center justify-center font-bold text-white text-xs shrink-0">
                          {activeLead?.lead.name ? activeLead.lead.name.charAt(0).toUpperCase() : 'W'}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-white text-xs font-semibold truncate">
                            {activeLead ? nomeProprio(activeLead.lead.name) : 'Destinatário'}
                          </span>
                          <span className="text-[10px] truncate">
                            {simulatedCountdown !== null ? (
                              <span className="text-[#7fe0b0]">
                                digitando... ({simulatedCountdown}s)
                              </span>
                            ) : showSimulatedTyping || activeLead?.status === 'typing' ? (
                              <span className="text-[#7fe0b0] flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#7fe0b0] animate-ping" />
                                digitando...
                              </span>
                            ) : activeLead?.status === 'queued' ? (
                              <span className="text-[#f0b040]">na fila...</span>
                            ) : activeLead?.status === 'failed' ? (
                              <span className="text-[#f3a27a]">falha no envio</span>
                            ) : (
                              <span className="text-[#8696a0]">online</span>
                            )}
                          </span>
                        </div>
                      </div>
                      <MoreVertical size={16} className="text-[#aebac1]" />
                    </div>

                    {/* Área de Conversa */}
                    <div
                      className="flex-1 p-3.5 overflow-y-auto flex flex-col justify-end gap-2.5"
                      style={{
                        backgroundColor: '#0b141a',
                        backgroundImage: 'radial-gradient(#1f2c34 1px, transparent 1px)',
                        backgroundSize: '16px 16px',
                      }}
                    >
                      <div className="self-center bg-[#182229] text-[#8696a0] text-[10px] font-medium px-2.5 py-0.5 rounded-full">
                        HOJE
                      </div>

                      {activeLead?.status === 'failed' && (
                        <div className="self-center w-full bg-[#3b1c1f] border border-[#cf4a48] text-[#fdeeee] text-xs p-2.5 rounded-[10px] flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-[#fca5a5]">
                            <span>✕ Falha no envio</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedErrorLead(activeLead);
                                setEditingPhone(activeLead.phone);
                              }}
                              className="text-[10px] bg-[#cf4a48] text-white px-2 py-0.5 rounded-full cursor-pointer"
                            >
                              Ver motivo
                            </button>
                          </div>
                          <p className="text-[11px] text-[#fdeeee]/85 font-mono line-clamp-2">
                            {activeLead.error || 'Número não cadastrado no WhatsApp'}
                          </p>
                        </div>
                      )}

                      <motion.div
                        key={justFinishedTyping || activeLead?.status === 'sent' ? 'settled' : 'active'}
                        initial={
                          justFinishedTyping || activeLead?.status === 'sent'
                            ? { y: -4, scale: 0.99 }
                            : false
                        }
                        animate={{ y: 0, scale: 1 }}
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                        className={`self-end max-w-[88%] ${
                          activeLead?.status === 'failed'
                            ? 'bg-[#3b2326] border-[#cf4a48]/60'
                            : 'bg-[#005c4b] border-[#025143]'
                        } text-[#e9edef] rounded-[12px] rounded-tr-none p-3 border`}
                      >
                        {mediaUrl && (
                          <div className="mb-2 rounded-[8px] bg-black/30 border border-white/10 p-2 flex items-center gap-2">
                            <ImageIcon size={16} className="text-[#7fe0b0] shrink-0" />
                            <span className="text-[10px] font-mono text-[#d1d7db] truncate">
                              {mediaUrl.split('/').pop() || 'Mídia anexa'}
                            </span>
                          </div>
                        )}

                        <div className="text-xs leading-relaxed whitespace-pre-wrap font-sans break-words select-text">
                          {activeLead?.status === 'typing' || showSimulatedTyping ? (
                            <>
                              <span>{displayedTypingText}</span>
                              <span className="inline-block w-1.5 h-3.5 bg-[#7fe0b0] ml-0.5 align-middle animate-cursor-500" />
                            </>
                          ) : (
                            interpolatedMessage
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-[#8696a0]">
                          <span>14:32</span>
                          {activeLead?.status === 'queued' ? (
                            <span className="text-[#f0b040] font-mono">Na fila</span>
                          ) : activeLead?.status === 'typing' || showSimulatedTyping ? (
                            <span className="text-[#7fe0b0] font-mono">Digitando...</span>
                          ) : activeLead?.status === 'failed' ? (
                            <span className="text-[#fca5a5] font-mono">Não entregue</span>
                          ) : (
                            <CheckCheck size={14} className="text-[#7fe0b0]" strokeWidth={2.5} />
                          )}
                        </div>
                      </motion.div>

                      {(showSimulatedTyping || activeLead?.status === 'typing') && (
                        <div className="self-start bg-[#202c33] text-[#8696a0] rounded-[10px] rounded-tl-none px-3 py-1.5 text-xs flex items-center gap-2 border border-[#2a3942]">
                          <span>
                            Digitando {simulatedCountdown !== null ? `(${simulatedCountdown}s)` : ''}
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="w-1.5 h-1.5 bg-[#00a884] rounded-full animate-sine-dot-1" />
                            <span className="w-1.5 h-1.5 bg-[#00a884] rounded-full animate-sine-dot-2" />
                            <span className="w-1.5 h-1.5 bg-[#00a884] rounded-full animate-sine-dot-3" />
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Input Fake */}
                    <div className="bg-[#202c33] px-2 py-2 flex items-center gap-2 border-t border-[#222e35] select-none">
                      <div className="flex-1 bg-[#2a3942] rounded-full px-3 py-1.5 flex items-center gap-2 text-[#8696a0]">
                        <Smile size={16} />
                        <span className="text-xs flex-1 truncate">
                          {activeLead?.status === 'typing' || showSimulatedTyping
                            ? 'Digitando...'
                            : 'Mensagem'}
                        </span>
                        <Paperclip size={15} />
                        <Camera size={15} />
                      </div>
                      <div className="w-8 h-8 rounded-full bg-[#00a884] flex items-center justify-center text-white shrink-0">
                        {activeLead?.status === 'typing' || showSimulatedTyping ? (
                          <Send size={14} />
                        ) : (
                          <Mic size={15} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Rodapé Telemetria Preview */}
                <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[12px] px-3 py-2 text-xs flex items-center justify-between gap-2">
                  <span className="text-[#5e6e64] truncate">
                    {activeLead ? nomeProprio(activeLead.lead.name) : 'Nenhum contato selecionado'}
                  </span>
                  <span className="font-semibold text-[#0a3d2a] shrink-0">
                    {activeLead?.status === 'typing' || showSimulatedTyping
                      ? '… Digitando'
                      : activeLead?.status === 'sent' || justFinishedTyping
                      ? '✓ Enviado'
                      : activeLead?.status === 'queued'
                      ? '… Na fila'
                      : activeLead?.status === 'failed'
                      ? '✕ Falhou'
                      : '– Aguardando'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* SUB-ABA: LOGS NA NUVEM (SUPABASE) — TABELA RESPONSIVA COM FALLBACK DE CARTÕES MOBILE */}
      {activeMainTab === 'logs' && (
        <div className="pt-card p-4 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#e1e8e3]">
            <div>
              <span className="text-xs font-medium text-[#5e6e64]">
                Histórico sincronizado na nuvem
              </span>
              <h2 className="text-lg font-semibold text-[#111815] mt-0.5">
                Registros de disparos WhatsApp
              </h2>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={exportLogsToCSV}
                className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Download size={14} /> Exportar CSV
              </button>
              <button
                type="button"
                onClick={fetchLogs}
                disabled={isLoadingLogs}
                className="pt-btn min-h-[42px] px-4 py-2 rounded-[10px] bg-white hover:bg-[#f1f8f3] text-[#2b3a31] border border-[#cdd9d1] text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw size={14} className={isLoadingLogs ? 'animate-spin text-[#0f6b43]' : ''} /> Atualizar
              </button>
            </div>
          </div>

          {logsTableMissing && (
            <div className="bg-[#fdf6e7] border border-[#f2d9a2] rounded-[14px] p-4 text-xs flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-[#7a4b06]">
                  ! Tabela whatsapp_logs pendente no Supabase
                </span>
                <CopyButton value={LOGS_SQL_SCRIPT} label="Copiar SQL" toastMessage="SQL copiado" compact />
              </div>
              <pre className="p-3 rounded-[10px] bg-[#0a3d2a] text-[#7fe0b0] font-mono text-[11px] overflow-x-auto max-h-40">
                {LOGS_SQL_SCRIPT}
              </pre>
              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href="https://supabase.com/dashboard/project/ajufeobrlxxtucoqnhym/sql/new"
                  target="_blank"
                  rel="noreferrer"
                  className="pt-btn min-h-[40px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <ExternalLink size={13} /> Abrir SQL Editor
                </a>
                <button
                  type="button"
                  onClick={fetchLogs}
                  className="pt-btn min-h-[40px] px-4 py-2 rounded-[10px] bg-white border border-[#cdd9d1] text-[#2b3a31] font-semibold text-xs cursor-pointer"
                >
                  Testar novamente
                </button>
              </div>
            </div>
          )}

          {/* KPIs semânticos em <dl> */}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] p-3.5">
              <dt className="text-xs font-medium text-[#5e6e64]">Total registrado</dt>
              <dd className="font-mono text-2xl font-semibold text-[#111815] mt-1 tabular-nums">
                {cloudLogs.length}
              </dd>
            </div>
            <div className="bg-[#f1f8f3] border border-[#b8dec9] rounded-[14px] p-3.5">
              <dt className="text-xs font-medium text-[#0a3d2a]">✓ Enviados</dt>
              <dd className="font-mono text-2xl font-semibold text-[#0a3d2a] mt-1 tabular-nums">
                {cloudLogs.filter((l) => l.status === 'sent').length}
              </dd>
            </div>
            <div className="bg-[#fdeeee] border border-[#f3c9c6] rounded-[14px] p-3.5">
              <dt className="text-xs font-medium text-[#8a1f1d]">✕ Falhas</dt>
              <dd className="font-mono text-2xl font-semibold text-[#8a1f1d] mt-1 tabular-nums">
                {cloudLogs.filter((l) => l.status === 'failed').length}
              </dd>
            </div>
            <div className="bg-[#fef3ec] border border-[#f5d2be] rounded-[14px] p-3.5">
              <dt className="text-xs font-medium text-[#8b3b14]">… Na fila</dt>
              <dd className="font-mono text-2xl font-semibold text-[#8b3b14] mt-1 tabular-nums">
                {cloudLogs.filter((l) => l.status === 'queued' || l.status === 'typing').length}
              </dd>
            </div>
          </dl>

          {/* Filtros + Chips responsivos edge-to-edge no mobile */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#f6f9f7] border border-[#e1e8e3] rounded-[14px] p-3">
            <div className="flex-1 relative">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5e6e64] pointer-events-none"
              />
              <input
                type="text"
                aria-label="Buscar registros nos logs do Supabase"
                placeholder="Buscar por telefone, contato ou empresa..."
                value={logsSearch}
                onChange={(e) => setLogsSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') fetchLogs();
                }}
                className="w-full min-h-[42px] pl-10 pr-3 py-1.5 rounded-[10px] border border-[#cdd9d1] focus:border-[#0f6b43] text-[16px] sm:text-xs bg-white text-[#111815] focus:outline-none"
              />
            </div>

            <div className="pt-chips">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'sent', label: '✓ Enviados' },
                { id: 'failed', label: '✕ Falhas' },
                { id: 'queued', label: '… Na fila' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={logsStatusFilter === f.id}
                  onClick={() => setLogsStatusFilter(f.id)}
                  className={`pt-btn min-h-[38px] px-3.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    logsStatusFilter === f.id
                      ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                      : 'bg-white text-[#2b3a31] border-[#cdd9d1] hover:border-[#0f6b43]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tabela Responsiva (.pt-tabela-grid transforma em cartões <= 640px) */}
          {isLoadingLogs ? (
            <div className="py-12 text-center text-xs text-[#5e6e64] flex flex-col items-center gap-2.5 border border-[#e1e8e3] rounded-[14px]">
              <RefreshCw size={20} className="animate-spin text-[#0f6b43]" />
              <span>Consultando histórico de envios na nuvem...</span>
            </div>
          ) : cloudLogs.length === 0 ? (
            <div className="py-12 text-center p-6 flex flex-col items-center gap-2.5 text-[#5e6e64] border border-[#e1e8e3] rounded-[14px]">
              <div className="w-11 h-11 rounded-[14px] bg-[#f1f8f3] text-[#0f6b43] flex items-center justify-center">
                <Database size={20} />
              </div>
              <span className="font-semibold text-[#111815] text-sm">
                Nenhum disparo registrado ainda
              </span>
              <p className="text-xs max-w-sm leading-relaxed">
                Cada mensagem enviada em Disparador e fila aparecerá automaticamente aqui com data e status de entrega.
              </p>
            </div>
          ) : (
            <div className="pt-tabela-wrap sm:border sm:border-[#e1e8e3] sm:rounded-[14px] sm:overflow-hidden">
              <table className="pt-tabela-grid">
                <thead>
                  <tr>
                    <th scope="col">Contato</th>
                    <th scope="col">Status</th>
                    <th scope="col">Telefone</th>
                    <th scope="col">Mensagem</th>
                    <th scope="col">Data</th>
                    <th scope="col">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {cloudLogs.map((log) => {
                    const logStatus = (
                      ['sent', 'failed', 'queued', 'typing'].includes(log.status || '')
                        ? log.status
                        : 'idle'
                    ) as LeadStatus;
                    const visual = getCampaignStatusVisual(logStatus);
                    const tituloContato = nomeProprio(
                      log.company || log.lead_name || formatPhoneDisplay(log.phone)
                    );

                    return (
                      <tr key={log.id}>
                        <td data-rotulo="Contato">
                          <div className="flex flex-col">
                            <span className="font-semibold text-[#111815]">{tituloContato}</span>
                            {log.lead_name && log.company && log.lead_name !== log.company && (
                              <span className="text-xs text-[#5e6e64] font-normal">
                                {nomeProprio(log.lead_name)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-rotulo="Status">
                          <span
                            style={{
                              backgroundColor: visual.fundo,
                              color: visual.tinta,
                              borderColor: visual.borda,
                            }}
                            className="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <span aria-hidden="true">{visual.icone}</span>
                            <span>{visual.rotulo}</span>
                          </span>
                        </td>
                        <td data-rotulo="Telefone" className="font-mono text-xs text-[#2b3a31] tabular-nums whitespace-nowrap">
                          {formatPhoneDisplay(log.phone)}
                        </td>
                        <td data-rotulo="Mensagem">
                          <div className="max-w-xs sm:max-w-md text-left sm:text-left">
                            <p className="text-xs text-[#2b3a31] line-clamp-2 leading-relaxed">
                              {log.message}
                            </p>
                            {log.error_message && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-[6px] bg-[#fdeeee] border border-[#f3c9c6] text-[11px] font-mono text-[#8a1f1d]">
                                ✕ {log.error_message}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-rotulo="Data" className="font-mono text-[11px] text-[#5e6e64] tabular-nums whitespace-nowrap">
                          {log.created_at ? (
                            <time dateTime={log.created_at}>
                              {new Date(log.created_at).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </time>
                          ) : (
                            '–'
                          )}
                        </td>
                        <td data-rotulo="Ações">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <CopyButton value={log.phone} toastMessage="Telefone copiado" compact />
                            <CopyButton value={log.message} toastMessage="Mensagem copiada" compact />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
