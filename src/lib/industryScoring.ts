import { ConsumptionPotential } from '../types';
import { computeAdaptiveSaltBoost } from './aiLearning';
import type { AILearningState } from '../types';

interface ScoreResult {
  score: number;
  potential: ConsumptionPotential;
  justification: string;
}

const SALT_POTENTIAL_KEYWORDS = {
  high: [
    'fazenda de gado', 'fazenda', 'pecuária', 'pecuaria', 'gado', 'boi', 'bovino', 'bovinos',
    'nelore', 'angus', 'zebu', 'confinamento', 'agropecuária', 'agropecuaria', 'haras',
    'estância', 'estancia', 'rancho', 'criatório', 'criatorio', 'criação de gado', 'criacao de gado',
    'criação de animais', 'criacao de animais', 'gado de corte', 'gado leiteiro', 'pecuarista',
    'leilão de gado', 'leilao de gado', 'cooperativa agropecuária', 'sindicato rural',
    'nutrição animal', 'nutricao animal', 'suplemento mineral', 'suplementação animal',
    'sal mineral', 'sal pecuário', 'sal pecuario', 'proteinado', 'ração animal', 'racao animal',
    'nutrição bovina', 'ovinos', 'caprinos', 'equinos', 'búfalos', 'bufalos', 'suinocultura',
    'tratamento de água', 'estação de tratamento', 'eta', 'ete', 'abrandamento', 'troca iônica',
    'resina', 'regeneração de resinas', 'cloro', 'hipoclorito', 'saneantes', 'domissanitários',
    'petroquímica', 'química', 'produtos químicos', 'insumos químicos', 'perfuração', 'petróleo e gás',
    'salina', 'frigorífico', 'abatedouro', 'processamento de carnes', 'embutidos', 'charqueada',
    'pescados', 'beneficiamento de pescado', 'curtume', 'couro', 'peles', 'saneamento',
    'produção de cloro', 'produtos de limpeza', 'detergentes', 'sabões', 'tinturaria',
    'beneficiamento têxtil', 'tingimento', 'caldeira', 'laticínios', 'queijaria', 'fábrica de queijos'
  ],
  medium: [
    'produtor rural', 'agronegócio', 'agronegocio', 'rural', 'sítio', 'sitio', 'chácara', 'chacara',
    'leite', 'leiteiro', 'veterinária rural', 'insumos agrícolas', 'casa de ração', 'casa agropecuária',
    'têxtil', 'tecelagem', 'malharia', 'conservação de alimentos', 'alimentos', 'conservas',
    'farmacêutica', 'cosméticos', 'papel e celulose', 'plásticos', 'borracha', 'vidro',
    'metalúrgica', 'siderúrgica', 'mineração', 'fertilizantes', 'agroquímica', 'biodiesel',
    'biocombustíveis', 'usina', 'indústria alimentícia', 'lavanderia industrial', 'galvanoplastia'
  ],
  low: [
    'embalagens', 'transporte', 'logística', 'higiene', 'comércio atacadista', 'suprimentos'
  ]
};

const NEGATIVE_KEYWORDS = [
  'beleza', 'cabelo', 'estética', 'salão', 'manicure', 'spa', 'restaurante', 'churrascaria',
  'açougue', 'acougue', 'casa de carnes', 'espetinho', 'hamburgueria', 'lanchonete',
  'padaria', 'doceria', 'sorveteria', 'barbearia', 'roupas', 'boutique', 'supermercado',
  'oficina mecânica', 'autoescola', 'imobiliária', 'advocacia', 'contabilidade', 'pet shop',
  'hotel', 'pousada', 'academia'
];

export function calculateIndustryScore(
  name: string,
  category: string,
  snippet: string = '',
  selectedSegments: string[] = [],
  cnaeDescricao: string = '',
  learningState?: AILearningState
): ScoreResult {
  const textToAnalyze = `${name} ${category} ${snippet} ${selectedSegments.join(' ')} ${cnaeDescricao}`.toLowerCase();
  const entityIdentity = `${name} ${category} ${cnaeDescricao}`.toLowerCase();

  // Se o próprio nome/categoria principal for claramente varejo/serviço local (ex: churrascaria, açougue, hotel), reduz o score
  const hasNegative = NEGATIVE_KEYWORDS.some(kw => entityIdentity.includes(kw));
  if (hasNegative) {
    return {
      score: 10,
      potential: 'Baixo',
      justification: 'Estabelecimento comercial/serviço local sem perfil de compra recorrente de sal pecuário ou industrial.'
    };
  }

  let baseScore = 0;

  for (const kw of SALT_POTENTIAL_KEYWORDS.high) {
    if (textToAnalyze.includes(kw)) {
      baseScore += 35;
    }
  }

  for (const kw of SALT_POTENTIAL_KEYWORDS.medium) {
    if (textToAnalyze.includes(kw)) {
      baseScore += 22;
    }
  }

  for (const kw of SALT_POTENTIAL_KEYWORDS.low) {
    if (textToAnalyze.includes(kw)) {
      baseScore += 10;
    }
  }

  // Bônus se o nome/categoria indicar explicitamente fazenda, pecuária, criação de animais ou planta industrial
  if (
    /\b(fazenda|pecu[aá]ria|agropecu[aá]ria|confinamento|haras|est[aâ]ncia|rancho|nelore|angus|zebu|gado|boi|bovino|criat[oó]rio|cria[cç][aã]o|ra[cç][aã]o|sal mineral|ind[uú]stria|f[aá]brica|usina|curtume|frigor[ií]fico|latic[ií]nios|tinturaria|qu[ií]mica|saneamento)\b/i.test(
      entityIdentity
    )
  ) {
    baseScore += 22;
  }

  // Ajuste dinâmico aprendido com o histórico de qualificações/desqualificações reais no WhatsApp
  const adaptiveBoost = computeAdaptiveSaltBoost(entityIdentity, learningState);
  baseScore += adaptiveBoost;

  let score = Math.max(5, Math.min(100, baseScore));

  // Se o CNAE oficial da Receita indicou forte perfil pecuário/criação animal ou fabril, garantir piso alto de score
  if (cnaeDescricao) {
    const cnae = cnaeDescricao.toLowerCase();
    if (
      cnae.includes('criação de bovinos') ||
      cnae.includes('pecuária') ||
      cnae.includes('criação de outros animais') ||
      cnae.includes('alimentos para animais') ||
      cnae.includes('fabricação') ||
      cnae.includes('indústria') ||
      cnae.includes('tratamento de água') ||
      cnae.includes('frigorífico') ||
      cnae.includes('abate') ||
      cnae.includes('laticínios') ||
      cnae.includes('curtimento') ||
      cnae.includes('alvejamento, tingimento') ||
      cnae.includes('químic')
    ) {
      score = Math.max(score, 85);
    }
  }

  if (score <= 15 && selectedSegments.length > 0) {
    score = 42;
  }

  let potential: ConsumptionPotential = 'Desconhecido';
  let justification = 'Sem informações suficientes para classificar o uso de sal.';

  const isLivestockLead =
    /\b(fazenda|pecu[aá]ria|agropecu[aá]ria|confinamento|haras|est[aâ]ncia|rancho|nelore|gado|boi|bovino|cria[cç][aã]o|ra[cç][aã]o|sal mineral|ovino|caprino|equino)\b/i.test(
      textToAnalyze
    );

  if (score >= 75) {
    potential = 'Alto';
    justification = isLivestockLead
      ? 'Fazenda, pecuária ou nutrição animal com alto consumo recorrente de sal pecuário/branco e sal mineral para rebanho.'
      : 'Planta industrial ou agropecuária com processos de alto consumo de sal (nutrição animal, laticínios, frigorífico, tratamento de água ou químicos).';
  } else if (score >= 50) {
    potential = 'Médio';
    justification = isLivestockLead
      ? 'Operação rural ou agropecuária com potencial recorrente de consumo de sal para gado e animais.'
      : 'Empresa de transformação ou beneficiamento cujas etapas utilizam cloreto de sódio regularmente.';
  } else {
    potential = 'Baixo';
    justification = 'Baixa evidência de consumo recorrente de sal pecuário ou industrial.';
  }

  return { score, potential, justification };
}

export function guessSaltDetails(text: string): { applications: string[]; types: string[] } {
  const applications = new Set<string>();
  const types = new Set<string>();
  const t = text.toLowerCase();

  if (
    t.includes('fazenda') ||
    t.includes('pecuária') ||
    t.includes('pecuaria') ||
    t.includes('gado') ||
    t.includes('boi') ||
    t.includes('bovino') ||
    t.includes('nelore') ||
    t.includes('angus') ||
    t.includes('zebu') ||
    t.includes('confinamento') ||
    t.includes('haras') ||
    t.includes('estância') ||
    t.includes('estancia') ||
    t.includes('rancho') ||
    t.includes('agropecuária') ||
    t.includes('agropecuaria') ||
    t.includes('criação') ||
    t.includes('criacao') ||
    t.includes('criatório') ||
    t.includes('ovino') ||
    t.includes('caprino') ||
    t.includes('equino') ||
    t.includes('leiteiro') ||
    t.includes('pecuarista')
  ) {
    applications.add('Suplementação de gado e animais no cocho (mistura e sal mineral)');
    applications.add('Nutrição bovina em fazendas, pasto e confinamento');
    types.add('Sal branco pecuário (grosso e moído para gado)');
    types.add('Sal base para sal mineral e proteinado');
  }

  if (t.includes('ração') || t.includes('racao') || t.includes('nutrição animal') || t.includes('nutricao animal') || t.includes('mineral')) {
    applications.add('Formulação de suplementos minerais e ração animal');
    types.add('Sal moído branco para nutrição animal');
    types.add('Sal base para mistura mineral');
  }

  if (t.includes('água') || t.includes('agua') || t.includes('eta') || t.includes('abrandamento') || t.includes('resina') || t.includes('caldeira') || t.includes('saneamento')) {
    applications.add('Regeneração de resinas e abrandadores de água');
    applications.add('Tratamento de água e geração de hipoclorito');
    types.add('Sal grosso industrial');
    types.add('Sal para tratamento de água (abrandamento)');
  }

  if (t.includes('químic') || t.includes('quimic') || t.includes('cloro') || t.includes('hipoclorito') || t.includes('saneante') || t.includes('detergente') || t.includes('limpeza') || t.includes('sabão')) {
    applications.add('Fabricação de saneantes, detergentes e cloro/hipoclorito');
    applications.add('Espessamento e processos químicos industriais');
    types.add('Cloreto de sódio industrial de alta pureza');
    types.add('Sal refinado e moído industrial');
  }

  if (t.includes('petróleo') || t.includes('petroleo') || t.includes('gás') || t.includes('perfuração') || t.includes('drilling')) {
    applications.add('Fluidos de perfuração e completação de poços');
    types.add('Sal grosso e moído industrial');
    types.add('Sal micronizado');
  }

  if (t.includes('alimento') || t.includes('carne') || t.includes('frigorífico') || t.includes('frigorifico') || t.includes('pescado') || t.includes('laticínio') || t.includes('laticinio') || t.includes('queijo') || t.includes('embutido')) {
    applications.add('Salmoura, salga, cura e conservação de alimentos');
    types.add('Sal refinado e extra-refinado');
    types.add('Sal moído e grosso');
  }

  if (t.includes('têxtil') || t.includes('textil') || t.includes('tecido') || t.includes('tinturaria') || t.includes('tingimento')) {
    applications.add('Fixação de corantes no tingimento e beneficiamento têxtil');
    types.add('Sal refinado de baixa dureza');
    types.add('Sal moído industrial');
  }

  if (t.includes('curtume') || t.includes('couro') || t.includes('pele')) {
    applications.add('Conservação, salga e píquel de peles no curtume');
    types.add('Sal grosso e moído para curtume');
  }

  if (applications.size === 0) {
    applications.add('Suplementação animal (gado/pecuária) e uso industrial');
    types.add('Sal pecuário (branco, grosso e moído) e sal refinado');
  }

  return { applications: Array.from(applications), types: Array.from(types) };
}
