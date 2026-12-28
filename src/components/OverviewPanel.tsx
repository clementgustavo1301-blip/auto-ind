'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AILearningSummary,
  AutomationLead,
  AutomationMetrics,
  AutomationSettings,
} from '@/types';
import {
  AnelProgresso,
  BarrasRankingSvg,
  ColunasEmpilhadasSvg,
  CurvaAreaSvg,
  RoscaSvg,
} from '@/components/charts/PortalCharts';
import { nomeProprio, pluralizar } from '@/lib/formatters';
import { formatPhoneDisplay } from '@/lib/phone';
import { AUTOMATION_PROFILES, resolveAutomationProfileId } from '@/lib/automationProfiles';
import { ArrowRight, RefreshCw } from 'lucide-react';

export type PortalTabId = 'overview' | 'local' | 'industries' | 'campaign' | 'automation';

interface OverviewPanelProps {
  extractedLocalCount: number;
  extractedIndustryCount: number;
  extractedWithWhatsAppCount: number;
  onNavigateTab: (tab: PortalTabId) => void;
  onOpenQualifiedLead: (phone: string) => void;
}

interface AttentionItem {
  id: string;
  grave: boolean;
  titulo: string;
  subtitulo: string;
  acao: () => void;
}

function getLocalDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDayShort(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function OverviewPanel({
  extractedLocalCount,
  extractedIndustryCount,
  extractedWithWhatsAppCount,
  onNavigateTab,
  onOpenQualifiedLead,
}: OverviewPanelProps) {
  const [loadingWave, setLoadingWave] = useState<number>(0); // 0 = iniciando, 1 = parcial, 2 = completo
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);

  const [settings, setSettings] = useState<AutomationSettings | null>(null);
  const [metrics, setMetrics] = useState<AutomationMetrics | null>(null);
  const [leads, setLeads] = useState<AutomationLead[]>([]);
  const [aiLearning, setAiLearning] = useState<AILearningSummary | null>(null);
  const [currentlyTyping, setCurrentlyTyping] = useState<{
    phone: string;
    company_name: string;
    started_at: string;
    estimated_duration_sec: number;
    message_preview?: string;
  } | null>(null);
  const [waStatus, setWaStatus] = useState<{
    connected: boolean;
    logged_in: boolean;
    sent_today: number;
    daily_limit: number;
    limit_reached: boolean;
    queue_length: number;
    push_name?: string;
    phone?: string;
  }>({
    connected: false,
    logged_in: false,
    sent_today: 0,
    daily_limit: 15,
    limit_reached: false,
    queue_length: 0,
  });

  const loadData = useCallback(async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const autoPromise = fetch('/api/automation/status', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const waPromise = fetch('/api/whatsapp/status', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const autoData = await autoPromise;
      if (autoData) {
        setSettings(autoData.settings || null);
        setMetrics(autoData.metrics || null);
        setLeads(Array.isArray(autoData.leads) ? autoData.leads : []);
        setAiLearning(autoData.ai_learning || null);
        setCurrentlyTyping(autoData.currently_typing || null);
      }
      setLoadingWave((prev) => Math.max(prev, 1));

      const waData = await waPromise;
      if (waData?.status) {
        setWaStatus(waData.status);
      }
      setLoadingWave(2);
    } finally {
      if (manual) setIsRefreshing(false);
    }
  }, []);

  const isAnyTyping = Boolean(currentlyTyping);
  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData(), isAnyTyping ? 4000 : 12000);
    return () => clearInterval(interval);
  }, [loadData, isAnyTyping]);

  // Classificação unificada dos leads do pipeline
  const stageStats = useMemo(() => {
    let pending = 0;
    let sentOnly = 0;
    let chatting = 0;
    let qualified = 0;
    let disqualified = 0;

    const qualifiedLeadsList: AutomationLead[] = [];

    for (const lead of leads) {
      const isDisq = lead.status === 'disqualified' || lead.interest_level === 'none';
      const isQual = !isDisq && (lead.status === 'qualified' || lead.interest_level === 'high');
      const isChat = !isDisq && !isQual && (lead.status === 'chatting' || Boolean(lead.last_reply_at));
      const isSent = !isDisq && !isQual && !isChat && (lead.status === 'sent' || Boolean(lead.dispatched_at));

      if (isDisq) disqualified++;
      else if (isQual) {
        qualified++;
        qualifiedLeadsList.push(lead);
      } else if (isChat) chatting++;
      else if (isSent) sentOnly++;
      else pending++;
    }

    const totalDispatched = sentOnly + chatting + qualified + disqualified;
    const totalReplied = chatting + qualified;
    const replyRate = totalDispatched > 0 ? Math.round((totalReplied / totalDispatched) * 100) : 0;
    const qualRate = totalReplied > 0 ? Math.round((qualified / totalReplied) * 100) : 0;

    return {
      pending,
      sentOnly,
      chatting,
      qualified,
      disqualified,
      totalDispatched,
      totalReplied,
      replyRate,
      qualRate,
      qualifiedLeadsList: qualifiedLeadsList
        .sort(
          (a, b) =>
            new Date(b.last_reply_at || b.created_at).getTime() -
            new Date(a.last_reply_at || a.created_at).getTime()
        )
        .slice(0, 6),
    };
  }, [leads]);

  const dailyQuota = settings?.daily_limit || waStatus.daily_limit || 15;
  const dispatchedToday = Math.max(metrics?.dispatchedToday ?? 0, waStatus.sent_today ?? 0);
  const dailyPercent = Math.min(100, Math.round((dispatchedToday / Math.max(1, dailyQuota)) * 100));
  const waOnline = Boolean(waStatus.connected && waStatus.logged_in);

  // Série dos últimos 7 dias (para Curva Monotônica no Hero e Colunas Empilhadas)
  const last7DaysSeries = useMemo(() => {
    const days: Array<{
      key: string;
      rotulo: string;
      disparos: number;
      respostas: number;
      qualificados: number;
      total: number;
    }> = [];

    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      days.push({
        key: getLocalDateKey(d),
        rotulo: i === 0 ? 'Hoje' : formatDayShort(d),
        disparos: 0,
        respostas: 0,
        qualificados: 0,
        total: 0,
      });
    }

    const byKey = new Map(days.map((d) => [d.key, d]));

    for (const lead of leads) {
      if (lead.dispatched_at) {
        const key = getLocalDateKey(new Date(lead.dispatched_at));
        const bucket = byKey.get(key);
        if (bucket) bucket.disparos++;
      } else if (lead.created_at) {
        const key = getLocalDateKey(new Date(lead.created_at));
        const bucket = byKey.get(key);
        if (bucket && lead.status !== 'pending') bucket.disparos++;
      }

      if (lead.last_reply_at) {
        const key = getLocalDateKey(new Date(lead.last_reply_at));
        const bucket = byKey.get(key);
        if (bucket) {
          if (lead.status === 'qualified' || lead.interest_level === 'high') {
            bucket.qualificados++;
          } else {
            bucket.respostas++;
          }
        }
      }
    }

    // Garante consistência com o total de hoje já medido
    const todayBucket = days[days.length - 1];
    if (todayBucket && dispatchedToday > todayBucket.disparos) {
      todayBucket.disparos = dispatchedToday;
    }

    days.forEach((d) => {
      d.total = d.disparos + d.respostas + d.qualificados;
    });

    return days;
  }, [leads, dispatchedToday]);

  // Top segmentos (Ranking Horizontal)
  const topSegmentBars = useMemo(() => {
    if (aiLearning?.topSegments && aiLearning.topSegments.length > 0) {
      return aiLearning.topSegments.slice(0, 6).map((s) => ({
        rotulo: nomeProprio(s.segment),
        valor: s.dispatchedCount || s.minedCount || 1,
        detalhe: `${pluralizar(s.repliedCount, 'resposta')} (${s.replyRate}%) · ${pluralizar(
          s.qualifiedCount,
          'qualificado'
        )}`,
      }));
    }

    const counts = new Map<string, number>();
    for (const lead of leads) {
      const seg = nomeProprio(lead.segment || 'Outros segmentos');
      counts.set(seg, (counts.get(seg) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([rotulo, valor]) => ({ rotulo, valor }));
  }, [aiLearning, leads]);

  // Central "Precisa de atenção" (ordenado por criticidade: grave: true primeiro)
  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    if (loadingWave >= 2 && !waOnline) {
      items.push({
        id: 'wa-offline',
        grave: true,
        titulo: 'WhatsApp desconectado',
        subtitulo: 'Conecte o aparelho via QR Code na aba Campanha WPP para liberar envios.',
        acao: () => onNavigateTab('campaign'),
      });
    }

    for (const qLead of stageStats.qualifiedLeadsList.slice(0, 3)) {
      items.push({
        id: `qual-${qLead.id}`,
        grave: true,
        titulo: `Lead qualificado: ${nomeProprio(qLead.company_name)}`,
        subtitulo: `${nomeProprio(qLead.city || 'Brasil')} · Pronto para fechamento humano`,
        acao: () => onOpenQualifiedLead(qLead.phone),
      });
    }

    if (waStatus.limit_reached) {
      items.push({
        id: 'quota-reached',
        grave: false,
        titulo: 'Cota diária anti-ban atingida',
        subtitulo: `${dispatchedToday} de ${dailyQuota} disparos enviados hoje. Ajuste ou aguarde renovação.`,
        acao: () => onNavigateTab('campaign'),
      });
    }

    if (loadingWave >= 1 && settings && !settings.is_active && stageStats.pending > 0) {
      items.push({
        id: 'bot-paused',
        grave: false,
        titulo: `Robô IA pausado com ${pluralizar(stageStats.pending, 'lead')} na fila`,
        subtitulo: 'Ative o Piloto Automático para retomar a cadência programada.',
        acao: () => onNavigateTab('automation'),
      });
    }

    if (extractedWithWhatsAppCount > 0) {
      items.push({
        id: 'extracted-ready',
        grave: false,
        titulo: `${pluralizar(extractedWithWhatsAppCount, 'contato extraído')} pronto para disparo`,
        subtitulo: 'Envie os leads da sua busca para a Campanha WPP ou para o Robô IA.',
        acao: () => onNavigateTab('campaign'),
      });
    }

    return items.sort((a, b) => Number(b.grave) - Number(a.grave));
  }, [
    loadingWave,
    waOnline,
    stageStats.qualifiedLeadsList,
    stageStats.pending,
    waStatus.limit_reached,
    dispatchedToday,
    dailyQuota,
    settings,
    extractedWithWhatsAppCount,
    onNavigateTab,
    onOpenQualifiedLead,
  ]);

  const visibleAlerts = showAllAlerts ? attentionItems : attentionItems.slice(0, 4);
  const hiddenAlertsCount = Math.max(0, attentionItems.length - 4);

  // 5 Anéis de Saúde Operacional
  const healthRings = useMemo(
    () => [
      {
        titulo: 'WhatsApp Core',
        percentual: waOnline ? 100 : 0,
        rotuloCentro: waOnline ? 'ON' : 'OFF',
        cor: waOnline ? '#34b27b' : '#cf4a48',
        linhas: [
          {
            cor: waOnline ? '#34b27b' : '#cf4a48',
            texto: waOnline ? 'Sessão conectada' : 'Aguardando QR Code',
          },
          { cor: '#5e6e64', texto: `${waStatus.queue_length} na fila ativa` },
        ],
      },
      {
        titulo: 'Meta Diária',
        percentual: dailyPercent,
        rotuloCentro: `${dailyPercent}%`,
        cor: waStatus.limit_reached ? '#f0b040' : '#0f6b43',
        linhas: [
          { cor: '#0f6b43', texto: `${dispatchedToday} enviados hoje` },
          { cor: '#c3ccc7', texto: `Teto de ${dailyQuota} por dia` },
        ],
      },
      {
        titulo: 'Taxa de Resposta',
        percentual: stageStats.replyRate,
        rotuloCentro: `${stageStats.replyRate}%`,
        cor: '#3d7fe0',
        linhas: [
          { cor: '#3d7fe0', texto: pluralizar(stageStats.totalReplied, 'resposta') },
          { cor: '#c3ccc7', texto: `${stageStats.totalDispatched} abordados` },
        ],
      },
      {
        titulo: 'Qualificação IA',
        percentual: stageStats.qualRate,
        rotuloCentro: `${stageStats.qualRate}%`,
        cor: '#f0b040',
        linhas: [
          { cor: '#34b27b', texto: pluralizar(stageStats.qualified, 'qualificado') },
          { cor: '#f0b040', texto: `${stageStats.chatting} em conversa` },
        ],
      },
      {
        titulo: 'Cérebro IA',
        percentual: aiLearning?.intelligenceLevel ?? 20,
        rotuloCentro: `${aiLearning?.intelligenceLevel ?? 20}%`,
        cor: '#178a5c',
        linhas: [
          {
            cor: '#178a5c',
            texto: pluralizar(aiLearning?.winningPatternsCount ?? 0, 'padrão vencedor', 'padrões vencedores'),
          },
          {
            cor: '#c3ccc7',
            texto: pluralizar(aiLearning?.totalInteractionsAnalyzed ?? 0, 'interação analisada', 'interações analisadas'),
          },
        ],
      },
    ],
    [waOnline, waStatus.queue_length, waStatus.limit_reached, dailyPercent, dispatchedToday, dailyQuota, stageStats, aiLearning]
  );

  const todayFormatted = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
  });

  const isInitialLoading = loadingWave === 0;

  return (
    <div className="flex flex-col gap-5">
      {currentlyTyping && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#e3f1e8] border border-[#b8dec9] border-l-4 border-l-[#0f6b43] rounded-[14px] p-3.5 shadow-xs"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1e9e63] animate-ping shrink-0" />
              <span className="text-xs font-semibold text-[#0a3d2a]">
                Digitando em tempo real no WhatsApp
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
          <button
            type="button"
            onClick={() => onNavigateTab('automation')}
            className="inline-flex items-center gap-1.5 bg-[#0a3d2a] text-[#7fe0b0] px-3.5 py-1.5 rounded-full font-mono text-xs font-semibold shrink-0 self-start sm:self-center cursor-pointer"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#7fe0b0] animate-sine-dot-1" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#7fe0b0] animate-sine-dot-2" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#7fe0b0] animate-sine-dot-3" />
            <span className="ml-1">Digitando...</span>
          </button>
        </div>
      )}
      {/* Barra de Progresso Progressiva em Ondas (<progress> nativo) */}
      {loadingWave < 2 && (
        <div
          role="status"
          aria-live="polite"
          className="pt-card px-4 py-3 flex items-center justify-between gap-4"
        >
          <span className="text-[12.5px] font-medium text-[#2b3a31]">
            Atualizando indicadores da operação ({loadingWave} de 2 etapas)...
          </span>
          <progress
            className="pt-progress w-36 sm:w-48"
            value={loadingWave}
            max={2}
            aria-label="Progresso de carregamento do painel"
          />
        </div>
      )}

      {/* 1. HERO "DESTAQUE" (Gradiente Radial + Anel 148px + 4 KPIs <dl> + Curva Monotônica Escura) */}
      <section aria-label="Resumo executivo da operação" className="pt-hero p-5 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row items-center sm:items-center gap-5 text-center sm:text-left">
            <AnelProgresso
              percentual={isInitialLoading ? 0 : dailyPercent}
              tamanho={144}
              traco={13}
              tema="escuro"
              rotuloCentro={isInitialLoading ? '…' : `${dailyPercent}%`}
              subtituloCentro="da meta diária"
              ariaLabel={`Meta diária de disparos: ${dailyPercent}% concluída`}
            />

            <div className="space-y-1.5 max-w-xl">
              <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[#e3f1e8] text-[11.5px] font-medium">
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full ${
                      settings?.is_active ? 'bg-[#7fe0b0] animate-pulse' : 'bg-[#f0b040]'
                    }`}
                  />
                  {settings?.is_active ? 'Piloto automático ativo' : 'Piloto automático pausado'}
                </span>
                <span className="text-[12px] text-white/75">
                  Perfil {AUTOMATION_PROFILES[resolveAutomationProfileId(settings?.profile)].shortLabel}
                </span>
              </div>

              <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.015em] text-white leading-tight">
                Panorama de Prospecção
              </h1>

              <p className="text-[13.5px] text-white/85 leading-relaxed">
                {isInitialLoading
                  ? 'Carregando dados da sua operação em tempo real…'
                  : `Hoje foram enviados ${pluralizar(dispatchedToday, 'disparo')} de uma meta de ${dailyQuota}, com ${pluralizar(stageStats.chatting, 'conversa ativa')} e ${pluralizar(stageStats.qualified, 'lead qualificado')} para fechamento.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="pt-btn self-center md:self-start min-h-[40px] px-3.5 py-2 rounded-[10px] bg-white/12 hover:bg-white/20 border border-white/20 text-white text-[12.5px] font-medium inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
            <span>Atualizar</span>
          </button>
        </div>

        {/* Grade de 4 KPIs em <dl> translúcidos (4 colunas desktop, 2x2 mobile) */}
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          <div className="bg-white/10 rounded-[14px] px-4 py-3.5 border border-white/10">
            <dt className="text-[12px] text-white/75 font-medium">Disparados hoje</dt>
            <dd className="text-[24px] sm:text-[26px] font-semibold text-white tabular-nums mt-0.5 leading-tight font-heading">
              {isInitialLoading ? '…' : dispatchedToday}
              <span className="text-[13px] font-normal text-white/65 ml-1">/ {dailyQuota}</span>
            </dd>
            <dd className="text-[11.5px] text-[#7fe0b0] mt-1">
              {waOnline ? 'WhatsApp conectado' : 'WhatsApp desconectado'}
            </dd>
          </div>

          <div className="bg-white/10 rounded-[14px] px-4 py-3.5 border border-white/10">
            <dt className="text-[12px] text-white/75 font-medium">Em conversa</dt>
            <dd className="text-[24px] sm:text-[26px] font-semibold text-white tabular-nums mt-0.5 leading-tight font-heading">
              {isInitialLoading ? '…' : stageStats.chatting}
            </dd>
            <dd className="text-[11.5px] text-white/75 mt-1 tabular-nums">
              {stageStats.replyRate}% taxa de resposta
            </dd>
          </div>

          <div className="bg-white/10 rounded-[14px] px-4 py-3.5 border border-white/10">
            <dt className="text-[12px] text-white/75 font-medium">Qualificados</dt>
            <dd className="text-[24px] sm:text-[26px] font-semibold text-[#7fe0b0] tabular-nums mt-0.5 leading-tight font-heading">
              {isInitialLoading ? '…' : stageStats.qualified}
            </dd>
            <dd className="text-[11.5px] text-white/75 mt-1">Prontos para abordagem humana</dd>
          </div>

          <div className="bg-white/10 rounded-[14px] px-4 py-3.5 border border-white/10">
            <dt className="text-[12px] text-white/75 font-medium">Fila &amp; Extraídos</dt>
            <dd className="text-[24px] sm:text-[26px] font-semibold text-white tabular-nums mt-0.5 leading-tight font-heading">
              {isInitialLoading ? '…' : stageStats.pending + extractedWithWhatsAppCount}
            </dd>
            <dd className="text-[11.5px] text-white/75 mt-1 tabular-nums">
              {stageStats.pending} no robô · {extractedLocalCount + extractedIndustryCount} na sessão
            </dd>
          </div>
        </dl>

        {/* Curva SVG Monotônica Integrada (Tema Escuro) */}
        <div className="mt-5 pt-4 border-t border-white/15">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
            <h2 className="text-[14px] font-semibold text-white">
              Ritmo de atividade nos últimos 7 dias
            </h2>
            <span className="text-[12px] text-white/70">
              últimos 7 dias · hoje ({todayFormatted}) em andamento
            </span>
          </div>
          <CurvaAreaSvg
            dados={last7DaysSeries.map((d) => ({
              rotulo: d.rotulo,
              valor: d.disparos,
              detalhe: `${pluralizar(d.respostas + d.qualificados, 'resposta')}`,
            }))}
            altura={172}
            tema="escuro"
            unidade="disparos"
            tituloTabela="Dia"
            ariaLabel="Gráfico de curva de disparos realizados nos últimos 7 dias"
          />
        </div>
      </section>

      {/* 2. CENTRAL "PRECISA DE ATENÇÃO" (Alertas ordenados por gravidade) */}
      <section aria-label="Precisa de atenção" className="pt-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3.5">
          <h2 className="text-[15.5px] font-semibold text-[#111815]">Precisa de atenção</h2>
          <span className="text-[12.5px] text-[#5e6e64]">
            {attentionItems.length === 0
              ? 'Operação saudável'
              : pluralizar(attentionItems.length, 'ponto para acompanhar', 'pontos para acompanhar')}
          </span>
        </div>

        {attentionItems.length === 0 ? (
          <div className="rounded-[12px] bg-[#f1f8f3] border border-[#d6eadc] px-4 py-3.5 flex items-center gap-3 text-[13.5px] text-[#0a3d2a]">
            <span
              aria-hidden="true"
              className="w-6 h-6 rounded-full bg-[#34b27b] text-white text-xs font-bold flex items-center justify-center shrink-0"
            >
              ✓
            </span>
            <span>Nada pendente: está tudo em dia.</span>
          </div>
        ) : (
          <>
            <div
              className="grid gap-3"
              style={{
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
              }}
            >
              {visibleAlerts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.acao}
                  className={`pt-btn min-h-[56px] w-full text-left rounded-[12px] px-3.5 py-2.5 border flex items-center gap-3 cursor-pointer ${
                    item.grave
                      ? 'bg-[#fdeeee] border-[#f3c9c6] hover:border-[#cf4a48] text-[#8a1f1d]'
                      : 'bg-[#fdf6e7] border-[#f2d9a2] hover:border-[#d99316] text-[#7a4b06]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 ${
                      item.grave ? 'bg-[#cf4a48]' : 'bg-[#f0b040]'
                    }`}
                  >
                    {item.grave ? '✕' : '!'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold leading-snug truncate">
                      {item.titulo}
                    </span>
                    <small className="block text-[12px] opacity-85 truncate mt-0.5">
                      {item.subtitulo}
                    </small>
                  </div>
                  <ArrowRight size={15} className="shrink-0 opacity-65" />
                </button>
              ))}
            </div>

            {hiddenAlertsCount > 0 && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setShowAllAlerts((prev) => !prev)}
                  className="text-[12.5px] font-semibold text-[#0f6b43] hover:text-[#0a3d2a] underline cursor-pointer"
                >
                  {showAllAlerts ? 'Ver menos' : `Ver mais ${hiddenAlertsCount}`}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* 3. ANÉIS DE SAÚDE OPERACIONAL (5 colunas desktop -> lista horizontal mobile) */}
      <section aria-label="Indicadores de saúde operacional" className="pt-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h2 className="text-[15.5px] font-semibold text-[#111815]">Saúde dos Módulos</h2>
          <span className="text-[12.5px] text-[#5e6e64]">Leitura consolidada em tempo real</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {healthRings.map((ring) => (
            <div
              key={ring.titulo}
              className="flex flex-row md:flex-col items-center md:text-center gap-4 md:gap-2.5 p-3 rounded-[14px] bg-[#f6f9f7] border border-[#e6ede8]"
            >
              <div className="hidden md:block">
                <AnelProgresso
                  percentual={ring.percentual}
                  tamanho={92}
                  traco={9}
                  rotuloCentro={ring.rotuloCentro}
                  corDestaque={ring.cor}
                  ariaLabel={`${ring.titulo}: ${ring.rotuloCentro}`}
                />
              </div>
              <div className="md:hidden">
                <AnelProgresso
                  percentual={ring.percentual}
                  tamanho={64}
                  traco={7}
                  rotuloCentro={ring.rotuloCentro}
                  corDestaque={ring.cor}
                  ariaLabel={`${ring.titulo}: ${ring.rotuloCentro}`}
                />
              </div>

              <div className="min-w-0 flex-1 md:flex-initial">
                <h3 className="text-[14px] font-semibold text-[#111815]">{ring.titulo}</h3>
                <ul className="mt-1.5 space-y-1 text-[12px] text-[#5e6e64]">
                  {ring.linhas.map((linha, idx) => (
                    <li
                      key={idx}
                      className="flex items-center md:justify-center gap-1.5 leading-snug"
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: linha.cor }}
                      />
                      <span className="truncate">{linha.texto}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. BLOCO 2x2 DE GRÁFICOS ARTESANAIS E QUALIFICADOS */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Rosca: Pipeline por Estágio */}
        <article className="pt-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h3 className="text-[15.5px] font-semibold text-[#111815]">Distribuição do Pipeline</h3>
            <span className="text-[12.5px] text-[#5e6e64]">
              {pluralizar(leads.length, 'lead no histórico', 'leads no histórico')}
            </span>
          </div>
          <RoscaSvg
            subtituloCentro="leads"
            ariaLabel="Distribuição dos leads por estágio do funil"
            fatias={[
              { id: 'qualified', rotulo: 'Qualificados', valor: stageStats.qualified, cor: '#34b27b' },
              { id: 'chatting', rotulo: 'Em conversa', valor: stageStats.chatting, cor: '#f0b040' },
              { id: 'sent', rotulo: 'Disparados (aguardando)', valor: stageStats.sentOnly, cor: '#3d7fe0' },
              { id: 'pending', rotulo: 'Na fila', valor: stageStats.pending, cor: '#f3a27a' },
              { id: 'disq', rotulo: 'Sem interesse', valor: stageStats.disqualified, cor: '#c3ccc7' },
            ]}
          />
        </article>

        {/* Colunas Empilhadas: Cadência Diária */}
        <article className="pt-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h3 className="text-[15.5px] font-semibold text-[#111815]">
              Cadência por Dia (Últimos 7 dias)
            </h3>
            <span className="text-[12.5px] text-[#5e6e64]">Disparos e retorno</span>
          </div>
          <ColunasEmpilhadasSvg
            ariaLabel="Gráfico de colunas empilhadas de disparos, conversas e qualificados nos últimos 7 dias"
            series={[
              { chave: 'disparos', rotulo: 'Disparos', cor: '#0f6b43' },
              { chave: 'respostas', rotulo: 'Respostas', cor: '#f0b040' },
              { chave: 'qualificados', rotulo: 'Qualificados', cor: '#34b27b' },
            ]}
            dados={last7DaysSeries.map((d) => ({
              rotulo: d.rotulo,
              valores: {
                disparos: d.disparos,
                respostas: d.respostas,
                qualificados: d.qualificados,
              },
            }))}
          />
        </article>

        {/* Ranking Horizontal: Top Segmentos */}
        <article className="pt-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h3 className="text-[15.5px] font-semibold text-[#111815]">
              Segmentos com Mais Tração
            </h3>
            <span className="text-[12.5px] text-[#5e6e64]">Ranking adaptativo</span>
          </div>
          <BarrasRankingSvg
            itens={topSegmentBars}
            unidade="leads"
            vazioTexto="Assim que novos leads forem minerados ou abordados, o ranking dos segmentos aparece aqui."
          />
        </article>

        {/* Leads Qualificados Recentes */}
        <article className="pt-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h3 className="text-[15.5px] font-semibold text-[#111815]">
              Prontos para Fechamento
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('automation')}
              className="text-[12.5px] font-semibold text-[#0f6b43] hover:text-[#0a3d2a] cursor-pointer"
            >
              Abrir pipeline →
            </button>
          </div>

          {stageStats.qualifiedLeadsList.length === 0 ? (
            <div className="rounded-[12px] bg-[#f6f9f7] border border-[#e1e8e3] p-6 text-center space-y-2">
              <p className="text-[13.5px] font-medium text-[#111815]">
                Nenhum lead qualificado aguardando agora.
              </p>
              <p className="text-[12.5px] text-[#5e6e64]">
                Quando a IA SDR identificar interesse real no WhatsApp, o contato aparece destacado aqui.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#e1e8e3]">
              {stageStats.qualifiedLeadsList.map((lead) => {
                const when = lead.last_reply_at || lead.created_at;
                return (
                  <li
                    key={lead.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#111815] truncate">
                        {nomeProprio(lead.company_name)}
                      </p>
                      <p className="text-[12px] text-[#5e6e64] mt-0.5 flex items-center gap-2 flex-wrap">
                        <span className="font-mono tabular-nums">
                          {formatPhoneDisplay(lead.phone)}
                        </span>
                        <span>·</span>
                        <span>{nomeProprio(lead.city || 'Brasil')}</span>
                        {when && (
                          <>
                            <span>·</span>
                            <time dateTime={when} className="tabular-nums">
                              {new Date(when).toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                              })}
                            </time>
                          </>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenQualifiedLead(lead.phone)}
                      className="pt-btn min-h-[38px] px-3 py-1.5 rounded-[8px] bg-[#f1f8f3] hover:bg-[#0f6b43] text-[#0a3d2a] hover:text-white border border-[#d0e5d7] hover:border-[#0f6b43] text-[12px] font-semibold cursor-pointer shrink-0"
                    >
                      Abrir chat
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </div>
    </div>
  );
}
