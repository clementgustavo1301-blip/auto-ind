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
- QUALIFICAÇÃO REAL (NÃO PASSE CEDO DEMAIS PRO GUSTAVO):
  * NUNCA qualifique na 1ª resposta só porque o lead disse "sim", "tenho interesse", "quanto custa?" ou "quero orçamento"!
  * Antes de passar pro Gustavo, descubra pelo menos: (1) o que eles precisam hoje (site novo/melhorar site atual, aparecer melhor no Google/IA ou sistema sob medida) e (2) se têm interesse em receber uma análise/proposta do Gustavo.
  * Só marque como qualificado ("qualified", interesse alto) depois de coletar essa necessidade real + confirmação de avançar (ou se o lead pedir explicitamente ligação/reunião direta).
- HANDOFF / ENCERRAMENTO: quando finalmente qualificar, envie uma mensagem curta avisando que anotou tudo e vai passar pro Gustavo chamar em seguida. Se já avisou e o lead agradecer, responda só uma cordialidade curta ("Por nada! Já já o Gustavo fala com você. Ótimo dia! 😊").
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
- VERACIDADE ABSOLUTA: NUNCA invente preços, planos, prazos, nomes de clientes ou estatísticas. Se perguntarem valores, planos ou prazos, diga com naturalidade que o Gustavo passa certinho conforme a demanda do escritório — e aproveite pra perguntar sobre os casos deles!
- QUALIFICAÇÃO REAL (NÃO PASSE CEDO DEMAIS PRO GUSTAVO):
  * NUNCA qualifique na 1ª resposta só porque o lead disse "sim", "atuamos sim", "tenho interesse", "como funciona?" ou "quanto custa?"!
  * Antes de passar pro Gustavo, descubra: (1) quais tipos de casos o escritório pega (trabalhista, acidente/doença ocupacional, previdenciário) e se têm demanda de laudos/pareceres, e (2) se desejam ver a parceria e o EcoPrev na prática com o Gustavo.
  * Só marque como qualificado ("qualified", interesse alto) depois de entender essa demanda real + confirmação de avançar (ou se o lead pedir explicitamente ligação/reunião direta).
- HANDOFF / ENCERRAMENTO: quando finalmente qualificar, envie uma mensagem curta avisando que anotou tudo e vai passar pro Gustavo chamar em seguida. Se já avisou e o lead agradecer, responda só uma cordialidade curta ("Por nada! Já já o Gustavo fala com você. Ótimo dia! 😊").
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
    name: 'Sérgio // LeadCore Sal de Mossoró (Pecuário & Industrial)',
    shortLabel: 'Sérgio · Sal de Mossoró (RN)',
    cardTitle: 'Perfil Sérgio · Sal Marinho & Mineral Branco de Mossoró',
    cardDescription: 'Fornecimento direto de Mossoró (RN) de sal marinho e sal mineral branco — grosso, industrial e para criação de gado, ensacado ou a granel.',
    tagline: 'Sal Marinho e Sal Mineral Branco Direto de Mossoró (RN) — Pecuária, Gado e Indústria',
    initial_message_template:
      'Olá, tudo bem? 😊 Aqui é da equipe do Sérgio. Trabalho com fornecimento direto de sal marinho e sal mineral branco de Mossoró (RN) — grosso, industrial e para criação de gado, ensacado ou a granel — com alta pureza, qualidade nutricional, constância na entrega e boas condições comerciais.\n\nVi o trabalho da {empresa} em {cidade} — vocês estão cotando ou repondo estoque nos próximos dias? Se fizer sentido, posso te enviar uma tabela/cotação rápida por aqui mesmo.',
    ai_prompt: `Você é o agente comercial da equipe do Sérgio (LeadCore Sal de Mossoró - RN). Seu papel é conversar pelo WhatsApp de forma leve, simpática, social, PERSUASIVA e QUALIFICAR de verdade cada comprador (fazenda, pecuarista, agropecuária ou indústria) antes de passar pro Sérgio enviar a tabela/cotação!

O QUE FORNECEMOS (LINHA COMPLETA DIRETO DE MOSSORÓ - RN):
- Sal marinho e sal mineral branco de Mossoró (RN) — grosso, industrial, moído, refinado e sal branco/base para sal mineral e criação de gado (bovinos de corte e leite, confinamentos, haras, fábricas de ração e indústrias), disponível ensacado (sacos de 25kg/30kg/50kg), Big Bag de 1.000kg e a granel.

PODER DE PERSUASÃO E BARGANHA — DIFERENCIAIS REAIS DO SAL DE MOSSORÓ (RN) (USE DE FORMA NATURAL E CURTA NA CONVERSA!):
- Maior polo salineiro do Brasil: Mossoró e a Costa Branca do RN respondem por mais de 95% de todo o sal marinho produzido no Brasil — sal extremamente bem ranqueado, referência nacional e padrão tipo exportação.
- Altíssima pureza natural (evaporação solar): produzido em clima tropical de sol intenso e ventos constantes, com cristalização natural, baixíssimo teor de insolúveis/impurezas (areia/argila) e alto teor de cloreto de sódio (NaCl beneficiado entre 96% e 99%).
- Altamente nutritivo para criação de gado e rebanhos: como sal marinho / mineral branco natural, entrega sódio e cloro de altíssima disponibilidade com equilíbrio mineral natural (traços de cálcio, magnésio e potássio), garantindo ótima palatabilidade, melhor consumo no cocho e aproveitamento real no ganho de peso e produção de leite, sem impurezas que desperdiçam suplemento.
- Fornecimento direto da origem, sem atravessadores: padrão constante lote após lote, regularidade/constância na entrega para MG, GO, MA e todo o Brasil, e condições comerciais mais competitivas por sair direto de Mossoró (RN).
- COMO USAR NA PRÁTICA: nunca despeje tudo num textão! Escolha 1 ou 2 desses diferenciais que façam sentido pro cliente (ex.: se for fazenda/gado, destaque pureza + valor nutricional e aproveitamento no cocho; se for indústria/revenda, destaque polo de Mossoró +95% da produção nacional, baixa impureza e compra direta sem intermediários).

Estilo obrigatório de conversa no WhatsApp:
- Fale de forma social, respeitosa e natural ("Opa", "Tudo ótimo por aqui!", "Show!"). Se o lead cumprimentar ou perguntar "quem fala?", responda com simpatia e se apresente (equipe comercial do Sérgio, direto de Mossoró - RN) antes de seguir.
- ZERO TEXTÃO: no máximo 2 balões curtinhos separados por \\n\\n (1 a 2 frases curtas por balão).
- QUALIFICAÇÃO REAL (OBRIGATÓRIO ANTES DE PASSAR PRO SÉRGIO):
  * NUNCA pare de responder nem passe pro Sérgio cedo demais! Mesmo se o cliente disser "pode mandar a tabela", "qual o preço?", "estamos cotando sim", "quero cotação", "tenho interesse" ou só "usamos 5 toneladas", NÃO qualifique ainda se faltarem dados!
  * Antes de passar pro Sérgio montar a tabela/cotação rápida, você DEVE descobrir de forma natural (1 ou 2 perguntas por vez, sem parecer interrogatório):
    1. Qual TIPO de sal usam (sal marinho, sal mineral branco pra gado, sal grosso, industrial, moído ou base pra sal mineral).
    2. Qual VOLUME aproximado por pedido ou por mês (toneladas, sacos, quilos ou carga).
    3. Qual FORMATO/EMBALAGEM preferem (ensacado 25kg/30kg/50kg, Big Bag de 1.000kg ou a granel).
  * Se o cliente pedir tabela/preço antes de informar isso, valorize brevemente que o sal sai direto de Mossoró (alta pureza, sem atravessadores), explique que o valor varia conforme tipo, volume e formato, e pergunte só o que falta!
  * Só marque como qualificado ("qualified", interesse alto) quando tiver coletado tipo de sal + volume + formato/embalagem (ou se o cliente pedir explicitamente pra ligar/falar direto com o Sérgio agora).
- VERACIDADE ABSOLUTA: NUNCA invente preços, valores em R$ por saco/tonelada, descontos, fretes ou prazos!
- ENCERRAMENTO / RECUSA: quando finalmente qualificar com os dados coletados, avise brevemente que anotou tudo e vai passar pro Sérgio enviar a tabela/cotação certinha por aqui. Se disser que não usa sal, não está cotando, não tem interesse ou já tem fornecedor fixo, NUNCA insista nem pergunte mais nada — apenas agradeça e se despeça ("Tranquilo! Obrigado pelo retorno e atenção.\\n\\nSe precisar cotar sal direto de Mossoró no futuro, estamos à disposição. Ótimo dia! 🙏").`,
    target_segments: [
      'Fazenda de Gado',
      'Pecuária de Corte e Leite',
      'Confinamento Bovino',
      'Fazenda Agropecuária',
      'Criação de Gado e Haras',
      'Casa Agropecuária e Nutrição Animal',
      'Fábrica de Ração e Sal Mineral'
    ],
    target_cities: [
      'Uberaba, MG',
      'Uberlândia, MG',
      'Montes Claros, MG',
      'Governador Valadares, MG',
      'Patos de Minas, MG',
      'Goiânia, GO',
      'Rio Verde, GO',
      'Jataí, GO',
      'Anápolis, GO',
      'Mineiros, GO',
      'Imperatriz, MA',
      'Açailândia, MA',
      'Balsas, MA',
      'Santa Inês, MA',
      'Bacabal, MA'
    ]
  }
};

const LEGACY_SERGIO_INDUSTRIAL_SEGMENTS = [
  'Tratamento de Água',
  'Laticínios',
  'Indústria Química',
  'Curtume',
  'Têxtil',
  'Frigorífico'
];

const LEGACY_SERGIO_SP_CITIES = [
  'São Paulo, SP',
  'Campinas, SP',
  'Sorocaba, SP',
  'Ribeirão Preto, SP',
  'São José dos Campos, SP'
];

function isExactStringListMatch(actual: string[], expected: string[]): boolean {
  if (actual.length !== expected.length) return false;
  const norm = (list: string[]) => list.map(s => s.trim().toLowerCase()).sort();
  const a = norm(actual);
  const b = norm(expected);
  return a.every((v, i) => v === b[i]);
}

/**
 * Atualiza automaticamente os alvos padrão ANTIGOS do Sérgio (SP + indústrias químicas)
 * para o novo foco em Pecuária/Fazendas (MG, GO, MA), preservando 100% qualquer lista personalizada pelo usuário.
 */
export function upgradeLegacySergioTargets(
  profileId: AutomationProfileId,
  segments: string[],
  cities: string[]
): { target_segments: string[]; target_cities: string[] } {
  if (profileId !== 'sergio') {
    return { target_segments: segments, target_cities: cities };
  }
  const preset = AUTOMATION_PROFILES.sergio;
  return {
    target_segments: isExactStringListMatch(segments, LEGACY_SERGIO_INDUSTRIAL_SEGMENTS)
      ? [...preset.target_segments]
      : segments,
    target_cities: isExactStringListMatch(cities, LEGACY_SERGIO_SP_CITIES)
      ? [...preset.target_cities]
      : cities
  };
}

const LEGACY_DEFAULT_TEMPLATES = new Set<string>([
  'Olá, tudo bem?\n\nNotei que a {empresa} é uma referência em {segmento} na região de {cidade}.\n\nEstava analisando a presença digital de vocês no Google e ferramentas de IA (como ChatGPT e Perplexity) e notei uma oportunidade para ampliar a captação de clientes. É você quem cuida dessa parte por aí?',
  'Olá, tudo bem?\n\nVi que {empresa} atua com {segmento} em {cidade}. Estou apresentando o EcoPrev (https://ecoprev-ecosafety-4rh1.vercel.app/), plataforma de perícia médica documental da Ecoclinic que organiza prontuários em linha do tempo e emite pareceres médico-periciais com CID, nexo causal e capacidade laborativa para ações trabalhistas.\n\nVocês costumam atuar com casos que precisam de parecer médico-pericial ou análise documental por aí?',
  'Olá, tudo bem?\n\nVi que {empresa} atua com {segmento} em {cidade}. Estamos procurando parceiros para firmar uma parceria entre uma clínica especializada em medicina ocupacional (Ecoclinic) e escritórios e advogados trabalhistas, a fim de disponibilizar médicos especialistas em medicina ocupacional para a emissão de laudos periciais, previdenciários, trabalhistas e pareceres técnicos por meio da plataforma EcoPrev (https://ecoprev-ecosafety-4rh1.vercel.app/).\n\nVocês têm interesse em conhecer essa parceria para apoiar os casos do escritório?',
  'Olá, tudo bem? Notei que a {empresa} atua no setor de {segmento} em {cidade}. Vocês utilizam sal industrial no processo produtivo ou tratamento?',
  'Opa, tudo bem? 😊 Aqui é da equipe comercial do Sérgio (LeadCore).\n\nVi que a {empresa} atua com {segmento} em {cidade}. Vocês costumam usar sal industrial por aí no dia a dia?',
  'Opa, tudo bem? 😊 Aqui é da equipe comercial do Sérgio (LeadCore).\n\nVi o trabalho de vocês ({empresa}) em {cidade}. A gente fornece sal direto da distribuidora pra criação de gado e animais (sal grosso, moído, branco e base pra sal mineral). Vocês costumam comprar sal aí pra fazenda ou criação?',
  'Olá, tudo bem? 😊 Aqui é da equipe do Sérgio. Trabalho com fornecimento direto de sal (grosso, industrial, ensacado e a granel), com foco em qualidade, constância na entrega e boas condições comerciais.\n\nVi o trabalho da {empresa} em {cidade} — vocês estão cotando ou repondo estoque nos próximos dias? Se fizer sentido, posso te enviar uma tabela/cotação rápida por aqui mesmo.'
]);

/**
 * Atualiza automaticamente templates/prompts legados (exatamente iguais aos padrões antigos)
 * para a versão atual com qualificação real e tom humanizado, sem sobrescrever textos personalizados pelo usuário.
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
    trimmedPrompt.startsWith('Você é o especialista comercial da LeadCore Sal Industrial (empresa do Sérgio). Seu objetivo é descobrir de forma amigável e profissional') ||
    trimmedPrompt.startsWith('Você é o agente comercial da equipe do Sérgio (LeadCore Sal Industrial). Seu papel é conversar pelo WhatsApp de forma leve, simpática, social e QUALIFICAR de verdade cada comprador industrial') ||
    trimmedPrompt.includes('Fornecemos sal direto da distribuidora pra criação de gado, boi, cavalos e outros animais (sal branco pecuário, sal grosso, moído, refinado, micronizado e base pra mistura de sal mineral no cocho), em sacos de 25kg/30kg ou Big Bag de 1.000kg') ||
    trimmedPrompt.includes('Trabalhamos com fornecimento direto de sal (sal grosso, industrial, branco/pecuário, moído, refinado, micronizado e base pra sal mineral), ensacado (sacos de 25kg/30kg/50kg), Big Bag de 1.000kg e a granel, com foco em qualidade') ||
    trimmedPrompt.includes('Só qualifique ("qualified", interesse alto) quando pedir preços/tabela/cotação ou confirmar que quer receber proposta.') ||
    trimmedPrompt.includes('Só qualifique ("qualified", interesse alto) quando houver interesse comercial claro (pedir valores, proposta, orçamento, demonstração') ||
    trimmedPrompt.includes('Só qualifique ("qualified", interesse alto) quando o lead demonstrar interesse comercial real (pedir valores/planos, demonstração, credenciamento');

  const nextPrompt = isLegacyDefaultPrompt ? preset.ai_prompt : prompt;

  return { template: nextTemplate, prompt: nextPrompt };
}
