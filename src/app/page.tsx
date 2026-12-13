'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { SearchPanel } from '@/components/SearchPanel';
import { SearchPanelIndustries, IndustrySearchParams } from '@/components/SearchPanelIndustries';
import { LeadCard } from '@/components/LeadCard';
import { IndustrialLeadCard } from '@/components/IndustrialLeadCard';
import { ExportPDF } from '@/components/ExportPDF';
import { ExportIndustrialPDF } from '@/components/ExportIndustrialPDF';
import { WhatsAppCampaignPanel } from '@/components/WhatsAppCampaignPanel';
import { AutomationPanel } from '@/components/AutomationPanel';
import { QualifiedLeadNotifier } from '@/components/QualifiedLeadNotifier';
import { Lead, IndustrialLead } from '@/types';
import {
  AlertTriangle,
  ArrowUpDown,
  Bot,
  CheckCircle2,
  Coins,
  Factory,
  Globe,
  LogOut,
  Search,
  Send,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getOperatorSession, signOutOperator } from '@/lib/auth';

type MainTabId = 'local' | 'industries' | 'campaign' | 'automation';
type LocalResultFilter = 'all' | 'no_site' | 'with_ig' | 'with_wa';
type IndustryResultFilter = 'all' | 'Alto' | 'Médio' | 'Baixo' | 'with_cnpj';

type SearchRequest = {
  category: string;
  city: string;
  country: string;
  source?: string;
  noSite?: string;
};

interface GlobalTelemetry {
  waConnected: boolean;
  waSentToday: number;
  waDailyLimit: number;
  botActive: boolean;
  qualifiedCount: number;
  loaded: boolean;
}

const MAIN_TABS: Array<{
  id: MainTabId;
  label: string;
  shortLabel: string;
  index: string;
}> = [
  { id: 'local', label: 'Locais', shortLabel: 'Locais', index: '01' },
  { id: 'industries', label: 'Indústrias', shortLabel: 'Indústrias', index: '02' },
  { id: 'campaign', label: 'Campanha WPP', shortLabel: 'Campanha', index: '03' },
  { id: 'automation', label: 'Piloto Automático IA', shortLabel: 'Robô IA', index: '04' },
];

function getSearchKey(params: SearchRequest) {
  return [
    'local',
    params.category,
    params.city,
    params.country,
    params.source || 'osm',
    params.noSite || 'false',
  ]
    .map((value) => value.trim().toLocaleLowerCase('pt-BR'))
    .join('|');
}

function getIndustrySearchKey(params: IndustrySearchParams) {
  return [
    'industry',
    params.country,
    params.state || '',
    params.city || '',
    params.segments.join(','),
    params.applications.join(','),
    params.saltTypes.join(','),
    params.companySize,
  ]
    .map((value) => (value || '').trim().toLocaleLowerCase('pt-BR'))
    .join('|');
}

export default function Home() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [operatorEmail, setOperatorEmail] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MainTabId>('local');
  const [focusQualifiedPhone, setFocusQualifiedPhone] = useState<string | null>(null);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [industrialLeads, setIndustrialLeads] = useState<IndustrialLead[]>([]);

  // Filtros instantâneos nos resultados extraídos
  const [resultQuery, setResultQuery] = useState('');
  const [localFilter, setLocalFilter] = useState<LocalResultFilter>('all');
  const [industryFilter, setIndustryFilter] = useState<IndustryResultFilter>('all');
  const [industrySort, setIndustrySort] = useState<'score' | 'name'>('score');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearchedLocal, setHasSearchedLocal] = useState(false);
  const [hasSearchedIndustries, setHasSearchedIndustries] = useState(false);

  const [searchParams, setSearchParams] = useState({ category: '', city: '', country: '' });
  const [credits, setCredits] = useState<number | null>(null);
  const [renewalDate, setRenewalDate] = useState<string | null>(null);
  const [hasExhaustedResults, setHasExhaustedResults] = useState(false);
  const seenLeadIds = useRef(new Map<string, Set<string>>());

  const [telemetry, setTelemetry] = useState<GlobalTelemetry>({
    waConnected: false,
    waSentToday: 0,
    waDailyLimit: 15,
    botActive: false,
    qualifiedCount: 0,
    loaded: false,
  });

  // Agrupar leads válidos com WhatsApp de qualquer busca realizada
  const leadsWithWhatsApp = useMemo(() => {
    if (activeTab === 'industries' && industrialLeads.length > 0) {
      return industrialLeads.filter((l) => Boolean(l.whatsapp && l.whatsapp.trim().length > 0));
    }
    if (activeTab === 'local' && leads.length > 0) {
      return leads.filter((l) => Boolean(l.whatsapp && l.whatsapp.trim().length > 0));
    }
    return [...industrialLeads, ...leads].filter((l) => Boolean(l.whatsapp && l.whatsapp.trim().length > 0));
  }, [activeTab, industrialLeads, leads]);

  // Telemetria global leve (WhatsApp + Robô IA)
  const fetchGlobalTelemetry = useCallback(async () => {
    try {
      const [waRes, autoRes] = await Promise.allSettled([
        fetch('/api/whatsapp/status', { cache: 'no-store' }),
        fetch('/api/automation/status', { cache: 'no-store' }),
      ]);

      let waConnected = false;
      let waSentToday = 0;
      let waDailyLimit = 15;
      let botActive = false;
      let qualifiedCount = 0;

      if (waRes.status === 'fulfilled' && waRes.value.ok) {
        const waData = await waRes.value.json();
        if (waData?.status) {
          waConnected = Boolean(waData.status.connected && waData.status.logged_in);
          waSentToday = Number(waData.status.sent_today ?? 0);
          waDailyLimit = Number(waData.status.daily_limit ?? 15);
        }
      }

      if (autoRes.status === 'fulfilled' && autoRes.value.ok) {
        const autoData = await autoRes.value.json();
        botActive = Boolean(autoData?.settings?.is_active);
        if (Array.isArray(autoData?.leads)) {
          qualifiedCount = autoData.leads.filter(
            (l: { status?: string; interest_level?: string }) =>
              l.status !== 'disqualified' &&
              l.interest_level !== 'none' &&
              (l.status === 'qualified' || l.interest_level === 'high')
          ).length;
        }
      }

      setTelemetry({
        waConnected,
        waSentToday,
        waDailyLimit,
        botActive,
        qualifiedCount,
        loaded: true,
      });
    } catch {
      // Silencioso para não interromper operação
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function verifySession() {
      const session = await getOperatorSession();
      if (!mounted) return;

      if (!session) {
        router.replace('/login');
        return;
      }

      setOperatorEmail(session.user.email || 'OPERADOR');
      setIsCheckingAuth(false);
    }

    verifySession();

    const authListener = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (!session) {
        router.replace('/login');
      } else {
        setOperatorEmail(session.user.email || 'OPERADOR');
        setIsCheckingAuth(false);
      }
    });

    return () => {
      mounted = false;
      authListener?.data.subscription.unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    if (isCheckingAuth) return;
    fetchGlobalTelemetry();
    const interval = setInterval(fetchGlobalTelemetry, 18000);
    const onRefreshTelemetry = () => {
      fetchGlobalTelemetry();
    };
    window.addEventListener('leadcore:refresh-telemetry', onRefreshTelemetry);
    return () => {
      clearInterval(interval);
      window.removeEventListener('leadcore:refresh-telemetry', onRefreshTelemetry);
    };
  }, [isCheckingAuth, fetchGlobalTelemetry]);

  // Verifica se o app foi aberto pelo toque na notificação Push (?tab=automation&qualifiedPhone=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const qPhone = params.get('qualifiedPhone');
    if (tabParam === 'automation' || qPhone) {
      setActiveTab('automation');
      if (qPhone) {
        setFocusQualifiedPhone(qPhone);
      }
    } else if (tabParam === 'campaign' || tabParam === 'whatsapp') {
      setActiveTab('campaign');
    } else if (tabParam === 'industries') {
      setActiveTab('industries');
    }
  }, []);

  const handleOpenQualifiedLead = useCallback((phone: string) => {
    setActiveTab('automation');
    setFocusQualifiedPhone(phone);
  }, []);

  const handleTabChange = (nextTab: MainTabId, scrollTop = false) => {
    setActiveTab(nextTab);
    setError('');
    setResultQuery('');
    if (scrollTop && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, currentIndex: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (currentIndex + delta + MAIN_TABS.length) % MAIN_TABS.length;
    const nextTab = MAIN_TABS[nextIndex];
    handleTabChange(nextTab.id);
    const btn = document.getElementById(`tab-${nextTab.id}`);
    btn?.focus();
  };

  const handleLogout = async () => {
    await signOutOperator();
    router.replace('/login');
  };

  const handleSearch = async (params: SearchRequest) => {
    setIsLoading(true);
    setError('');
    setHasSearchedLocal(true);
    setHasExhaustedResults(false);
    setResultQuery('');
    setLocalFilter('all');
    setSearchParams({ category: params.category, city: params.city, country: params.country });

    try {
      const searchKey = getSearchKey(params);
      const previousLeadIds = seenLeadIds.current.get(searchKey) || new Set<string>();
      const query = new URLSearchParams();

      for (const [key, value] of Object.entries(params)) {
        if (value) query.set(key, value);
      }

      if (previousLeadIds.size > 0) {
        query.set('excludeIds', [...previousLeadIds].join(','));
      }

      const res = await fetch(`/api/leads?${query.toString()}`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Falha ao buscar leads');
      }

      const data = await res.json();
      const newLeads = data.leads || [];
      setLeads(newLeads);
      setHasExhaustedResults(data.exhausted === true);

      if (newLeads.length > 0) {
        const updatedLeadIds = new Set(previousLeadIds);
        newLeads.forEach((lead: Lead) => updatedLeadIds.add(lead.id));
        seenLeadIds.current.set(searchKey, updatedLeadIds);
      }

      setCredits(data.credits !== undefined && data.credits !== null ? data.credits : null);
      setRenewalDate(data.renewalDate !== undefined && data.renewalDate !== null ? data.renewalDate : null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Ocorreu um erro ao buscar os leads.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleIndustrySearch = async (params: IndustrySearchParams) => {
    setIsLoading(true);
    setError('');
    setHasSearchedIndustries(true);
    setHasExhaustedResults(false);
    setResultQuery('');
    setIndustryFilter('all');
    setSearchParams({
      category: params.segments.join(', ') || 'Todos',
      city: params.city || params.state,
      country: params.country,
    });

    try {
      const searchKey = getIndustrySearchKey(params);
      const previousLeadIds = seenLeadIds.current.get(searchKey) || new Set<string>();

      const query = new URLSearchParams();
      query.set('country', params.country);
      if (params.state) query.set('state', params.state);
      if (params.city) query.set('city', params.city);
      if (params.segments.length > 0) query.set('segments', params.segments.join(','));
      if (params.applications.length > 0) query.set('applications', params.applications.join(','));
      if (params.saltTypes.length > 0) query.set('saltTypes', params.saltTypes.join(','));
      query.set('companySize', params.companySize);
      query.set('quantity', params.quantity.toString());

      if (previousLeadIds.size > 0) {
        query.set('excludeIds', [...previousLeadIds].join(','));
      }

      const res = await fetch(`/api/industries?${query.toString()}`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Falha ao buscar indústrias');
      }

      const data = await res.json();
      const newLeads = data.leads || [];
      setIndustrialLeads(newLeads);
      setHasExhaustedResults(data.exhausted === true);

      if (newLeads.length > 0) {
        const updatedLeadIds = new Set(previousLeadIds);
        newLeads.forEach((lead: IndustrialLead) => updatedLeadIds.add(lead.id));
        seenLeadIds.current.set(searchKey, updatedLeadIds);
      }

      setCredits(data.credits !== undefined && data.credits !== null ? data.credits : null);
      setRenewalDate(data.renewalDate !== undefined && data.renewalDate !== null ? data.renewalDate : null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Ocorreu um erro ao buscar indústrias.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  // Resultados filtrados localmente — Aba Locais
  const filteredLocalLeads = useMemo(() => {
    const q = resultQuery.trim().toLowerCase();
    return leads.filter((lead) => {
      if (localFilter === 'no_site' && lead.website) return false;
      if (localFilter === 'with_ig' && !lead.instagram) return false;
      if (localFilter === 'with_wa' && !lead.whatsapp) return false;
      if (!q) return true;
      return (
        lead.name.toLowerCase().includes(q) ||
        lead.category.toLowerCase().includes(q) ||
        lead.city.toLowerCase().includes(q) ||
        (lead.whatsapp || '').toLowerCase().includes(q)
      );
    });
  }, [leads, localFilter, resultQuery]);

  // Resultados filtrados e ordenados localmente — Aba Indústrias
  const filteredIndustrialLeads = useMemo(() => {
    const q = resultQuery.trim().toLowerCase();
    const list = industrialLeads.filter((lead) => {
      if (industryFilter === 'with_cnpj' && !lead.cnpj) return false;
      if (
        (industryFilter === 'Alto' || industryFilter === 'Médio' || industryFilter === 'Baixo') &&
        lead.consumptionPotential !== industryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        lead.name.toLowerCase().includes(q) ||
        (lead.razaoSocial || '').toLowerCase().includes(q) ||
        lead.category.toLowerCase().includes(q) ||
        lead.city.toLowerCase().includes(q) ||
        (lead.cnpj || '').includes(q) ||
        (lead.whatsapp || '').includes(q)
      );
    });

    return [...list].sort((a, b) =>
      industrySort === 'score' ? b.score - a.score : a.name.localeCompare(b.name, 'pt-BR')
    );
  }, [industrialLeads, industryFilter, industrySort, resultQuery]);

  const localCounts = useMemo(
    () => ({
      noSite: leads.filter((l) => !l.website).length,
      withIg: leads.filter((l) => Boolean(l.instagram)).length,
      withWa: leads.filter((l) => Boolean(l.whatsapp)).length,
    }),
    [leads]
  );

  const industryCounts = useMemo(
    () => ({
      alto: industrialLeads.filter((l) => l.consumptionPotential === 'Alto').length,
      medio: industrialLeads.filter((l) => l.consumptionPotential === 'Médio').length,
      baixo: industrialLeads.filter((l) => l.consumptionPotential === 'Baixo').length,
      cnpj: industrialLeads.filter((l) => Boolean(l.cnpj)).length,
    }),
    [industrialLeads]
  );

  const renderTabIcon = (id: MainTabId, size = 16) => {
    switch (id) {
      case 'local':
        return <Globe size={size} strokeWidth={2.2} className="shrink-0" />;
      case 'industries':
        return <Factory size={size} strokeWidth={2.2} className="shrink-0" />;
      case 'campaign':
        return <Send size={size} strokeWidth={2.2} className="shrink-0" />;
      case 'automation':
        return <Bot size={size} strokeWidth={2.2} className="shrink-0" />;
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#f5f5f3] text-[#111113] flex flex-col items-center justify-center p-6">
        <div className="bg-white border border-zinc-200 px-8 py-7 flex flex-col items-center gap-4 max-w-sm w-full">
          <div className="w-8 h-8 border-2 border-zinc-950 border-t-[#d9f500] animate-spin" />
          <div className="text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-zinc-950">
              LeadCore // Autenticação
            </p>
            <p className="text-xs text-zinc-500 mt-1">Verificando sessão do operador...</p>
          </div>
        </div>
      </div>
    );
  }

  const hasSearchedCurrent = activeTab === 'local' ? hasSearchedLocal : hasSearchedIndustries;
  const totalCurrentResults = activeTab === 'local' ? leads.length : industrialLeads.length;
  const visibleCurrentResults =
    activeTab === 'local' ? filteredLocalLeads.length : filteredIndustrialLeads.length;

  return (
    <div className="min-h-screen bg-[#f5f5f3] text-[#111113] font-sans selection:bg-[#d9f500] selection:text-zinc-950 flex flex-col">
      <QualifiedLeadNotifier onOpenLeadInAutomation={handleOpenQualifiedLead} />

      {/* TOPBAR INDUSTRIAL SUÍÇA COMPACTA & FIXA */}
      <header className="sticky top-0 z-30 bg-white border-b border-zinc-200">
        {/* Linha 1: Marca + Telemetria Global + Operador */}
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          {/* Identidade Compacta */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => handleTabChange('local', true)}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
              title="Voltar ao início"
            >
              <span className="w-7 h-7 bg-zinc-950 text-[#d9f500] font-mono text-[11px] font-black tracking-tight flex items-center justify-center shrink-0">
                LC
              </span>
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-base font-extrabold tracking-[-0.03em] text-zinc-950">
                  LeadCore
                </span>
                <span className="hidden lg:inline font-mono text-[11px] uppercase tracking-[0.08em] text-zinc-400">
                  / Extração B2B & IA SDR
                </span>
              </div>
            </button>
          </div>

          {/* Telemetria Global + Sessão */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Status WhatsApp */}
            <button
              type="button"
              onClick={() => handleTabChange('campaign')}
              title="Ir para Campanha WhatsApp & Conexão"
              className={`btn-swiss min-h-[34px] px-2.5 py-1 border font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer tabular-nums ${
                telemetry.waConnected
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:border-emerald-500'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-600 hover:border-zinc-900'
              }`}
            >
              <span
                className={`w-2 h-2 shrink-0 ${
                  telemetry.waConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span className="hidden sm:inline">
                {telemetry.waConnected ? 'WPP Online' : 'WPP Offline'}
              </span>
              <span className="sm:hidden">WPP</span>
              {telemetry.loaded && (
                <span className="text-[10px] text-zinc-500 border-l border-zinc-300 pl-1.5 hidden md:inline">
                  {telemetry.waSentToday}/{telemetry.waDailyLimit}
                </span>
              )}
            </button>

            {/* Status Piloto Automático IA */}
            <button
              type="button"
              onClick={() => handleTabChange('automation')}
              title="Ir para Piloto Automático & IA SDR"
              className={`btn-swiss min-h-[34px] px-2.5 py-1 border font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer tabular-nums ${
                telemetry.botActive
                  ? 'bg-zinc-950 border-zinc-950 text-[#d9f500] hover:bg-zinc-800'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-600 hover:border-zinc-900'
              }`}
            >
              <span
                className={`w-2 h-2 shrink-0 ${
                  telemetry.botActive ? 'bg-[#25d366] animate-pulse' : 'bg-zinc-400'
                }`}
              />
              <span className="hidden sm:inline">
                {telemetry.botActive ? 'Robô IA Ativo' : 'Robô Pausado'}
              </span>
              <span className="sm:hidden">IA</span>
              {telemetry.qualifiedCount > 0 && (
                <span className="bg-amber-500 text-zinc-950 px-1 py-0.2 text-[10px] font-black leading-none">
                  {telemetry.qualifiedCount}
                </span>
              )}
            </button>

            {/* E-mail Operador */}
            {operatorEmail && (
              <span
                title={operatorEmail}
                className="hidden xl:inline-flex items-center min-h-[34px] px-2.5 bg-[#f5f5f3] border border-zinc-200 font-mono text-[11px] text-zinc-600 truncate max-w-[180px]"
              >
                {operatorEmail}
              </span>
            )}

            {/* Sair */}
            <button
              type="button"
              onClick={handleLogout}
              title="Encerrar sessão"
              aria-label="Encerrar sessão"
              className="btn-swiss min-h-[34px] px-2.5 py-1 bg-white hover:bg-zinc-950 hover:text-white text-zinc-700 border border-zinc-200 hover:border-zinc-950 font-mono text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut size={13} strokeWidth={2.2} />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>

        {/* Linha 2: 4 Abas Principais Diretas (Desktop & Tablet) */}
        <div className="hidden md:block border-t border-zinc-200 bg-white">
          <div
            role="tablist"
            aria-label="Módulos principais do LeadCore"
            className="max-w-7xl mx-auto px-6 lg:px-8 flex items-center gap-1"
          >
            {MAIN_TABS.map((tab, idx) => {
              const isActive = activeTab === tab.id;
              const badgeValue =
                tab.id === 'local'
                  ? leads.length
                  : tab.id === 'industries'
                  ? industrialLeads.length
                  : tab.id === 'campaign'
                  ? leadsWithWhatsApp.length
                  : telemetry.qualifiedCount;

              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`relative min-h-[46px] px-4 py-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                    isActive
                      ? 'text-zinc-950 font-bold'
                      : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50'
                  }`}
                >
                  <span className="font-mono text-[10px] text-zinc-400">{tab.index}</span>
                  {renderTabIcon(tab.id, 15)}
                  <span>{tab.label}</span>

                  {tab.id === 'automation' && telemetry.botActive && (
                    <span
                      className="w-1.5 h-1.5 bg-emerald-500 animate-pulse"
                      title="Piloto automático ligado"
                    />
                  )}

                  {badgeValue > 0 && (
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 leading-none tabular-nums ${
                        tab.id === 'campaign'
                          ? 'bg-emerald-600 text-white'
                          : tab.id === 'automation'
                          ? 'bg-amber-500 text-zinc-950'
                          : isActive
                          ? 'bg-zinc-950 text-[#d9f500]'
                          : 'bg-zinc-100 text-zinc-700 border border-zinc-200'
                      }`}
                    >
                      {badgeValue}
                    </span>
                  )}

                  {isActive && (
                    <motion.div
                      layoutId="swiss-main-tab-indicator"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 520, damping: 38 }
                      }
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-zinc-950"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* CONTEÚDO PRINCIPAL */}
      <main
        id="main-content"
        className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 pb-24 md:py-7 flex flex-col gap-6"
      >
        {/* ABA 03: CAMPANHA WHATSAPP */}
        {activeTab === 'campaign' && (
          <div id="panel-campaign" role="tabpanel" aria-labelledby="tab-campaign">
            <WhatsAppCampaignPanel
              initialLeads={leadsWithWhatsApp}
              onBackToSearch={() => handleTabChange('local', true)}
              onOpenAutomation={() => handleTabChange('automation', true)}
            />
          </div>
        )}

        {/* ABA 04: PILOTO AUTOMÁTICO & IA SDR */}
        {activeTab === 'automation' && (
          <div id="panel-automation" role="tabpanel" aria-labelledby="tab-automation">
            <AutomationPanel
              initialLeads={leadsWithWhatsApp}
              focusQualifiedPhone={focusQualifiedPhone}
            />
          </div>
        )}

        {/* ABAS 01 & 02: PROSPECÇÃO LOCAL E INDUSTRIAL */}
        {(activeTab === 'local' || activeTab === 'industries') && (
          <div
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            className="flex flex-col gap-6"
          >
            {/* Cabeçalho Técnico Compacto da Aba */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-zinc-200 pb-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] text-zinc-500">
                  <span className="w-2 h-2 bg-[#d9f500] border border-zinc-900" />
                  <span>
                    {activeTab === 'local'
                      ? '01 // Prospecção Local & Negócios'
                      : '02 // Inteligência Industrial B2B'}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-[-0.025em] text-zinc-950 mt-1">
                  {activeTab === 'local'
                    ? 'Extração de Empresas Locais'
                    : 'Prospecção de Indústrias & Receita Federal'}
                </h1>
              </div>

              {credits !== null && (
                <div className="inline-flex items-center gap-2 self-start sm:self-auto bg-white border border-zinc-200 px-3 py-1.5 font-mono text-xs tabular-nums">
                  <Coins size={14} className="text-amber-600 shrink-0" />
                  <span className="font-bold text-zinc-950">{credits} créditos</span>
                  {renewalDate && (
                    <span className="text-zinc-500 text-[11px]">· renova {renewalDate}</span>
                  )}
                </div>
              )}
            </div>

            {/* Painel de Busca */}
            <section className="w-full">
              {activeTab === 'local' ? (
                <SearchPanel onSearch={handleSearch} isLoading={isLoading} />
              ) : (
                <SearchPanelIndustries onSearch={handleIndustrySearch} isLoading={isLoading} />
              )}
            </section>

            {/* Estado de Erro */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 p-4 bg-red-50 border border-red-300 border-l-4 border-l-red-600"
              >
                <AlertTriangle className="text-red-600 shrink-0 w-5 h-5 mt-0.5" strokeWidth={2.2} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-red-800 font-bold text-xs uppercase tracking-wider">
                    Erro na consulta
                  </h2>
                  <p className="font-mono text-xs text-red-900 mt-1 break-words">{error}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setError('')}
                  aria-label="Fechar erro"
                  className="text-red-500 hover:text-red-800 p-1 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Seção de Resultados */}
            {hasSearchedCurrent && !error && (
              <section className="flex flex-col gap-4 w-full">
                {/* Barra de Resumo, Ações & Filtros Rápidos */}
                <div className="bg-white border border-zinc-200 p-4 flex flex-col gap-3.5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-wrap">
                      <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-zinc-950">
                        Resultados Extraídos
                      </h2>
                      <span className="font-mono text-xs font-bold bg-zinc-950 text-[#d9f500] px-2.5 py-1 tabular-nums">
                        {visibleCurrentResults}
                        {visibleCurrentResults !== totalCurrentResults
                          ? ` / ${totalCurrentResults}`
                          : ''}{' '}
                        {totalCurrentResults === 1 ? 'registro' : 'registros'}
                      </span>
                      {totalCurrentResults > 0 && (
                        <span className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-1 font-mono text-[11px] font-semibold">
                          <CheckCircle2 size={13} className="shrink-0" />
                          100% WhatsApp / Celular
                        </span>
                      )}
                    </div>

                    {totalCurrentResults > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {leadsWithWhatsApp.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleTabChange('campaign', true)}
                              className="btn-swiss flex-1 sm:flex-initial min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Send size={14} strokeWidth={2.4} />
                              <span>Campanha ({leadsWithWhatsApp.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTabChange('automation', true)}
                              className="btn-swiss flex-1 sm:flex-initial min-h-[42px] px-4 py-2 bg-[#d9f500] hover:bg-[#cbe600] text-zinc-950 border border-zinc-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Bot size={14} strokeWidth={2.4} />
                              <span>Robô IA</span>
                            </button>
                          </>
                        )}
                        {activeTab === 'local' ? (
                          <ExportPDF leads={filteredLocalLeads} searchParams={searchParams} />
                        ) : (
                          <ExportIndustrialPDF
                            leads={filteredIndustrialLeads}
                            searchParams={searchParams}
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Busca e Filtros Instantâneos sobre os Resultados */}
                  {totalCurrentResults > 0 && (
                    <div className="pt-3 border-t border-zinc-200 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                      <div className="relative flex-1 max-w-md">
                        <Search
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={resultQuery}
                          onChange={(e) => setResultQuery(e.target.value)}
                          aria-label="Filtrar resultados extraídos"
                          placeholder={
                            activeTab === 'local'
                              ? 'Filtrar por empresa, nicho, cidade ou telefone...'
                              : 'Filtrar por indústria, razão social, CNPJ ou cidade...'
                          }
                          className="w-full min-h-[40px] pl-9 pr-8 py-2 bg-[#f5f5f3] border border-zinc-200 focus:border-zinc-950 focus:bg-white text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none transition-colors"
                        />
                        {resultQuery && (
                          <button
                            type="button"
                            onClick={() => setResultQuery('')}
                            aria-label="Limpar filtro de busca"
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      {activeTab === 'local' ? (
                        <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
                          {(
                            [
                              { id: 'all', label: 'Todos', count: leads.length },
                              { id: 'no_site', label: 'Sem Site', count: localCounts.noSite },
                              { id: 'with_ig', label: 'Com Instagram', count: localCounts.withIg },
                              { id: 'with_wa', label: 'Com WhatsApp', count: localCounts.withWa },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setLocalFilter(f.id)}
                              className={`min-h-[34px] px-2.5 py-1 border font-semibold uppercase tracking-wide flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                                localFilter === f.id
                                  ? 'bg-zinc-950 text-[#d9f500] border-zinc-950'
                                  : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-900 hover:text-zinc-950'
                              }`}
                            >
                              <span>{f.label}</span>
                              <span
                                className={`text-[10px] ${
                                  localFilter === f.id ? 'text-zinc-300' : 'text-zinc-400'
                                }`}
                              >
                                {f.count}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
                          {(
                            [
                              { id: 'all', label: 'Todos', count: industrialLeads.length },
                              { id: 'Alto', label: 'Alto', count: industryCounts.alto },
                              { id: 'Médio', label: 'Médio', count: industryCounts.medio },
                              { id: 'Baixo', label: 'Baixo', count: industryCounts.baixo },
                              { id: 'with_cnpj', label: 'Com CNPJ', count: industryCounts.cnpj },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setIndustryFilter(f.id)}
                              className={`min-h-[34px] px-2.5 py-1 border font-semibold uppercase tracking-wide flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                                industryFilter === f.id
                                  ? 'bg-zinc-950 text-[#d9f500] border-zinc-950'
                                  : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-900 hover:text-zinc-950'
                              }`}
                            >
                              <span>{f.label}</span>
                              <span
                                className={`text-[10px] ${
                                  industryFilter === f.id ? 'text-zinc-300' : 'text-zinc-400'
                                }`}
                              >
                                {f.count}
                              </span>
                            </button>
                          ))}

                          <button
                            type="button"
                            onClick={() =>
                              setIndustrySort((prev) => (prev === 'score' ? 'name' : 'score'))
                            }
                            className="min-h-[34px] px-2.5 py-1 border border-zinc-200 bg-[#f5f5f3] hover:border-zinc-900 text-zinc-700 font-semibold uppercase flex items-center gap-1 cursor-pointer"
                            title="Alternar ordenação"
                          >
                            <ArrowUpDown size={12} />
                            <span>{industrySort === 'score' ? 'Score ↓' : 'Nome A-Z'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Skeletons / Cards / Empty State */}
                {isLoading ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[...Array(6)].map((_, i) => (
                      <div
                        key={i}
                        className="bg-white border border-zinc-200 p-5 flex flex-col gap-4 relative overflow-hidden"
                      >
                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-zinc-100/80 to-transparent animate-swiss-shimmer pointer-events-none" />
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-2 flex-1">
                            <div className="h-5 w-3/4 bg-zinc-200" />
                            <div className="h-4 w-1/3 bg-zinc-100" />
                          </div>
                          <div className="h-7 w-9 bg-zinc-100" />
                        </div>
                        <div className="space-y-2">
                          <div className="h-4 w-1/2 bg-zinc-100" />
                          <div className="h-4 w-2/3 bg-zinc-100" />
                        </div>
                        <div className="pt-3 border-t border-zinc-100 flex gap-2">
                          <div className="h-10 flex-1 bg-zinc-200" />
                          <div className="h-10 w-24 bg-zinc-100" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : visibleCurrentResults > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeTab === 'local'
                      ? filteredLocalLeads.map((lead, idx) => (
                          <LeadCard key={lead.id} index={idx + 1} lead={lead} />
                        ))
                      : filteredIndustrialLeads.map((lead, idx) => (
                          <IndustrialLeadCard key={lead.id} index={idx + 1} lead={lead} />
                        ))}
                  </div>
                ) : (
                  <div className="bg-white border border-dashed border-zinc-300 p-10 sm:p-14 text-center flex flex-col items-center gap-3">
                    <p className="text-base sm:text-lg font-bold text-zinc-950">
                      {totalCurrentResults > 0
                        ? 'Nenhum resultado corresponde ao filtro aplicado'
                        : hasExhaustedResults
                        ? 'Todos os leads desta busca já foram exibidos'
                        : 'Nenhum registro encontrado'}
                    </p>
                    <p className="text-xs font-mono text-zinc-500 max-w-md">
                      {totalCurrentResults > 0
                        ? 'Limpe o campo de pesquisa ou selecione "Todos" para visualizar os registros extraídos.'
                        : hasExhaustedResults
                        ? 'Altere os parâmetros de busca ou cidade para minerar novas empresas.'
                        : '0 correspondências encontradas. Tente ampliar a localização ou ajustar o segmento.'}
                    </p>
                    {totalCurrentResults > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setResultQuery('');
                          setLocalFilter('all');
                          setIndustryFilter('all');
                        }}
                        className="btn-swiss mt-1 min-h-[40px] px-4 py-2 bg-zinc-950 text-[#d9f500] font-mono text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        Limpar Filtros
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* BARRA DE NAVEGAÇÃO INFERIOR FIXA PARA MOBILE (4 ABAS DIRETAS) */}
      <nav
        aria-label="Navegação Mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-zinc-200 pb-safe shadow-[0_-4px_16px_rgba(17,17,19,0.06)]"
      >
        <div className="grid grid-cols-4 h-[62px]">
          {MAIN_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const badgeValue =
              tab.id === 'campaign'
                ? leadsWithWhatsApp.length
                : tab.id === 'automation'
                ? telemetry.qualifiedCount
                : tab.id === 'local'
                ? leads.length
                : industrialLeads.length;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id, true)}
                className={`relative flex flex-col items-center justify-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                  isActive ? 'text-zinc-950 bg-[#f5f5f3]' : 'text-zinc-500 active:bg-zinc-50'
                }`}
              >
                {isActive && <span className="absolute top-0 inset-x-0 h-[2px] bg-zinc-950" />}
                <div className="relative flex items-center justify-center">
                  {renderTabIcon(tab.id, 19)}
                  {badgeValue > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-3.5 px-1 py-0.2 text-[9px] font-mono font-black leading-none tabular-nums ${
                        tab.id === 'campaign'
                          ? 'bg-emerald-600 text-white'
                          : tab.id === 'automation'
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-950 text-[#d9f500]'
                      }`}
                    >
                      {badgeValue}
                    </span>
                  )}
                  {tab.id === 'automation' && telemetry.botActive && badgeValue === 0 && (
                    <span className="absolute -top-0.5 -right-1.5 w-2 h-2 bg-emerald-500 animate-pulse" />
                  )}
                </div>
                <span className="truncate max-w-full px-1">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
