'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { OverviewPanel, PortalTabId } from '@/components/OverviewPanel';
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
import { pluralizar } from '@/lib/formatters';
import {
  ArrowUpDown,
  Bot,
  Coins,
  Factory,
  Globe,
  LayoutDashboard,
  LogOut,
  Search,
  Send,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getOperatorSession, signOutOperator } from '@/lib/auth';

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

const PORTAL_TABS: Array<{
  id: PortalTabId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'overview', label: 'Visão geral', shortLabel: 'Início' },
  { id: 'local', label: 'Locais', shortLabel: 'Locais' },
  { id: 'industries', label: 'Indústrias', shortLabel: 'Indústrias' },
  { id: 'campaign', label: 'Campanha WPP', shortLabel: 'Campanha' },
  { id: 'automation', label: 'Piloto Automático IA', shortLabel: 'Robô IA' },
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
  const [activeTab, setActiveTab] = useState<PortalTabId>('overview');
  const [focusQualifiedPhone, setFocusQualifiedPhone] = useState<string | null>(null);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [industrialLeads, setIndustrialLeads] = useState<IndustrialLead[]>([]);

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

  const leadsWithWhatsApp = useMemo(() => {
    if (activeTab === 'industries' && industrialLeads.length > 0) {
      return industrialLeads.filter((l) => Boolean(l.whatsapp && l.whatsapp.trim().length > 0));
    }
    if (activeTab === 'local' && leads.length > 0) {
      return leads.filter((l) => Boolean(l.whatsapp && l.whatsapp.trim().length > 0));
    }
    return [...industrialLeads, ...leads].filter((l) =>
      Boolean(l.whatsapp && l.whatsapp.trim().length > 0)
    );
  }, [activeTab, industrialLeads, leads]);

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
      // silencioso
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
      setOperatorEmail(session.user.email || 'Operador');
      setIsCheckingAuth(false);
    }

    verifySession();

    const authListener = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (!session) {
        router.replace('/login');
      } else {
        setOperatorEmail(session.user.email || 'Operador');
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
    const onRefreshTelemetry = () => fetchGlobalTelemetry();
    window.addEventListener('leadcore:refresh-telemetry', onRefreshTelemetry);
    return () => {
      clearInterval(interval);
      window.removeEventListener('leadcore:refresh-telemetry', onRefreshTelemetry);
    };
  }, [isCheckingAuth, fetchGlobalTelemetry]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const qPhone = params.get('qualifiedPhone');
    if (tabParam === 'automation' || qPhone) {
      setActiveTab('automation');
      if (qPhone) setFocusQualifiedPhone(qPhone);
    } else if (tabParam === 'campaign' || tabParam === 'whatsapp') {
      setActiveTab('campaign');
    } else if (tabParam === 'industries') {
      setActiveTab('industries');
    } else if (tabParam === 'local') {
      setActiveTab('local');
    }
  }, []);

  const handleOpenQualifiedLead = useCallback((phone: string) => {
    setActiveTab('automation');
    setFocusQualifiedPhone(phone);
  }, []);

  const handleTabChange = (nextTab: PortalTabId, scrollTop = false) => {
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
    const nextIndex = (currentIndex + delta + PORTAL_TABS.length) % PORTAL_TABS.length;
    const nextTab = PORTAL_TABS[nextIndex];
    handleTabChange(nextTab.id);
    document.getElementById(`tab-${nextTab.id}`)?.focus();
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
      if (!res.ok) throw new Error('Não foi possível consultar os contatos agora.');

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
      setRenewalDate(
        data.renewalDate !== undefined && data.renewalDate !== null ? data.renewalDate : null
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ocorreu um erro ao buscar empresas locais.');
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
      category: params.segments.join(', ') || 'Todos os segmentos',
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
      if (!res.ok) throw new Error('Não foi possível consultar as indústrias agora.');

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
      setRenewalDate(
        data.renewalDate !== undefined && data.renewalDate !== null ? data.renewalDate : null
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ocorreu um erro ao buscar indústrias.');
    } finally {
      setIsLoading(false);
    }
  };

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

  const renderTabIcon = (id: PortalTabId, size = 16) => {
    switch (id) {
      case 'overview':
        return <LayoutDashboard size={size} strokeWidth={1.9} className="shrink-0" />;
      case 'local':
        return <Globe size={size} strokeWidth={1.9} className="shrink-0" />;
      case 'industries':
        return <Factory size={size} strokeWidth={1.9} className="shrink-0" />;
      case 'campaign':
        return <Send size={size} strokeWidth={1.9} className="shrink-0" />;
      case 'automation':
        return <Bot size={size} strokeWidth={1.9} className="shrink-0" />;
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#f6f9f7] flex flex-col">
        <div className="bg-[#0a3d2a] text-white h-12 flex items-center px-6 text-xs font-semibold tracking-wider">
          PORTAL LEADCORE
        </div>
        <div
          role="status"
          aria-live="polite"
          className="flex-1 flex items-center justify-center p-6"
        >
          <div className="pt-card p-6 max-w-sm w-full space-y-4">
            <div className="flex items-center gap-3">
              <span className="w-4 h-4 rounded-full border-2 border-[#0f6b43] border-t-transparent animate-spin shrink-0" />
              <span className="text-[13.5px] font-medium text-[#111815]">
                Verificando sua sessão…
              </span>
            </div>
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  style={{ width: `${92 - i * 12}%` }}
                  className="h-3 rounded-full bg-[#eef3f0] relative overflow-hidden"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/80 to-transparent animate-portal-shimmer" />
                </div>
              ))}
            </div>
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
    <div className="min-h-screen bg-[#f6f9f7] text-[#2b3a31] flex flex-col">
      <QualifiedLeadNotifier onOpenLeadInAutomation={handleOpenQualifiedLead} />

      {/* 1. BARRA INSTITUCIONAL ESCURA NO TOPO (#0a3d2a — Brand 900) */}
      <div className="bg-[#0a3d2a] text-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleTabChange('overview', true)}
            className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
          >
            <span className="w-6 h-6 rounded-[7px] bg-[#178a5c] text-white font-heading text-[11px] font-bold flex items-center justify-center shrink-0">
              LC
            </span>
            <span className="text-[12.5px] font-semibold tracking-[0.06em] uppercase text-white shrink-0">
              Portal LeadCore
            </span>
            <span className="hidden md:inline text-[12px] text-[#7fe0b0]/85 truncate">
              · Prospecção B2B &amp; Inteligência SDR
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {operatorEmail && (
              <span
                title={operatorEmail}
                className="hidden sm:inline-block text-[12px] text-white/80 truncate max-w-[200px]"
              >
                {operatorEmail}
              </span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sair do portal"
              className="pt-btn min-h-[32px] px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut size={13} strokeWidth={2} />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. CABEÇALHO CONTEXTUAL + 5 ABAS PRINCIPAIS */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#e1e8e3]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          {/* Faixa Contextual (Status WhatsApp & Robô com codificação tripla) */}
          <div className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[15px] sm:text-[16px] font-semibold text-[#111815] font-heading truncate">
                Central de Prospecção
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleTabChange('campaign')}
                className={`pt-btn min-h-[32px] px-3 py-1 rounded-full border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                  telemetry.waConnected
                    ? 'bg-[#e3f1e8] border-[#b8dec9] text-[#0a3d2a]'
                    : 'bg-[#fdf6e7] border-[#f2d9a2] text-[#7a4b06]'
                }`}
              >
                <span aria-hidden="true" className="font-bold text-[11px]">
                  {telemetry.waConnected ? '✓' : '!'}
                </span>
                <span>{telemetry.waConnected ? 'WhatsApp em dia' : 'WhatsApp offline'}</span>
                {telemetry.loaded && (
                  <span className="opacity-75">
                    · {telemetry.waSentToday}/{telemetry.waDailyLimit}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('automation')}
                className={`pt-btn min-h-[32px] px-3 py-1 rounded-full border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                  telemetry.botActive
                    ? 'bg-[#e3f1e8] border-[#b8dec9] text-[#0a3d2a]'
                    : 'bg-[#eef3f0] border-[#d8e1dc] text-[#4f5d55]'
                }`}
              >
                <span aria-hidden="true" className="font-bold text-[11px]">
                  {telemetry.botActive ? '✓' : '–'}
                </span>
                <span>{telemetry.botActive ? 'Robô IA ativo' : 'Robô pausado'}</span>
                {telemetry.qualifiedCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#0c4f36] text-white text-[10.5px] font-semibold leading-tight">
                    {telemetry.qualifiedCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* 5 Abas Horizontais no Desktop (> 640px) */}
          <div
            role="tablist"
            aria-label="Seções do portal"
            className="hidden sm:flex items-center gap-1 -mb-px overflow-x-auto"
          >
            {PORTAL_TABS.map((tab, idx) => {
              const isActive = activeTab === tab.id;
              const badgeCount =
                tab.id === 'local'
                  ? leads.length
                  : tab.id === 'industries'
                  ? industrialLeads.length
                  : tab.id === 'campaign'
                  ? leadsWithWhatsApp.length
                  : tab.id === 'automation'
                  ? telemetry.qualifiedCount
                  : 0;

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
                  className={`relative min-h-[44px] px-3.5 py-2.5 inline-flex items-center gap-2 text-[13.5px] transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? 'text-[#0c4f36] font-semibold'
                      : 'text-[#5e6e64] font-medium hover:text-[#111815] hover:bg-[#f6f9f7]'
                  }`}
                >
                  {renderTabIcon(tab.id, 15)}
                  <span>{tab.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold leading-none tabular-nums ${
                        isActive
                          ? 'bg-[#0c4f36] text-white'
                          : 'bg-[#eef3f0] text-[#2b3a31]'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}

                  {isActive && (
                    <motion.span
                      layoutId="portal-active-tab-line"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 520, damping: 38 }
                      }
                      className="absolute bottom-0 inset-x-0 h-[2.5px] bg-[#0c4f36] rounded-t-full"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* 3. CONTEÚDO PRINCIPAL (max-width: 1280px, padding 24px desktop / 14px + safe-area mobile) */}
      <main
        id="main-content"
        className="flex-1 max-w-[1280px] w-full mx-auto px-[14px] sm:px-6 pt-5 pb-[92px] sm:pb-12 flex flex-col gap-5"
      >
        {/* ABA 1: VISÃO GERAL */}
        {activeTab === 'overview' && (
          <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
            <OverviewPanel
              extractedLocalCount={leads.length}
              extractedIndustryCount={industrialLeads.length}
              extractedWithWhatsAppCount={leadsWithWhatsApp.length}
              onNavigateTab={(tab) => handleTabChange(tab, true)}
              onOpenQualifiedLead={handleOpenQualifiedLead}
            />
          </div>
        )}

        {/* ABA 4: CAMPANHA WHATSAPP */}
        {activeTab === 'campaign' && (
          <div id="panel-campaign" role="tabpanel" aria-labelledby="tab-campaign">
            <WhatsAppCampaignPanel
              initialLeads={leadsWithWhatsApp}
              onBackToSearch={() => handleTabChange('local', true)}
              onOpenAutomation={() => handleTabChange('automation', true)}
            />
          </div>
        )}

        {/* ABA 5: PILOTO AUTOMÁTICO & IA SDR */}
        {activeTab === 'automation' && (
          <div id="panel-automation" role="tabpanel" aria-labelledby="tab-automation">
            <AutomationPanel
              initialLeads={leadsWithWhatsApp}
              focusQualifiedPhone={focusQualifiedPhone}
            />
          </div>
        )}

        {/* ABAS 2 E 3: LOCAIS E INDÚSTRIAS */}
        {(activeTab === 'local' || activeTab === 'industries') && (
          <div
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            className="flex flex-col gap-5"
          >
            {/* Cabeçalho de Seção */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h1 className="text-[19px] sm:text-[22px] font-semibold text-[#111815] leading-tight">
                  {activeTab === 'local'
                    ? 'Empresas Locais'
                    : 'Indústrias & Inteligência B2B'}
                </h1>
                <p className="text-[13px] text-[#5e6e64] mt-0.5">
                  {activeTab === 'local'
                    ? 'Encontre empresas com WhatsApp validado por segmento e cidade.'
                    : 'Mapeie indústrias com potencial de consumo e dados da Receita Federal.'}
                </p>
              </div>

              {credits !== null && (
                <div className="inline-flex items-center gap-2 self-start sm:self-auto bg-white border border-[#e1e8e3] rounded-full px-3.5 py-1.5 text-[12px] text-[#2b3a31] tabular-nums shadow-xs">
                  <Coins size={14} className="text-[#f0b040] shrink-0" />
                  <span className="font-semibold text-[#111815]">
                    {pluralizar(credits, 'crédito')}
                  </span>
                  {renewalDate && (
                    <span className="text-[#5e6e64]">· renova em {renewalDate}</span>
                  )}
                </div>
              )}
            </div>

            {/* Painel de Busca */}
            <section>
              {activeTab === 'local' ? (
                <SearchPanel onSearch={handleSearch} isLoading={isLoading} />
              ) : (
                <SearchPanelIndustries onSearch={handleIndustrySearch} isLoading={isLoading} />
              )}
            </section>

            {/* ErroBox (padrão seção 5.6: fundo #fdeceb, borda #f3c9c6, role="alert") */}
            {error && (
              <div
                role="alert"
                className="rounded-[12px] bg-[#fdeceb] border border-[#f3c9c6] p-4 flex items-start gap-3 text-[#8a1f1d]"
              >
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-full bg-[#cf4a48] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5"
                >
                  ✕
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold">Não foi possível concluir a busca</p>
                  <p className="text-[12.5px] opacity-90 mt-0.5 break-words">{error}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setError('')}
                  aria-label="Fechar aviso de erro"
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Seção de Resultados */}
            {hasSearchedCurrent && !error && (
              <section className="flex flex-col gap-4">
                <div className="pt-card p-4 sm:p-5 flex flex-col gap-3.5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-[15.5px] font-semibold text-[#111815]">
                        Empresas encontradas
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#e3f1e8] text-[#0a3d2a] text-[12px] font-semibold tabular-nums">
                        {visibleCurrentResults}
                        {visibleCurrentResults !== totalCurrentResults
                          ? ` de ${totalCurrentResults}`
                          : ''}{' '}
                        {totalCurrentResults === 1 ? 'empresa' : 'empresas'}
                      </span>
                      {totalCurrentResults > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#f1f8f3] border border-[#d6eadc] text-[#0f6b43] text-[12px] font-medium">
                          <span aria-hidden="true">✓</span> WhatsApp verificado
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
                              className="pt-btn flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Send size={14} />
                              <span>Campanha ({leadsWithWhatsApp.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTabChange('automation', true)}
                              className="pt-btn flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-[10px] bg-[#f1f8f3] hover:bg-[#e3f1e8] text-[#0a3d2a] border border-[#c9e1d1] text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Bot size={14} />
                              <span>Enviar p/ Robô IA</span>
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

                  {/* Busca + Chips de Filtro em Pílula (pt-chips) */}
                  {totalCurrentResults > 0 && (
                    <div className="pt-3 border-t border-[#e1e8e3] flex flex-col gap-3">
                      <div className="relative max-w-md w-full">
                        <Search
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5e6e64] pointer-events-none"
                        />
                        <input
                          type="text"
                          value={resultQuery}
                          onChange={(e) => setResultQuery(e.target.value)}
                          aria-label="Filtrar resultados extraídos"
                          placeholder={
                            activeTab === 'local'
                              ? 'Buscar por empresa, segmento, cidade ou WhatsApp…'
                              : 'Buscar por indústria, razão social, CNPJ ou cidade…'
                          }
                          className="w-full min-h-[40px] pl-9 pr-8 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[13.5px] text-[#111815] placeholder:text-[#5e6e64] outline-none transition-colors"
                        />
                        {resultQuery && (
                          <button
                            type="button"
                            onClick={() => setResultQuery('')}
                            aria-label="Limpar busca"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5e6e64] hover:text-[#111815] cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      {activeTab === 'local' ? (
                        <div role="group" aria-label="Filtros de empresas locais" className="pt-chips">
                          {(
                            [
                              { id: 'all', label: 'Todos', count: leads.length },
                              { id: 'no_site', label: 'Sem site', count: localCounts.noSite },
                              { id: 'with_ig', label: 'Com Instagram', count: localCounts.withIg },
                              { id: 'with_wa', label: 'Com WhatsApp', count: localCounts.withWa },
                            ] as const
                          ).map((f) => {
                            const pressed = localFilter === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                aria-pressed={pressed}
                                onClick={() => setLocalFilter(f.id)}
                                className={`min-h-[34px] px-3 py-1 rounded-full text-[12.5px] font-medium border transition-colors inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                                  pressed
                                    ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                                    : 'bg-white text-[#2b3a31] border-[#e1e8e3] hover:bg-[#f1f8f3] hover:border-[#b8dec9]'
                                }`}
                              >
                                <span>{f.label}</span>
                                <span className={pressed ? 'text-[#7fe0b0]' : 'text-[#5e6e64]'}>
                                  {f.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div role="group" aria-label="Filtros de indústrias" className="pt-chips">
                          {(
                            [
                              { id: 'all', label: 'Todas', count: industrialLeads.length },
                              { id: 'Alto', label: 'Alto potencial', count: industryCounts.alto },
                              { id: 'Médio', label: 'Médio', count: industryCounts.medio },
                              { id: 'Baixo', label: 'Baixo', count: industryCounts.baixo },
                              { id: 'with_cnpj', label: 'Com CNPJ', count: industryCounts.cnpj },
                            ] as const
                          ).map((f) => {
                            const pressed = industryFilter === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                aria-pressed={pressed}
                                onClick={() => setIndustryFilter(f.id)}
                                className={`min-h-[34px] px-3 py-1 rounded-full text-[12.5px] font-medium border transition-colors inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                                  pressed
                                    ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                                    : 'bg-white text-[#2b3a31] border-[#e1e8e3] hover:bg-[#f1f8f3] hover:border-[#b8dec9]'
                                }`}
                              >
                                <span>{f.label}</span>
                                <span className={pressed ? 'text-[#7fe0b0]' : 'text-[#5e6e64]'}>
                                  {f.count}
                                </span>
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() =>
                              setIndustrySort((prev) => (prev === 'score' ? 'name' : 'score'))
                            }
                            className="min-h-[34px] px-3 py-1 rounded-full bg-[#f6f9f7] border border-[#e1e8e3] hover:border-[#0f6b43] text-[12.5px] font-medium text-[#2b3a31] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowUpDown size={13} />
                            <span>
                              Ordenar: {industrySort === 'score' ? 'Maior score' : 'Nome A–Z'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Skeletons Carregando (largura decrescente 92 - i * 9%) / Cards / Estado vazio */}
                {isLoading ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="grid grid-cols-1 md:grid-cols-2 gap-4"
                  >
                    {[0, 1, 2, 3].map((cardIdx) => (
                      <div key={cardIdx} className="pt-card p-5 space-y-3">
                        <div className="flex items-center gap-2.5 text-[12.5px] text-[#5e6e64]">
                          <span className="w-4 h-4 rounded-full border-2 border-[#0f6b43] border-t-transparent animate-spin shrink-0" />
                          <span>Buscando contatos validados…</span>
                        </div>
                        {[0, 1, 2, 3].map((i) => (
                          <div
                            key={i}
                            style={{ width: `${92 - i * 9}%` }}
                            className="h-3.5 rounded-full bg-[#eef3f0] relative overflow-hidden"
                          >
                            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/80 to-transparent animate-portal-shimmer" />
                          </div>
                        ))}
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
                  <div className="pt-card p-10 text-center flex flex-col items-center gap-2.5">
                    <p className="text-[15.5px] font-semibold text-[#111815]">
                      {totalCurrentResults > 0
                        ? 'Nenhuma empresa encontrada com estes filtros.'
                        : hasExhaustedResults
                        ? 'Todas as empresas desta busca já foram exibidas.'
                        : 'Nenhuma empresa encontrada nesta região.'}
                    </p>
                    <p className="text-[13px] text-[#5e6e64] max-w-md">
                      {totalCurrentResults > 0
                        ? 'Limpe o campo de busca ou selecione "Todos" para ver a lista completa.'
                        : 'Tente ampliar a cidade ou escolher outro segmento para descobrir novos contatos.'}
                    </p>
                    {totalCurrentResults > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setResultQuery('');
                          setLocalFilter('all');
                          setIndustryFilter('all');
                        }}
                        className="pt-btn mt-1 min-h-[40px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-[13px] font-semibold cursor-pointer"
                      >
                        Mostrar todas as empresas
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* 4. BOTTOM NAVIGATION BAR MOBILE (<= 640px, padrão app nativo da pág. 6 & 7) */}
      <nav
        aria-label="Navegação principal mobile"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#e1e8e3] pb-safe"
        style={{ boxShadow: 'var(--shadow-bottom-bar)' }}
      >
        <div role="tablist" className="grid grid-cols-5">
          {PORTAL_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const badgeCount =
              tab.id === 'campaign'
                ? leadsWithWhatsApp.length
                : tab.id === 'automation'
                ? telemetry.qualifiedCount
                : 0;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleTabChange(tab.id, true)}
                className={`relative min-h-[58px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 text-[11px] font-medium border-t-[3px] transition-colors cursor-pointer ${
                  isActive
                    ? 'border-t-[#0f6b43] text-[#0c4f36] font-semibold bg-[#f1f8f3]/60'
                    : 'border-t-transparent text-[#5e6e64]'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  {renderTabIcon(tab.id, 18)}
                  {badgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-3 px-1.5 py-0.2 rounded-full bg-[#0f6b43] text-white text-[9.5px] font-semibold leading-tight tabular-nums">
                      {badgeCount}
                    </span>
                  )}
                </span>
                <span className="truncate max-w-full">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
