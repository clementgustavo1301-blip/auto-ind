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
    'tratamento de água', 'estação de tratamento', 'eta', 'ete', 'abrandamento', 'troca iônica',
    'resina', 'regeneração de resinas', 'cloro', 'hipoclorito', 'saneantes', 'domissanitários',
    'petroquímica', 'química', 'produtos químicos', 'insumos químicos', 'perfuração', 'petróleo e gás',
    'salina', 'frigorífico', 'abatedouro', 'processamento de carnes', 'embutidos', 'charqueada',
    'pescados', 'beneficiamento de pescado', 'curtume', 'couro', 'peles', 'saneamento',
    'produção de cloro', 'produtos de limpeza', 'detergentes', 'sabões', 'tinturaria',
    'beneficiamento têxtil', 'tingimento', 'caldeira', 'laticínios', 'queijaria', 'fábrica de queijos',
    'nutrição animal', 'suplemento mineral', 'sal mineral', 'ração animal'
  ],
  medium: [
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
  'beleza', 'cabelo', 'estética', 'salão', 'manicure', 'spa', 'restaurante', 'lanchonete',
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

  // Se o próprio nome/categoria principal for claramente varejo/serviço local não-industrial, reduz o score
  const hasNegative = NEGATIVE_KEYWORDS.some(kw => entityIdentity.includes(kw));
  if (hasNegative) {
    return {
      score: 10,
      potential: 'Baixo',
      justification: 'Atividade comercial ou serviço local sem demanda fabril de sal industrial.'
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

  // Bônus se o nome/categoria indicar explicitamente planta industrial ou fábrica
  if (/\b(ind[uú]stria|f[aá]brica|usina|curtume|frigor[ií]fico|latic[ií]nios|tinturaria|qu[ií]mica|saneamento)\b/i.test(entityIdentity)) {
    baseScore += 18;
  }

  // Ajuste dinâmico aprendido com o histórico de qualificações/desqualificações reais no WhatsApp
  const adaptiveBoost = computeAdaptiveSaltBoost(entityIdentity, learningState);
  baseScore += adaptiveBoost;

  let score = Math.max(5, Math.min(100, baseScore));

  // Se o CNAE oficial da Receita indicou forte perfil industrial, garantir piso alto de score
  if (cnaeDescricao) {
    const cnae = cnaeDescricao.toLowerCase();
    if (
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
      score = Math.max(score, 82);
    }
  }

  if (score <= 15 && selectedSegments.length > 0) {
    score = 42;
  }

  let potential: ConsumptionPotential = 'Desconhecido';
  let justification = 'Sem informações suficientes para classificar o uso industrial de sal.';

  if (score >= 75) {
    potential = 'Alto';
    justification = 'Planta industrial com processos de alto consumo de sal (tratamento de água/caldeiras, químicos/saneantes, frigorífico/laticínios, têxtil ou curtume).';
  } else if (score >= 50) {
    potential = 'Médio';
    justification = 'Indústria de transformação ou beneficiamento cujas etapas produtivas utilizam cloreto de sódio regularmente.';
  } else {
    potential = 'Baixo';
    justification = 'Empresa com baixa evidência de consumo recorrente de sal industrial em escala fabril.';
  }

  return { score, potential, justification };
}

export function guessSaltDetails(text: string): { applications: string[]; types: string[] } {
  const applications = new Set<string>();
  const types = new Set<string>();
  const t = text.toLowerCase();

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
    types.add('Sal refinado e extra-refinado industrial');
    types.add('Sal moído e grosso iodado/industrial');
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

  if (t.includes('ração') || t.includes('racao') || t.includes('nutrição animal') || t.includes('mineral')) {
    applications.add('Formulação de suplementos minerais e ração animal');
    types.add('Sal moído branco para nutrição animal');
  }

  if (applications.size === 0) {
    applications.add('Processos industriais e tratamento de utilidades');
    types.add('Sal industrial (grosso, moído e refinado)');
  }

  return { applications: Array.from(applications), types: Array.from(types) };
}
