import type { AutomationLead, AutomationProfileId } from '@/types';

export type CommercialCueType =
  | 'price_or_table'
  | 'quality_or_origin'
  | 'compare_supplier'
  | 'logistics_or_delivery'
  | 'opening_warmth';

export interface CommercialSkillProfilePlaybook {
  positioning: string;
  microProofs: string[];
  cues: Record<CommercialCueType, string>;
}

export const COMMERCIAL_SKILL_METADATA = {
  id: 'commercial-discrete-persuasion',
  name: 'Skill Comercial · Persuasão Discreta & Consultiva',
  principles: [
    'Nunca empurrar venda, nunca pressionar e nunca usar urgência falsa.',
    'Responder primeiro o que o cliente perguntou com simpatia e clareza.',
    'Usar no máximo 1 diferencial natural por mensagem (micro-prova de valor), sem textão.',
    'Usar linguagem leve de porta aberta ("se fizer sentido", "sem compromisso", "pra comparar").',
    'Respeitar qualquer recusa fechada imediatamente, despedindo-se com elegância e zero insistência.'
  ]
} as const;

const PROFILE_PLAYBOOKS: Record<AutomationProfileId, CommercialSkillProfilePlaybook> = {
  sergio: {
    positioning:
      'Fornecimento direto de sal marinho e sal mineral branco de Mossoró (RN) — grosso, industrial e para criação de gado, ensacado (25kg/30kg/50kg), Big Bag (1.000kg) e a granel.',
    microProofs: [
      'Origem nobre: Mossoró e o RN respondem por mais de 95% do sal marinho do Brasil — referência nacional em pureza e padrão.',
      'Altíssima pureza natural (evaporação solar): cristais limpos com baixíssimo teor de insolúveis/impurezas e alto teor de NaCl (96% a 99% no beneficiado).',
      'Alto valor nutricional para o rebanho: sal marinho / mineral branco natural, rico em sódio e cloro de ótima disponibilidade e traços naturais de cálcio, magnésio e potássio — melhor palatabilidade e aproveitamento no cocho.',
      'Compra direta da origem (sem atravessadores): padrão constante lote a lote, regularidade na entrega e condições comerciais mais enxutas.'
    ],
    cues: {
      price_or_table:
        'O cliente pediu preço/tabela: NÃO force venda nem invente valor. Mencione discretamente que, por sair direto de Mossoró (RN) sem atravessadores, o custo-benefício costuma valer muito a pena — e peça só o que falta (tipo, volume ou formato) pra montar a tabela certinha.',
      quality_or_origin:
        'O cliente perguntou sobre qualidade/pureza/origem/diferencial: encaixe com leveza 1 ou 2 fatos reais do sal de Mossoró (maior polo salineiro do Brasil com +95% da produção nacional; evaporação solar de altíssima pureza e baixíssima impureza; ótimo aproveitamento nutricional e palatabilidade pro gado ou desempenho industrial) sem parecer propaganda.',
      compare_supplier:
        'O cliente mencionou que já compra de outro fornecedor mas abriu brecha pra comparar: posicione de forma super discreta como uma cotação comparativa sem compromisso (ótimo ter uma opção direta de Mossoró com pureza e entrega constante no radar) e pergunte só o necessário.',
      logistics_or_delivery:
        'O cliente perguntou sobre logística/entrega/formato: tranquilize com naturalidade destacando constância e regularidade no envio direto de Mossoró (RN) para a região dele em ensacado (25kg/30kg/50kg), Big Bag (1.000kg) ou a granel.',
      opening_warmth:
        'Início de conversa: seja simpático, leve e sem pressão. Se couber naturalmente, cite em 1 frase curta a vantagem do sal marinho/mineral branco direto de Mossoró (alta pureza e entrega constante) e pergunte com leveza o que ele costuma usar.'
    }
  },
  gustavo_ecoprev: {
    positioning:
      'Parceria entre a clínica de medicina ocupacional Ecoclinic e escritórios trabalhistas para emissão de laudos periciais e previdenciários 100% online pelo EcoPrev.',
    microProofs: [
      'Médicos do trabalho especialistas analisam os exames e entregam o laudo técnico pronto para fortalecer a tese do processo.',
      'Fluxo 100% online e simples: o escritório sobe os documentos e ganha velocidade sem precisar correr atrás de perito avulso.',
      'Modelo de parceria flexível conforme a demanda do escritório, sem burocracia.'
    ],
    cues: {
      price_or_table:
        'O cliente perguntou valores/planos: explique com leveza que o formato se adapta ao volume de casos do escritório e pergunte a demanda antes de passar pro Gustavo.',
      quality_or_origin:
        'O cliente perguntou diferenciais/qualidade: mencione de forma discreta que são médicos do trabalho especialistas da própria Ecoclinic com processo 100% online e organizado.',
      compare_supplier:
        'Se o escritório já tem perito mas abriu espaço pra conhecer: posicione sem pressão como um apoio complementar pra quando precisarem de agilidade ou demanda extra.',
      logistics_or_delivery:
        'Destaque a simplicidade do atendimento 100% online no Brasil todo, sem deslocamento.',
      opening_warmth:
        'Mantenha tom leve de parceria entre profissionais, sem discurso de venda.'
    }
  },
  gustavo: {
    positioning:
      'Criação de sites modernos, presença no Google e buscas por IA, sistemas sob medida e marca.',
    microProofs: [
      'Site rápido e bem posicionado no Google faz clientes da própria cidade encontrarem a empresa e chamarem direto no WhatsApp.',
      'Sistemas sob medida eliminam planilhas e retrabalho no dia a dia da equipe.'
    ],
    cues: {
      price_or_table:
        'Explique com leveza que o investimento depende do que faz sentido pra fase atual da empresa e pergunte o foco principal antes de passar pro Gustavo.',
      quality_or_origin:
        'Destaque discretamente foco em resultado prático (clientes chamando no WhatsApp e menos trabalho manual), evitando jargão técnico.',
      compare_supplier:
        'Posicione como uma segunda visão / análise rápida sem compromisso, sem criticar a agência atual.',
      logistics_or_delivery:
        'Tranquilize que todo o acompanhamento é prático e online com suporte próximo.',
      opening_warmth:
        'Mantenha tom leve, humano e curioso sobre a rotina da empresa.'
    }
  }
};

function normSimple(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Detecta o momento/gatilho comercial da mensagem atual para aplicar persuasão discreta e contextual.
 */
export function detectCommercialCue(
  incomingText: string,
  lead: AutomationLead,
  profile: AutomationProfileId
): CommercialCueType {
  const norm = normSimple(incomingText);

  if (
    /\b(ja tenho fornecedor|ja compro|ja compramos|outro fornecedor|comparar|cotacao comparativa|concorrente)\b/.test(
      norm
    )
  ) {
    return 'compare_supplier';
  }

  if (
    /\b(pureza|puro|qualidade|diferencial|vantagem|por que|porque comprar|origem|de onde vem|nutritiv|nacl|impureza|analise|laudo|melhor|gado|cocho|palatabilidade|sal marinho|mineral branco)\b/.test(
      norm
    )
  ) {
    return 'quality_or_origin';
  }

  if (
    /\b(preco|valor|quanto custa|quanto ta|quanto esta|tabela|cotacao|orcamento|proposta|condicoes|pagamento|desconto)\b/.test(
      norm
    )
  ) {
    return 'price_or_table';
  }

  if (
    /\b(frete|entrega|prazo|minimo|minima|carga|carreta|caminhao|granel|ensacad|big bag|saco|sacaria|logistica|envio)\b/.test(
      norm
    )
  ) {
    return 'logistics_or_delivery';
  }

  // Para fazendas/pecuária no perfil Sérgio, quando o lead já está engajado, prioriza abertura leve com prova nutricional/origem
  if (profile === 'sergio' && /\b(fazenda|gado|pecuar|confinamento|boi|leite|haras)\b/.test(normSimple(lead.segment || lead.company_name))) {
    return 'opening_warmth';
  }

  return 'opening_warmth';
}

/**
 * Gera o bloco da Skill Comercial (Persuasão Discreta) para injetar no system prompt da IA SDR.
 */
export function buildCommercialPersuasionPromptBlock(
  profile: AutomationProfileId,
  lead: AutomationLead,
  incomingText: string
): string {
  const playbook = PROFILE_PLAYBOOKS[profile] || PROFILE_PLAYBOOKS.gustavo;
  const cue = detectCommercialCue(incomingText, lead, profile);
  const cueGuidance = playbook.cues[cue];

  return `
SKILL COMERCIAL ATIVA — ${COMMERCIAL_SKILL_METADATA.name.toUpperCase()} (PERSUASÃO SEM SER CHATO):
- Postura obrigatória: consultiva, leve, elegante e discreta. NUNCA empurre venda, NUNCA use urgência falsa ("só hoje", "aproveite agora"), NUNCA despeje vários argumentos de uma vez e NUNCA insista se houver recusa fechada.
- Fórmula discreta por turno: (1) responda com simpatia exatamente ao que o cliente falou → (2) encaixe NO MÁXIMO 1 micro-prova de valor natural e curta (como quem compartilha um fato útil, não propaganda) → (3) feche com 1 pergunta leve e sem pressão ("se fizer sentido...", "pra eu montar certinho...").
- Espelhamento de tamanho: se o cliente mandou uma frase curta, responda curto também (máximo 2 balões curtinhos).
- Orientação específica para ESTA mensagem (${cue}): ${cueGuidance}
- Micro-provas reais disponíveis para usar com moderação (escolha no máximo 1 quando fizer sentido):
${playbook.microProofs.map((item) => `  * ${item}`).join('\n')}`;
}

/**
 * Monta uma resposta persuasiva discreta (curta, natural e sem pressão) para dúvidas de qualidade, pureza ou diferencial no perfil Sérgio.
 */
export function buildDiscreteQualityReplyForSergio(
  lead: AutomationLead,
  missingKeys: string[],
  incomingText: string
): string {
  const leadContext = normSimple(`${lead.company_name || ''} ${lead.segment || ''} ${incomingText}`);
  const isLivestock =
    /\b(fazenda|gado|boi|bovino|pecuaria|confinamento|haras|nelore|leite|cocho|animal|animais|rebanho|racao|agropecuar)\b/.test(
      leadContext
    );

  const valueSentence = isLivestock
    ? 'Nosso sal marinho e mineral branco sai direto de Mossoró (RN), polo que produz mais de 95% do sal marinho do Brasil — evaporação solar natural, altíssima pureza e ótimo aproveitamento nutricional pro gado no cocho. 😊'
    : 'Nosso sal marinho sai direto de Mossoró (RN), polo que responde por mais de 95% da produção nacional — alta pureza natural (baixíssima impureza) e fornecimento direto sem atravessadores, com padrão constante lote a lote. 😊';

  const company = lead.company_name || 'sua empresa';
  let softQuestion = `Se fizer sentido, posso pedir pro Sérgio te mandar uma tabela/cotação rápida pra ${company} por aqui mesmo?`;
  if (missingKeys.includes('salt_type') && missingKeys.includes('volume')) {
    softQuestion = `Se fizer sentido comparar, qual tipo de sal e volume aproximado vocês costumam usar aí na ${company}?`;
  } else if (missingKeys.includes('volume')) {
    softQuestion = `Se quiser uma cotação rápida pra comparar, qual volume aproximado vocês costumam pedir?`;
  } else if (missingKeys.includes('salt_type')) {
    softQuestion = `Qual tipo de sal vocês mais usam por aí (grosso, mineral branco pro gado ou industrial)?`;
  } else if (missingKeys.includes('packaging')) {
    softQuestion = `Vocês costumam comprar ensacado (25kg/30kg), Big Bag ou a granel?`;
  }

  return `${valueSentence}\n\n${softQuestion}`;
}
