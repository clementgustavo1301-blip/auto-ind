import { randomUUID } from 'crypto';
import { supabase } from './supabase';
import {
  AILearnedInsight,
  AILearningState,
  AILearningSummary,
  AutomationLead,
  AutomationMessage,
  AutomationProfileId,
  CityPerformanceStats,
  Lead,
  SegmentPerformanceStats
} from '@/types';

const LEARNING_LOG_KEY = '__ai_learning_state__';

const DEFAULT_LEARNING_STATE: AILearningState = {
  totalInteractionsAnalyzed: 0,
  learnedInsights: [],
  humanStyleExamples: [],
  queryVariantCursor: {},
  exhaustedCombos: {},
  segmentBoosts: {},
  keywordBoosts: {},
  updated_at: new Date().toISOString()
};

const gLearn = globalThis as unknown as {
  __aiLearningState?: AILearningState;
  __aiLearningLoaded?: boolean;
  __aiLearningLastSavedAt?: number;
};

/**
 * Dicionário de expansões inteligentes de busca para o perfil Gustavo (Tech & Design Studio)
 * Cada variação explora sub-nichos de alto ticket no Google Maps para nunca repetir a mesma busca rasa.
 */
const GUSTAVO_QUERY_EXPANSIONS: Record<string, string[]> = {
  'clinica medica e odontologica': [
    'Clínica Odontológica e Implantes',
    'Clínica Médica e Especialidades',
    'Clínica de Dermatologia e Estética Médica',
    'Consultório Odontológico e Ortodontia',
    'Clínica Ortopédica e Reabilitação',
    'Clínica de Olhos e Oftalmologia'
  ],
  'escritorio de advocacia': [
    'Escritório de Advocacia',
    'Advocacia Empresarial e Tributária',
    'Advogado Trabalhista e Previdenciário',
    'Sociedade de Advogados',
    'Advocacia Cível e Imobiliária'
  ],
  'imobiliaria e construtora': [
    'Imobiliária e Negócios Imobiliários',
    'Construtora e Incorporadora',
    'Imobiliária de Alto Padrão',
    'Loteadora e Empreendimentos Imobiliários',
    'Construtora de Obras Comerciais'
  ],
  'arquitetura e engenharia': [
    'Escritório de Arquitetura e Interiores',
    'Empresa de Engenharia Civil e Projetos',
    'Arquitetura Comercial e Corporativa',
    'Engenharia Elétrica e Automação Predial'
  ],
  'contabilidade e consultoria': [
    'Escritório de Contabilidade',
    'Contabilidade Empresarial e Fiscal',
    'Assessoria Contábil e Tributária',
    'Consultoria Contábil e Financeira'
  ],
  'consultoria empresarial': [
    'Consultoria Empresarial e Gestão',
    'Consultoria de Negócios e Estratégia',
    'Assessoria Empresarial e Treinamentos',
    'Consultoria de RH e Recrutamento'
  ],
  'industria e distribuidora': [
    'Distribuidora Atacadista',
    'Indústria e Fábrica',
    'Fornecedor de Equipamentos Comerciais',
    'Distribuidora de Produtos e Suprimentos'
  ]
};

/**
 * Dicionário de expansões inteligentes de busca para o perfil Gustavo EcoPrev (Direito Trabalhista)
 * Focado em advogados e escritórios trabalhistas/previdenciários com potencial uso de perícia médica documental.
 */
const GUSTAVO_ECOPREV_QUERY_EXPANSIONS: Record<string, string[]> = {
  'advogado trabalhista': [
    'Advogado Trabalhista',
    'Escritório de Advocacia Trabalhista',
    'Advogado Especialista em Direito do Trabalho',
    'Advocacia Trabalhista e Acidente de Trabalho',
    'Advogado Trabalhista e Previdenciário'
  ],
  'escritorio de direito trabalhista': [
    'Escritório de Direito Trabalhista',
    'Sociedade de Advogados Trabalhistas',
    'Escritório de Advocacia Trabalhista',
    'Banca Trabalhista e Previdenciária',
    'Advocacia Especializada em Direito do Trabalho'
  ],
  'advocacia trabalhista e previdenciaria': [
    'Advocacia Trabalhista e Previdenciária',
    'Advogado Previdenciário e Trabalhista',
    'Escritório de Direito Previdenciário e INSS',
    'Advocacia de Benefício por Incapacidade e Trabalhista',
    'Advogado Especialista em INSS e Trabalho'
  ],
  'advogado de acidente de trabalho': [
    'Advogado de Acidente de Trabalho',
    'Advogado Doença Ocupacional',
    'Advocacia Indenização Acidente de Trabalho',
    'Escritório de Direito Trabalhista e Acidentes',
    'Advogado Insalubridade Periculosidade e Acidente'
  ],
  'escritorio de advocacia trabalhista': [
    'Escritório de Advocacia Trabalhista',
    'Advogados Trabalhistas Especialistas',
    'Escritório Jurídico Trabalhista',
    'Sociedade de Advogados Direito do Trabalho',
    'Advocacia Trabalhista e Reclamatória'
  ],
  'advocacia trabalhista empresarial': [
    'Advocacia Trabalhista Empresarial',
    'Advogado Trabalhista Patronal',
    'Assessoria Jurídica Trabalhista para Empresas',
    'Escritório Trabalhista Empresarial e Contencioso',
    'Consultoria Jurídica Trabalhista'
  ]
};

/**
 * Dicionário de expansões inteligentes de busca para o perfil Sérgio (Sal Industrial / LeadCore)
 * Focado em processos produtivos reais que consomem toneladas de sal (NaCl) por mês.
 */
const SERGIO_QUERY_EXPANSIONS: Record<string, string[]> = {
  'fazenda de gado': [
    'Fazenda de Gado',
    'Fazenda de Pecuária Bovina',
    'Criação de Gado de Corte',
    'Fazenda Nelore e Gado',
    'Fazenda e Agropecuária Boi'
  ],
  'pecuaria de corte e leite': [
    'Pecuária de Corte',
    'Fazenda de Gado Leiteiro',
    'Produtor Rural Pecuária Bovina',
    'Criação de Bovinos e Leite',
    'Sindicato Rural e Pecuaristas'
  ],
  'confinamento bovino': [
    'Confinamento de Gado',
    'Confinamento Bovino',
    'Engorda de Boi e Confinamento',
    'Fazenda de Engorda de Gado',
    'Leilão de Gado e Pecuária'
  ],
  'fazenda agropecuaria': [
    'Fazenda Agropecuária',
    'Estância e Fazenda de Gado',
    'Agronegócio e Pecuária Bovina',
    'Fazenda de Criação de Animais',
    'Grupo Agropecuário Pecuária'
  ],
  'criacao de gado e haras': [
    'Haras e Criação de Cavalos',
    'Fazenda e Haras',
    'Criação de Gado e Equinos',
    'Rancho e Criação de Animais',
    'Fazenda Criatório de Bovinos e Ovinos'
  ],
  'casa agropecuaria e nutricao animal': [
    'Casa Agropecuária e Sal Mineral',
    'Loja Agropecuária Ração e Sal',
    'Distribuidora de Nutrição Animal e Sal Mineral',
    'Cooperativa Agropecuária e Pecuária',
    'Produtos Agropecuários para Gado'
  ],
  'fabrica de racao e sal mineral': [
    'Fábrica de Ração e Nutrição Animal',
    'Indústria de Suplementos Minerais para Gado',
    'Fábrica de Sal Mineral e Proteinado',
    'Nutrição Bovina e Suplementação Animal'
  ],
  'tratamento de agua': [
    'Estação de Tratamento de Água e Efluentes',
    'Empresa de Tratamento de Água Industrial',
    'Saneamento e Tratamento de Efluentes Industriais',
    'Equipamentos e Produtos para Tratamento de Água',
    'Manutenção de Caldeiras e Abrandadores de Água'
  ],
  'laticinios': [
    'Indústria de Laticínios',
    'Fábrica de Queijos e Laticínios',
    'Beneficiamento de Leite e Derivados',
    'Cooperativa de Laticínios e Queijaria'
  ],
  'industria quimica': [
    'Indústria Química',
    'Fábrica de Produtos de Limpeza e Saneantes',
    'Fabricação de Detergentes e Sabões Industriais',
    'Fábrica de Cloro Hipoclorito e Produtos Químicos',
    'Indústria de Insumos Químicos'
  ],
  'curtume': [
    'Curtume e Beneficiamento de Couro',
    'Indústria de Couros e Peles',
    'Curtimento e Processamento de Couro'
  ],
  'textil': [
    'Tinturaria e Beneficiamento Têxtil',
    'Indústria Têxtil e Tecelagem',
    'Fábrica de Tecidos e Malharia Industrial',
    'Lavanderia e Tingimento Industrial'
  ],
  'frigorifico': [
    'Frigorífico e Abatedouro',
    'Indústria de Processamento de Carnes',
    'Fábrica de Embutidos e Charqueada',
    'Beneficiamento de Pescados e Frigorífico'
  ],
  'nutricao animal': [
    'Fábrica de Ração e Nutrição Animal',
    'Indústria de Suplementos Minerais para Gado',
    'Fábrica de Sal Mineral e Ração'
  ]
};

function normalizeKey(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeLearningState(raw?: Partial<AILearningState> | null): AILearningState {
  const base = gLearn.__aiLearningState || DEFAULT_LEARNING_STATE;
  return {
    totalInteractionsAnalyzed: Number(raw?.totalInteractionsAnalyzed ?? base.totalInteractionsAnalyzed ?? 0),
    learnedInsights: Array.isArray(raw?.learnedInsights)
      ? raw!.learnedInsights.slice(0, 120)
      : (Array.isArray(base.learnedInsights) ? base.learnedInsights.slice(0, 120) : []),
    humanStyleExamples: Array.isArray(raw?.humanStyleExamples)
      ? raw!.humanStyleExamples.slice(0, 50)
      : (Array.isArray(base.humanStyleExamples) ? base.humanStyleExamples.slice(0, 50) : []),
    queryVariantCursor: raw?.queryVariantCursor && typeof raw.queryVariantCursor === 'object'
      ? { ...base.queryVariantCursor, ...raw.queryVariantCursor }
      : { ...base.queryVariantCursor },
    exhaustedCombos: raw?.exhaustedCombos && typeof raw.exhaustedCombos === 'object'
      ? { ...base.exhaustedCombos, ...raw.exhaustedCombos }
      : { ...base.exhaustedCombos },
    segmentBoosts: raw?.segmentBoosts && typeof raw.segmentBoosts === 'object'
      ? { ...base.segmentBoosts, ...raw.segmentBoosts }
      : { ...base.segmentBoosts },
    keywordBoosts: raw?.keywordBoosts && typeof raw.keywordBoosts === 'object'
      ? { ...base.keywordBoosts, ...raw.keywordBoosts }
      : { ...base.keywordBoosts },
    updated_at: raw?.updated_at || new Date().toISOString()
  };
}

/**
 * Carrega o estado de aprendizado contínuo (memória ou snapshot no Supabase)
 */
export async function getAILearningState(): Promise<AILearningState> {
  if (gLearn.__aiLearningState && gLearn.__aiLearningLastSavedAt && Date.now() - gLearn.__aiLearningLastSavedAt < 5000) {
    return gLearn.__aiLearningState;
  }

  if (supabase && !gLearn.__aiLearningLoaded) {
    try {
      const { data, error } = await supabase
        .from('automation_logs')
        .select('details')
        .eq('lead_phone', LEARNING_LOG_KEY)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data?.details) {
        const parsed = JSON.parse(data.details) as Partial<AILearningState>;
        gLearn.__aiLearningState = sanitizeLearningState(parsed);
        gLearn.__aiLearningLoaded = true;
        return gLearn.__aiLearningState;
      }
      gLearn.__aiLearningLoaded = true;
    } catch {
      // Fallback para memória
    }
  }

  if (!gLearn.__aiLearningState) {
    gLearn.__aiLearningState = sanitizeLearningState(DEFAULT_LEARNING_STATE);
  }
  return gLearn.__aiLearningState;
}

/**
 * Persiste o estado de aprendizado contínuo no Supabase e em memória
 */
export async function saveAILearningState(state: AILearningState): Promise<AILearningState> {
  const clean = sanitizeLearningState({
    ...state,
    updated_at: new Date().toISOString()
  });
  gLearn.__aiLearningState = clean;
  gLearn.__aiLearningLoaded = true;
  gLearn.__aiLearningLastSavedAt = Date.now();

  if (supabase) {
    try {
      await supabase.from('automation_logs').delete().eq('lead_phone', LEARNING_LOG_KEY);
      await supabase.from('automation_logs').insert([{
        event_type: 'system',
        details: JSON.stringify(clean),
        lead_phone: LEARNING_LOG_KEY
      }]);
    } catch {
      // Silencioso se offline
    }
  }

  return clean;
}

/**
 * Extrai palavras-chave relevantes do nome/segmento de um lead para aprender padrões de conversão
 */
function extractDomainKeywords(lead: AutomationLead): string[] {
  const raw = `${lead.company_name || ''} ${lead.segment || ''}`;
  const stopWords = new Set([
    'ltda', 'me', 'epp', 'eireli', 'sa', 'comercio', 'servicos', 'empresa', 'grupo',
    'brasil', 'sao', 'paulo', 'de', 'da', 'do', 'dos', 'das', 'e', 'em', 'para', 'com'
  ]);
  return normalizeKey(raw)
    .split(' ')
    .filter(w => w.length >= 4 && !stopWords.has(w))
    .slice(0, 6);
}

/**
 * Registra aprendizado automático a partir de uma interação real com um cliente no WhatsApp
 */
export async function recordClientInteractionLearning(params: {
  profile: AutomationProfileId;
  lead: AutomationLead;
  incomingText: string;
  aiReply: string;
  history: AutomationMessage[];
  outcome: 'qualified' | 'disqualified' | 'chatting';
  notes?: string;
}): Promise<void> {
  const { profile, lead, incomingText, aiReply, history, outcome, notes } = params;
  const trimmedIncoming = (incomingText || '').trim();
  if (!trimmedIncoming || trimmedIncoming.length < 2) return;

  const state = await getAILearningState();
  state.totalInteractionsAnalyzed += 1;

  const segment = lead.segment || (
    profile === 'sergio'
      ? 'Indústria'
      : profile === 'gustavo_ecoprev'
        ? 'Advocacia Trabalhista'
        : 'Empresa Local'
  );
  const segKey = `${profile}:${normalizeKey(segment)}`;
  const lastOutboundBeforeThis = [...history]
    .reverse()
    .find(m => m.direction === 'outbound')?.content || '';

  // 1. Se o cliente QUALIFICOU: aprende o que gerou a conversão!
  if (outcome === 'qualified') {
    state.segmentBoosts[segKey] = (state.segmentBoosts[segKey] || 0) + 15;
    for (const kw of extractDomainKeywords(lead)) {
      const kwKey = `${profile}:${kw}`;
      state.keywordBoosts[kwKey] = Math.min(40, (state.keywordBoosts[kwKey] || 0) + 8);
    }

    const lesson = profile === 'sergio'
      ? `Conversão em ${segment} (${lead.city || 'BR'}): cliente respondeu "${trimmedIncoming.slice(0, 90)}" após abordagem sobre fornecimento de sal industrial.`
      : profile === 'gustavo_ecoprev'
        ? `Conversão em ${segment} (${lead.city || 'BR'}): cliente demonstrou interesse ("${trimmedIncoming.slice(0, 90)}") após apresentação do EcoPrev (perícia médica documental).`
        : `Conversão em ${segment} (${lead.city || 'BR'}): cliente demonstrou interesse ("${trimmedIncoming.slice(0, 90)}") após abordagem consultiva digital.`;

    const isDuplicate = state.learnedInsights.some(
      i => i.type === 'winning_dialog' && normalizeKey(i.clientMessage) === normalizeKey(trimmedIncoming)
    );

    if (!isDuplicate) {
      state.learnedInsights.unshift({
        id: randomUUID(),
        profile,
        type: 'winning_dialog',
        segment,
        city: lead.city,
        clientMessage: trimmedIncoming.slice(0, 180),
        effectiveResponse: lastOutboundBeforeThis.slice(0, 240),
        lesson,
        outcome: 'qualified',
        created_at: new Date().toISOString()
      });
    }
  }

  // 2. Se o cliente DESQUALIFICOU: aprende a objeção real do segmento e ajusta pesos de mineração
  else if (outcome === 'disqualified') {
    const normMsg = normalizeKey(trimmedIncoming);
    const noSaltUse =
      normMsg.includes('nao usamos') ||
      normMsg.includes('nao utilizamos') ||
      normMsg.includes('nao consome') ||
      normMsg.includes('nao trabalhamos com sal');

    if (profile === 'sergio' && noSaltUse) {
      state.segmentBoosts[segKey] = Math.max(-30, (state.segmentBoosts[segKey] || 0) - 8);
      for (const kw of extractDomainKeywords(lead)) {
        const kwKey = `${profile}:${kw}`;
        state.keywordBoosts[kwKey] = Math.max(-25, (state.keywordBoosts[kwKey] || 0) - 5);
      }
    } else {
      state.segmentBoosts[segKey] = Math.max(-20, (state.segmentBoosts[segKey] || 0) - 3);
    }

    const objectionLesson = notes || `Objeção mapeada em ${segment}: "${trimmedIncoming.slice(0, 100)}"`;
    const isDuplicateObj = state.learnedInsights.some(
      i => i.type === 'objection_pattern' && normalizeKey(i.clientMessage) === normalizeKey(trimmedIncoming)
    );

    if (!isDuplicateObj && trimmedIncoming.length > 6) {
      state.learnedInsights.unshift({
        id: randomUUID(),
        profile,
        type: 'objection_pattern',
        segment,
        city: lead.city,
        clientMessage: trimmedIncoming.slice(0, 180),
        effectiveResponse: aiReply.slice(0, 220),
        lesson: objectionLesson,
        outcome: 'disqualified',
        created_at: new Date().toISOString()
      });
    }
  }

  // 3. Se está em CONVERSA (chatting) e fez uma pergunta relevante: aprende a dúvida do nicho
  else if (outcome === 'chatting') {
    state.segmentBoosts[segKey] = (state.segmentBoosts[segKey] || 0) + 4;
    const isQuestion =
      trimmedIncoming.includes('?') ||
      /\b(como|qual|quais|quanto|onde|quem|funciona|entrega|minimo|site|sistema|sal|tipo|laudo|parecer|pericia|perito|ecoprev|ecoclinic|prazo|valor|preco|plano|cid|nexo|credenciamento)\b/i.test(trimmedIncoming);

    if (isQuestion && trimmedIncoming.length >= 8) {
      const isDuplicateQ = state.learnedInsights.some(
        i => i.type === 'segment_insight' && normalizeKey(i.clientMessage) === normalizeKey(trimmedIncoming)
      );
      if (!isDuplicateQ) {
        state.learnedInsights.unshift({
          id: randomUUID(),
          profile,
          type: 'segment_insight',
          segment,
          city: lead.city,
          clientMessage: trimmedIncoming.slice(0, 180),
          effectiveResponse: aiReply.slice(0, 240),
          lesson: `Dúvida frequente no nicho ${segment}: "${trimmedIncoming.slice(0, 90)}"`,
          outcome: 'chatting',
          created_at: new Date().toISOString()
        });
      }
    }
  }

  await saveAILearningState(state);
}

/**
 * Aprende automaticamente com as mensagens que o operador humano (Gustavo ou Sérgio) envia manualmente no chat!
 * Isso faz a IA imitar cada vez mais o vocabulário, a abordagem e o jeito real do operador atender.
 */
export async function recordHumanTakeoverLearning(params: {
  profile: AutomationProfileId;
  lead?: AutomationLead | null;
  humanMessage: string;
  recentMessages: AutomationMessage[];
}): Promise<void> {
  const { profile, lead, humanMessage, recentMessages } = params;
  const cleanHuman = (humanMessage || '').trim();
  if (!cleanHuman || cleanHuman.length < 10) return;

  const lastLeadMsg = [...recentMessages]
    .reverse()
    .find(m => m.direction === 'inbound')?.content || 'Cliente demonstrou interesse / iniciou conversa';

  const state = await getAILearningState();
  const segment = lead?.segment || (
    profile === 'sergio'
      ? 'Indústria'
      : profile === 'gustavo_ecoprev'
        ? 'Advocacia Trabalhista'
        : 'Geral'
  );

  const alreadyRecorded = state.humanStyleExamples.some(
    ex => normalizeKey(ex.humanReply) === normalizeKey(cleanHuman)
  );

  if (!alreadyRecorded) {
    state.humanStyleExamples.unshift({
      id: randomUUID(),
      profile,
      segment,
      leadQuestion: lastLeadMsg.slice(0, 160),
      humanReply: cleanHuman.slice(0, 280),
      created_at: new Date().toISOString()
    });

    state.learnedInsights.unshift({
      id: randomUUID(),
      profile,
      type: 'human_style',
      segment,
      city: lead?.city,
      clientMessage: lastLeadMsg.slice(0, 160),
      effectiveResponse: cleanHuman.slice(0, 260),
      lesson: `Estilo aprendido com ${profile === 'sergio' ? 'Sérgio' : 'Gustavo'} ao atender ${lead?.company_name || segment}: "${cleanHuman.slice(0, 100)}"`,
      outcome: 'human_takeover',
      created_at: new Date().toISOString()
    });

    state.totalInteractionsAnalyzed += 1;
    await saveAILearningState(state);
  }
}

/**
 * Permite ao operador ensinar uma diretriz ou regra permanente para a IA direto pelo painel
 */
export async function addCustomLearnedRule(params: {
  profile: AutomationProfileId;
  segment?: string;
  lesson: string;
  effectiveResponse?: string;
}): Promise<AILearnedInsight> {
  const state = await getAILearningState();
  const insight: AILearnedInsight = {
    id: randomUUID(),
    profile: params.profile,
    type: 'custom_rule',
    segment: params.segment?.trim() || 'Todos os segmentos',
    clientMessage: 'Diretriz ensinada pelo operador',
    effectiveResponse: params.effectiveResponse?.trim(),
    lesson: params.lesson.trim(),
    outcome: 'qualified',
    created_at: new Date().toISOString()
  };

  state.learnedInsights.unshift(insight);
  state.totalInteractionsAnalyzed += 1;
  await saveAILearningState(state);
  return insight;
}

/**
 * Remove um insight aprendido específico
 */
export async function deleteLearnedInsight(id: string): Promise<boolean> {
  const state = await getAILearningState();
  const initialLen = state.learnedInsights.length;
  state.learnedInsights = state.learnedInsights.filter(i => i.id !== id);
  state.humanStyleExamples = state.humanStyleExamples.filter(e => e.id !== id);
  if (state.learnedInsights.length !== initialLen) {
    await saveAILearningState(state);
    return true;
  }
  return false;
}

/**
 * Constrói o bloco de Memória Evolutiva seguro para injetar no prompt da IA (Gemini/OpenAI/Groq).
 * Injeta apenas diretrizes explícitas do operador e exemplos de tom sanitizados (sem preços/números/padrões antigos de qualificação prematura)
 * para evitar alucinação e vazamento de contexto entre leads.
 */
export async function buildEvolutionaryPromptContext(
  profile: AutomationProfileId,
  _lead?: AutomationLead
): Promise<string> {
  void _lead;
  const state = await getAILearningState();
  const profileInsights = state.learnedInsights.filter(i => i.profile === profile);

  // 1. Diretrizes ensinadas manualmente pelo operador (alta confiança)
  const customRules = profileInsights
    .filter(i => i.type === 'custom_rule')
    .slice(0, 6);

  // 2. Exemplos curtos de tom do operador humano (sanitizados: sem R$, valores numéricos ou links de outros leads)
  const humanExamples = state.humanStyleExamples
    .filter(e => {
      if (e.profile !== profile) return false;
      const reply = (e.humanReply || '').trim();
      if (reply.length < 12 || reply.length > 180) return false;
      if (/r\$|\d{3,}|http/i.test(reply)) return false;
      return true;
    })
    .slice(0, 2);

  const sections: string[] = [];

  if (customRules.length > 0) {
    sections.push(
      `DIRETRIZES ENSINADAS PELO OPERADOR (SIGA SEMPRE):\n` +
      customRules.map(r => `- [${r.segment}]: ${r.lesson}${r.effectiveResponse ? ` -> Exemplo: "${r.effectiveResponse}"` : ''}`).join('\n')
    );
  }

  if (humanExamples.length > 0) {
    sections.push(
      `REFERÊNCIA DE TOM DO OPERADOR (${profile === 'sergio' ? 'SÉRGIO' : 'GUSTAVO'}) — USE APENAS COMO ESTILO, NUNCA COPIE DADOS OU FATOS DE OUTRAS CONVERSAS:\n` +
      humanExamples.map(ex => `- Exemplo de estilo: "${ex.humanReply}"`).join('\n')
    );
  }

  if (sections.length === 0) {
    return '';
  }

  return `\n🧠 DIRETRIZES DE MEMÓRIA DO PERFIL:\n${sections.join('\n\n')}\n`;
}

/**
 * Retorna a próxima variação inteligente de query para um segmento/cidade,
 * avançando o cursor automaticamente para que a mineração explore sub-nichos ricos sem se repetir.
 */
export async function expandSmartSearchQuery(
  profile: AutomationProfileId,
  baseSegment: string,
  city: string,
  advanceCursor = true
): Promise<{ expandedQuery: string; variantIndex: number; totalVariants: number }> {
  const state = await getAILearningState();
  const normSeg = normalizeKey(baseSegment);
  const dictionary = profile === 'sergio'
    ? SERGIO_QUERY_EXPANSIONS
    : profile === 'gustavo_ecoprev'
      ? GUSTAVO_ECOPREV_QUERY_EXPANSIONS
      : GUSTAVO_QUERY_EXPANSIONS;

  let variants: string[] | undefined = dictionary[normSeg];

  if (!variants) {
    const matchedKey = Object.keys(dictionary).find(k => normSeg.includes(k) || k.includes(normSeg));
    if (matchedKey) {
      variants = dictionary[matchedKey];
    }
  }

  if (!variants || variants.length === 0) {
    const isLivestockSeg = /\b(fazenda|gado|boi|bovino|pecuaria|confinamento|haras|agropecuaria|criacao|animal|animais|rancho|estancia|nelore|leite|mineral|racao)\b/.test(normSeg);
    variants = profile === 'sergio'
      ? (isLivestockSeg
          ? [
              baseSegment,
              `Fazenda e ${baseSegment}`,
              `Pecuária ${baseSegment}`,
              `Agropecuária e ${baseSegment}`
            ]
          : [
              `Indústria de ${baseSegment}`,
              `Fábrica de ${baseSegment}`,
              `${baseSegment} Industrial`,
              `Beneficiamento e ${baseSegment}`
            ])
      : profile === 'gustavo_ecoprev'
        ? [
            baseSegment,
            `Escritório de ${baseSegment}`,
            `Advogado especialista em ${baseSegment}`,
            `Advocacia ${baseSegment}`
          ]
        : [
            baseSegment,
            `Empresa de ${baseSegment}`,
            `Especialista em ${baseSegment}`,
            `Serviços de ${baseSegment}`
          ];
  }

  const cursorKey = `${profile}|${normSeg}|${normalizeKey(city)}`;
  const currentIdx = state.queryVariantCursor[cursorKey] || 0;
  const variantIndex = currentIdx % variants.length;
  const expandedQuery = variants[variantIndex];

  if (advanceCursor) {
    state.queryVariantCursor[cursorKey] = currentIdx + 1;
    await saveAILearningState(state);
  }

  return {
    expandedQuery,
    variantIndex,
    totalVariants: variants.length
  };
}

/**
 * Registra o resultado de uma varredura de mineração (quantos leads inéditos trouxe)
 * para aprender quais combinações (segmento + cidade) estão saturadas e quais são minas de ouro.
 */
export async function recordMiningOutcome(params: {
  profile: AutomationProfileId;
  segment: string;
  city: string;
  freshLeadsFound: number;
}): Promise<void> {
  const state = await getAILearningState();
  const comboKey = `${params.profile}|${normalizeKey(params.segment)}|${normalizeKey(params.city)}`;
  const prev = state.exhaustedCombos[comboKey] || { lastEmptyAt: 0, emptyStreak: 0, totalMined: 0 };

  if (params.freshLeadsFound === 0) {
    state.exhaustedCombos[comboKey] = {
      lastEmptyAt: Date.now(),
      emptyStreak: prev.emptyStreak + 1,
      totalMined: prev.totalMined
    };
  } else {
    state.exhaustedCombos[comboKey] = {
      lastEmptyAt: 0,
      emptyStreak: 0,
      totalMined: prev.totalMined + params.freshLeadsFound
    };
  }

  await saveAILearningState(state);
}

/**
 * Calcula estatísticas reais de conversão por Segmento e por Cidade para guiar a mineração adaptativa
 */
export async function computeAdaptivePerformance(
  profile: AutomationProfileId,
  leads: AutomationLead[],
  configuredSegments: string[],
  configuredCities: string[]
): Promise<{
  segmentStats: SegmentPerformanceStats[];
  cityStats: CityPerformanceStats[];
}> {
  const state = await getAILearningState();

  const allSegments = Array.from(new Set([
    ...configuredSegments,
    ...leads.map(l => l.segment).filter((s): s is string => Boolean(s))
  ]));

  const allCities = Array.from(new Set([
    ...configuredCities,
    ...leads.map(l => l.city).filter((c): c is string => Boolean(c))
  ]));

  const segmentStats: SegmentPerformanceStats[] = allSegments.map(seg => {
    const normSeg = normalizeKey(seg);
    const segLeads = leads.filter(l => normalizeKey(l.segment || '') === normSeg);
    const minedCount = segLeads.length;
    const dispatchedCount = segLeads.filter(l => l.status !== 'pending').length;
    const repliedCount = segLeads.filter(l => Boolean(l.last_reply_at) || l.status === 'chatting' || l.status === 'qualified' || l.status === 'disqualified').length;
    const qualifiedCount = segLeads.filter(l => l.status === 'qualified' || l.interest_level === 'high').length;
    const disqualifiedCount = segLeads.filter(l => l.status === 'disqualified').length;

    const replyRate = dispatchedCount > 0 ? Math.round((repliedCount / dispatchedCount) * 100) : 0;
    const qualificationRate = dispatchedCount > 0 ? Math.round((qualifiedCount / dispatchedCount) * 100) : 0;

    // Score adaptativo: Base 50 + Bônus por conversão real + Bônus de exploração para nichos pouco testados + Boost aprendido
    const learnedBoost = state.segmentBoosts[`${profile}:${normSeg}`] || 0;
    const explorationBonus = dispatchedCount < 3 ? 18 : 0;
    const conversionBonus = (qualifiedCount * 22) + (repliedCount * 8) - (disqualifiedCount * 4);
    const priorityScore = Math.max(10, Math.min(100, Math.round(50 + conversionBonus + explorationBonus + learnedBoost)));

    return {
      segment: seg,
      profile,
      minedCount,
      dispatchedCount,
      repliedCount,
      qualifiedCount,
      disqualifiedCount,
      replyRate,
      qualificationRate,
      priorityScore
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);

  const cityStats: CityPerformanceStats[] = allCities.map(city => {
    const normCity = normalizeKey(city.split(',')[0]);
    const cityLeads = leads.filter(l => normalizeKey((l.city || '').split(',')[0]) === normCity);
    const dispatchedCount = cityLeads.filter(l => l.status !== 'pending').length;
    const repliedCount = cityLeads.filter(l => Boolean(l.last_reply_at) || l.status === 'chatting' || l.status === 'qualified').length;
    const qualifiedCount = cityLeads.filter(l => l.status === 'qualified' || l.interest_level === 'high').length;

    const explorationBonus = dispatchedCount < 3 ? 15 : 0;
    const priorityScore = Math.max(10, Math.min(100, Math.round(50 + (qualifiedCount * 20) + (repliedCount * 7) + explorationBonus)));

    return {
      city,
      profile,
      dispatchedCount,
      repliedCount,
      qualifiedCount,
      priorityScore
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);

  return { segmentStats, cityStats };
}

/**
 * Seleciona de forma inteligente (Exploitation + Exploration + Anti-Saturação) o próximo (segmento, cidade, queryExpandida)
 * para a mineração automática do Sal ou do Gustavo.
 */
export async function selectNextSmartMiningTarget(params: {
  profile: AutomationProfileId;
  segments: string[];
  cities: string[];
  leads: AutomationLead[];
  triedInCurrentRun: Set<string>;
}): Promise<{
  segment: string;
  city: string;
  expandedQuery: string;
  variantIndex: number;
  reason: string;
}> {
  const { profile, segments, cities, leads, triedInCurrentRun } = params;
  const state = await getAILearningState();
  const { segmentStats, cityStats } = await computeAdaptivePerformance(profile, leads, segments, cities);

  const segScoreMap = new Map(segmentStats.map(s => [normalizeKey(s.segment), s.priorityScore]));
  const cityScoreMap = new Map(cityStats.map(c => [normalizeKey(c.city.split(',')[0]), c.priorityScore]));

  interface CandidateCombo {
    segment: string;
    city: string;
    score: number;
    comboKey: string;
  }

  const candidates: CandidateCombo[] = [];

  for (const seg of segments) {
    for (const city of cities) {
      const runKey = `${seg}|${city}`;
      if (triedInCurrentRun.has(runKey) && segments.length * cities.length > triedInCurrentRun.size) {
        continue;
      }

      const comboKey = `${profile}|${normalizeKey(seg)}|${normalizeKey(city)}`;
      const exhaustInfo = state.exhaustedCombos[comboKey];
      const segScore = segScoreMap.get(normalizeKey(seg)) ?? 55;
      const cityScore = cityScoreMap.get(normalizeKey(city.split(',')[0])) ?? 55;

      // Penaliza combinações que retornaram 0 leads recentemente para forçar rotação inteligente
      let saturationPenalty = 0;
      if (exhaustInfo && exhaustInfo.emptyStreak > 0) {
        const minsSinceEmpty = (Date.now() - exhaustInfo.lastEmptyAt) / 60000;
        if (minsSinceEmpty < 60) {
          saturationPenalty = exhaustInfo.emptyStreak * 35;
        } else {
          saturationPenalty = exhaustInfo.emptyStreak * 12;
        }
      }

      // Pequeno jitter randômico (0..12) para manter variedade saudável entre os melhores candidatos
      const jitter = Math.random() * 12;
      const finalScore = (segScore * 0.6) + (cityScore * 0.4) - saturationPenalty + jitter;

      candidates.push({
        segment: seg,
        city,
        score: finalScore,
        comboKey
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const chosen = candidates[0] || {
    segment: segments[0] || 'Indústria',
    city: cities[0] || 'São Paulo, SP',
    score: 50,
    comboKey: ''
  };

  const expansion = await expandSmartSearchQuery(profile, chosen.segment, chosen.city, true);

  return {
    segment: chosen.segment,
    city: chosen.city,
    expandedQuery: expansion.expandedQuery,
    variantIndex: expansion.variantIndex,
    reason: `Score adaptativo ${Math.round(chosen.score)} pts (Variação #${expansion.variantIndex + 1}: "${expansion.expandedQuery}")`
  };
}

/**
 * Calcula o Score de Oportunidade Digital para a mineração do Gustavo (Busca Local + Automação)
 * Aprende quais palavras-chave e perfis digitais mais convertem em clientes de Sites/SEO/Sistemas.
 */
export function computeAdaptiveGustavoScore(lead: Lead, state?: AILearningState): number {
  let score = 0;

  // 1. Sem site próprio = Maior oportunidade imediata de criação de site/landing page
  const web = (lead.website || '').toLowerCase();
  const hasOnlySocialOrDirectoryAsSite =
    web.includes('instagram.com') ||
    web.includes('facebook.com') ||
    web.includes('linktr.ee') ||
    web.includes('wa.me') ||
    web.includes('whatsapp.com') ||
    web.includes('solutudo') ||
    web.includes('guiamais');

  if (!web) {
    score += 45;
  } else if (hasOnlySocialOrDirectoryAsSite) {
    score += 40; // Usa Linktree/Instagram como site -> altíssima conversão para site profissional!
  } else {
    score += 20; // Já tem site -> oportunidade para SEO/GEO (ChatGPT/Google) e Sistemas Web
  }

  // 2. Tem WhatsApp móvel validado e Instagram ativo
  if (lead.whatsapp) score += 25;
  if (lead.instagram) score += 10;

  // 3. Bônus de sub-nichos de alto ticket para Gustavo (clínicas, médicos, advogados, construtoras, arquitetos, indústrias)
  const text = normalizeKey(`${lead.name} ${lead.category}`);
  const highTicketGustavoKeywords = [
    'clinica', 'odontolog', 'implante', 'medica', 'dermatolog', 'estetica', 'advocacia',
    'advogado', 'juridic', 'construtora', 'incorporadora', 'imobiliaria', 'arquitetura',
    'engenharia', 'contabilidade', 'contabil', 'consultoria', 'industria', 'distribuidora',
    'hospital', 'laboratorio'
  ];
  if (highTicketGustavoKeywords.some(kw => text.includes(kw))) {
    score += 15;
  }

  // 4. Bônus aprendido com conversões reais anteriores
  if (state) {
    const segBoost = state.segmentBoosts[`gustavo:${normalizeKey(lead.category)}`] || 0;
    score += Math.max(-15, Math.min(20, segBoost));
    for (const word of text.split(' ')) {
      if (word.length >= 4 && state.keywordBoosts[`gustavo:${word}`]) {
        score += Math.max(-10, Math.min(15, state.keywordBoosts[`gustavo:${word}`]));
      }
    }
  }

  return Math.max(0, Math.min(100, score));
}

/**
 * Calcula o Score de Fit para o perfil Gustavo EcoPrev (Advogados e Escritórios Trabalhistas/Previdenciários)
 * Não penaliza escritórios com site próprio — escritórios estruturados são leads prioritários para o EcoPrev.
 */
export function computeAdaptiveEcoPrevScore(lead: Lead, state?: AILearningState): number {
  let score = 0;
  const text = normalizeKey(`${lead.name} ${lead.category}`);

  const laborKeywords = [
    'trabalhist', 'trabalho', 'previdenci', 'inss', 'acidente', 'ocupacional', 'perici'
  ];
  const legalKeywords = [
    'advocacia', 'advogado', 'advogada', 'juridic', 'escritorio', 'sociedade de advogados', 'direito'
  ];
  const noiseKeywords = [
    'restaurante', 'oficina', 'mercado', 'padaria', 'farmacia', 'academia',
    'barbearia', 'salao', 'veterinaria', 'hotel', 'pousada', 'imobiliaria', 'clinica odontolog'
  ];

  const hasLabor = laborKeywords.some(kw => text.includes(kw));
  const hasLegal = legalKeywords.some(kw => text.includes(kw));

  if (hasLabor) score += 35;
  if (hasLegal) score += 25;
  if (lead.whatsapp) score += 25;
  if (lead.website) score += 10;
  if (lead.instagram) score += 5;

  if (!hasLabor && !hasLegal && noiseKeywords.some(kw => text.includes(kw))) {
    score -= 35;
  }

  if (state) {
    const segBoost = state.segmentBoosts[`gustavo_ecoprev:${normalizeKey(lead.category)}`] || 0;
    score += Math.max(-15, Math.min(20, segBoost));
    for (const word of text.split(' ')) {
      if (word.length >= 4 && state.keywordBoosts[`gustavo_ecoprev:${word}`]) {
        score += Math.max(-10, Math.min(15, state.keywordBoosts[`gustavo_ecoprev:${word}`]));
      }
    }
  }

  return Math.max(0, Math.min(100, score));
}

/**
 * Calcula o ajuste dinâmico de Score para a mineração de Sal Industrial (Sérgio)
 * baseado no histórico real de indústrias que qualificaram vs indústrias que disseram não usar sal.
 */
export function computeAdaptiveSaltBoost(textToAnalyze: string, state?: AILearningState): number {
  if (!state) return 0;
  const norm = normalizeKey(textToAnalyze);
  let boost = 0;

  for (const [key, val] of Object.entries(state.keywordBoosts)) {
    if (!key.startsWith('sergio:')) continue;
    const kw = key.replace('sergio:', '');
    if (kw.length >= 4 && norm.includes(kw)) {
      boost += val;
    }
  }

  return Math.max(-25, Math.min(25, boost));
}

/**
 * Gera o resumo executivo completo do Cérebro da IA & Inteligência de Mineração para exibir no Painel
 */
export async function getAILearningSummary(
  profile: AutomationProfileId,
  leads: AutomationLead[],
  configuredSegments: string[],
  configuredCities: string[]
): Promise<AILearningSummary> {
  const state = await getAILearningState();
  const { segmentStats, cityStats } = await computeAdaptivePerformance(profile, leads, configuredSegments, configuredCities);

  const profileInsights = state.learnedInsights.filter(i => i.profile === profile);
  const winningPatternsCount = profileInsights.filter(i => i.type === 'winning_dialog').length;
  const objectionsLearnedCount = profileInsights.filter(i => i.type === 'objection_pattern').length;
  const customRulesCount = profileInsights.filter(i => i.type === 'custom_rule').length;
  const humanStyleCount = state.humanStyleExamples.filter(e => e.profile === profile).length;

  // Nível de inteligência evolutivo (1 a 100%) baseado na bagagem acumulada + leads processados
  const historicalLeadsProcessed = leads.filter(l => l.status !== 'pending').length;
  const rawScore =
    15 +
    Math.min(35, state.totalInteractionsAnalyzed * 3) +
    Math.min(25, winningPatternsCount * 5) +
    Math.min(15, humanStyleCount * 5) +
    Math.min(10, historicalLeadsProcessed * 2);
  const intelligenceLevel = Math.min(100, Math.max(15, rawScore));

  const activeQueryExpansions = await Promise.all(
    configuredSegments.slice(0, 6).map(async seg => {
      const exp = await expandSmartSearchQuery(profile, seg, configuredCities[0] || 'São Paulo, SP', false);
      return {
        profile,
        baseSegment: seg,
        nextExpandedQuery: exp.expandedQuery,
        variantIndex: exp.variantIndex
      };
    })
  );

  return {
    intelligenceLevel,
    totalInteractionsAnalyzed: state.totalInteractionsAnalyzed + historicalLeadsProcessed,
    winningPatternsCount,
    humanStyleCount,
    objectionsLearnedCount,
    customRulesCount,
    recentInsights: profileInsights.slice(0, 15),
    topSegments: segmentStats.slice(0, 8),
    topCities: cityStats.slice(0, 6),
    activeQueryExpansions
  };
}
