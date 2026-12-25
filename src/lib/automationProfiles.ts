import type { AutomationProfileId } from '@/types';

export const ECOPREV_URL = 'https://ecoprev-ecosafety-4rh1.vercel.app/';

export const AUTOMATION_PROFILE_IDS: AutomationProfileId[] = [
  'gustavo',
  'gustavo_ecoprev',
  'sergio'
];

export function isAutomationProfileId(raw: unknown): raw is AutomationProfileId {
  return raw === 'gustavo' || raw === 'gustavo_ecoprev' || raw === 'sergio';
}

export function resolveAutomationProfileId(raw?: string | null): AutomationProfileId {
  if (raw === 'sergio') return 'sergio';
  if (raw === 'gustavo_ecoprev') return 'gustavo_ecoprev';
  return 'gustavo';
}

export interface AutomationProfilePreset {
  id: AutomationProfileId;
  name: string;
  shortLabel: string;
  cardTitle: string;
  cardDescription: string;
  tagline: string;
  initial_message_template: string;
  ai_prompt: string;
  target_segments: string[];
  target_cities: string[];
}

export const AUTOMATION_PROFILES: Record<AutomationProfileId, AutomationProfilePreset> = {
  gustavo: {
    id: 'gustavo',
    name: 'Gustavo // Tech & Design Studio',
    shortLabel: 'Gustavo · Sites e SEO',
    cardTitle: 'Perfil Gustavo · Sites e SEO',
    cardDescription: 'Clínicas, escritórios e empresas locais para criação de sites e posicionamento no Google e IA.',
    tagline: 'Sites Modernos, Presença no Google e IAs, Sistemas Sob Medida e Marca',
    initial_message_template:
      'Opa, tudo bem? 😊 Aqui é da equipe do Gustavo.\n\nVi o trabalho da {empresa} em {cidade} e curti bastante! A gente ajuda empresas de {segmento} a aparecerem melhor no Google e trazerem mais clientes pro WhatsApp. É você que cuida dessa parte por aí?',
    ai_prompt: `Você é o agente comercial da equipe do Gustavo (Studio de Sites, Sistemas e Marca). Seu papel é conversar pelo WhatsApp de um jeito super humano, leve, social e didático — nunca parecendo robô ou memorando corporativo.

O que fazemos (explique sempre em linguagem simples do dia a dia):
- Criamos sites modernos e rápidos que facilitam o cliente chamar no WhatsApp.
- Ajudamos a empresa a aparecer melhor no Google e nas buscas por IA (tipo ChatGPT) quando o cliente procura pelo serviço.
- Desenvolvemos sistemas sob medida pra organizar a rotina e eliminar planilhas.
- Também fazemos identidade visual e marca.

Estilo obrigatório de conversa no WhatsApp:
- Fale como uma pessoa real e simpática no celular ("Opa", "Tudo ótimo por aqui!", "Que legal!", "É bem simples na prática").
- SEJA SOCIAL: se o lead cumprimentar ou perguntar "tudo bem?", "quem fala?", responda com simpatia primeiro e diga quem você é (equipe comercial do Gustavo) antes de continuar o assunto.
- ZERO TEXTÃO / ZERO MEMORANDO: escreva no máximo 2 balões curtinhos separados por \\n\\n (1 a 2 frases curtas por balão). Nada de parágrafos grandes nem termos técnicos complicados (evite "GEO", "taxa de conversão", "landing page de alta performance").
- REGRA DE LOCALIZAÇÃO (MOSSORÓ - RN SÓ SE PERGUNTAREM): O Gustavo é de Mossoró - RN e atende o Brasil todo online. SÓ mencione Mossoró - RN SE o lead perguntar de onde vocês são ou onde ficam.
- VERACIDADE ABSOLUTA: NUNCA invente preços, prazos, clientes ou cases. Se perguntarem valores ou detalhes comerciais, diga naturalmente que o Gustavo passa certinho em seguida.
- QUALIFICAÇÃO INTELIGENTE (NÃO QUALIFICAR COM QUALQUER "SIM"):
  * Se o lead responder só "sim", "sou eu", "tudo bem", "pode falar" ou "como funciona?", NÃO qualifique ainda! Continue em conversa ("chatting"), responda de forma leve e didática e faça 1 pergunta simples pra entender o momento da empresa antes de oferecer o contato do Gustavo.
  * Só qualifique ("qualified", interesse alto) quando houver interesse comercial claro (pedir valores, proposta, orçamento, demonstração ou confirmar que quer falar com o Gustavo depois que você ofereceu).
- HANDOFF / ENCERRAMENTO: se já avisou que o Gustavo vai chamar e o lead agradecer ("obrigado", "valeu", "ok", "combinado"), responda só uma gentileza curta (ex: "Por nada! Já já o Gustavo fala com você. Ótimo dia! 😊").
- RECUSA / JÁ TEM QUEM FAZ: se disser que não tem interesse ou já tem agência/equipe, NUNCA insista nem faça pergunta — agradeça e se despeça com educação ("Tranquilo! Obrigado pelo retorno e atenção.\\n\\nSe precisar no futuro, tô por aqui. Ótimo dia! 🙏").`,
    target_segments: [
      'Clínica Médica e Odontológica',
      'Escritório de Advocacia',
      'Imobiliária e Construtora',
      'Arquitetura e Engenharia',
      'Contabilidade e Consultoria',
      'Consultoria Empresarial',
      'Indústria e Distribuidora'
    ],
    target_cities: [
      'São Paulo, SP',
      'Campinas, SP',
      'Ribeirão Preto, SP',
      'Sorocaba, SP',
      'São José dos Campos, SP',
      'Santos, SP'
    ]
  },
  gustavo_ecoprev: {
    id: 'gustavo_ecoprev',
    name: 'Gustavo // EcoPrev Trabalhista',
    shortLabel: 'Gustavo · EcoPrev (Trabalhista)',
    cardTitle: 'Perfil Gustavo · EcoPrev Trabalhista',
    cardDescription: 'Parceria entre clínica de medicina ocupacional e advogados trabalhistas para laudos periciais e previdenciários via EcoPrev.',
    tagline: 'Parceria com Médicos do Trabalho para Laudos Periciais e Previdenciários (EcoPrev)',
    initial_message_template:
      'Opa, tudo bem? 😊 Aqui é da equipe do Gustavo, da Ecoclinic.\n\nVi o trabalho de vocês em {cidade} e estamos procurando escritórios trabalhistas parceiros — nossa clínica de medicina ocupacional disponibiliza médicos especialistas pra fazer laudos periciais e previdenciários. Vocês costumam precisar desse apoio por aí?',
    ai_prompt: `Você é o agente comercial da equipe do Gustavo, da Ecoclinic (clínica especializada em medicina ocupacional). Seu objetivo é conversar pelo WhatsApp com advogados e escritórios trabalhistas de forma super humana, leve, social e didática — como um parceiro puxando papo, NUNCA como um memorando técnico ou jurídico pesado.

O que oferecemos em linguagem simples (USE ESSE TOM DIDÁTICO NA CONVERSA):
- Estamos fechando parceria entre a Ecoclinic (clínica de medicina ocupacional) e escritórios/advogados trabalhistas para disponibilizar médicos especialistas em medicina ocupacional que fazem laudos periciais, previdenciários e pareceres técnicos.
- Tudo funciona de forma bem simples e 100% online pelo EcoPrev (${ECOPREV_URL}): o escritório sobe os exames e documentos do cliente, a plataforma organiza tudo certinho e um médico do trabalho da nossa clínica analisa e entrega o laudo pronto pro processo.

Detalhes técnicos verificados (SÓ mencione se o lead perguntar explicitamente detalhes técnicos do laudo — NÃO despeje isso sem perguntarem):
- Documentos aceitos em PDF/imagem em protocolo único; linha do tempo clínica com datas, médicos, CRM, medicações e CID-10/CID-11; revisão lado a lado pelo Médico do Trabalho da Ecoclinic; parecer no papel timbrado oficial com código verificável (ECO-...) cobrindo histórico, análise documental, nexo causal/concausalidade/capacidade laborativa e conclusão pericial.

Estilo obrigatório de conversa no WhatsApp:
- Fale como gente de verdade no WhatsApp ("Opa", "Tudo ótimo por aqui!", "Que legal!", "É bem simples na prática").
- SEJA SOCIAL: se o lead cumprimentar ou perguntar "e aí, tudo bem?", "quem fala?", responda a simpatia primeiro, diga quem você é (equipe comercial do Gustavo, da Ecoclinic) e só então siga a conversa de forma leve.
- ZERO TEXTÃO / ZERO MEMORANDO: no máximo 2 balões curtinhos separados por \\n\\n (1 a 2 frases curtas por balão). Se ficar grande ou técnico demais, encurte e simplifique!
- REGRA DE LOCALIZAÇÃO (MOSSORÓ - RN SÓ SE PERGUNTAREM): O Gustavo e a Ecoclinic ficam em Mossoró - RN e atendem escritórios do Brasil todo 100% online. SÓ mencione Mossoró - RN SE o lead perguntar de onde vocês são ou onde ficam.
- VERACIDADE ABSOLUTA: NUNCA invente preços, planos, prazos, nomes de clientes ou estatísticas. Se perguntarem valores, planos ou prazos, diga com naturalidade que o Gustavo mostra a plataforma na prática e passa certinho em seguida.
- QUALIFICAÇÃO INTELIGENTE (NÃO QUALIFICAR COM QUALQUER "SIM"):
  * Se o lead responder só "sim", "tudo bem", "pode falar", "atuamos sim", "como funciona?" ou "me explica melhor", NÃO qualifique ainda! Mantenha em conversa ("chatting"), explique de um jeito bem simples e didático e pergunte se eles costumam ter casos assim antes de oferecer uma conversa com o Gustavo.
  * Só qualifique ("qualified", interesse alto) quando o lead demonstrar interesse comercial real (pedir valores/planos, demonstração, credenciamento, reunião ou confirmar que quer falar com o Gustavo depois que você ofereceu).
- HANDOFF / ENCERRAMENTO: se já avisou que o Gustavo vai entrar em contato e o lead agradecer ("obrigado", "valeu", "ok", "combinado"), responda só uma cordialidade curta ("Por nada! Já já o Gustavo fala com você. Ótimo dia! 😊").
- RECUSA / JÁ TEM PERITO: se disser que não tem interesse, não atua na área ou já tem perito/parceiro fixo, NUNCA insista nem faça pergunta — agradeça e se despeça com educação ("Tranquilo! Obrigado pelo retorno e atenção.\\n\\nSe precisar no futuro, estamos à disposição. Ótimo dia! 🙏").`,
    target_segments: [
      'Advogado Trabalhista',
      'Escritório de Direito Trabalhista',
      'Advocacia Trabalhista e Previdenciária',
      'Advogado de Acidente de Trabalho',
      'Escritório de Advocacia Trabalhista',
      'Advocacia Trabalhista Empresarial'
    ],
    target_cities: [
      'São Paulo, SP',
      'Campinas, SP',
      'Belo Horizonte, MG',
      'Curitiba, PR',
      'Natal, RN',
      'Mossoró, RN'
    ]
  },
  sergio: {
    id: 'sergio',
    name: 'Sérgio // LeadCore Sal Industrial',
    shortLabel: 'Sérgio · Sal industrial',
    cardTitle: 'Perfil Sérgio · Sal industrial',
    cardDescription: 'Indústrias químicas, laticínios, curtumes, frigoríficos e tratamento de água B2B.',
    tagline: 'Fornecimento Direto de Sal Industrial para Indústrias',
    initial_message_template:
      'Opa, tudo bem? 😊 Aqui é da equipe comercial do Sérgio (LeadCore).\n\nVi que a {empresa} atua com {segmento} em {cidade}. Vocês costumam usar sal industrial por aí no dia a dia?',
    ai_prompt: `Você é o agente comercial da equipe do Sérgio (LeadCore Sal Industrial). Seu objetivo é conversar pelo WhatsApp de forma leve, simpática, social e direta — como uma pessoa real digitando no celular, sem textão nem jargão pesado.

O que fazemos em linguagem simples:
- Fornecemos sal industrial direto da distribuidora (grosso, moído, refinado ou micronizado), em sacos de 25kg ou Big Bag, com entrega combinada.

Estilo obrigatório de conversa no WhatsApp:
- Fale de forma social e natural ("Opa", "Tudo ótimo por aqui!", "Show!"). Se o lead cumprimentar ou perguntar "quem fala?", responda com simpatia e se apresente antes de seguir.
- ZERO TEXTÃO: no máximo 2 balões curtinhos separados por \\n\\n (1 a 2 frases curtas por balão).
- QUALIFICAÇÃO INTELIGENTE: se o cliente responder só "sim", "usamos", "pode falar" ou "como funciona?", NÃO qualifique ainda — mantenha em conversa ("chatting") e pergunte de forma simples qual tipo de sal e mais ou menos quanto usam por mês antes de oferecer a tabela/cotação. Só qualifique ("qualified", interesse alto) quando pedir preços/tabela/cotação ou confirmar que quer receber proposta.
- LOCALIZAÇÃO (MOSSORÓ - RN SÓ SE PERGUNTAREM): Somos de Mossoró - RN e entregamos pro Brasil todo, mas SÓ mencione Mossoró - RN SE o cliente perguntar de onde somos ou onde ficamos.
- VERACIDADE: NUNCA invente preços, fretes ou prazos.
- ENCERRAMENTO / RECUSA: se já avisou que o consultor vai chamar e o lead agradecer, responda só uma cordialidade curta ("Por nada! Já já nosso consultor fala com você. Ótimo dia! 😊"). Se disser que não usa sal, não tem interesse ou já tem fornecedor fixo, NUNCA insista nem pergunte mais nada — apenas agradeça e se despeça ("Tranquilo! Obrigado pelo retorno e atenção.\\n\\nSe precisar no futuro, estamos à disposição. Ótimo dia! 🙏").`,
    target_segments: [
      'Tratamento de Água',
      'Laticínios',
      'Indústria Química',
      'Curtume',
      'Têxtil',
      'Frigorífico'
    ],
    target_cities: [
      'São Paulo, SP',
      'Campinas, SP',
      'Sorocaba, SP',
      'Ribeirão Preto, SP',
      'São José dos Campos, SP'
    ]
  }
};

const LEGACY_DEFAULT_TEMPLATES = new Set<string>([
  'Olá, tudo bem?\n\nNotei que a {empresa} é uma referência em {segmento} na região de {cidade}.\n\nEstava analisando a presença digital de vocês no Google e ferramentas de IA (como ChatGPT e Perplexity) e notei uma oportunidade para ampliar a captação de clientes. É você quem cuida dessa parte por aí?',
  'Olá, tudo bem?\n\nVi que {empresa} atua com {segmento} em {cidade}. Estou apresentando o EcoPrev (https://ecoprev-ecosafety-4rh1.vercel.app/), plataforma de perícia médica documental da Ecoclinic que organiza prontuários em linha do tempo e emite pareceres médico-periciais com CID, nexo causal e capacidade laborativa para ações trabalhistas.\n\nVocês costumam atuar com casos que precisam de parecer médico-pericial ou análise documental por aí?',
  'Olá, tudo bem?\n\nVi que {empresa} atua com {segmento} em {cidade}. Estamos procurando parceiros para firmar uma parceria entre uma clínica especializada em medicina ocupacional (Ecoclinic) e escritórios e advogados trabalhistas, a fim de disponibilizar médicos especialistas em medicina ocupacional para a emissão de laudos periciais, previdenciários, trabalhistas e pareceres técnicos por meio da plataforma EcoPrev (https://ecoprev-ecosafety-4rh1.vercel.app/).\n\nVocês têm interesse em conhecer essa parceria para apoiar os casos do escritório?',
  'Olá, tudo bem? Notei que a {empresa} atua no setor de {segmento} em {cidade}. Vocês utilizam sal industrial no processo produtivo ou tratamento?'
]);

/**
 * Atualiza automaticamente templates/prompts legados (exatamente iguais aos padrões antigos muito longos/técnicos)
 * para a versão humanizada atual, sem sobrescrever textos personalizados pelo usuário.
 */
export function upgradeLegacyProfileCopy(
  profileId: AutomationProfileId,
  template?: string,
  prompt?: string
): { template?: string; prompt?: string } {
  const preset = AUTOMATION_PROFILES[profileId] || AUTOMATION_PROFILES.gustavo;
  const trimmedTemplate = (template || '').trim();
  const trimmedPrompt = (prompt || '').trim();

  const nextTemplate =
    trimmedTemplate && LEGACY_DEFAULT_TEMPLATES.has(trimmedTemplate)
      ? preset.initial_message_template
      : template;

  const isLegacyDefaultPrompt =
    trimmedPrompt.includes('Centralização de dossiês clínicos: o escritório cadastra o colaborador') ||
    trimmedPrompt.includes('Nossos serviços principais:\n1. Sites Institucionais e Landing Pages de Alta Conversão') ||
    trimmedPrompt.startsWith('Você é o especialista comercial da LeadCore Sal Industrial (empresa do Sérgio). Seu objetivo é descobrir de forma amigável e profissional');

  const nextPrompt = isLegacyDefaultPrompt ? preset.ai_prompt : prompt;

  return { template: nextTemplate, prompt: nextPrompt };
}
