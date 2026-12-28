import { randomUUID } from 'crypto';
import { supabase } from './supabase';
import { 
  AutomationSettings, 
  AutomationLead, 
  AutomationMessage, 
  AutomationLog, 
  AutomationMetrics,
  AutomationProfileId,
  AutomationLeadStatus,
  InterestLevel
} from '@/types';
import { scrapeSerpAPI } from './outscraper';
import { filterLeadsWithWhatsApp, isLikelyMobilePhone, toDialablePhone, isSamePhone, cleanPhoneDigits, formatPhoneDisplay, isWhatsAppGroup } from './phone';
import { 
  isBlacklistedPhone, 
  addPhoneToBlacklist, 
  loadBlacklistedPhones, 
  removePhoneFromBlacklist, 
  getBlacklistedPhones 
} from './phoneBlacklist';
import { sendWhatsAppMessage, sendWhatsAppHumanBubbles, getWhatsAppQueue, clearWhatsAppQueue, updateWhatsAppConfig } from './whatsapp';
import { interpolateVariables } from './templateInterpolation';
import {
  computeAdaptiveEcoPrevScore,
  computeAdaptiveGustavoScore,
  getAILearningState,
  recordMiningOutcome,
  selectNextSmartMiningTarget
} from './aiLearning';
import { calculateIndustryScore } from './industryScoring';

export { 
  isBlacklistedPhone, 
  addPhoneToBlacklist, 
  removePhoneFromBlacklist, 
  getBlacklistedPhones 
};

import {
  AUTOMATION_PROFILES,
  AUTOMATION_PROFILE_IDS,
  ECOPREV_URL,
  isAutomationProfileId,
  resolveAutomationProfileId,
  upgradeLegacyProfileCopy,
  upgradeLegacySergioTargets,
  type AutomationProfilePreset
} from './automationProfiles';
export {
  AUTOMATION_PROFILES,
  AUTOMATION_PROFILE_IDS,
  ECOPREV_URL,
  isAutomationProfileId,
  resolveAutomationProfileId,
  type AutomationProfilePreset
};

export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettings = {
  is_active: false,
  daily_limit: 10,
  start_hour: '09:00',
  end_hour: '17:30',
  work_days_only: false,
  min_interval_mins: 15,
  max_interval_mins: 35,
  profile: 'gustavo',
  target_segments: AUTOMATION_PROFILES.gustavo.target_segments,
  target_cities: AUTOMATION_PROFILES.gustavo.target_cities,
  initial_message_template: AUTOMATION_PROFILES.gustavo.initial_message_template,
  ai_provider: 'gemini',
  ai_api_key: '',
  ai_model: 'gemini-3.5-flash-lite',
  ai_prompt: AUTOMATION_PROFILES.gustavo.ai_prompt,
  excluded_phones: [],
  targets_by_profile: {}
};

const gState = globalThis as any;

// Fallback em memória global (compartilhado entre todas as rotas do servidor Next.js)
let inMemorySettings: AutomationSettings = gState.__inMemorySettings || { ...DEFAULT_AUTOMATION_SETTINGS };
gState.__inMemorySettings = inMemorySettings;
let inMemoryLeads: AutomationLead[] = gState.__inMemoryLeads || [];
gState.__inMemoryLeads = inMemoryLeads;
let inMemoryLogs: AutomationLog[] = gState.__inMemoryLogs || [
  {
    id: 'log-init',
    event_type: 'system',
    details: '🤖 Sistema de Automação & IA SDR inicializado com sucesso.',
    created_at: new Date().toISOString()
  }
];
gState.__inMemoryLogs = inMemoryLogs;
let inMemoryMessages: AutomationMessage[] = gState.__inMemoryMessages || [];
gState.__inMemoryMessages = inMemoryMessages;

function cleanTargetList(rawList: unknown): string[] | undefined {
  if (!Array.isArray(rawList)) return undefined;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned;
}

function sanitizeSettingsObject(
  raw: Partial<AutomationSettings>,
  options?: { baseOverride?: AutomationSettings; isExplicitUserSave?: boolean }
): AutomationSettings {
  const base = options?.baseOverride || gState.__inMemorySettings || DEFAULT_AUTOMATION_SETTINGS;
  const resolvedProfile = resolveAutomationProfileId(raw.profile || base.profile || 'gustavo');
  const profilePreset = AUTOMATION_PROFILES[resolvedProfile] || AUTOMATION_PROFILES.gustavo;
  const rawTemplate = raw.initial_message_template ?? base.initial_message_template ?? profilePreset.initial_message_template;
  const rawPrompt = raw.ai_prompt ?? base.ai_prompt ?? profilePreset.ai_prompt;
  const upgraded = upgradeLegacyProfileCopy(resolvedProfile, rawTemplate, rawPrompt);

  const cleanedRawSegments = cleanTargetList(raw.target_segments);
  const cleanedRawCities = cleanTargetList(raw.target_cities);
  const baseSegments = cleanTargetList(base.target_segments) ?? [...profilePreset.target_segments];
  const baseCities = cleanTargetList(base.target_cities) ?? [...profilePreset.target_cities];

  let nextSegments = cleanedRawSegments !== undefined ? cleanedRawSegments : baseSegments;
  let nextCities = cleanedRawCities !== undefined ? cleanedRawCities : baseCities;

  // Ao ler do banco (não em edição manual explícita), migra automaticamente os alvos padrão antigos do Sérgio (SP industrial) para Pecuária MG/GO/MA
  if (!options?.isExplicitUserSave) {
    const upgradedTargets = upgradeLegacySergioTargets(resolvedProfile, nextSegments, nextCities);
    nextSegments = upgradedTargets.target_segments;
    nextCities = upgradedTargets.target_cities;
  }

  const mergedTargetsByProfile: NonNullable<AutomationSettings['targets_by_profile']> = {
    ...(base.targets_by_profile || {}),
    ...(raw.targets_by_profile || {})
  };
  mergedTargetsByProfile[resolvedProfile] = {
    target_segments: [...nextSegments],
    target_cities: [...nextCities]
  };

  const merged: AutomationSettings = {
    ...DEFAULT_AUTOMATION_SETTINGS,
    ...base,
    ...raw,
    daily_limit: Number(raw.daily_limit ?? base.daily_limit ?? DEFAULT_AUTOMATION_SETTINGS.daily_limit) || 10,
    min_interval_mins: Number(raw.min_interval_mins ?? base.min_interval_mins ?? DEFAULT_AUTOMATION_SETTINGS.min_interval_mins) || 15,
    max_interval_mins: Number(raw.max_interval_mins ?? base.max_interval_mins ?? DEFAULT_AUTOMATION_SETTINGS.max_interval_mins) || 35,
    start_hour: (raw.start_hour ?? base.start_hour ?? DEFAULT_AUTOMATION_SETTINGS.start_hour).trim() || '09:00',
    end_hour: (raw.end_hour ?? base.end_hour ?? DEFAULT_AUTOMATION_SETTINGS.end_hour).trim() || '17:30',
    work_days_only: Boolean(raw.work_days_only ?? base.work_days_only ?? false),
    is_active: Boolean(raw.is_active ?? base.is_active ?? false),
    profile: resolvedProfile,
    target_segments: nextSegments,
    target_cities: nextCities,
    initial_message_template: upgraded.template ?? rawTemplate,
    ai_provider: raw.ai_provider || base.ai_provider || 'gemini',
    ai_api_key: raw.ai_api_key ?? base.ai_api_key ?? process.env.GEMINI_API_KEY ?? '',
    ai_model: raw.ai_model || base.ai_model || 'gemini-3.5-flash-lite',
    ai_prompt: upgraded.prompt ?? rawPrompt,
    excluded_phones: Array.isArray(raw.excluded_phones)
      ? raw.excluded_phones
      : (Array.isArray(base.excluded_phones) ? base.excluded_phones : []),
    targets_by_profile: mergedTargetsByProfile
  };
  return merged;
}

/**
 * Obtém as configurações da automação (com proteção contra sobrescrita e fallback JSON no Supabase)
 */
export async function getAutomationSettings(options?: { bypassMemoryCache?: boolean }): Promise<AutomationSettings> {
  // Se acabou de ser salvo há menos de 4 segundos nesta instância, retorna imediatamente a versão recém-salva
  if (!options?.bypassMemoryCache && gState.__settingsLastSavedAt && Date.now() - gState.__settingsLastSavedAt < 4000 && gState.__inMemorySettings) {
    return gState.__inMemorySettings;
  }

  if (supabase) {
    try {
      const [tableRes, backupRes] = await Promise.all([
        supabase
          .from('automation_settings')
          .select('*')
          .order('id', { ascending: true })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('automation_logs')
          .select('details, created_at')
          .eq('lead_phone', '__settings_json__')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      ]);

      let backupParsed: Partial<AutomationSettings> | null = null;
      if (!backupRes.error && backupRes.data?.details) {
        try {
          backupParsed = JSON.parse(backupRes.data.details);
        } catch {
          backupParsed = null;
        }
      }

      const tableData = (!tableRes.error && tableRes.data) ? tableRes.data : null;

      if (tableData || backupParsed) {
        // O snapshot JSON (__settings_json__) garante todos os campos mesmo que faltem colunas na tabela automation_settings
        const combined: Partial<AutomationSettings> = {
          ...(tableData || {}),
          ...(backupParsed || {}),
          id: tableData?.id || backupParsed?.id
        };

        if (Array.isArray(combined.excluded_phones)) {
          loadBlacklistedPhones(combined.excluded_phones);
        }

        inMemorySettings = sanitizeSettingsObject(combined);
        gState.__inMemorySettings = inMemorySettings;
        return inMemorySettings;
      }
    } catch (e) {
      console.warn('[Automation] Fallback para configurações em memória:', e);
    }
  }

  if (!inMemorySettings.ai_api_key && process.env.GEMINI_API_KEY) {
    inMemorySettings.ai_api_key = process.env.GEMINI_API_KEY;
  }
  gState.__inMemorySettings = inMemorySettings;
  return inMemorySettings;
}

/**
 * Salva as configurações da automação de forma 100% resiliente (carrega estado persistido antes de mesclar + INSERT antes de DELETE no snapshot JSON + tabela + sincronia com Go)
 */
export async function saveAutomationSettings(updates: Partial<AutomationSettings>): Promise<AutomationSettings> {
  // SEMPRE carrega o estado persistido mais recente do Supabase antes de mesclar atualizações parciais
  // (corrige bug em lambdas frias da Vercel onde um toggle de is_active sobrescrevia target_segments e target_cities com os padrões!)
  const currentPersisted = await getAutomationSettings();

  inMemorySettings = sanitizeSettingsObject(
    {
      ...currentPersisted,
      ...updates
    },
    {
      baseOverride: currentPersisted,
      isExplicitUserSave:
        updates.target_segments !== undefined || updates.target_cities !== undefined
    }
  );
  gState.__inMemorySettings = inMemorySettings;
  gState.__settingsLastSavedAt = Date.now();

  if (supabase) {
    try {
      // 1. Insere o novo snapshot JSON completo PRIMEIRO e só remove os antigos depois
      // (elimina janela onde polling paralelo lia __settings_json__ vazio e voltava aos alvos antigos!)
      const { data: insertedSnapshot, error: snapshotErr } = await supabase
        .from('automation_logs')
        .insert([{
          event_type: 'system',
          details: JSON.stringify(inMemorySettings),
          lead_phone: '__settings_json__'
        }])
        .select('id')
        .maybeSingle();

      if (snapshotErr) {
        console.warn('[Automation] Erro ao gravar snapshot __settings_json__:', snapshotErr.message);
      } else if (insertedSnapshot?.id) {
        await supabase
          .from('automation_logs')
          .delete()
          .eq('lead_phone', '__settings_json__')
          .neq('id', insertedSnapshot.id);
      }

      // 2. Atualiza ou insere na tabela automation_settings (com fallback automático se faltar alguma coluna)
      const { data: rows } = await supabase
        .from('automation_settings')
        .select('id')
        .order('id', { ascending: true });

      const existingId = rows && rows.length > 0 ? rows[0].id : null;

      // Remove linhas duplicadas antigas se existirem
      if (rows && rows.length > 1) {
        const extraIds = rows.slice(1).map(r => r.id);
        await supabase.from('automation_settings').delete().in('id', extraIds);
      }

      const fullPayload: Record<string, unknown> = {
        is_active: inMemorySettings.is_active,
        daily_limit: inMemorySettings.daily_limit,
        start_hour: inMemorySettings.start_hour,
        end_hour: inMemorySettings.end_hour,
        work_days_only: inMemorySettings.work_days_only,
        min_interval_mins: inMemorySettings.min_interval_mins,
        max_interval_mins: inMemorySettings.max_interval_mins,
        profile: inMemorySettings.profile,
        target_segments: inMemorySettings.target_segments,
        target_cities: inMemorySettings.target_cities,
        initial_message_template: inMemorySettings.initial_message_template,
        ai_provider: inMemorySettings.ai_provider,
        ai_api_key: inMemorySettings.ai_api_key,
        ai_model: inMemorySettings.ai_model,
        ai_prompt: inMemorySettings.ai_prompt,
        excluded_phones: inMemorySettings.excluded_phones,
        updated_at: new Date().toISOString()
      };

      const basePayload: Record<string, unknown> = {
        is_active: inMemorySettings.is_active,
        daily_limit: inMemorySettings.daily_limit,
        start_hour: inMemorySettings.start_hour,
        end_hour: inMemorySettings.end_hour,
        work_days_only: inMemorySettings.work_days_only,
        min_interval_mins: inMemorySettings.min_interval_mins,
        max_interval_mins: inMemorySettings.max_interval_mins,
        target_segments: inMemorySettings.target_segments,
        target_cities: inMemorySettings.target_cities,
        initial_message_template: inMemorySettings.initial_message_template,
        ai_provider: inMemorySettings.ai_provider,
        ai_api_key: inMemorySettings.ai_api_key,
        ai_model: inMemorySettings.ai_model,
        ai_prompt: inMemorySettings.ai_prompt
      };

      if (existingId) {
        inMemorySettings.id = existingId;
        const { error: updateErr } = await supabase
          .from('automation_settings')
          .update(fullPayload)
          .eq('id', existingId);

        if (updateErr) {
          console.warn('[Automation] Retentando update com colunas base:', updateErr.message);
          const { error: baseErr } = await supabase
            .from('automation_settings')
            .update(basePayload)
            .eq('id', existingId);
          if (baseErr) {
            console.warn('[Automation] Falha no update base de automation_settings:', baseErr.message);
          }
        }
      } else {
        const { data: inserted, error: insertErr } = await supabase
          .from('automation_settings')
          .insert([fullPayload])
          .select('id')
          .maybeSingle();

        if (insertErr) {
          console.warn('[Automation] Retentando insert com colunas base:', insertErr.message);
          const { data: insertedBase } = await supabase
            .from('automation_settings')
            .insert([basePayload])
            .select('id')
            .maybeSingle();
          if (insertedBase?.id) inMemorySettings.id = insertedBase.id;
        } else if (inserted?.id) {
          inMemorySettings.id = inserted.id;
        }
      }
    } catch (e) {
      console.warn('[Automation] Não foi possível salvar configurações no Supabase:', e);
    }
  }

  // 3. Sincroniza daily_limit imediatamente com o microserviço Go WhatsApp
  await updateWhatsAppConfig({ daily_limit: inMemorySettings.daily_limit }).catch(() => false);

  await addAutomationLog(
    'system',
    `⚙️ Configurações salvas! Robô ${inMemorySettings.is_active ? 'ATIVO' : 'PAUSADO'} • Meta: ${inMemorySettings.daily_limit}/dia • Alvos: ${inMemorySettings.target_segments.length} seg / ${inMemorySettings.target_cities.length} cidades • Horário: ${inMemorySettings.start_hour}-${inMemorySettings.end_hour}.`
  );

  ensureAutomationWorkerRunning();
  if (inMemorySettings.is_active) {
    setTimeout(() => {
      runAutomationCycle(false).catch(() => {});
    }, 500);
  }

  return inMemorySettings;
}

/**
 * Alterna entre os perfis pré-definidos (Gustavo, Gustavo EcoPrev ou Sérgio),
 * preservando automaticamente os alvos customizados que o usuário salvou para cada perfil!
 */
export async function switchAutomationProfile(
  profileId: AutomationProfileId,
  options?: { resetTargets?: boolean }
): Promise<AutomationSettings> {
  const preset = AUTOMATION_PROFILES[profileId];
  if (!preset) throw new Error('Perfil inválido: ' + profileId);

  const current = await getAutomationSettings();
  const savedForProfile = !options?.resetTargets ? current.targets_by_profile?.[profileId] : undefined;

  let nextSegments =
    savedForProfile && savedForProfile.target_segments.length > 0
      ? [...savedForProfile.target_segments]
      : [...preset.target_segments];
  let nextCities =
    savedForProfile && savedForProfile.target_cities.length > 0
      ? [...savedForProfile.target_cities]
      : [...preset.target_cities];

  const upgradedTargets = upgradeLegacySergioTargets(profileId, nextSegments, nextCities);
  nextSegments = upgradedTargets.target_segments;
  nextCities = upgradedTargets.target_cities;

  const updates: Partial<AutomationSettings> = {
    profile: profileId,
    initial_message_template: preset.initial_message_template,
    ai_prompt: preset.ai_prompt,
    target_segments: nextSegments,
    target_cities: nextCities
  };

  await addAutomationLog('system', `🔄 Perfil de atendimento alterado para [${preset.name}]. Template, alvos (${nextSegments.length} seg / ${nextCities.length} cidades) e IA SDR atualizados.`);
  return saveAutomationSettings(updates);
}

/**
 * Registra um log de automação
 */
export async function addAutomationLog(
  eventType: AutomationLog['event_type'], 
  details: string, 
  leadPhone?: string
): Promise<AutomationLog> {
  const log: AutomationLog = {
    id: randomUUID(),
    event_type: eventType,
    details,
    lead_phone: leadPhone,
    created_at: new Date().toISOString()
  };

  inMemoryLogs.unshift(log);
  if (inMemoryLogs.length > 200) {
    inMemoryLogs = inMemoryLogs.slice(0, 200);
  }

  if (supabase) {
    try {
      await supabase.from('automation_logs').insert([{
        event_type: eventType,
        details,
        lead_phone: leadPhone || null
      }]);
    } catch (e) {
      // Ignora erro se a tabela ainda não foi criada
    }
  }

  return log;
}

/**
 * Obtém os logs recentes da automação
 */
export async function getAutomationLogs(limit = 40): Promise<AutomationLog[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('automation_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit + 10);

      if (!error && data && data.length > 0) {
        return (data as AutomationLog[])
          .filter(l => !l.lead_phone?.startsWith('__'))
          .slice(0, limit);
      }
    } catch (e) {
      // Fallback
    }
  }
  return inMemoryLogs
    .filter(l => !l.lead_phone?.startsWith('__'))
    .slice(0, limit);
}

/**
 * Gera variações seguras de formato de telefone para consultas `.in()` no Supabase
 * (evita erros de sintaxe do PostgREST `.or()` com parênteses, espaços ou sinais de +).
 */
export function buildPhoneQueryVariants(phone: string): string[] {
  const variants = new Set<string>();
  const raw = (phone || '').trim();
  if (raw) variants.add(raw);

  const normalized = toDialablePhone(raw);
  if (normalized) variants.add(normalized);

  const digits = cleanPhoneDigits(raw);
  if (digits) {
    variants.add(digits);
    variants.add(`+${digits}`);

    const without55 = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
    if (without55.length === 10 || without55.length === 11) {
      const ddd = without55.slice(0, 2);
      const rest = without55.slice(2);
      variants.add(without55);
      variants.add(`55${without55}`);
      variants.add(`+55${without55}`);

      if (rest.length === 9 && rest.startsWith('9')) {
        const no9 = `${ddd}${rest.slice(1)}`;
        variants.add(no9);
        variants.add(`55${no9}`);
        variants.add(`+55${no9}`);
      } else if (rest.length === 8) {
        const with9 = `${ddd}9${rest}`;
        variants.add(with9);
        variants.add(`55${with9}`);
        variants.add(`+55${with9}`);
      }
    }
  }

  return Array.from(variants).filter(Boolean);
}

/**
 * Reconcilia leads marcados como 'pending' que já possuem disparo ou histórico de mensagens
 * (impede que um lead já disparado permaneça preso em "Na fila").
 */
async function reconcilePendingLeads(
  leadsList: AutomationLead[],
  forceReconcile = false
): Promise<AutomationLead[]> {
  const pendingLeads = leadsList.filter(l => l.status === 'pending');
  if (pendingLeads.length === 0) return leadsList;

  const updatesToPersist: Array<{ lead: AutomationLead; patch: Partial<AutomationLead> }> = [];

  // 1. Reconciliação imediata por campos já presentes no lead (last_reply_at / dispatched_at)
  const stillPending: AutomationLead[] = [];
  for (const lead of pendingLeads) {
    if (lead.last_reply_at) {
      const patch: Partial<AutomationLead> = {
        status: 'chatting',
        dispatched_at: lead.dispatched_at || lead.created_at
      };
      lead.status = 'chatting';
      lead.dispatched_at = patch.dispatched_at;
      updatesToPersist.push({ lead, patch });
    } else if (lead.dispatched_at) {
      const patch: Partial<AutomationLead> = {
        status: 'sent',
        dispatched_at: lead.dispatched_at
      };
      lead.status = 'sent';
      updatesToPersist.push({ lead, patch });
    } else {
      stillPending.push(lead);
    }
  }

  // 2. Reconciliação com histórico de mensagens (memória + consulta em lote no Supabase com throttle de 6s)
  if (stillPending.length > 0) {
    const recentMsgs: Array<{ lead_phone: string; direction: string; created_at: string }> =
      inMemoryMessages.map(m => ({
        lead_phone: m.lead_phone,
        direction: m.direction,
        created_at: m.created_at
      }));

    const lastCheckAt = Number(gState.__lastPendingMsgReconcileAt || 0);
    if (supabase && (forceReconcile || Date.now() - lastCheckAt >= 6000)) {
      gState.__lastPendingMsgReconcileAt = Date.now();
      try {
        const phoneVariants = Array.from(
          new Set(stillPending.slice(0, 80).flatMap(l => buildPhoneQueryVariants(l.phone)))
        );
        if (phoneVariants.length > 0) {
          const { data: dbMsgs } = await supabase
            .from('automation_messages')
            .select('lead_phone, direction, created_at')
            .in('lead_phone', phoneVariants)
            .order('created_at', { ascending: true })
            .limit(400);

          if (Array.isArray(dbMsgs)) {
            for (const m of dbMsgs) {
              if (m?.lead_phone) {
                recentMsgs.push({
                  lead_phone: String(m.lead_phone),
                  direction: String(m.direction || ''),
                  created_at: String(m.created_at || new Date().toISOString())
                });
              }
            }
          }
        }
      } catch {
        // Fallback silencioso para memória
      }
    }

    if (recentMsgs.length > 0) {
      for (const lead of stillPending) {
        const leadMsgs = recentMsgs.filter(m => isSamePhone(m.lead_phone, lead.phone));
        if (leadMsgs.length === 0) continue;

        const inboundMsgs = leadMsgs.filter(m => m.direction === 'inbound');
        const outboundMsgs = leadMsgs.filter(m => m.direction === 'outbound');

        if (inboundMsgs.length > 0) {
          const lastIn = inboundMsgs[inboundMsgs.length - 1];
          const firstOut = outboundMsgs[0];
          const patch: Partial<AutomationLead> = {
            status: 'chatting',
            last_reply_at: lastIn.created_at,
            dispatched_at: firstOut?.created_at || lead.created_at
          };
          lead.status = 'chatting';
          lead.last_reply_at = patch.last_reply_at;
          lead.dispatched_at = patch.dispatched_at;
          updatesToPersist.push({ lead, patch });
        } else if (outboundMsgs.length > 0) {
          const firstOut = outboundMsgs[0];
          const patch: Partial<AutomationLead> = {
            status: 'sent',
            dispatched_at: firstOut.created_at
          };
          lead.status = 'sent';
          lead.dispatched_at = patch.dispatched_at;
          updatesToPersist.push({ lead, patch });
        }
      }
    }
  }

  // Persiste correções no banco em paralelo (sem bloquear caso alguma falhe)
  if (updatesToPersist.length > 0) {
    await Promise.allSettled(
      updatesToPersist.map(({ lead, patch }) => updateAutomationLead(lead.phone, patch, lead.id))
    );
  }

  return leadsList;
}

/**
 * Obtém os leads do pipeline da automação
 */
export async function getAutomationLeads(options?: { forceReconcile?: boolean }): Promise<AutomationLead[]> {
  if (supabase) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const { data, error } = await supabase
          .from('automation_leads')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && data) {
          const existingMap = new Map(inMemoryLeads.map(l => [cleanPhoneDigits(l.phone), l]));
          inMemoryLeads = (data as AutomationLead[])
            .filter(l => !isBlacklistedPhone(l.phone) && !isWhatsAppGroup(l.phone))
            .map(l => {
              const digits = cleanPhoneDigits(l.phone);
              const prev = existingMap.get(digits);
              // Só preserva prev.dispatched_at quando o lead JÁ saiu de 'pending' (evita vazar timestamp antigo em lead pendente)
              const effectiveDispatchedAt =
                l.dispatched_at ||
                (l.status !== 'pending'
                  ? (prev?.dispatched_at || (l as any).updated_at || l.created_at)
                  : undefined);
              return {
                ...l,
                dispatched_at: effectiveDispatchedAt
              };
            });
          await reconcilePendingLeads(inMemoryLeads, Boolean(options?.forceReconcile));
          return inMemoryLeads;
        }
      } catch {
        // Retenta em caso de instabilidade momentânea
      }
    }
  }
  const filtered = inMemoryLeads.filter(l => !isBlacklistedPhone(l.phone) && !isWhatsAppGroup(l.phone));
  await reconcilePendingLeads(filtered, Boolean(options?.forceReconcile));
  return filtered;
}

/**
 * Salva ou atualiza leads no Supabase com resiliência a instabilidades de rede, cold start e duplicidades
 */
async function saveLeadsToSupabaseWithRetry(leadsToSave: AutomationLead[]): Promise<boolean> {
  const sanitizedLeads = leadsToSave.filter(l => !isBlacklistedPhone(l.phone) && !isWhatsAppGroup(l.phone));
  if (!supabase || sanitizedLeads.length === 0) return false;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { error } = await supabase
        .from('automation_leads')
        .upsert(sanitizedLeads, { onConflict: 'phone', ignoreDuplicates: true });

      if (!error) {
        return true;
      }

      console.warn(`[Automation] Tentativa ${attempt}/3 de salvar leads no Supabase falhou: ${error.message}`);
      if (attempt === 3) {
        await addAutomationLog('error', `Falha ao salvar no banco: ${error.message}`);
      }
    } catch (err: any) {
      console.warn(`[Automation] Tentativa ${attempt}/3 gerou falha de conexão:`, err?.message || err);
      if (attempt === 3) {
        await addAutomationLog('error', `Instabilidade de rede ao salvar no banco: ${err?.message || 'fetch failed'}`);
      }
    }
    // Aguarda com backoff exponencial antes de retentar
    await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
  }
  return false;
}

/**
 * Adiciona leads na esteira da automação (importados de buscas ou inseridos manualmente)
 */
export async function addLeadsToAutomation(
  leadsToImport: Array<{
    company_name: string;
    phone: string;
    city?: string;
    state?: string;
    segment?: string;
    source?: string;
  }>
): Promise<{
  added: number;
  duplicates: number;
  total: number;
  leads: AutomationLead[];
}> {
  if (!leadsToImport || leadsToImport.length === 0) {
    const current = await getAutomationLeads();
    return { added: 0, duplicates: 0, total: current.length, leads: [] };
  }

  // Obter leads existentes para evitar duplicidade de telefone
  const existing = await getAutomationLeads();
  const existingPhones = new Set(existing.map(l => toDialablePhone(l.phone)));

  const newLeads: AutomationLead[] = [];
  let duplicates = 0;

  for (const item of leadsToImport) {
    if (!item.phone || !item.company_name) continue;
    const normPhone = toDialablePhone(item.phone);
    if (!normPhone || existingPhones.has(normPhone)) {
      duplicates++;
      continue;
    }

    const lead: AutomationLead = {
      id: randomUUID(),
      company_name: item.company_name.trim(),
      phone: normPhone,
      city: item.city?.trim() || 'São Paulo',
      state: item.state?.trim() || 'SP',
      segment: item.segment?.trim() || 'Indústria',
      source: item.source?.trim() || 'import_leadcore',
      status: 'pending',
      interest_level: 'unknown',
      human_takeover: false,
      created_at: new Date().toISOString()
    };

    existingPhones.add(normPhone);
    removePhoneFromBlacklist(normPhone);
    newLeads.push(lead);
  }

  if (newLeads.length > 0) {
    inMemoryLeads = [...newLeads, ...inMemoryLeads];
    await saveLeadsToSupabaseWithRetry(newLeads);
    await addAutomationLog('system', `📥 ${newLeads.length} novos leads importados para a fila da automação (${duplicates} duplicados ignorados).`);
  }

  const updatedTotal = await getAutomationLeads();
  return {
    added: newLeads.length,
    duplicates,
    total: updatedTotal.length,
    leads: newLeads
  };
}

export interface CurrentlyTypingInfo {
  phone: string;
  company_name: string;
  started_at: string;
  estimated_duration_sec: number;
  message_preview?: string;
}

const TYPING_STATE_LOG_KEY = '__currently_typing__';

function isTypingStateActive(info: CurrentlyTypingInfo | null | undefined): info is CurrentlyTypingInfo {
  if (!info || !info.phone || !info.started_at) return false;
  const startedMs = new Date(info.started_at).getTime();
  if (Number.isNaN(startedMs)) return false;
  const elapsedSec = (Date.now() - startedMs) / 1000;
  const maxAllowedSec = Math.max(20, (info.estimated_duration_sec || 25) + 15);
  return elapsedSec >= -5 && elapsedSec <= maxAllowedSec;
}

let activeTypingState: CurrentlyTypingInfo | null = gState.__activeTypingState || null;

export function getCurrentlyTyping(): CurrentlyTypingInfo | null {
  const current = (gState.__activeTypingState as CurrentlyTypingInfo | null | undefined) ?? activeTypingState;
  if (!isTypingStateActive(current)) {
    activeTypingState = null;
    gState.__activeTypingState = null;
    return null;
  }
  return current;
}

export function setCurrentlyTyping(info: CurrentlyTypingInfo | null) {
  activeTypingState = info;
  gState.__activeTypingState = info;
  gState.__typingUpdatedAt = Date.now();
}

/**
 * Persiste (ou limpa) o estado de digitação ativa no Supabase para sobreviver entre múltiplas instâncias serverless na Vercel.
 */
export async function persistCurrentlyTyping(info: CurrentlyTypingInfo | null): Promise<void> {
  setCurrentlyTyping(info);
  if (!supabase) return;
  try {
    await supabase.from('automation_logs').delete().eq('lead_phone', TYPING_STATE_LOG_KEY);
    if (info) {
      await supabase.from('automation_logs').insert([
        {
          event_type: 'system',
          details: JSON.stringify(info),
          lead_phone: TYPING_STATE_LOG_KEY
        }
      ]);
    }
  } catch {
    // Fallback silencioso para memória local
  }
}

/**
 * Carrega o estado de digitação ativa compartilhado no Supabase (cross-lambda).
 */
export async function loadPersistedCurrentlyTyping(): Promise<CurrentlyTypingInfo | null> {
  const local = getCurrentlyTyping();
  if (local && gState.__typingUpdatedAt && Date.now() - Number(gState.__typingUpdatedAt) < 1500) {
    return local;
  }

  if (supabase) {
    try {
      const { data } = await supabase
        .from('automation_logs')
        .select('details')
        .eq('lead_phone', TYPING_STATE_LOG_KEY)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data?.details) {
        const parsed = JSON.parse(data.details) as CurrentlyTypingInfo;
        if (isTypingStateActive(parsed)) {
          setCurrentlyTyping(parsed);
          return parsed;
        }
        // Expirado no banco: limpa silenciosamente
        await supabase.from('automation_logs').delete().eq('lead_phone', TYPING_STATE_LOG_KEY);
      } else {
        setCurrentlyTyping(null);
        return null;
      }
    } catch {
      // Fallback silencioso
    }
  }

  return getCurrentlyTyping();
}

export interface DispatchScheduleRecord {
  last_dispatched_at: string;
  next_scheduled_at: string;
  interval_mins: number;
  phone?: string;
  company_name?: string;
}

/**
 * Carrega o último agendamento persistido (da memória ou do Supabase via snapshot resiliente)
 */
export async function loadPersistedDispatchSchedule(): Promise<DispatchScheduleRecord | null> {
  if (gState.__dispatchSchedule?.next_scheduled_at) {
    return gState.__dispatchSchedule;
  }
  if (supabase) {
    try {
      const { data } = await supabase
        .from('automation_logs')
        .select('details')
        .eq('lead_phone', '__dispatch_schedule__')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data?.details) {
        const parsed = JSON.parse(data.details);
        if (parsed?.next_scheduled_at) {
          gState.__dispatchSchedule = parsed;
          return parsed;
        }
      }
    } catch {}
  }
  return null;
}

/**
 * Registra o momento exato do disparo e sorteia o próximo horário dentro do intervalo configurado (min_interval_mins a max_interval_mins)
 */
export async function recordDispatchSchedule(
  phone: string, 
  company_name: string, 
  settings: AutomationSettings
): Promise<DispatchScheduleRecord> {
  const minMins = Math.max(1, Number(settings.min_interval_mins) || 15);
  const maxMins = Math.max(minMins, Number(settings.max_interval_mins) || 35);
  const chosenMins = Math.floor(Math.random() * (maxMins - minMins + 1)) + minMins;
  const nowIso = new Date().toISOString();
  const nextScheduledAtMs = Date.now() + (chosenMins * 60 * 1000);
  const nextScheduledIso = new Date(nextScheduledAtMs).toISOString();

  const record: DispatchScheduleRecord = {
    last_dispatched_at: nowIso,
    next_scheduled_at: nextScheduledIso,
    interval_mins: chosenMins,
    phone,
    company_name
  };

  gState.__dispatchSchedule = record;

  if (supabase) {
    try {
      await supabase.from('automation_logs').delete().eq('lead_phone', '__dispatch_schedule__');
      await supabase.from('automation_logs').insert([{
        event_type: 'system',
        details: JSON.stringify(record),
        lead_phone: '__dispatch_schedule__'
      }]);
    } catch (e) {
      console.warn('[Automation] Falha ao persistir agendamento no Supabase:', e);
    }
  }

  return record;
}

/**
 * Executa update em uma linha de automation_leads com fallback automático caso a coluna dispatched_at ainda não exista no schema
 */
async function performLeadRowUpdate(
  column: 'id' | 'phone',
  value: string,
  updates: Partial<AutomationLead>
): Promise<boolean> {
  if (!supabase) return true;
  let { error } = await supabase
    .from('automation_leads')
    .update(updates)
    .eq(column, value);

  if (error && 'dispatched_at' in updates) {
    const { dispatched_at: _omit, ...safeUpdates } = updates as Record<string, unknown>;
    void _omit;
    const retry = await supabase
      .from('automation_leads')
      .update(safeUpdates)
      .eq(column, value);
    error = retry.error;
  }

  if (error) {
    console.warn(`[Automation] Erro ao atualizar lead (${column}=${value}):`, error.message);
    return false;
  }
  return true;
}

/**
 * Atualiza o status ou dados de um lead da automação com busca determinística por ID ou variantes seguras de telefone
 */
export async function updateAutomationLead(
  phone: string,
  updates: Partial<AutomationLead>,
  leadId?: string
): Promise<boolean> {
  const normalizedPhone = toDialablePhone(phone);

  // Atualiza em memória local (por ID ou telefone equivalente)
  let updatedLocal = false;
  for (let i = 0; i < inMemoryLeads.length; i++) {
    const l = inMemoryLeads[i];
    if ((leadId && l.id === leadId) || (phone && isSamePhone(l.phone, phone))) {
      inMemoryLeads[i] = { ...l, ...updates };
      updatedLocal = true;
    }
  }
  void updatedLocal;

  if (supabase) {
    try {
      // 0. Atualização direta por chave primária ID (100% determinística, imune a formato de telefone e limites de tabela)
      if (leadId) {
        const { data: existingById } = await supabase
          .from('automation_leads')
          .select('id')
          .eq('id', leadId)
          .maybeSingle();

        if (existingById?.id) {
          return await performLeadRowUpdate('id', existingById.id, updates);
        }
      }

      // 1. Localiza via `.in()` com todas as variações seguras de formato do telefone
      const phoneVariants = buildPhoneQueryVariants(phone);
      if (phoneVariants.length > 0) {
        const { data: matched } = await supabase
          .from('automation_leads')
          .select('id, phone')
          .in('phone', phoneVariants)
          .limit(5);

        if (matched && matched.length > 0) {
          const results = await Promise.all(
            matched.map(row => performLeadRowUpdate('id', row.id, updates))
          );
          return results.some(Boolean);
        }
      }

      // 2. Fallback: busca os 1000 leads mais recentes e compara com isSamePhone (DDD + 8 dígitos finais)
      const { data: allLeads } = await supabase
        .from('automation_leads')
        .select('id, phone')
        .order('created_at', { ascending: false })
        .limit(1000);

      const found = (allLeads || []).find(l => isSamePhone(l.phone, phone));
      if (found) {
        return await performLeadRowUpdate('id', found.id, updates);
      }

      // 3. Fallback final: update direto pela string normalizada
      if (normalizedPhone) {
        return await performLeadRowUpdate('phone', normalizedPhone, updates);
      }
      return false;
    } catch (e) {
      console.warn('[Automation] Falha ao atualizar lead no Supabase:', e);
      return false;
    }
  }
  return true;
}

/**
 * Exclui um lead do pipeline, seu histórico de mensagens e limpa a fila do WhatsApp
 */
export async function deleteAutomationLead(options: { id?: string; phone?: string }): Promise<boolean> {
  const { id, phone } = options;
  if (!id && !phone) return false;

  // Localiza o lead na memória ou no Supabase para identificar telefone e dados
  let targetLead = inMemoryLeads.find(l => (id && l.id === id) || (phone && (l.phone === phone || isSamePhone(l.phone, phone))));
  
  if (!targetLead && supabase && id) {
    try {
      const { data } = await supabase.from('automation_leads').select('*').eq('id', id).maybeSingle();
      if (data) targetLead = data as AutomationLead;
    } catch {
      // Continua
    }
  }

  const targetPhone = targetLead ? targetLead.phone : (phone || '');
  const targetId = targetLead ? targetLead.id : id;

  // 1. Se estava simulando digitação para este contato, cancela imediatamente no painel
  const currentTyping = getCurrentlyTyping();
  if (currentTyping && targetPhone && isSamePhone(currentTyping.phone, targetPhone)) {
    setCurrentlyTyping(null);
  }

  // 3. Cancela imediatamente qualquer mensagem enfileirada ou em digitação no microserviço Go WhatsApp
  if (targetPhone) {
    await clearWhatsAppQueue(targetPhone).catch(() => false);
  }

  // 4. Remove da memória local (leads e mensagens)
  inMemoryLeads = inMemoryLeads.filter(l => {
    if (targetId && l.id === targetId) return false;
    if (targetPhone && isSamePhone(l.phone, targetPhone)) return false;
    return true;
  });

  if (targetPhone) {
    inMemoryMessages = inMemoryMessages.filter(m => !isSamePhone(m.lead_phone, targetPhone));
  }

  // 5. Exclui definitivamente do banco de dados Supabase
  if (supabase) {
    try {
      // 5.1 Busca IDs dos leads correspondentes no Supabase para deletar com 100% de precisão por ID
      const { data: dbLeads } = await supabase.from('automation_leads').select('id, phone');
      const leadIdsToDelete: string[] = [];
      if (targetId) leadIdsToDelete.push(targetId);
      if (dbLeads) {
        for (const dl of dbLeads) {
          if ((targetId && dl.id === targetId) || (targetPhone && isSamePhone(dl.phone, targetPhone))) {
            if (!leadIdsToDelete.includes(dl.id)) {
              leadIdsToDelete.push(dl.id);
            }
          }
        }
      }

      if (leadIdsToDelete.length > 0) {
        await supabase.from('automation_leads').delete().in('id', leadIdsToDelete);
      }

      // 5.2 Busca IDs das mensagens trocadas com este telefone e deleta por ID
      if (targetPhone) {
        const { data: dbMsgs } = await supabase.from('automation_messages').select('id, lead_phone');
        if (dbMsgs && dbMsgs.length > 0) {
          const msgIdsToDelete = dbMsgs
            .filter(m => isSamePhone(m.lead_phone, targetPhone))
            .map(m => m.id);
          if (msgIdsToDelete.length > 0) {
            await supabase.from('automation_messages').delete().in('id', msgIdsToDelete);
          }
        }

        // Defesa em profundidade adicional usando `.in()` seguro
        const variants = buildPhoneQueryVariants(targetPhone);
        if (variants.length > 0) {
          await supabase.from('automation_leads').delete().in('phone', variants);
          await supabase.from('automation_messages').delete().in('lead_phone', variants);
        }
      }
    } catch (e) {
      console.warn('[Automation] Erro ao excluir lead no Supabase:', e);
    }
  }

  const companyName = targetLead ? targetLead.company_name : (targetPhone || 'Lead');
  await addAutomationLog('system', `🗑️ Lead "${companyName}" (${formatPhoneDisplay(targetPhone)}) excluído do banco de dados e adicionado à lista de bloqueio (envios interrompidos).`);

  return true;
}

/**
 * Exclui todos os leads desqualificados de uma só vez
 */
export async function deleteDisqualifiedLeads(): Promise<number> {
  const leads = await getAutomationLeads();
  const disqualified = leads.filter(l => l.status === 'disqualified' || l.interest_level === 'none');
  let deletedCount = 0;

  for (const lead of disqualified) {
    const ok = await deleteAutomationLead({ id: lead.id, phone: lead.phone });
    if (ok) deletedCount++;
  }

  if (deletedCount > 0) {
    await addAutomationLog('system', `🗑️ Limpeza em lote: ${deletedCount} leads desqualificados foram excluídos.`);
  }

  return deletedCount;
}

/**
 * Verifica leads em espera de resposta (status 'sent' ou 'chatting') que estão inativos há mais de 24 horas
 * e os desqualifica automaticamente ("se parar de responder, desqualifica").
 */
export async function checkAndDisqualifyInactiveLeads(): Promise<number> {
  const leads = await getAutomationLeads();
  const now = Date.now();
  const INACTIVITY_MS = 24 * 60 * 60 * 1000; // 24 horas
  let disqualifiedCount = 0;

  for (const lead of leads) {
    // Apenas leads ativos em espera: 'sent' (aguardando 1ª resposta) ou 'chatting' (em conversa)
    if (lead.status !== 'sent' && lead.status !== 'chatting') continue;
    // Se o operador humano já assumiu, não desqualifica
    if (lead.human_takeover) continue;
    // Se já está com interesse alto, não desqualifica
    if (lead.interest_level === 'high') continue;

    // Determina o horário da última interação
    let lastInteractionTime = 0;
    if (lead.last_reply_at) {
      lastInteractionTime = new Date(lead.last_reply_at).getTime();
    } else if (lead.dispatched_at) {
      lastInteractionTime = new Date(lead.dispatched_at).getTime();
    }

    if (lastInteractionTime > 0 && (now - lastInteractionTime) >= INACTIVITY_MS) {
      const hoursInactive = Math.round((now - lastInteractionTime) / (1000 * 60 * 60));
      await updateAutomationLead(lead.phone, {
        status: 'disqualified',
        interest_level: 'none',
        qualification_notes: `Desqualificado automaticamente: parou de responder há ${hoursInactive}h.`
      }, lead.id);

      await addAutomationLog(
        'disqualified',
        `⏱️ Lead "${lead.company_name}" (${formatPhoneDisplay(lead.phone)}) desqualificado por inatividade (sem resposta há ${hoursInactive}h).`,
        lead.phone
      );
      disqualifiedCount++;
    }
  }

  return disqualifiedCount;
}

function normalizeMessageKey(text: string): string {
  return (text || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Remove duplicatas consecutivas/quase-simultâneas da thread de conversa
 * (protege tanto a visualização no app quanto o contexto enviado para a IA).
 */
export function deduplicateMessageThread(messages: AutomationMessage[]): AutomationMessage[] {
  if (!Array.isArray(messages) || messages.length <= 1) return messages || [];

  const sorted = [...messages].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  const result: AutomationMessage[] = [];
  const seenIds = new Set<string>();

  for (const msg of sorted) {
    if (!msg) continue;
    if (msg.id && seenIds.has(msg.id)) continue;

    const normContent = normalizeMessageKey(msg.content);
    const msgTime = new Date(msg.created_at).getTime();

    if (normContent) {
      let isDup = false;
      for (let i = result.length - 1; i >= 0; i--) {
        const prev = result[i];
        const prevTime = new Date(prev.created_at).getTime();
        const deltaMs = Math.abs(msgTime - prevTime);

        if (prev.direction === msg.direction && prev.sender === msg.sender && normalizeMessageKey(prev.content) === normContent) {
          // Mesmo sentido + mesmo conteúdo:
          // - Sem resposta intermediária (mesmo turno): colapsa duplicatas em até 10 min (inbound) ou 30s (outbound)
          // - Com resposta intermediária: colapsa corridas webhook+polling muito próximas (<= 10s) ou frases longas idênticas (<= 60s),
          //   preservando respostas curtas legítimas em turnos distintos (ex: "Sim" -> IA pergunta -> "Sim").
          const hasOppositeBetween = result.slice(i + 1).some(m => m.direction !== msg.direction);
          if (!hasOppositeBetween && deltaMs <= (msg.direction === 'inbound' ? 10 * 60 * 1000 : 30 * 1000)) {
            isDup = true;
            break;
          }
          if (msg.direction === 'inbound' && (deltaMs <= 10 * 1000 || (normContent.length > 18 && deltaMs <= 60 * 1000))) {
            isDup = true;
            break;
          }
        }

        // Não precisa varrer mensagens muito antigas (> 10 min)
        if (deltaMs > 10 * 60 * 1000) break;
      }

      if (isDup) continue;
    }

    if (msg.id) seenIds.add(msg.id);
    result.push(msg);
  }

  return result;
}

/**
 * Registra uma mensagem na thread de conversa com trava anti-duplicidade em memória e no banco
 */
export async function addAutomationMessage(
  leadPhone: string,
  direction: 'inbound' | 'outbound',
  sender: 'lead' | 'ai' | 'human',
  content: string,
  options?: { skipDedup?: boolean }
): Promise<AutomationMessage> {
  const normalizedPhone = toDialablePhone(leadPhone);
  const trimmedContent = (content || '').trim();
  const normContent = normalizeMessageKey(trimmedContent);
  const nowMs = Date.now();

  if (!options?.skipDedup && normContent) {
    // 1. Checagem rápida em memória
    const recentLocal = inMemoryMessages
      .filter(m => isSamePhone(m.lead_phone, leadPhone))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 6);

    for (let i = 0; i < recentLocal.length; i++) {
      const m = recentLocal[i];
      const deltaMs = nowMs - new Date(m.created_at).getTime();
      if (m.direction === direction && m.sender === sender && normalizeMessageKey(m.content) === normContent) {
        const isLatestWithoutReply = i === 0 && direction === 'inbound' && deltaMs < 10 * 60 * 1000;
        const isTightWindow =
          direction === 'outbound'
            ? deltaMs < 15 * 1000
            : deltaMs < 8 * 1000 || (normContent.length > 18 && deltaMs < 45 * 1000);
        if (isLatestWithoutReply || isTightWindow) {
          return m;
        }
      }
    }

    // 2. Checagem no Supabase (impede duplicação entre instâncias serverless concorrentes na Vercel)
    if (supabase) {
      try {
        const phoneVariants = buildPhoneQueryVariants(leadPhone);
        const { data: recentDb } = phoneVariants.length > 0
          ? await supabase
              .from('automation_messages')
              .select('*')
              .in('lead_phone', phoneVariants)
              .order('created_at', { ascending: false })
              .limit(6)
          : { data: null };

        if (Array.isArray(recentDb) && recentDb.length > 0) {
          const rows = recentDb as AutomationMessage[];
          for (let i = 0; i < rows.length; i++) {
            const m = rows[i];
            const deltaMs = nowMs - new Date(m.created_at).getTime();
            if (m.direction === direction && m.sender === sender && normalizeMessageKey(m.content) === normContent) {
              const isLatestWithoutReply = i === 0 && direction === 'inbound' && deltaMs < 10 * 60 * 1000;
              const isTightWindow =
                direction === 'outbound'
                  ? deltaMs < 15 * 1000
                  : deltaMs < 8 * 1000 || (normContent.length > 18 && deltaMs < 45 * 1000);
              if (isLatestWithoutReply || isTightWindow) {
                return m;
              }
            }
          }
        }
      } catch {
        // Continua se falhar leitura
      }
    }
  }

  const msg: AutomationMessage = {
    id: randomUUID(),
    lead_phone: normalizedPhone,
    direction,
    sender,
    content: trimmedContent,
    created_at: new Date().toISOString()
  };

  inMemoryMessages.push(msg);

  if (supabase) {
    try {
      const { data: inserted } = await supabase
        .from('automation_messages')
        .insert([{
          lead_phone: normalizedPhone,
          direction,
          sender,
          content: trimmedContent
        }])
        .select('*')
        .maybeSingle();

      if (inserted && (inserted as AutomationMessage).id) {
        const dbMsg = inserted as AutomationMessage;
        msg.id = dbMsg.id;
        msg.created_at = dbMsg.created_at || msg.created_at;
      }
    } catch (e) {
      // Fallback
    }
  }

  return msg;
}

/**
 * Obtém mensagens trocadas com um lead específico (já deduplicadas cronologicamente)
 */
export async function getAutomationMessages(leadPhone: string): Promise<AutomationMessage[]> {
  if (supabase) {
    try {
      const phoneVariants = buildPhoneQueryVariants(leadPhone);
      const { data, error } = phoneVariants.length > 0
        ? await supabase
            .from('automation_messages')
            .select('*')
            .in('lead_phone', phoneVariants)
            .order('created_at', { ascending: true })
        : { data: null, error: null };

      if (!error && data && data.length > 0) {
        return deduplicateMessageThread(data as AutomationMessage[]);
      }
    } catch (e) {
      // Fallback
    }
  }

  return deduplicateMessageThread(
    inMemoryMessages.filter(m => isSamePhone(m.lead_phone, leadPhone))
  );
}

const BRAZIL_TZ = 'America/Sao_Paulo';

export function getBrazilDateParts(date: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  dayOfWeek: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BRAZIL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short'
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const year = map.year || '2026';
  const month = map.month || '01';
  const day = map.day || '01';
  const rawHour = Number(map.hour || 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute || 0);
  const second = Number(map.second || 0);

  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6
  };
  const dayOfWeek = weekdayMap[map.weekday] ?? date.getDay();

  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    dayOfWeek,
    hour,
    minute,
    second
  };
}

export function isSameBrazilDay(isoString?: string, targetDateStr?: string): boolean {
  if (!isoString) return false;
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return false;
  const refDateStr = targetDateStr || getBrazilDateParts().dateStr;
  return getBrazilDateParts(d).dateStr === refDateStr;
}

function getSecondsUntilNextBrazilHour(targetHourStr: string, forceNextDay = false): {
  diffSec: number;
  scheduledIso: string;
} {
  const now = new Date();
  const br = getBrazilDateParts(now);
  const [targetH, targetM] = (targetHourStr || '09:00').split(':').map(Number);
  const targetTotalSec = (targetH || 9) * 3600 + (targetM || 0) * 60;
  const currentTotalSec = br.hour * 3600 + br.minute * 60 + br.second;

  let diffSec = targetTotalSec - currentTotalSec;
  if (forceNextDay || diffSec <= 0) {
    diffSec += 24 * 3600;
  }
  const scheduledDate = new Date(now.getTime() + diffSec * 1000);
  return {
    diffSec: Math.max(0, diffSec),
    scheduledIso: scheduledDate.toISOString()
  };
}

/**
 * Calcula a programação exata do próximo disparo automático (sempre no fuso horário de Brasília)
 */
export function calculateNextDispatchSchedule(
  settings: AutomationSettings,
  leads: AutomationLead[],
  metrics: AutomationMetrics
): {
  status: 'active' | 'paused' | 'outside_hours' | 'weekend' | 'limit_reached' | 'typing' | 'ready_now' | 'queue_empty';
  scheduled_at: string;
  formatted_time: string;
  countdown_seconds: number;
  reason: string;
  is_window_active: boolean;
  next_lead: AutomationLead | null;
  currently_typing: CurrentlyTypingInfo | null;
} {
  const now = new Date();
  const brNow = getBrazilDateParts(now);
  const currentHour = brNow.timeStr;
  const currentDay = brNow.dayOfWeek; // 0 = Domingo, 6 = Sábado

  const typing = getCurrentlyTyping();
  const pendingLeads = leads.filter(l => l.status === 'pending' && !isBlacklistedPhone(l.phone));
  const nextLead = pendingLeads[0] || null;

  // Se está digitando ativamente no momento
  if (typing) {
    return {
      status: 'typing',
      scheduled_at: now.toISOString(),
      formatted_time: 'Digitando agora...',
      countdown_seconds: 0,
      reason: `Digitando humanizadamente para ${typing.company_name} (${typing.phone})`,
      is_window_active: true,
      next_lead: nextLead,
      currently_typing: typing
    };
  }

  // 1. Robô Pausado
  if (!settings.is_active) {
    return {
      status: 'paused',
      scheduled_at: '',
      formatted_time: 'Pausado',
      countdown_seconds: 0,
      reason: 'Robô pausado pelo operador. Ative a chave mestra para retomar.',
      is_window_active: false,
      next_lead: nextLead,
      currently_typing: null
    };
  }

  // 2. Fim de semana
  if (settings.work_days_only && (currentDay === 0 || currentDay === 6)) {
    return {
      status: 'weekend',
      scheduled_at: '',
      formatted_time: 'Segunda-feira 09:00',
      countdown_seconds: 0,
      reason: 'Fora dos dias úteis configurados. Disparos retomarão na segunda-feira.',
      is_window_active: false,
      next_lead: nextLead,
      currently_typing: null
    };
  }

  // 3. Fora de horário comercial
  const isBeforeStart = currentHour < settings.start_hour;
  const isAfterEnd = currentHour > settings.end_hour;
  if (isBeforeStart || isAfterEnd) {
    const { diffSec, scheduledIso } = getSecondsUntilNextBrazilHour(settings.start_hour, isAfterEnd);
    return {
      status: 'outside_hours',
      scheduled_at: scheduledIso,
      formatted_time: `${settings.start_hour}:00`,
      countdown_seconds: diffSec,
      reason: `Fora do expediente comercial (${settings.start_hour} às ${settings.end_hour}). Próximo início às ${settings.start_hour}.`,
      is_window_active: false,
      next_lead: nextLead,
      currently_typing: null
    };
  }

  // 4. Limite Diário Atingido (somente quando os disparos de hoje atingiram a meta diária)
  const dailyTarget = Math.max(1, Number(settings.daily_limit) || 10);
  if (metrics.dispatchedToday >= dailyTarget) {
    const { diffSec, scheduledIso } = getSecondsUntilNextBrazilHour(settings.start_hour, true);
    const reasonText = `Meta diária de ${dailyTarget} disparos atingida hoje (${metrics.dispatchedToday}/${dailyTarget}). Os ${pendingLeads.length} leads na fila ficam reservados para amanhã às ${settings.start_hour}.`;

    return {
      status: 'limit_reached',
      scheduled_at: scheduledIso,
      formatted_time: `Amanhã às ${settings.start_hour}`,
      countdown_seconds: diffSec,
      reason: reasonText,
      is_window_active: false,
      next_lead: nextLead,
      currently_typing: null
    };
  }

  // 5. Cálculo estrito do intervalo do Piloto Automático baseado no último disparo
  const scheduleRecord = gState.__dispatchSchedule as DispatchScheduleRecord | undefined;
  const minIntervalSec = Math.max(60, (settings.min_interval_mins || 15) * 60);
  const maxIntervalSec = Math.max(minIntervalSec, (settings.max_interval_mins || 35) * 60);

  let lastDispatchedIso: string | undefined = scheduleRecord?.last_dispatched_at;

  // 5.1 Se não está no scheduleRecord, verifica na lista de leads (campo dispatched_at)
  if (!lastDispatchedIso) {
    const dispatchedLeads = leads
      .filter(l => Boolean(l.dispatched_at))
      .sort((a, b) => new Date(b.dispatched_at!).getTime() - new Date(a.dispatched_at!).getTime());
    if (dispatchedLeads[0]?.dispatched_at) {
      lastDispatchedIso = dispatchedLeads[0].dispatched_at;
    }
  }

  // 5.2 Se ainda não achou, procura em leads que já saíram de 'pending' (status sent, chatting, qualified)
  if (!lastDispatchedIso) {
    const sentLeads = leads
      .filter(l => l.status !== 'pending' && l.status !== 'disqualified')
      .sort((a, b) => {
        const tA = new Date((a as any).updated_at || a.dispatched_at || a.created_at).getTime();
        const tB = new Date((b as any).updated_at || b.dispatched_at || b.created_at).getTime();
        return tB - tA;
      });
    if (sentLeads[0]) {
      lastDispatchedIso = sentLeads[0].dispatched_at || (sentLeads[0] as any).updated_at || sentLeads[0].created_at;
    }
  }

  // 5.3 Se ainda não achou, procura no inMemoryLogs pelo último evento de 'dispatch'
  if (!lastDispatchedIso && Array.isArray(inMemoryLogs)) {
    const dispatchLog = inMemoryLogs.find(l => l.event_type === 'dispatch' && l.created_at);
    if (dispatchLog?.created_at) {
      lastDispatchedIso = dispatchLog.created_at;
    }
  }

  if (lastDispatchedIso) {
    const lastTimeMs = new Date(lastDispatchedIso).getTime();
    let nextTimeMs: number;

    if (scheduleRecord?.next_scheduled_at && scheduleRecord.last_dispatched_at === lastDispatchedIso) {
      nextTimeMs = new Date(scheduleRecord.next_scheduled_at).getTime();
      const minAllowed = lastTimeMs + (minIntervalSec * 1000);
      const maxAllowed = lastTimeMs + (maxIntervalSec * 1000);
      if (nextTimeMs > maxAllowed) nextTimeMs = maxAllowed;
      else if (nextTimeMs < minAllowed && Date.now() < minAllowed) nextTimeMs = minAllowed;
    } else {
      const avgIntervalSec = Math.round((minIntervalSec + maxIntervalSec) / 2);
      nextTimeMs = lastTimeMs + (avgIntervalSec * 1000);
    }

    const remainingSec = Math.round((nextTimeMs - now.getTime()) / 1000);

    if (remainingSec > 0) {
      const scheduledDate = new Date(nextTimeMs);
      const timeStr = scheduledDate.toLocaleTimeString('pt-BR', {
        timeZone: BRAZIL_TZ,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      });
      const remainingMins = Math.ceil(remainingSec / 60);
      return {
        status: 'active',
        scheduled_at: scheduledDate.toISOString(),
        formatted_time: timeStr,
        countdown_seconds: remainingSec,
        reason: `Espaçamento de segurança do Piloto Automático (${settings.min_interval_mins} a ${settings.max_interval_mins} min). Próximo disparo em ~${remainingMins} min (${timeStr}).`,
        is_window_active: true,
        next_lead: nextLead,
        currently_typing: null
      };
    }
  }

  // 6. Fila Vazia (intervalo já cumprido -> verifica necessidade de mineração para completar a meta diária)
  if (pendingLeads.length === 0) {
    const neededToMine = Math.max(0, dailyTarget - metrics.dispatchedToday);

    if (neededToMine > 0) {
      return {
        status: 'queue_empty',
        scheduled_at: now.toISOString(),
        formatted_time: 'Minerando leads...',
        countdown_seconds: 0,
        reason: `Fila de leads vazia. O robô minerará ${neededToMine} leads no Google para completar a meta diária de ${dailyTarget}/dia.`,
        is_window_active: true,
        next_lead: null,
        currently_typing: null
      };
    }
  }

  // 7. Pronto para disparar imediatamente
  return {
    status: 'ready_now',
    scheduled_at: now.toISOString(),
    formatted_time: 'Pronto para disparar',
    countdown_seconds: 0,
    reason: `Janela comercial aberta. Próximo lead: ${nextLead?.company_name || 'Próximo da fila'}.`,
    is_window_active: true,
    next_lead: nextLead,
    currently_typing: null
  };
}

/**
 * Calcula as métricas consolidadas de hoje no fuso de Brasília (garantindo precisão em nuvem/Vercel e local)
 */
export async function getAutomationMetrics(preloadedLeads?: AutomationLead[]): Promise<AutomationMetrics> {
  const leads = preloadedLeads ?? (await getAutomationLeads());
  const todayStr = getBrazilDateParts().dateStr;

  const minedToday = leads.filter(l => isSameBrazilDay(l.created_at, todayStr)).length;

  // Conjunto único de telefones de leads que foram efetivamente disparados hoje (1 Lead = 1 Disparo)
  // Permanece contabilizado como disparo mesmo que o lead responda (status: 'chatting') ou seja qualificado ('qualified')
  const dispatchedPhones = new Set<string>();
  const currentlyPendingPhones = new Set<string>(
    leads
      .filter(l => l.status === 'pending' && !l.dispatched_at)
      .map(l => cleanPhoneDigits(l.phone))
  );

  // 1. Leads com dispatched_at registrado para hoje (que já saíram de 'pending')
  for (const l of leads) {
    if (l.status !== 'pending' && l.dispatched_at && isSameBrazilDay(l.dispatched_at, todayStr)) {
      dispatchedPhones.add(cleanPhoneDigits(l.phone));
    }
  }

  // 2. Fallback para schemas sem coluna dispatched_at: apenas leads não-pendentes e não-desqualificados criados hoje
  for (const l of leads) {
    if (l.status !== 'pending' && l.status !== 'disqualified' && !l.dispatched_at) {
      if (isSameBrazilDay(l.created_at, todayStr)) {
        dispatchedPhones.add(cleanPhoneDigits(l.phone));
      }
    }
  }

  // 3. Global set em memória de disparos confirmados no processo (nunca conta leads revertidos para 'pending')
  if (gAuto.__dispatchedTodayDate === todayStr && gAuto.__dispatchedTodayPhones instanceof Set) {
    for (const phone of gAuto.__dispatchedTodayPhones) {
      const digits = phone ? cleanPhoneDigits(phone) : '';
      if (digits && !currentlyPendingPhones.has(digits)) {
        dispatchedPhones.add(digits);
      }
    }
  }

  // 4. Logs de disparo inicial efetivamente confirmado hoje (ignora logs pré-envio 'Enviando disparo' e leads revertidos para 'pending')
  for (const log of inMemoryLogs) {
    if (
      log.event_type === 'dispatch' &&
      log.lead_phone &&
      !log.details.includes('IA SDR enviou') &&
      !log.details.includes('Enviando disparo') &&
      isSameBrazilDay(log.created_at, todayStr)
    ) {
      const digits = cleanPhoneDigits(log.lead_phone);
      if (digits && !currentlyPendingPhones.has(digits)) {
        dispatchedPhones.add(digits);
      }
    }
  }

  const dispatchedToday = dispatchedPhones.size;

  // Considera resposta se tem data de resposta hoje OU se o status foi alterado para em conversa/qualificado
  const repliesToday = leads.filter(l => {
    const hasReplyDateToday = isSameBrazilDay(l.last_reply_at, todayStr);
    const hasActiveChat = l.status === 'chatting' || l.status === 'qualified';
    return Boolean(hasReplyDateToday || hasActiveChat);
  }).length;

  const qualifiedToday = leads.filter(l => l.status === 'qualified' || l.interest_level === 'high').length;
  const disqualifiedToday = leads.filter(l => l.status === 'disqualified' || l.interest_level === 'none').length;
  const pendingInQueue = leads.filter(l => l.status === 'pending').length;
  const sentAwaitingReply = leads.filter(
    l =>
      l.status === 'sent' &&
      !l.last_reply_at &&
      l.interest_level !== 'high' &&
      l.interest_level !== 'none'
  ).length;

  return {
    minedToday,
    dispatchedToday,
    repliesToday,
    qualifiedToday,
    disqualifiedToday,
    pendingInQueue,
    sentAwaitingReply,
    totalInPipeline: leads.length
  };
}

/**
 * Formata o texto inicial substituindo variáveis dinâmicas
 */
export function formatInitialMessage(template: string, lead: AutomationLead): string {
  return interpolateVariables(template, {
    empresa: lead.company_name,
    nome: lead.company_name ? lead.company_name.split(' ')[0] : '',
    primeiro_nome: lead.company_name ? lead.company_name.split(' ')[0] : '',
    cidade: lead.city,
    categoria: lead.segment,
    segmento: lead.segment,
    telefone: lead.phone
  });
}

const gAuto = globalThis as any;

export interface AutomationCycleResult {
  executed: boolean;
  actionTaken?: 'searched_and_dispatched' | 'searched_only' | 'dispatched_only' | 'idle';
  message: string;
  leadDispatched?: AutomationLead;
  minedCount?: number;
  targetToMine?: number;
  remainingToMine?: number;
  pendingInQueue?: number;
}

/**
 * Executa um ciclo completo do robô autônomo:
 * 1. Sincroniza mensagens recebidas (inbound) para resposta automática da IA SDR 24/7.
 * 2. Verifica regras de horário comercial (fuso de Brasília) e meta diária configurada (ex: 15 leads/dia).
 * 3. Mantém a fila preenchida até a quantidade configurada, minerando incrementalmente e salvando a cada etapa.
 * 4. Quando o intervalo anti-ban zerar, despacha o próximo lead e move-o imediatamente de "Na fila" para "Disparado".
 */
export async function runAutomationCycle(options: {
  force?: boolean;
  skipSearch?: boolean;
  targetLeadId?: string;
  mineOnly?: boolean;
} | boolean = false): Promise<AutomationCycleResult> {
  if (gAuto.__isAutomationCycleRunning) {
    return { executed: false, message: 'Ciclo de automação já em andamento.' };
  }
  gAuto.__isAutomationCycleRunning = true;
  try {
    const result = await executeAutomationCycleInternal(options);
    return result;
  } finally {
    gAuto.__isAutomationCycleRunning = false;
  }
}

async function executeAutomationCycleInternal(options: {
  force?: boolean;
  skipSearch?: boolean;
  targetLeadId?: string;
  mineOnly?: boolean;
} | boolean = false): Promise<AutomationCycleResult> {
  const force = typeof options === 'boolean' ? options : Boolean(options?.force);
  const skipSearch = typeof options === 'object' ? Boolean(options?.skipSearch) : false;
  const targetLeadId = typeof options === 'object' ? options?.targetLeadId : undefined;
  const mineOnly = typeof options === 'object' ? Boolean(options?.mineOnly) : false;

  // 0. Sincroniza mensagens recebidas no WhatsApp e avalia inatividade de leads (> 24h)
  try {
    const { syncInboundWhatsAppMessages } = await import('./aiSdr');
    await syncInboundWhatsAppMessages();
    await checkAndDisqualifyInactiveLeads();
  } catch {
    // Continua
  }

  const settings = await getAutomationSettings();

  if (!settings.is_active && !force) {
    return { executed: false, message: 'Automação pausada pelo operador.' };
  }

  const brNow = getBrazilDateParts();
  const currentHour = brNow.timeStr;
  const currentDay = brNow.dayOfWeek; // 0 = Domingo, 6 = Sábado

  // 1. Verificação de dias úteis
  if (settings.work_days_only && (currentDay === 0 || currentDay === 6) && !force) {
    return { executed: false, message: 'Fora dos dias de operação configurados (fim de semana).' };
  }

  // 2. Verificação de horário comercial
  if (!force && (currentHour < settings.start_hour || currentHour > settings.end_hour)) {
    return { 
      executed: false, 
      message: `Fora do horário de expediente comercial (${settings.start_hour} às ${settings.end_hour}). Horário atual: ${currentHour}` 
    };
  }

  // Reconcilia leads 'pending' que já receberam disparo/mensagem antes de contar fila e disparar
  let leads = await getAutomationLeads({ forceReconcile: true });
  let metrics = await getAutomationMetrics(leads);
  const dailyTarget = Math.max(1, Number(settings.daily_limit) || 10);

  // 3. Verificação de cota diária (em modo automático, para de disparar quando bate daily_limit)
  if (!force && !mineOnly && metrics.dispatchedToday >= dailyTarget) {
    return { 
      executed: false, 
      message: `Limite diário atingido (${metrics.dispatchedToday}/${dailyTarget} disparos hoje). Os leads pendentes da fila ficam reservados para os próximos dias.`,
      pendingInQueue: metrics.pendingInQueue
    };
  }

  let pendingLeads = leads.filter(l => l.status === 'pending' && !isBlacklistedPhone(l.phone));
  let searchedCount = 0;

  // 4. Mineração inteligente e incremental para manter a fila preenchida até a meta configurada (ex: 15):
  // - Calcula o déficit real para cumprir a meta de hoje (dailyTarget - dispatchedToday - pendingLeads.length).
  // - Quando o operador aciona "Minerar fila" (mineOnly + force) e já bateu a meta de hoje, preenche a fila até `dailyTarget` pendentes.
  // - Salva cada lote imediatamente no Supabase após cada tentativa para nunca perder leads se uma busca demorar ou falhar!
  // - Pré-filtra duplicados, fixos e score ANTES da verificação live de WhatsApp para ser até 5x mais rápido e não estourar timeout na Vercel!
  const totalCoveredForToday = metrics.dispatchedToday + pendingLeads.length;
  const deficitForToday = Math.max(0, dailyTarget - totalCoveredForToday);
  const autoMinedToday = leads.filter(
    l => l.source === 'google_serpapi' && isSameBrazilDay(l.created_at, brNow.dateStr)
  ).length;
  const safetyDailyMiningCap = Math.max(dailyTarget * 3, 60);
  const remainingSafetyCap = Math.max(0, safetyDailyMiningCap - autoMinedToday);

  const desiredToMine = mineOnly && force
    ? (deficitForToday > 0 ? deficitForToday : Math.max(0, dailyTarget - pendingLeads.length))
    : Math.min(deficitForToday, remainingSafetyCap);
  const targetBatchSize = Math.max(0, desiredToMine);

  const lastEmptySearchAt = gAuto.__lastEmptySearchTimestamp || 0;
  const canSearchNow = force || (Date.now() - lastEmptySearchAt >= 45000);

  if (targetBatchSize > 0 && !skipSearch && !targetLeadId && canSearchNow) {
    const mineStartMs = Date.now();
    const TIME_BUDGET_MS = mineOnly ? 36000 : 26000;
    const MAX_ATTEMPTS = mineOnly ? 8 : 5;

    try {
      const activeProfile = resolveAutomationProfileId(settings.profile);
      const defaultProfilePreset = AUTOMATION_PROFILES[activeProfile] || AUTOMATION_PROFILES.gustavo;
      const segments = settings.target_segments.length > 0 
        ? settings.target_segments 
        : defaultProfilePreset.target_segments;
      const cities = settings.target_cities.length > 0 
        ? settings.target_cities 
        : defaultProfilePreset.target_cities;

      const existingPhones = new Set(leads.map(l => toDialablePhone(l.phone)));
      const freshLeadsToInsert: AutomationLead[] = [];
      const triedCombinations = new Set<string>();
      const triedQueries = new Set<string>();
      const learningState = await getAILearningState().catch(() => undefined);
      const maxPagesPerQuery = segments.length * cities.length <= 2 ? 3 : 2;

      const stateNameToUf: Record<string, string> = {
        'minas gerais': 'MG', 'goias': 'GO', 'maranhao': 'MA', 'sao paulo': 'SP',
        'rio grande do norte': 'RN', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
        'bahia': 'BA', 'tocantins': 'TO', 'para': 'PA', 'parana': 'PR', 'piaui': 'PI',
        'ceara': 'CE', 'pernambuco': 'PE', 'rio de janeiro': 'RJ', 'espirito santo': 'ES',
        'santa catarina': 'SC', 'rio grande do sul': 'RS', 'rondonia': 'RO', 'acre': 'AC',
        'amazonas': 'AM', 'paraiba': 'PB', 'alagoas': 'AL', 'sergipe': 'SE', 'distrito federal': 'DF'
      };

      for (let attempt = 0; attempt < MAX_ATTEMPTS && freshLeadsToInsert.length < targetBatchSize; attempt++) {
        if (attempt > 0 && Date.now() - mineStartMs >= TIME_BUDGET_MS) {
          break;
        }

        const smartTarget = await selectNextSmartMiningTarget({
          profile: activeProfile,
          segments,
          cities,
          leads,
          triedInCurrentRun: triedCombinations
        });

        const chosenSegment = smartTarget.segment;
        const chosenCity = smartTarget.city;
        const expandedQuery = smartTarget.expandedQuery;
        const comboKey = `${chosenSegment}|${chosenCity}`;
        const queryKey = `${comboKey}|${expandedQuery.toLowerCase()}`;
        triedCombinations.add(comboKey);
        if (triedQueries.has(queryKey)) {
          continue;
        }
        triedQueries.add(queryKey);

        const cityParts = chosenCity.split(/[,–-]/).map(p => p.trim()).filter(Boolean);
        const cleanCityName = cityParts[0] || chosenCity;
        const normalizedFull = chosenCity
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const matchedStateName = Object.entries(stateNameToUf).find(([name]) => normalizedFull.includes(name))?.[1];
        const explicitUf = cityParts[1] && /^[A-Za-z]{2}$/.test(cityParts[1]) ? cityParts[1].toUpperCase() : undefined;
        const cleanStateCode = explicitUf || matchedStateName || (activeProfile === 'sergio' ? 'MG' : 'SP');

        await addAutomationLog(
          'search',
          `🔍 Mineração Adaptativa [${activeProfile.toUpperCase()}] (${freshLeadsToInsert.length}/${targetBatchSize}): buscando "${expandedQuery}" em "${chosenCity}" (${smartTarget.reason})...`
        );

        const serpResult = await scrapeSerpAPI(chosenSegment, chosenCity, 'Brasil', {
          customQuery: expandedQuery,
          maxPages: maxPagesPerQuery,
          skipAccountCheck: true
        });

        // Passo 1 (instantâneo): filtra celulares plausíveis, remove duplicados/bloqueados/grupos e ranqueia pelo score do perfil ANTES de consultar o WhatsApp live
        const seenInBatch = new Set<string>();
        const preFilteredFresh = serpResult.leads
          .filter(scraped => {
            if (!scraped.whatsapp || !isLikelyMobilePhone(scraped.whatsapp, 'Brasil')) return false;
            const norm = toDialablePhone(scraped.whatsapp);
            if (
              !norm ||
              existingPhones.has(norm) ||
              seenInBatch.has(norm) ||
              isBlacklistedPhone(norm) ||
              isBlacklistedPhone(scraped.whatsapp) ||
              isWhatsAppGroup(norm) ||
              isWhatsAppGroup(scraped.whatsapp)
            ) {
              return false;
            }
            seenInBatch.add(norm);
            return true;
          })
          .map(scraped => {
            if (activeProfile === 'sergio') {
              const indScore = calculateIndustryScore(
                scraped.name,
                scraped.category || chosenSegment,
                '',
                [chosenSegment],
                '',
                learningState
              );
              return { scraped, score: indScore.score };
            }
            if (activeProfile === 'gustavo_ecoprev') {
              const ecoScore = computeAdaptiveEcoPrevScore(scraped, learningState);
              return { scraped, score: ecoScore };
            }
            const digScore = computeAdaptiveGustavoScore(scraped, learningState);
            return { scraped, score: digScore };
          })
          .filter(item =>
            activeProfile === 'sergio'
              ? item.score >= 25
              : activeProfile === 'gustavo_ecoprev'
                ? item.score >= 30
                : item.score >= 15
          )
          .sort((a, b) => b.score - a.score);

        // Passo 2: valida no WhatsApp apenas a fatia necessária dos melhores candidatos inéditos (muito mais rápido!)
        const remainingNeeded = targetBatchSize - freshLeadsToInsert.length;
        const candidatesToVerify = preFilteredFresh
          .slice(0, Math.min(preFilteredFresh.length, Math.max(remainingNeeded + 6, 10), 16))
          .map(item => item.scraped);

        const validLeads = candidatesToVerify.length > 0
          ? await filterLeadsWithWhatsApp(candidatesToVerify)
          : [];

        const addedThisAttempt: AutomationLead[] = [];

        for (const scraped of validLeads) {
          if (!scraped.whatsapp) continue;
          const norm = toDialablePhone(scraped.whatsapp);
          if (!norm || existingPhones.has(norm) || isBlacklistedPhone(norm) || isBlacklistedPhone(scraped.whatsapp) || isWhatsAppGroup(norm) || isWhatsAppGroup(scraped.whatsapp)) {
            continue;
          }

          const newLead: AutomationLead = {
            id: randomUUID(),
            company_name: scraped.name,
            phone: norm,
            city: cleanCityName,
            state: cleanStateCode,
            segment: chosenSegment,
            source: 'google_serpapi',
            status: 'pending',
            interest_level: 'unknown',
            human_takeover: false,
            created_at: new Date().toISOString()
          };

          existingPhones.add(norm);
          freshLeadsToInsert.push(newLead);
          addedThisAttempt.push(newLead);
          if (freshLeadsToInsert.length >= targetBatchSize) break;
        }

        // Salva incrementalmente a cada tentativa para a fila nunca se perder em caso de timeout ou erro na próxima busca!
        if (addedThisAttempt.length > 0) {
          inMemoryLeads = [...addedThisAttempt, ...inMemoryLeads];
          leads = [...addedThisAttempt, ...leads];
          await saveLeadsToSupabaseWithRetry(addedThisAttempt);
        }

        await recordMiningOutcome({
          profile: activeProfile,
          segment: chosenSegment,
          city: chosenCity,
          freshLeadsFound: addedThisAttempt.length
        }).catch(() => {});
      }

      if (freshLeadsToInsert.length > 0) {
        gAuto.__lastEmptySearchTimestamp = 0;
        searchedCount = freshLeadsToInsert.length;
        leads = await getAutomationLeads();
        pendingLeads = leads.filter(l => l.status === 'pending' && !isBlacklistedPhone(l.phone));
        metrics = await getAutomationMetrics(leads);

        const remainingAfter = Math.max(0, targetBatchSize - searchedCount);
        await addAutomationLog(
          'search',
          `✅ ${searchedCount} leads de alto potencial minerados e salvos na fila (Na fila agora: ${pendingLeads.length} · Meta: ${dailyTarget}/dia${remainingAfter > 0 ? ` · faltam ${remainingAfter} para completar` : ''}).`
        );
      } else {
        gAuto.__lastEmptySearchTimestamp = Date.now();
        await addAutomationLog('system', `Nenhum novo lead inédito nesta varredura. O motor adaptativo rotacionará automaticamente para a próxima variação de busca.`);
      }
    } catch (searchErr: any) {
      if (searchedCount === 0) {
        gAuto.__lastEmptySearchTimestamp = Date.now();
      }
      console.error('[Automation] Erro na busca automática:', searchErr);
      await addAutomationLog('error', `Falha na busca do Google: ${searchErr.message || 'Erro desconhecido'}`);
    }
  }

  // 4.5 Se o ciclo foi acionado apenas para minerar/completar a fila (sem disparar agora)
  if (mineOnly) {
    const remainingToMine = Math.max(0, targetBatchSize - searchedCount);
    return {
      executed: searchedCount > 0,
      actionTaken: searchedCount > 0 ? 'searched_only' : 'idle',
      minedCount: searchedCount,
      targetToMine: targetBatchSize,
      remainingToMine,
      pendingInQueue: pendingLeads.length,
      message: searchedCount > 0
        ? (remainingToMine > 0
            ? `${searchedCount} novos leads minerados para a fila (${pendingLeads.length} na fila · faltam ${remainingToMine} para completar ${dailyTarget}).`
            : `${searchedCount} novos leads minerados! Fila pronta com ${pendingLeads.length} contatos (meta ${dailyTarget}/dia).`)
        : (targetBatchSize === 0
            ? `A fila já está completa para a meta de ${dailyTarget}/dia (${pendingLeads.length} na fila · ${metrics.dispatchedToday} disparados hoje).`
            : 'Nenhum novo contato inédito encontrado nesta varredura. Tente novamente ou adicione mais cidades/segmentos nos Alvos.')
    };
  }

  // 5. Se não houver lead para disparar agora
  if (pendingLeads.length === 0 && !targetLeadId) {
    return {
      executed: searchedCount > 0,
      actionTaken: searchedCount > 0 ? 'searched_only' : 'idle',
      minedCount: searchedCount,
      targetToMine: targetBatchSize,
      remainingToMine: Math.max(0, targetBatchSize - searchedCount),
      pendingInQueue: 0,
      message: searchedCount > 0 
        ? `Busca realizada com sucesso (${searchedCount} leads minerados), aguardando janela/intervalo anti-ban para disparo.` 
        : 'Fila de leads pendentes vazia no momento. Clique em "Minerar fila" ou adicione novos alvos.'
    };
  }

  // 6. Em execuções automáticas (!force), respeita estritamente o intervalo anti-ban entre disparos
  if (!force) {
    const lastFailedAt = gAuto.__lastFailedDispatchTimestamp || 0;
    if (Date.now() - lastFailedAt < 30000) {
      return {
        executed: searchedCount > 0,
        actionTaken: searchedCount > 0 ? 'searched_only' : 'idle',
        minedCount: searchedCount,
        pendingInQueue: pendingLeads.length,
        message: 'Aguardando 30s para retentar conexão com o microserviço WhatsApp.'
      };
    }

    const schedule = calculateNextDispatchSchedule(settings, leads, metrics);
    if (schedule.status === 'typing') {
      return {
        executed: false,
        actionTaken: 'idle',
        pendingInQueue: pendingLeads.length,
        message: schedule.reason
      };
    }
    if (schedule.status === 'active' && schedule.countdown_seconds > 0) {
      const remainingMins = Math.ceil(schedule.countdown_seconds / 60);
      return {
        executed: searchedCount > 0,
        actionTaken: searchedCount > 0 ? 'searched_only' : 'idle',
        minedCount: searchedCount,
        targetToMine: targetBatchSize,
        remainingToMine: Math.max(0, targetBatchSize - searchedCount),
        pendingInQueue: pendingLeads.length,
        message: searchedCount > 0
          ? `${searchedCount} leads minerados para a fila! Próximo disparo agendado para ${schedule.formatted_time} (~${remainingMins} min).`
          : `Aguardando intervalo anti-ban do Piloto Automático (~${remainingMins} min até ${schedule.formatted_time}). Intervalo configurado: ${settings.min_interval_mins} a ${settings.max_interval_mins} min.`
      };
    }
  }

  // 7. Realiza o disparo do próximo lead da fila ou do lead alvo solicitado
  const nextLead = targetLeadId 
    ? (leads.find(l => l.id === targetLeadId) || pendingLeads.find(l => l.id === targetLeadId) || pendingLeads[0])
    : pendingLeads[0];

  if (!nextLead) {
    return {
      executed: false,
      pendingInQueue: pendingLeads.length,
      message: 'Nenhum lead disponível para disparo no momento.'
    };
  }

  if (targetLeadId && force) {
    // Forçar disparo explicitamente solicitado pelo operador para este lead
    removePhoneFromBlacklist(nextLead.phone);
    await clearWhatsAppQueue(nextLead.phone).catch(() => {});
  } else if (nextLead.status !== 'pending' || nextLead.dispatched_at || isBlacklistedPhone(nextLead.phone)) {
    return {
      executed: false,
      pendingInQueue: pendingLeads.length,
      message: 'Lead já foi disparado, não está mais pendente ou foi excluído.'
    };
  }

  const messageToSend = formatInitialMessage(settings.initial_message_template, nextLead);
  const nowIso = new Date().toISOString();

  // Trava imediata em memória e banco de dados (por ID) para mover imediatamente de "Na fila" -> "Disparado" e NUNCA disparar duas vezes
  nextLead.status = 'sent';
  nextLead.dispatched_at = nowIso;
  await updateAutomationLead(
    nextLead.phone,
    {
      status: 'sent',
      dispatched_at: nowIso
    },
    nextLead.id
  );

  await addAutomationLog('dispatch', `✉️ Enviando disparo automático para ${nextLead.company_name} (${nextLead.phone})...`, nextLead.phone);

  const charCount = messageToSend.length;
  const estimatedSec = Math.max(15, Math.min(60, Math.round(charCount * 0.25)));
  await persistCurrentlyTyping({
    phone: nextLead.phone,
    company_name: nextLead.company_name,
    started_at: nowIso,
    estimated_duration_sec: estimatedSec,
    message_preview: messageToSend.slice(0, 80)
  });

  let anyBubbleSent = false;

  try {
    const sendResult = await sendWhatsAppHumanBubbles(
      {
        phone: nextLead.phone,
        message: messageToSend,
        is_reply: false
      },
      async (bubbleText, index, total) => {
        anyBubbleSent = true;
        await addAutomationMessage(nextLead.phone, 'outbound', 'ai', bubbleText);
        await addAutomationLog('dispatch', `🚀 Disparo inicial [${index + 1}/${total}] enviado para ${nextLead.company_name}: "${bubbleText}"`, nextLead.phone);
      }
    );

    const deliveredAny = Boolean(
      sendResult.success ||
      sendResult.queued ||
      (sendResult.bubbles_sent && sendResult.bubbles_sent > 0) ||
      anyBubbleSent
    );

    if (deliveredAny) {
      gAuto.__lastFailedDispatchTimestamp = 0;

      // Reforça a persistência de status = 'sent' (Disparado) por ID
      nextLead.status = 'sent';
      nextLead.dispatched_at = nowIso;
      await updateAutomationLead(
        nextLead.phone,
        {
          status: 'sent',
          dispatched_at: nowIso
        },
        nextLead.id
      );

      const todayStr = getBrazilDateParts().dateStr;
      if (gAuto.__dispatchedTodayDate !== todayStr || !(gAuto.__dispatchedTodayPhones instanceof Set)) {
        gAuto.__dispatchedTodayDate = todayStr;
        gAuto.__dispatchedTodayPhones = new Set<string>();
      }
      gAuto.__dispatchedTodayPhones.add(cleanPhoneDigits(nextLead.phone));

      const rec = await recordDispatchSchedule(nextLead.phone, nextLead.company_name, settings);
      const partialNote = sendResult.partial_send ? ' (1º balão entregue; 2º balão ignorado por limite temporário)' : '';
      await addAutomationLog(
        'dispatch',
        `✅ Disparo ${metrics.dispatchedToday + 1}/${dailyTarget} efetuado para ${nextLead.company_name}${partialNote}. Status movido para DISPARADO (aguardando resposta). Próximo disparo em ${rec.interval_mins} min.`,
        nextLead.phone
      );

      return {
        executed: true,
        actionTaken: searchedCount > 0 ? 'searched_and_dispatched' : 'dispatched_only',
        minedCount: searchedCount,
        pendingInQueue: Math.max(0, pendingLeads.length - 1),
        message: `Disparo ${metrics.dispatchedToday + 1}/${dailyTarget} efetuado para ${nextLead.company_name}! Movido para Disparado (aguardando resposta). Próximo disparo em ${rec.interval_mins} min.`,
        leadDispatched: { ...nextLead, status: 'sent', dispatched_at: nowIso }
      };
    } else {
      gAuto.__lastFailedDispatchTimestamp = Date.now();
      if (gAuto.__dispatchedTodayPhones instanceof Set) {
        gAuto.__dispatchedTodayPhones.delete(cleanPhoneDigits(nextLead.phone));
      }
      // Só devolve para 'pending' se NENHUM balão foi enviado/enfileirado
      nextLead.status = 'pending';
      nextLead.dispatched_at = undefined;
      await updateAutomationLead(
        nextLead.phone,
        {
          status: 'pending',
          dispatched_at: null as any
        },
        nextLead.id
      );
      await addAutomationLog('error', `Falha ao disparar para ${nextLead.company_name}: ${sendResult.error || sendResult.message || 'Erro no WhatsApp Service'}`, nextLead.phone);
      return {
        executed: false,
        pendingInQueue: pendingLeads.length,
        message: `Erro no serviço WhatsApp: ${sendResult.error || sendResult.message}`
      };
    }
  } catch (sendErr: any) {
    if (anyBubbleSent) {
      // Ao menos o 1º balão já foi enviado ao cliente: mantém como 'sent' (Disparado) para nunca reenviar duplicado!
      nextLead.status = 'sent';
      nextLead.dispatched_at = nowIso;
      await updateAutomationLead(
        nextLead.phone,
        {
          status: 'sent',
          dispatched_at: nowIso
        },
        nextLead.id
      );
      await recordDispatchSchedule(nextLead.phone, nextLead.company_name, settings).catch(() => {});
      await addAutomationLog(
        'dispatch',
        `⚠️ Disparo parcial efetuado para ${nextLead.company_name} (status mantido como DISPARADO para evitar duplicidade): ${sendErr.message}`,
        nextLead.phone
      );
      return {
        executed: true,
        actionTaken: searchedCount > 0 ? 'searched_and_dispatched' : 'dispatched_only',
        minedCount: searchedCount,
        pendingInQueue: Math.max(0, pendingLeads.length - 1),
        message: `Mensagem enviada para ${nextLead.company_name} e movida para Disparado.`,
        leadDispatched: { ...nextLead, status: 'sent', dispatched_at: nowIso }
      };
    }

    gAuto.__lastFailedDispatchTimestamp = Date.now();
    if (gAuto.__dispatchedTodayPhones instanceof Set) {
      gAuto.__dispatchedTodayPhones.delete(cleanPhoneDigits(nextLead.phone));
    }
    nextLead.status = 'pending';
    nextLead.dispatched_at = undefined;
    await updateAutomationLead(
      nextLead.phone,
      {
        status: 'pending',
        dispatched_at: null as any
      },
      nextLead.id
    );
    await addAutomationLog('error', `Erro na conexão com WhatsApp Service: ${sendErr.message}`, nextLead.phone);
    return {
      executed: false,
      pendingInQueue: pendingLeads.length,
      message: `Falha de conexão com o WhatsApp: ${sendErr.message}`
    };
  } finally {
    await persistCurrentlyTyping(null);
  }
}

/**
 * Motor autônomo em segundo plano (Server Background Worker)
 * Monitora continuamente o agendamento, mantém a fila preenchida até a meta diária configurada
 * e executa o disparo pontualmente assim que o contador atinge zero, sem depender de abrir o app.
 */
export function ensureAutomationWorkerRunning() {
  if (gAuto.__automationWorkerTimer) return;

  console.log('[Automation Worker] 🚀 Inicializando motor autônomo 24/7 de mineração, disparos e escuta de IA...');
  gAuto.__automationWorkerTimer = setInterval(async () => {
    if (gAuto.__isAutomationWorkerExecuting) return;
    try {
      gAuto.__isAutomationWorkerExecuting = true;

      // 1. Sincroniza mensagens recebidas (inbound) do microserviço WhatsApp (mesmo com robô de prospecção pausado)
      try {
        const { syncInboundWhatsAppMessages } = await import('./aiSdr');
        await syncInboundWhatsAppMessages();
      } catch {
        // Ignora silenciosamente se microserviço estiver offline
      }

      // 2. Avalia próximo disparo ativo ou mineração de prospecção
      const settings = await getAutomationSettings();
      if (!settings.is_active) {
        return;
      }

      await loadPersistedDispatchSchedule().catch(() => null);
      const leads = await getAutomationLeads();
      const metrics = await getAutomationMetrics(leads);
      const schedule = calculateNextDispatchSchedule(settings, leads, metrics);
      const dailyTarget = Math.max(1, Number(settings.daily_limit) || 10);
      const pendingCount = leads.filter(l => l.status === 'pending' && !isBlacklistedPhone(l.phone)).length;
      const deficitForToday = Math.max(0, dailyTarget - metrics.dispatchedToday - pendingCount);
      
      // Se estiver pronto para disparar, fila vazia na janela ativa, ou o contador zerou
      if (
        schedule.status === 'ready_now' ||
        schedule.status === 'queue_empty' ||
        (schedule.status === 'active' && schedule.countdown_seconds <= 0)
      ) {
        const result = await runAutomationCycle(false);
        if (result.executed) {
          console.log(`[Automation Worker] ✅ Ação automática efetuada: ${result.message}`);
        }
      } else if (
        schedule.status === 'active' &&
        schedule.is_window_active &&
        deficitForToday > 0 &&
        Date.now() - (gAuto.__lastAutoTopUpAt || 0) >= 20000
      ) {
        // Mesmo durante o intervalo anti-ban entre disparos, completa a fila automaticamente até a meta configurada!
        gAuto.__lastAutoTopUpAt = Date.now();
        const topUp = await runAutomationCycle({ force: false, mineOnly: true });
        if (topUp.executed) {
          console.log(`[Automation Worker] 🔍 Fila reabastecida automaticamente: ${topUp.message}`);
        }
      }
    } catch (err: any) {
      console.error('[Automation Worker] Erro no ciclo de disparo:', err?.message || err);
    } finally {
      gAuto.__isAutomationWorkerExecuting = false;
    }
  }, 4000);
}

// Inicializa automaticamente no carregamento do módulo no servidor
if (typeof window === 'undefined') {
  ensureAutomationWorkerRunning();
}


