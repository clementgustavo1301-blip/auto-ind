import {
  AutomationLead,
  AutomationMessage,
  AutomationProfileId,
  AutomationSettings,
  InterestLevel,
  AutomationLeadStatus
} from '@/types';
import {
  getAutomationSettings,
  getAutomationMessages,
  addAutomationMessage,
  updateAutomationLead,
  addAutomationLog,
  getAutomationLeads
} from './automation';
import { supabase } from './supabase';
import { sendWhatsAppHumanBubbles, getWhatsAppInbound, clearWhatsAppInbound } from './whatsapp';
import { toDialablePhone, isSamePhone, cleanPhoneDigits, isWhatsAppGroup } from './phone';
import { isBlacklistedPhone } from './phoneBlacklist';
import { notifyLeadQualified } from './pushNotifications';
import {
  buildEvolutionaryPromptContext,
  getAILearningState,
  recordClientInteractionLearning
} from './aiLearning';
import { guessSaltDetails } from './industryScoring';
import { ECOPREV_URL, resolveAutomationProfileId } from './automationProfiles';

export type LeadIntentTag =
  | 'greeting'
  | 'auto_reply'
  | 'identity_check'
  | 'curiosity'
  | 'fit_confirmed'
  | 'objection'
  | 'pricing_or_demo'
  | 'ready_for_handoff'
  | 'not_interested'
  | 'polite_closing';

export interface AIQualificationResult {
  replyMessage: string;
  interestLevel: InterestLevel;
  qualificationStatus: AutomationLeadStatus;
  notes: string;
  shouldNotifyHuman: boolean;
  intent?: LeadIntentTag;
}

export interface ConversationTurnContext {
  /** Quantos turnos completos de resposta do lead existiram ANTES do turno atual */
  priorInboundTurns: number;
  /** Quantos turnos de resposta a IA já enviou APÓS a primeira mensagem do lead (ignora múltiplos balões do disparo inicial) */
  aiResponseTurns: number;
  /** Texto consolidado do último turno outbound enviado ao lead */
  lastOutboundTurnText: string;
  /** Verdadeiro somente quando a IA já respondeu ao lead (aiResponseTurns >= 1) e ofereceu explicitamente handoff/demo/análise/cotação */
  lastOutboundOfferedHandoff: boolean;
}

/**
 * Normaliza texto removendo acentos, pontuação e espaços extras
 */
export function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-.,!?;:()_—/\\|"'`~*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Verifica se o lead enviou uma mensagem de agradecimento ou confirmação cordial
 * (ex: "obrigado", "valeu", "ok", "perfeito", "combinado", "aguardo", "ate", etc.)
 */
export function isThankYouOrPoliteClosing(text: string): boolean {
  if (!text) return false;
  const t = normalizeText(text);

  const politeTokens = [
    'obrigado', 'obrigada', 'obg', 'valeu', 'vlw', 'show', 'show de bola',
    'perfeito', 'combinado', 'combinados', 'blz', 'beleza', 'ok', 'okk', 'okay',
    'certo', 'tks', 'thanks', 'thx', 'agradeco', 'agradecemos',
    'otimo', 'ta bom', 'tabom', 'ta certo', 'tudo bem',
    'aguardo', 'no aguardo', 'maravilha', 'muito obrigado', 'muito obrigada',
    'fechado', 'tranquilo', 'disponha', 'abraco', 'forte abraco',
    'ate breve', 'ate logo', 'ate mais', 'ate', 'tmj', 'top'
  ];

  if (politeTokens.includes(t)) return true;

  if (
    t.length <= 50 &&
    politeTokens.some(
      token =>
        t === token ||
        t.startsWith(token + ' ') ||
        t.endsWith(' ' + token) ||
        t.includes(' ' + token + ' ')
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Verifica se em mensagens anteriores enviadas ao lead já foi prometido que o Gustavo (ou consultor) entrará em contato
 */
export function checkAlreadyPromisedContact(history: AutomationMessage[]): boolean {
  return history.some(m => {
    if (m.direction !== 'outbound') return false;
    const text = normalizeText(m.content);
    const hasName = text.includes('gustavo') || text.includes('consultor') || text.includes('especialista');
    const hasContactAction =
      text.includes('entrara em contato') ||
      text.includes('vai entrar em contato') ||
      text.includes('fala com voce') ||
      text.includes('falara com voce') ||
      text.includes('vai te chamar') ||
      text.includes('te chamara') ||
      text.includes('repassei') ||
      text.includes('passei aqui para') ||
      text.includes('ja avisei');
    return hasName && hasContactAction;
  });
}

/**
 * Verifica se a mensagem cordial final de despedida / handoff já foi enviada após a promessa de contato
 */
export function checkAlreadySentCordialClosing(history: AutomationMessage[]): boolean {
  let promisedIndex = -1;
  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    if (m.direction === 'outbound' && checkAlreadyPromisedContact([m])) {
      promisedIndex = i;
      break;
    }
  }
  if (promisedIndex === -1) return false;

  const messagesAfterPromise = history.slice(promisedIndex + 1);
  return messagesAfterPromise.some(m => m.direction === 'outbound');
}

/**
 * Analisa turnos reais da conversa (agrupando múltiplos balões consecutivos em 1 único turno)
 * Corrige o bug onde o disparo inicial dividido em 2 balões fazia a IA achar que já tinha havido follow-up!
 */
export function analyzeConversationTurns(history: AutomationMessage[]): ConversationTurnContext {
  if (!Array.isArray(history) || history.length === 0) {
    return {
      priorInboundTurns: 0,
      aiResponseTurns: 0,
      lastOutboundTurnText: '',
      lastOutboundOfferedHandoff: false
    };
  }

  // Agrupa mensagens consecutivas da mesma direção em turnos
  const turns: Array<{ direction: 'inbound' | 'outbound'; text: string }> = [];
  for (const m of history) {
    if (!m.content?.trim()) continue;
    const lastTurn = turns[turns.length - 1];
    if (lastTurn && lastTurn.direction === m.direction) {
      lastTurn.text += '\n' + m.content.trim();
    } else {
      turns.push({ direction: m.direction, text: m.content.trim() });
    }
  }

  // Se o último turno é inbound, ele representa a mensagem atual sendo analisada
  const turnsBeforeCurrent =
    turns.length > 0 && turns[turns.length - 1].direction === 'inbound'
      ? turns.slice(0, -1)
      : turns;

  let seenFirstInbound = false;
  let priorInboundTurns = 0;
  let aiResponseTurns = 0;
  let lastOutboundTurnText = '';

  for (const turn of turnsBeforeCurrent) {
    if (turn.direction === 'inbound') {
      seenFirstInbound = true;
      priorInboundTurns++;
    } else {
      lastOutboundTurnText = turn.text;
      if (seenFirstInbound) {
        aiResponseTurns++;
      }
    }
  }

  const normLastOut = normalizeText(lastOutboundTurnText);
  const offeredNextStep =
    normLastOut.includes('posso pedir para o gustavo') ||
    normLastOut.includes('faz sentido o gustavo') ||
    normLastOut.includes('gostaria que o gustavo') ||
    normLastOut.includes('gustavo te mandar') ||
    normLastOut.includes('gustavo te enviar') ||
    normLastOut.includes('gustavo te apresentar') ||
    normLastOut.includes('gustavo te mostrar') ||
    normLastOut.includes('apresentar na pratica') ||
    normLastOut.includes('mostrar na pratica') ||
    normLastOut.includes('enviar uma analise') ||
    normLastOut.includes('mandar uma analise') ||
    normLastOut.includes('enviar um diagnostico') ||
    normLastOut.includes('mandar um diagnostico') ||
    normLastOut.includes('nosso consultor te enviar') ||
    normLastOut.includes('enviar a tabela') ||
    normLastOut.includes('enviar uma cotacao') ||
    normLastOut.includes('montarmos sua cotacao') ||
    normLastOut.includes('agendar uma demonstracao') ||
    normLastOut.includes('falar com o gustavo') ||
    normLastOut.includes('receber uma cotacao') ||
    normLastOut.includes('receber uma analise');

  return {
    priorInboundTurns,
    aiResponseTurns,
    lastOutboundTurnText,
    lastOutboundOfferedHandoff: aiResponseTurns >= 1 && offeredNextStep
  };
}

/**
 * Detecta mensagens automáticas / URAs / menus de WhatsApp Business para não qualificar nem conversar com robô
 */
export function isAutoReplyOrBotMenu(text: string): boolean {
  if (!text) return false;
  const norm = normalizeText(text);
  if (norm.length < 12) return false;

  const strongAutoMarkers = [
    'mensagem automatica',
    'atendimento automatico',
    'resposta automatica',
    'robo de atendimento',
    'assistente virtual',
    'horario de atendimento',
    'fora do horario',
    'nosso horario de funcionamento',
    'no momento nao podemos atender',
    'no momento nao estamos disponiveis',
    'estamos ausentes no momento',
    'digite o numero da opcao',
    'escolha uma das opcoes',
    'selecione uma opcao',
    'digite 1 para',
    '1 para falar com',
    'tecle 1',
    'para agilizar seu atendimento',
    'informe seu cpf',
    'informe seu nome completo e assunto'
  ];

  if (strongAutoMarkers.some(m => norm.includes(m))) {
    return true;
  }

  // Menu numerado típico de URA (ex: "1 - Trabalhista ... 2 - Previdenciário")
  const hasNumberedMenu = /(?:^|\s)[1️⃣1]\s*[-–.)]?\s*\w+.*(?:^|\s)[2️⃣2]\s*[-–.)]?\s*\w+/i.test(text);
  if (hasNumberedMenu && (norm.includes('bem vindo') || norm.includes('atendimento') || norm.includes('opcao') || norm.includes('digite') || norm.includes('como posso ajudar'))) {
    return true;
  }

  // Saudação institucional longa de WhatsApp Business sem resposta direta à nossa mensagem
  if (
    norm.length >= 65 &&
    (norm.includes('obrigado por entrar em contato') || norm.includes('agradecemos o seu contato') || norm.includes('seja bem vindo')) &&
    (norm.includes('como podemos ajudar') || norm.includes('como posso ajudar') || norm.includes('em breve retornaremos') || norm.includes('em breve responderemos') || norm.includes('logo retornaremos'))
  ) {
    return true;
  }

  return false;
}

/**
 * Verifica recusa, desinteresse ou negação explícita (sempre avaliado ANTES de padrões positivos)
 */
export function hasExplicitRefusalOrNegation(text: string, profile: AutomationProfileId): boolean {
  if (!text) return false;
  const norm = normalizeText(text);

  const exactRefusals = new Set([
    'nao', 'nao obrigado', 'nao obrigada', 'nao obg', 'agora nao', 'hoje nao',
    'no momento nao', 'sem interesse', 'dispenso', 'passo', 'negativo'
  ]);
  if (exactRefusals.has(norm)) return true;

  const universalRefusalPatterns = [
    'nao temos interesse', 'nao tenho interesse', 'nao ha interesse',
    'nao me interessa', 'nao nos interessa', 'nao interessa',
    'nao e interessante', 'sem interesse', 'nao quero', 'nao queremos',
    'nao precisamos', 'nao preciso', 'nao estamos precisando',
    'nao temos demanda', 'nao tenho demanda', 'nao e o foco', 'nao e foco',
    'no momento nao', 'agora nao', 'nesse momento nao', 'neste momento nao',
    'por enquanto nao', 'no momento estamos completos',
    'nao usamos', 'nao utilizamos', 'nao consumimos', 'nao trabalhamos com isso',
    'ja temos fornecedor', 'ja temos fornecedores', 'ja temos site',
    'ja temos equipe', 'ja temos agencia', 'ja temos assessoria',
    'ja tem alguem que faz', 'ja tem alguem', 'ja tenho alguem',
    'ja tem quem faz', 'ja tem quem faca', 'ja tenho quem faca', 'ja temos quem faca',
    'ja tem pessoa que faz', 'ja tem gente que faz', 'ja cuidamos disso',
    'ja fazemos internamente', 'ja temos quem cuide', 'ja tem quem cuide',
    'ja temos alguem que cuida', 'ja tem alguem que cuida',
    'ja e feito', 'ja temos empresa', 'ja temos parceria',
    'favor retirar', 'retirar meu numero', 'retire meu numero', 'remover meu numero',
    'numero errado', 'engano', 'contato errado',
    'nao obrigado', 'nao obrigada', 'nao muito obrigado', 'nao muito obrigada',
    'nao valeu', 'nao agradeco', 'infelizmente nao', 'nao precisa', 'dispensamos',
    'agradeco mas nao', 'obrigado mas nao',
    'obrigada mas nao', 'obrigado mas ja', 'obrigada mas ja',
    'pare de mandar', 'nao mande mais', 'parar de receber', 'nao entre mais em contato'
  ];

  if (universalRefusalPatterns.some(p => norm.includes(p))) return true;

  if (profile === 'sergio') {
    const sergioRefusals = [
      'nao trabalhamos com sal', 'nao usa sal', 'nao usamos sal',
      'nao utiliza sal', 'nao utilizamos sal', 'nao compramos sal'
    ];
    if (sergioRefusals.some(p => norm.includes(p))) return true;
  }

  if (profile === 'gustavo_ecoprev') {
    const ecoPrevRefusals = [
      'nao atuamos com trabalhista', 'nao atuamos na area trabalhista',
      'nao fazemos trabalhista', 'nao trabalhamos com trabalhista',
      'nao atuamos nessa area', 'nao atuamos com pericia',
      'nao trabalhamos com pericia', 'nao fazemos pericia',
      'nao precisamos de perito', 'nao precisamos de laudo',
      'ja temos perito', 'ja temos medico perito', 'ja tenho perito',
      'ja temos medico', 'ja temos um medico', 'ja temos clinica',
      'ja temos assistente tecnico', 'ja temos clinica parceira',
      'ja temos parceiro', 'ja temos medico do trabalho'
    ];
    if (ecoPrevRefusals.some(p => norm.includes(p))) return true;
  }

  return false;
}

/**
 * Identifica respostas curtas/ambíguas ("sim", "ok", "pode falar", "sou eu", "atuamos sim", saudações)
 * que NUNCA devem qualificar sozinhas sem descoberta real ou oferta prévia de handoff!
 */
export function isBareAffirmativeOrGreeting(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return true;

  const bareSet = new Set([
    'sim', 's', 'ss', 'sss', 'simm', 'simmm', 'sim sim', 'sim por favor',
    'sim tudo bem', 'sim tudo otimo', 'sim e voce', 'sim e com voce', 'sim e vc',
    'ola', 'oi', 'oii', 'opa', 'bom dia', 'boa tarde', 'boa noite',
    'ola bom dia', 'ola boa tarde', 'ola boa noite', 'oi bom dia', 'oi boa tarde',
    'ola tudo bem', 'oi tudo bem', 'tudo bem', 'tudo otimo', 'tudo joia', 'tudo certo',
    'tudo sim', 'tudo bem e voce', 'tudo bem e vc', 'tudo otimo e voce',
    'ok', 'okk', 'okay', 'blz', 'beleza', 'certo', 'entendi', 'legal', 'bacana', 'show', 'top',
    'pode falar', 'pode dizer', 'fala', 'fala ai', 'diga', 'diga la', 'diga ai', 'pois nao', 'em que posso ajudar',
    'sou eu', 'sou eu sim', 'sim sou eu', 'eu mesmo', 'eu mesma', 'comigo mesmo', 'comigo mesma',
    'eu que cuido', 'sou o responsavel', 'sou a responsavel', 'fala comigo mesmo', 'isso mesmo', 'isso', 'exato',
    'atuamos sim', 'atuamos', 'sim atuamos', 'fazemos sim', 'trabalhamos sim',
    'usamos sim', 'usamos', 'sim usamos', 'utilizamos sim', 'temos sim', 'tenho sim', 'costumamos sim',
    'interessante', 'achei interessante', 'parece interessante', 'me conta mais', 'pode mandar'
  ]);

  if (bareSet.has(norm)) return true;

  // Frases muito curtas (<= 3 palavras) que são apenas saudação + "sim" ou "pode falar"
  const words = norm.split(' ').filter(Boolean);
  if (words.length <= 3) {
    const fillerWords = new Set([
      'ola', 'oi', 'bom', 'boa', 'dia', 'tarde', 'noite', 'tudo', 'bem', 'otimo',
      'sim', 'ss', 'ok', 'certo', 'beleza', 'blz', 'pode', 'falar', 'dizer', 'diga',
      'sou', 'eu', 'mesmo', 'mesma', 'aqui', 'e', 'com', 'voce', 'vc', 'obrigado',
      'obrigada', 'claro', 'pois', 'nao', 'atuamos', 'usamos', 'temos', 'tenho'
    ]);
    if (words.every(w => fillerWords.has(w))) {
      return true;
    }
  }

  return false;
}

/**
 * Identifica perguntas puramente exploratórias ("como funciona?", "me explica melhor", "o que fazem?")
 * que exigem uma resposta explicativa da IA ANTES de qualificar e passar ao humano.
 */
export function isExploratoryQuestion(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return false;

  const questionPhrases = [
    'como funciona', 'como e que funciona', 'como seria', 'como trabalha',
    'como voces trabalham', 'me explica', 'explica melhor', 'pode explicar',
    'o que voces fazem', 'o que e isso', 'o que e o ecoprev', 'do que se trata',
    'sobre o que', 'qual o assunto', 'qual assunto', 'quem fala', 'quem e',
    'de qual empresa', 'que empresa', 'quais servicos', 'quais laudos',
    'quais pareceres', 'quais tipos', 'como funciona a parceria',
    'como e essa parceria', 'como seria essa parceria', 'me passe mais detalhes',
    'mais detalhes', 'mais informacoes', 'quero entender melhor',
    'quero saber mais', 'saber mais', 'entender mais', 'gostaria de entender',
    'gostaria de saber mais', 'me conte mais', 'fale mais sobre'
  ];

  return questionPhrases.some(p => norm.includes(p));
}

/**
 * Detecta SINAL COMERCIAL FORTE e inequívoco (pedido real de preço/plano/proposta/cotação/demo/reunião/handoff).
 * NUNCA dispara para "sim" solto, "pode falar", "como funciona?" ou texto com negação!
 */
export function hasStrongCommercialSignal(text: string, profile: AutomationProfileId): boolean {
  if (!text) return false;
  if (hasExplicitRefusalOrNegation(text, profile)) return false;

  const norm = normalizeText(text);

  // Sinais comerciais inequívocos (válidos em qualquer turno)
  const strongCommercialPatterns = [
    // Pedidos de preço, planos, proposta, orçamento, cotação, tabela
    'quanto custa', 'qual o valor', 'quais os valores', 'qual o preco', 'quais os precos',
    'quais os planos', 'qual o plano', 'valores dos planos', 'tabela de preco', 'tabela de precos',
    'me manda a tabela', 'manda a tabela', 'envia a tabela', 'pode mandar a tabela',
    'quero orcamento', 'solicito orcamento', 'fazer um orcamento', 'mandar orcamento', 'enviar orcamento', 'passar orcamento',
    'quero proposta', 'mandar proposta', 'enviar proposta', 'receber proposta', 'uma proposta',
    'quero cotacao', 'gostaria de uma cotacao', 'fazer uma cotacao', 'mandar cotacao', 'enviar cotacao', 'receber cotacao', 'passar cotacao',
    // Pedidos explícitos de demonstração, reunião, ligação, teste ou credenciamento
    'quero demonstracao', 'ver demonstracao', 'solicitar demonstracao', 'agendar demonstracao',
    'quero uma demonstracao', 'fazer demonstracao', 'mostrar na pratica', 'ver na pratica', 'conhecer na pratica',
    'quero testar', 'fazer um teste', 'liberar acesso', 'credenciamento', 'me credenciar', 'fazer o credenciamento',
    'agendar reuniao', 'marcar reuniao', 'fazer uma reuniao', 'marcar uma call', 'fazer uma call',
    'pode me ligar', 'pode ligar', 'vamos conversar por telefone',
    // Pedido explícito para falar com o Gustavo / Sérgio / consultor
    'pode chamar o gustavo', 'pode chamar gustavo', 'chama o gustavo', 'chama gustavo',
    'fala com o gustavo', 'falar com o gustavo', 'passa pro gustavo', 'passa para o gustavo',
    'pode pedir pro gustavo', 'pode pedir para o gustavo', 'gustavo pode me chamar',
    'pode chamar o consultor', 'falar com o consultor', 'falar com o sergio',
    // Intenção de contratação / fechamento explícito
    'quero contratar', 'tenho interesse em contratar', 'vamos fechar', 'quero fechar',
    'quero firmar parceria', 'vamos firmar parceria', 'tenho interesse na parceria',
    'temos interesse na parceria', 'quero ser parceiro', 'queremos ser parceiros',
    'gostaria de firmar parceria', 'quero conhecer o ecoprev'
  ];

  if (strongCommercialPatterns.some(p => norm.includes(p))) {
    return true;
  }

  // "Tenho interesse" / "temos interesse" qualifica quando acompanhado de contexto real (não apenas "sim" solto)
  if (
    (norm.includes('tenho interesse') || norm.includes('temos interesse') || norm.includes('estou interessado') || norm.includes('estou interessada')) &&
    !isExploratoryQuestion(text)
  ) {
    return true;
  }

  // Perfil Sérgio: se o lead já informou volume concreto de sal (toneladas / kg / sacos / big bag) + uso
  if (
    profile === 'sergio' &&
    /\b\d+\s*(t|ton|tonelada|toneladas|kg|quilos|saco|sacos|big\s*bag)\b/i.test(norm) &&
    (norm.includes('sal') || norm.includes('usamos') || norm.includes('compramos') || norm.includes('consumimos') || norm.includes('mes') || norm.includes('mensal'))
  ) {
    return true;
  }

  return false;
}

/**
 * Verifica se o lead confirmou positivamente o convite de handoff (usado SOMENTE quando lastOutboundOfferedHandoff === true)
 */
function isPositiveHandoffConfirmation(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return false;

  const confirmPhrases = [
    'sim', 'sim pode', 'pode', 'pode sim', 'claro', 'com certeza',
    'quero', 'quero sim', 'bora', 'vamos', 'vamos sim', 'positivo',
    'pode mandar', 'manda ai', 'pode enviar', 'envia sim', 'pode chamar',
    'pode pedir', 'faz sentido', 'faz sentido sim', 'gostaria', 'gostaria sim',
    'aceito', 'por favor', 'otimo pode', 'beleza pode', 'combinado'
  ];

  if (confirmPhrases.includes(norm)) return true;

  // Confirmação curta (<= 65 chars) sem interrogação de dúvida aberta
  if (
    norm.length <= 65 &&
    !text.includes('?') &&
    !isExploratoryQuestion(text) &&
    (norm.startsWith('sim ') || norm.startsWith('pode ') || norm.startsWith('claro ') || norm.startsWith('quero ') || norm.includes('pode mandar') || norm.includes('pode enviar') || norm.includes('pode chamar') || norm.includes('pode pedir'))
  ) {
    return true;
  }

  return false;
}

/**
 * Agrupa mensagens seguidas enviadas pelo cliente (burst) desde a última resposta do SDR
 * para que a IA entenda o pensamento completo quando o cliente manda 2 ou 3 mensagens picadas.
 */
function buildEffectiveInboundText(incomingText: string, history: AutomationMessage[]): string {
  const recentInbound: string[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.direction === 'outbound') break;
    if (m.direction === 'inbound' && m.content?.trim()) {
      recentInbound.unshift(m.content.trim());
    }
  }
  if (recentInbound.length === 0) return incomingText;
  const lastInHistory = recentInbound[recentInbound.length - 1];
  if (normalizeText(lastInHistory) !== normalizeText(incomingText)) {
    recentInbound.push(incomingText.trim());
  }
  // Remove textos duplicados dentro do mesmo burst
  const uniqueBurst: string[] = [];
  for (const item of recentInbound) {
    if (!uniqueBurst.some(u => normalizeText(u) === normalizeText(item))) {
      uniqueBurst.push(item);
    }
  }
  return uniqueBurst.slice(-4).join(' | ');
}

/**
 * Gera argumento consultivo personalizado por segmento para o Gustavo (Tech & Design Studio)
 */
function buildGustavoSegmentPitch(lead: AutomationLead): string {
  const seg = normalizeText(lead.segment || '');
  const company = lead.company_name || 'sua empresa';
  const city = lead.city || 'sua região';

  if (seg.includes('clinica') || seg.includes('medica') || seg.includes('odonto') || seg.includes('dentista') || seg.includes('saude')) {
    return `Nós ajudamos clínicas em ${city} a captarem mais pacientes particulares pelo Google e por IAs (como ChatGPT), com páginas de alta conversão integradas ao WhatsApp.\n\nHoje vocês estão buscando aumentar a captação de pacientes particulares na ${company}?`;
  }
  if (seg.includes('advocacia') || seg.includes('advogado') || seg.includes('juridic')) {
    return `Nosso studio estrutura o posicionamento digital de escritórios em ${city} para serem recomendados no Google e em buscas de IA quando clientes procuram especialistas na sua área.\n\nHoje vocês estão investindo na presença digital da ${company} ou captam mais por indicação?`;
  }
  if (seg.includes('imobiliaria') || seg.includes('construtora') || seg.includes('arquitetura') || seg.includes('engenharia')) {
    return `Nós criamos sites de alta conversão e posicionamento no Google e IAs para destacar os projetos e imóveis da ${company} e atrair clientes mais qualificados no WhatsApp.\n\nVocês estão buscando melhorar a captação digital em ${city} atualmente?`;
  }
  if (seg.includes('contabil') || seg.includes('consultoria')) {
    return `Nós ajudamos empresas de ${lead.segment || 'consultoria'} a gerarem mais demanda B2B posicionando a marca no topo do Google e nas recomendações de IA.\n\nHoje vocês captam clientes pelo digital ou mais por indicação na ${company}?`;
  }
  return `O Gustavo lidera um studio especializado em criação de sites de alta conversão, sistemas sob medida e posicionamento para empresas serem recomendadas no Google e em IAs.\n\nHoje vocês estão buscando ampliar a captação de clientes pelo digital na ${company}?`;
}

/**
 * Gera argumento técnico personalizado por segmento para o Sérgio (Sal Industrial / LeadCore)
 */
function buildSergioSegmentPitch(lead: AutomationLead): string {
  const company = lead.company_name || 'sua indústria';
  const details = guessSaltDetails(`${lead.company_name} ${lead.segment || ''}`);
  const mainApp = details.applications[0]?.toLowerCase() || 'processos industriais';
  const mainTypes = details.types.slice(0, 2).join(' e ').toLowerCase() || 'sal grosso, moído e refinado';

  return `Somos distribuidores diretos de ${mainTypes} de alta pureza para ${mainApp}, com fornecimento contínuo em sacaria de 25kg ou Big Bag.\n\nQual tipo de sal e volume aproximado vocês costumam utilizar por mês na ${company}?`;
}

/**
 * Gera argumento consultivo personalizado por segmento para o Gustavo EcoPrev (Direito Trabalhista)
 */
function buildGustavoEcoPrevPitch(lead: AutomationLead): string {
  const seg = normalizeText(lead.segment || '');
  const company = lead.company_name || 'seu escritório';

  if (seg.includes('empresarial') || seg.includes('patronal')) {
    return `Na parceria com a Ecoclinic (clínica especializada em medicina ocupacional), o escritório envia exames, atestados e laudos pelo EcoPrev (${ECOPREV_URL}) e médicos do trabalho emitem pareceres técnicos padronizados com CID-10/CID-11, nexo causal e capacidade laborativa no timbrado oficial.\n\nHoje vocês costumam atender demandas trabalhistas empresariais em ${company} que precisam desse apoio médico-pericial?`;
  }
  if (seg.includes('previdenci') || seg.includes('acidente') || seg.includes('inss') || seg.includes('ocupacional')) {
    return `Na parceria com a Ecoclinic (clínica especializada em medicina ocupacional), o escritório centraliza prontuários em PDF ou imagem no EcoPrev (${ECOPREV_URL}), a plataforma monta a linha do tempo clínica e médicos do trabalho emitem o parecer técnico oficial com CID-10/CID-11, nexo causal e concausalidade.\n\nHoje vocês atuam com frequência em casos de incapacidade ou acidente de trabalho que demandam laudo pericial?`;
  }
  return `Na parceria com a Ecoclinic (clínica especializada em medicina ocupacional), disponibilizamos médicos especialistas em medicina ocupacional pelo EcoPrev (${ECOPREV_URL}) para organizar prontuários e emitir laudos periciais, previdenciários e pareceres técnicos com CID-10/CID-11, nexo causal e capacidade laborativa.\n\nHoje vocês costumam atuar em ${company} com casos trabalhistas ou previdenciários que precisam desse apoio médico-pericial?`;
}

/**
 * Gera uma explicação direta quando o lead pergunta "como funciona?" / "me explica melhor"
 */
function buildHowItWorksReply(lead: AutomationLead, profile: AutomationProfileId): string {
  const company = lead.company_name || 'sua empresa';

  if (profile === 'gustavo_ecoprev') {
    return `Funciona de forma simples e 100% online pelo EcoPrev (${ECOPREV_URL}): o escritório anexa exames, receitas e laudos em PDF ou imagem em um único protocolo e a plataforma organiza tudo em uma linha do tempo clínica com datas, CRM, medicações e CID-10/CID-11.\n\nEm seguida, um Médico do Trabalho da Ecoclinic revisa os documentos originais lado a lado e emite o Parecer Técnico Médico-Pericial no papel timbrado oficial com nexo causal e capacidade laborativa.\n\nSe fizer sentido para ${company}, posso pedir para o Gustavo te apresentar a parceria na prática?`;
  }

  if (profile === 'sergio') {
    return `Trabalhamos com fornecimento direto B2B de sal industrial (grosso, moído, refinado e micronizado) com laudo técnico de pureza, em sacaria de 25kg ou Big Bag de 1.000kg.\n\nPara prepararmos uma proposta certinha para a ${company}, qual tipo de sal e volume médio mensal vocês costumam utilizar?`;
  }

  return `Nós analisamos como a ${company} aparece hoje no Google e nas buscas por IA (como ChatGPT e Perplexity) e estruturamos sites de alta conversão, SEO/GEO ou sistemas sob medida para gerar mais contatos qualificados.\n\nSe fizer sentido para a ${company}, posso pedir para o Gustavo te mandar uma análise rápida?`;
}

/**
 * Motor de Análise Heurística Inteligente e Multi-Estágio (Contextual + Aprendizado Contínuo)
 */
async function analyzeHeuristic(
  lead: AutomationLead,
  incomingText: string,
  history: AutomationMessage[],
  profile: AutomationProfileId = 'gustavo'
): Promise<AIQualificationResult> {
  const combinedText = buildEffectiveInboundText(incomingText, history);
  const normIncoming = normalizeText(combinedText);
  const turns = analyzeConversationTurns(history);

  // 0. Resposta automática / URA de WhatsApp Business -> NÃO qualifica e NÃO discute com robô!
  if (isAutoReplyOrBotMenu(combinedText)) {
    return {
      replyMessage: '',
      interestLevel: 'low',
      qualificationStatus: 'chatting',
      intent: 'auto_reply',
      notes: `[URA · Resp. automática] Mensagem automática detectada ("${incomingText.slice(0, 75)}"). Aguardando retorno humano.`,
      shouldNotifyHuman: false
    };
  }

  // 1. Padrões de Rejeição / Desinteresse / Negação (SEMPRE checado antes de qualquer interesse!)
  if (hasExplicitRefusalOrNegation(combinedText, profile)) {
    return {
      replyMessage:
        profile === 'sergio'
          ? 'Perfeito! Agradeço muito pelo retorno e pela atenção.\n\nSe precisarem de cotações no futuro, ficamos à disposição. Tenha um excelente dia! 🙏'
          : 'Perfeito! Agradeço muito pelo retorno e pela atenção.\n\nQualquer coisa no futuro, estamos à disposição. Tenha um excelente dia! 🙏',
      interestLevel: 'none',
      qualificationStatus: 'disqualified',
      intent: 'not_interested',
      notes: `[DESCARTADO · Recusa] Lead informou não ter interesse ou já possuir parceiro: "${incomingText.slice(0, 90)}"`,
      shouldNotifyHuman: false
    };
  }

  // 1.1 Regra de Handoff e Encerramento: se a IA já prometeu o contato e o lead agradece
  const alreadyPromisedContact = checkAlreadyPromisedContact(history);
  if (alreadyPromisedContact && isThankYouOrPoliteClosing(incomingText)) {
    return {
      replyMessage:
        profile === 'sergio'
          ? 'Por nada!\n\nEm breve nosso consultor comercial fala com você. Tenha um excelente dia! 😊'
          : profile === 'gustavo_ecoprev'
            ? 'Por nada!\n\nEm breve o Gustavo fala com você para apresentar o EcoPrev. Tenha um excelente dia! 😊'
            : 'Por nada!\n\nEm breve o Gustavo fala com você. Tenha um excelente dia! 😊',
      interestLevel: 'high',
      qualificationStatus: 'qualified',
      intent: 'polite_closing',
      notes: '[QUENTE · Confirmado] Lead agradeceu após confirmação de contato. Transferido para atendimento humano.',
      shouldNotifyHuman: true
    };
  }

  // 1.2 Pergunta sobre localização ("de onde você é?", "qual cidade?", "onde ficam?") -> informa Mossoró - RN APENAS porque perguntaram
  const locationPatterns = [
    'de onde voce e', 'de onde voces sao', 'voces sao de onde', 'voce e de onde',
    'qual cidade voce', 'qual cidade voces', 'qual sua cidade', 'qual a cidade de voces',
    'onde fica a empresa', 'onde voces ficam', 'fica onde', 'ficam onde',
    'voce fala de onde', 'voces falam de onde', 'sao daqui', 'e daqui de', 'qual estado'
  ];
  if (locationPatterns.some(p => normIncoming.includes(p))) {
    if (profile === 'sergio') {
      return {
        replyMessage: `Nós somos de Mossoró - RN, maior polo salineiro do Brasil, e atendemos indústrias de todo o país com logística dedicada.\n\nQual tipo de sal e volume médio vocês costumam utilizar na ${lead.company_name}?`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        intent: 'curiosity',
        notes: '[MORNO · Localização] Lead perguntou a localização; informado Mossoró - RN.',
        shouldNotifyHuman: false
      };
    }
    if (profile === 'gustavo_ecoprev') {
      return {
        replyMessage: `O Gustavo e a Ecoclinic Medicina do Trabalho ficam em Mossoró - RN, mas atendemos escritórios de todo o Brasil de forma 100% online pelo EcoPrev.\n\nVocês atuam com casos trabalhistas ou previdenciários que precisam de laudo pericial? Se fizer sentido, posso pedir para o Gustavo te apresentar a parceria na prática.`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        intent: 'curiosity',
        notes: '[MORNO · Localização] Lead perguntou a localização; informado Mossoró - RN (atendimento nacional online).',
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Nós somos de Mossoró - RN e atendemos empresas de todo o Brasil de forma 100% digital.\n\nPosso pedir para o Gustavo te enviar uma análise rápida da presença digital da ${lead.company_name}?`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      intent: 'curiosity',
      notes: '[MORNO · Localização] Lead perguntou a localização; informado Mossoró - RN.',
      shouldNotifyHuman: false
    };
  }

  // 2. Qualificação REAL (Sinal comercial forte OU confirmação explícita APÓS a IA ter oferecido handoff/demo/cotação em turno anterior)
  const strongSignal = hasStrongCommercialSignal(combinedText, profile);
  const confirmedAfterOffer =
    turns.lastOutboundOfferedHandoff && isPositiveHandoffConfirmation(combinedText);

  if (strongSignal || confirmedAfterOffer) {
    return {
      replyMessage: '', // Silêncio imediato para o humano assumir!
      interestLevel: 'high',
      qualificationStatus: 'qualified',
      intent: strongSignal ? 'pricing_or_demo' : 'ready_for_handoff',
      notes: strongSignal
        ? `[QUENTE · Interesse comercial] Lead solicitou detalhes comerciais/demonstração: "${incomingText.slice(0, 90)}"`
        : `[QUENTE · Confirmou handoff] Lead confirmou avançar após apresentação: "${incomingText.slice(0, 90)}"`,
      shouldNotifyHuman: true
    };
  }

  // 2.5 Consulta se há regra customizada aprendida para esta pergunta
  try {
    const learningState = await getAILearningState();
    const customRules = learningState.learnedInsights.filter(
      i => i.profile === profile && i.type === 'custom_rule' && i.effectiveResponse
    );
    for (const rule of customRules) {
      const ruleWords = normalizeText(rule.lesson).split(' ').filter(w => w.length >= 5);
      if (ruleWords.length > 0 && ruleWords.some(w => normIncoming.includes(w))) {
        return {
          replyMessage: rule.effectiveResponse!,
          interestLevel: 'medium',
          qualificationStatus: 'chatting',
          intent: 'curiosity',
          notes: `[MORNO · Diretriz IA] Respondido com regra aprendida: "${rule.lesson.slice(0, 60)}"`,
          shouldNotifyHuman: false
        };
      }
    }
  } catch {
    // Segue fluxo normal
  }

  // 3. Dúvidas exploratórias ("como funciona?", "me explica melhor", "quais laudos?", "quero saber mais")
  // -> NUNCA qualifica nem deixa no vácuo; responde de forma objetiva e convida para o próximo passo!
  if (isExploratoryQuestion(combinedText)) {
    return {
      replyMessage: buildHowItWorksReply(lead, profile),
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      intent: 'curiosity',
      notes: `[MORNO · Dúvida] Lead pediu explicação sobre como funciona: "${incomingText.slice(0, 85)}"`,
      shouldNotifyHuman: false
    };
  }

  // 4. Caso o lead pergunte "quem fala?" / "de qual empresa?" (se não pegou acima)
  const whoIsSpeakingPatterns = ['quem fala', 'quem e', 'quem gostaria', 'de qual empresa', 'que empresa'];
  if (whoIsSpeakingPatterns.some(p => normIncoming.includes(p))) {
    if (profile === 'sergio') {
      return {
        replyMessage: `Aqui é da equipe comercial da LeadCore Sal Industrial.\n\n${buildSergioSegmentPitch(lead)}`,
        interestLevel: 'low',
        qualificationStatus: 'chatting',
        intent: 'identity_check',
        notes: `[FRIO · Identificação] Lead perguntou quem fala. Explicado fornecimento de sal industrial.`,
        shouldNotifyHuman: false
      };
    }
    if (profile === 'gustavo_ecoprev') {
      return {
        replyMessage: `Aqui é da equipe do Gustavo, estamos firmando parceria entre a Ecoclinic (clínica especializada em medicina ocupacional) e escritórios trabalhistas por meio do EcoPrev (${ECOPREV_URL}).\n\n${buildGustavoEcoPrevPitch(lead)}`,
        interestLevel: 'low',
        qualificationStatus: 'chatting',
        intent: 'identity_check',
        notes: `[FRIO · Identificação] Lead perguntou quem fala. Explicada parceria de medicina ocupacional e EcoPrev.`,
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Aqui é da equipe do Gustavo, nosso studio é especializado em posicionamento no Google/IAs, sites de alta conversão e sistemas sob medida.\n\n${buildGustavoSegmentPitch(lead)}`,
      interestLevel: 'low',
      qualificationStatus: 'chatting',
      intent: 'identity_check',
      notes: `[FRIO · Identificação] Lead perguntou quem fala. Explicado trabalho do studio do Gustavo.`,
      shouldNotifyHuman: false
    };
  }

  // 5. Dúvidas técnicas específicas por perfil
  if (profile === 'sergio') {
    const logisticsPatterns = ['pedido minimo', 'quantidade minima', 'sacaria', 'big bag', 'frete', 'entrega', 'laudo', 'granulometria'];
    if (logisticsPatterns.some(p => normIncoming.includes(p))) {
      return {
        replyMessage: `Trabalhamos tanto com sacaria de 25kg quanto Big Bag de 1.000kg, com laudo técnico de pureza e entrega programada para ${lead.city || 'sua região'}.\n\nQual tipo de sal e volume médio vocês costumam utilizar na ${lead.company_name} para montarmos sua cotação?`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        intent: 'curiosity',
        notes: `[MORNO · Logística] Lead tirou dúvida técnica sobre fornecimento de sal.`,
        shouldNotifyHuman: false
      };
    }
  }

  if (profile === 'gustavo_ecoprev') {
    const ecoPrevTopicPatterns = [
      'laudo', 'parecer', 'pericia', 'perito', 'crm', 'cid', 'nexo',
      'concausalidade', 'prontuario', 'exame', 'timbrado', 'plataforma',
      'ecoprev', 'link', 'site', 'parceria', 'previdenciario', 'trabalhista', 'ocupacional'
    ];
    if (ecoPrevTopicPatterns.some(p => normIncoming.includes(p))) {
      return {
        replyMessage: buildHowItWorksReply(lead, 'gustavo_ecoprev'),
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        intent: 'curiosity',
        notes: `[MORNO · Dúvida EcoPrev] Lead comentou/perguntou sobre laudos ou parceria: "${incomingText.slice(0, 80)}"`,
        shouldNotifyHuman: false
      };
    }
  }

  // 6. Resposta curta/ambígua ("sim", "sou eu", "pode falar", "atuamos sim", saudações) -> NUNCA qualifica! Avança a descoberta!
  const isBare = isBareAffirmativeOrGreeting(combinedText);
  const interestAfterReply: InterestLevel =
    isBare && turns.aiResponseTurns === 0 ? 'low' : 'medium';
  const stageTag = interestAfterReply === 'low' ? 'FRIO · Abertura' : 'MORNO · Em descoberta';

  if (profile === 'sergio') {
    if (turns.aiResponseTurns === 0) {
      return {
        replyMessage: `Ótimo, prazer falar com você! 😊\n\n${buildSergioSegmentPitch(lead)}`,
        interestLevel: interestAfterReply,
        qualificationStatus: 'chatting',
        intent: isBare ? 'fit_confirmed' : 'greeting',
        notes: `[${stageTag}] Resposta inicial ("${incomingText.slice(0, 75)}"). Perguntado tipo de sal e volume mensal.`,
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Entendi perfeitamente!\n\nSe vocês utilizam sal grosso, moído ou refinado na operação da ${lead.company_name}, posso pedir para nosso consultor te enviar a tabela atualizada direto da salina. Pode ser por aqui mesmo?`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      intent: 'fit_confirmed',
      notes: `[MORNO · Descoberta] Continuação (turno ${turns.aiResponseTurns + 1}): "${incomingText.slice(0, 75)}"`,
      shouldNotifyHuman: false
    };
  }

  if (profile === 'gustavo_ecoprev') {
    if (turns.aiResponseTurns === 0) {
      return {
        replyMessage: `Que ótimo falar com você! 😊\n\n${buildGustavoEcoPrevPitch(lead)}`,
        interestLevel: interestAfterReply,
        qualificationStatus: 'chatting',
        intent: isBare ? 'fit_confirmed' : 'greeting',
        notes: `[${stageTag}] Resposta inicial ("${incomingText.slice(0, 75)}"). Apresentada parceria EcoPrev e feita pergunta de descoberta.`,
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Perfeito!\n\nPosso pedir para o Gustavo te apresentar a parceria com os médicos especialistas em medicina ocupacional e mostrar o EcoPrev (${ECOPREV_URL}) na prática para ${lead.company_name}?`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      intent: 'fit_confirmed',
      notes: `[MORNO · Descoberta] Continuação EcoPrev (turno ${turns.aiResponseTurns + 1}): "${incomingText.slice(0, 75)}"`,
      shouldNotifyHuman: false
    };
  }

  if (turns.aiResponseTurns === 0) {
    return {
      replyMessage: `Prazer em falar com você! 😊\n\n${buildGustavoSegmentPitch(lead)}`,
      interestLevel: interestAfterReply,
      qualificationStatus: 'chatting',
      intent: isBare ? 'fit_confirmed' : 'greeting',
      notes: `[${stageTag}] Resposta inicial ("${incomingText.slice(0, 75)}"). Apresentado diagnóstico digital e feita pergunta de descoberta.`,
      shouldNotifyHuman: false
    };
  }

  return {
    replyMessage: `Perfeito!\n\nPosso pedir para o Gustavo te mandar uma análise rápida por aqui mesmo mostrando as oportunidades que identificamos para a ${lead.company_name}?`,
    interestLevel: 'medium',
    qualificationStatus: 'chatting',
    intent: 'fit_confirmed',
    notes: `[MORNO · Descoberta] Continuação (turno ${turns.aiResponseTurns + 1}): "${incomingText.slice(0, 75)}"`,
    shouldNotifyHuman: false
  };
}

/**
 * Guardrail determinístico pós-LLM ("Anti-Sim-Cego"):
 * Garante que mesmo se o LLM tentar qualificar um "sim" solto, uma saudação, uma URA ou uma dúvida inicial,
 * o lead permaneça em descoberta ("chatting") com uma resposta inteligente e útil.
 */
export async function validateQualificationDecision(params: {
  result: AIQualificationResult;
  lead: AutomationLead;
  incomingText: string;
  history: AutomationMessage[];
  profile: AutomationProfileId;
}): Promise<AIQualificationResult> {
  const { result, lead, incomingText, history, profile } = params;
  const combinedText = buildEffectiveInboundText(incomingText, history);
  const turns = analyzeConversationTurns(history);

  // 1. Auto-resposta / URA nunca qualifica e não recebe spam da IA
  if (isAutoReplyOrBotMenu(combinedText)) {
    return {
      replyMessage: '',
      interestLevel: 'low',
      qualificationStatus: 'chatting',
      intent: 'auto_reply',
      notes: `[URA · Resp. automática] Mensagem automática detectada ("${incomingText.slice(0, 75)}"). Aguardando retorno humano.`,
      shouldNotifyHuman: false
    };
  }

  // 2. Recusa/negação explícita NUNCA pode virar qualified (corrige falsos positivos tipo "não me interessa")
  if (hasExplicitRefusalOrNegation(combinedText, profile)) {
    const closing =
      result.qualificationStatus === 'disqualified' && result.replyMessage?.trim()
        ? result.replyMessage.trim()
        : profile === 'sergio'
          ? 'Perfeito! Agradeço muito pelo retorno e pela atenção.\n\nSe precisarem de cotações no futuro, ficamos à disposição. Tenha um excelente dia! 🙏'
          : 'Perfeito! Agradeço muito pelo retorno e pela atenção.\n\nQualquer coisa no futuro, estamos à disposição. Tenha um excelente dia! 🙏';
    return {
      replyMessage: closing,
      interestLevel: 'none',
      qualificationStatus: 'disqualified',
      intent: 'not_interested',
      notes: result.notes || `[DESCARTADO · Recusa] "${incomingText.slice(0, 85)}"`,
      shouldNotifyHuman: false
    };
  }

  // Normaliza status/interestLevel retornados pelo LLM
  const normalizedLevel: InterestLevel =
    result.interestLevel === 'high' ||
    result.interestLevel === 'medium' ||
    result.interestLevel === 'low' ||
    result.interestLevel === 'none'
      ? result.interestLevel
      : result.qualificationStatus === 'qualified'
        ? 'high'
        : result.qualificationStatus === 'disqualified'
          ? 'none'
          : 'medium';

  const wantsQualified =
    result.qualificationStatus === 'qualified' || normalizedLevel === 'high';

  if (wantsQualified) {
    const alreadyPromised = checkAlreadyPromisedContact(history);
    const politeClosingAfterPromise = alreadyPromised && isThankYouOrPoliteClosing(incomingText);
    const strongSignal = hasStrongCommercialSignal(combinedText, profile);
    const confirmedHandoff =
      turns.lastOutboundOfferedHandoff && isPositiveHandoffConfirmation(combinedText);

    // Bloqueia qualificação prematura para:
    // - "sim" solto / saudação / "sou eu" / "pode falar" sem oferta prévia de handoff
    // - pergunta exploratória pura ("como funciona?", "me explica melhor") sem sinal comercial forte
    const isPremature =
      !politeClosingAfterPromise &&
      !strongSignal &&
      (!confirmedHandoff || isExploratoryQuestion(combinedText));

    if (isPremature) {
      const fallback = await analyzeHeuristic(lead, incomingText, history, profile);
      const safeInterest: InterestLevel = isBareAffirmativeOrGreeting(combinedText)
        ? turns.aiResponseTurns === 0
          ? 'low'
          : 'medium'
        : 'medium';
      const safeReply =
        result.replyMessage && result.replyMessage.trim().length >= 12
          ? result.replyMessage.trim()
          : fallback.replyMessage;

      return {
        replyMessage: safeReply,
        interestLevel: safeInterest,
        qualificationStatus: 'chatting',
        intent: isExploratoryQuestion(combinedText) ? 'curiosity' : 'fit_confirmed',
        notes: `[${safeInterest === 'low' ? 'FRIO' : 'MORNO'} · Em descoberta] ${result.notes || fallback.notes}`,
        shouldNotifyHuman: false
      };
    }

    // Qualificação legítima confirmada!
    return {
      replyMessage: politeClosingAfterPromise ? result.replyMessage || '' : '',
      interestLevel: 'high',
      qualificationStatus: 'qualified',
      intent: result.intent || (strongSignal ? 'pricing_or_demo' : 'ready_for_handoff'),
      notes: result.notes?.startsWith('[')
        ? result.notes
        : `[QUENTE · Qualificado] ${result.notes || incomingText.slice(0, 90)}`,
      shouldNotifyHuman: true
    };
  }

  // Se ficou em chatting mas o LLM devolveu resposta vazia por engano, gera resposta contextual
  if (result.qualificationStatus === 'chatting' && !result.replyMessage?.trim()) {
    const fallback = await analyzeHeuristic(lead, incomingText, history, profile);
    return {
      ...result,
      replyMessage: fallback.replyMessage,
      interestLevel: normalizedLevel === 'none' ? 'low' : normalizedLevel
    };
  }

  return {
    ...result,
    interestLevel: normalizedLevel
  };
}

/**
 * Converte histórico em turnos estruturados (alternando 'user' e 'model') para melhorar o raciocínio do LLM
 */
function buildStructuredTurnsForLLM(
  history: AutomationMessage[],
  latestCombinedIncoming: string
): Array<{ role: 'user' | 'model'; text: string }> {
  const turns: Array<{ role: 'user' | 'model'; text: string }> = [];

  for (const m of history.slice(-16)) {
    if (!m.content?.trim()) continue;
    const role: 'user' | 'model' = m.direction === 'inbound' ? 'user' : 'model';
    const last = turns[turns.length - 1];
    if (last && last.role === role) {
      if (normalizeText(last.text) !== normalizeText(m.content)) {
        last.text += '\n' + m.content.trim();
      }
    } else {
      turns.push({ role, text: m.content.trim() });
    }
  }

  // Garante que o último turno seja a mensagem atual consolidada do lead
  const lastTurn = turns[turns.length - 1];
  if (lastTurn && lastTurn.role === 'user') {
    lastTurn.text = latestCombinedIncoming;
  } else {
    turns.push({ role: 'user', text: latestCombinedIncoming });
  }

  // Gemini exige que o primeiro item em contents seja role 'user'
  if (turns.length > 0 && turns[0].role === 'model') {
    turns.unshift({
      role: 'user',
      text: '[Contexto interno: disparo inicial outbound enviado abaixo para iniciar a conversa]'
    });
  }

  return turns;
}

/**
 * Executa chamada à API de IA (Google Gemini, OpenAI ou Groq) enriquecida com Memória Evolutiva e turnos estruturados
 */
async function callLLM(
  settings: AutomationSettings,
  lead: AutomationLead,
  incomingText: string,
  history: AutomationMessage[]
): Promise<AIQualificationResult | null> {
  const apiKey =
    settings.ai_api_key ||
    process.env.GEMINI_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  try {
    const activeProfile = resolveAutomationProfileId(settings.profile);
    const combinedIncoming = buildEffectiveInboundText(incomingText, history);
    const turns = analyzeConversationTurns(history);
    const evolutionaryContext = await buildEvolutionaryPromptContext(activeProfile, lead);
    const structuredTurns = buildStructuredTurnsForLLM(history, combinedIncoming);

    const saltContext =
      activeProfile === 'sergio'
        ? (() => {
            const d = guessSaltDetails(`${lead.company_name} ${lead.segment || ''}`);
            return `\nInteligência Industrial do Lead:\n- Aplicações prováveis de sal: ${d.applications.join(', ')}\n- Tipos de sal recomendados: ${d.types.join(', ')}`;
          })()
        : '';

    const ecoPrevContext =
      activeProfile === 'gustavo_ecoprev'
        ? `\nContexto Verificado do Produto EcoPrev (Ecoclinic Medicina do Trabalho):\n- Site oficial: ${ECOPREV_URL}\n- Parceria: clínica especializada em medicina ocupacional (Ecoclinic) + advogados e escritórios trabalhistas/previdenciários, disponibilizando médicos especialistas em medicina ocupacional para laudos periciais, previdenciários, trabalhistas e pareceres técnicos.\n- Fluxo em 4 etapas: (1) envio do dossiê em PDF/imagem e relato ocupacional em protocolo único; (2) triagem inteligente automática com linha do tempo clínica (datas, médicos assistentes, CRM, medicações, CID-10/CID-11); (3) revisão lado a lado por Médico do Trabalho da Ecoclinic com autonomia clínica total; (4) entrega do Parecer Técnico Médico-Pericial no papel timbrado oficial com código verificável (ECO-...).\n- Estrutura oficial do parecer: 1. Histórico Profissional e Queixa Principal | 2. Análise Documental e de Imagens | 3. Discussão Técnica e Nexo Causal (concausalidade e capacidade laborativa) | 4. Conclusão Pericial.\n- Planos/valores/prazos: NÃO constam publicamente no site. NUNCA invente preços, prazos ou estatísticas — encaminhe ao Gustavo para demonstração e informações comerciais exatas.`
        : '';

    const fallbackPrompt =
      activeProfile === 'gustavo_ecoprev'
        ? `Você é o assistente comercial do Gustavo buscando firmar parcerias entre a Ecoclinic (clínica especializada em medicina ocupacional) e advogados e escritórios trabalhistas, disponibilizando médicos especialistas em medicina ocupacional para laudos periciais, previdenciários e pareceres técnicos por meio da plataforma EcoPrev (${ECOPREV_URL}).`
        : activeProfile === 'sergio'
          ? 'Você é o SDR da distribuidora de sal industrial LeadCore.'
          : 'Você é o assistente comercial do Gustavo (Studio de Desenvolvimento Web & Branding).';

    const consultantName = activeProfile === 'sergio' ? 'nosso consultor comercial' : 'o Gustavo';
    const nextStepLabel =
      activeProfile === 'sergio'
        ? 'uma cotação personalizada (perguntando tipo de sal e volume médio mensal)'
        : activeProfile === 'gustavo_ecoprev'
          ? 'uma apresentação prática da parceria e do EcoPrev com o Gustavo'
          : 'uma análise rápida da presença digital com o Gustavo';

    const disqualifyExamples =
      activeProfile === 'sergio'
        ? `- Disser que NÃO QUER, NÃO TEM INTERESSE, NÃO USA SAL ou JÁ TEM FORNECEDOR fixo.`
        : activeProfile === 'gustavo_ecoprev'
          ? `- Disser que NÃO QUER, NÃO TEM INTERESSE, NÃO ATUA NA ÁREA TRABALHISTA/PERÍCIA ou JÁ TEM MÉDICO PERITO/PARCEIRO fixo.`
          : `- Disser que NÃO QUER, NÃO TEM INTERESSE ou JÁ TEM AGÊNCIA/EQUIPE/ALGUÉM que faz isso.`;

    const systemInstruction = `
${settings.ai_prompt || fallbackPrompt}

DADOS DO LEAD ATUAL:
- Empresa/Escritório: ${lead.company_name}
- Cidade: ${lead.city || 'Não informada'}
- Segmento: ${lead.segment || 'Geral'}${saltContext}${ecoPrevContext}
- Turnos de resposta da IA até agora: ${turns.aiResponseTurns}
- A IA já ofereceu handoff/demo/cotação no último turno? ${turns.lastOutboundOfferedHandoff ? 'SIM' : 'NÃO'}
${evolutionaryContext}

REGRAS DE VERACIDADE E LOCALIZAÇÃO (RIGOR ABSOLUTO):
- PROIBIDO INVENTAR QUALQUER INFORMAÇÃO: NUNCA invente preços, valores, planos, prazos, nomes de clientes, estatísticas ou condições comerciais. Se perguntarem, diga com transparência que ${consultantName} passará essa informação exata.
- LOCALIZAÇÃO (MOSSORÓ - RN APENAS SE PERGUNTAREM): Você/${activeProfile === 'sergio' ? 'a empresa' : activeProfile === 'gustavo_ecoprev' ? 'o Gustavo e a Ecoclinic Medicina do Trabalho' : 'Gustavo'} é de Mossoró - RN e atende todo o Brasil. SÓ mencione Mossoró - RN SE o lead perguntar explicitamente de onde vocês são ou onde ficam.
- ANTI-REPETIÇÃO: Leia todo o histórico. NUNCA repita a mensagem inicial nem faça uma pergunta que o lead já respondeu.

RUBRICA INTELIGENTE DE CLASSIFICAÇÃO E QUALIFICAÇÃO (SEGUIR À RISCA):
1. "chatting" com interestLevel "low" (FRIO / Abertura ou URA):
   - Saudações ("olá", "bom dia", "tudo bem?"), respostas automáticas/URA de WhatsApp Business (neste caso devolva replyMessage: ""), confirmações vagas de 1 palavra ("sim", "ok", "sou eu", "pode falar", "quem fala?").
   - REGRA CRÍTICA: Um simples "sim", "sou eu", "pode falar" ou "atuamos sim" no início da conversa NUNCA é "qualified"! Responda de forma natural, explique o valor da proposta sem repetir o texto inicial e faça 1 pergunta de descoberta para entender a demanda real.
2. "chatting" com interestLevel "medium" (MORNO / Curiosidade ou Fit em Descoberta):
   - Lead perguntou "como funciona?", "me explica melhor", "o que fazem?", "quais laudos?", "como funciona a parceria?", "interessante" ou confirmou fit ("atuamos com trabalhista", "usamos sal") SEM ainda pedir preço/proposta/demonstração nem confirmar handoff após oferta prévia.
   - NUNCA qualifique e silencie deixando uma pergunta sem resposta! RESPONDA a dúvida claramente em 2 frases curtas e convide para ${nextStepLabel}.
3. "qualified" com interestLevel "high" (QUENTE / Pronto para Handoff Humano -> replyMessage: "", shouldNotifyHuman: true):
   - SOMENTE atribua "qualified" quando houver SINAL COMERCIAL CONCRETO (sem negação):
     a) Pediu explicitamente preço, valor, planos, orçamento, cotação, tabela, proposta, credenciamento, demonstração, reunião ou ligação.
     b) Pediu explicitamente para falar com ${consultantName} ou fechar/contratar/firmar parceria.
     c) Confirmou positivamente o convite de handoff DEPOIS que a IA já explicou a proposta e ofereceu o contato em um turno anterior (ou seja, quando "A IA já ofereceu handoff no último turno" = SIM e o lead respondeu confirmando sem fazer uma nova pergunta aberta).
4. "disqualified" com interestLevel "none" (DESCARTADO / Sem interesse -> shouldNotifyHuman: false):
   ${disqualifyExamples}
   - OU pediu para parar de enviar mensagens / número errado.
   - NUNCA insista, NÃO contorne a objeção e NÃO faça novas perguntas: apenas agradeça e se despeça cordialmente em 2 frases curtas.

FORMATAÇÃO DE WHATSAPP HUMANIZADO:
- Divida sempre "replyMessage" em 2 ou 3 frases curtas separadas por quebra de linha dupla (\\n\\n) para entrega em balões naturais.
- Em "notes", escreva um resumo curto e útil para o vendedor começando com a temperatura: "[QUENTE · ...]", "[MORNO · ...]", "[FRIO · ...]" ou "[DESCARTADO · ...]".

Responda ESTRITAMENTE em JSON válido:
{
  "replyMessage": "Resposta curta em 2-3 frases separadas por \\n\\n (ou '' se qualified ou URA automática).",
  "interestLevel": "high" | "medium" | "low" | "none",
  "qualificationStatus": "qualified" | "disqualified" | "chatting",
  "intent": "greeting" | "auto_reply" | "identity_check" | "curiosity" | "fit_confirmed" | "objection" | "pricing_or_demo" | "ready_for_handoff" | "not_interested" | "polite_closing",
  "notes": "[QUENTE|MORNO|FRIO|DESCARTADO · Motivo] Resumo objetivo em 1 frase.",
  "shouldNotifyHuman": true/false
}
`.trim();

    // 1. Google Gemini (com systemInstruction e turnos estruturados)
    const shouldTryGemini =
      settings.ai_provider === 'gemini' ||
      apiKey.startsWith('AIza') ||
      apiKey.startsWith('AQ') ||
      (settings.ai_provider !== 'openai' && settings.ai_provider !== 'groq' && Boolean(process.env.GEMINI_API_KEY));

    if (shouldTryGemini) {
      const geminiKey = settings.ai_api_key?.startsWith('AIza') || settings.ai_api_key?.startsWith('AQ')
        ? settings.ai_api_key
        : (process.env.GEMINI_API_KEY || apiKey);

      const configuredModel =
        settings.ai_model && !settings.ai_model.includes('3.5') && !settings.ai_model.includes('3.1')
          ? settings.ai_model
          : 'gemini-2.5-flash';
      const modelsToTry = [
        configuredModel,
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.0-flash',
        'gemini-flash-lite-latest'
      ];
      const uniqueModels = Array.from(new Set(modelsToTry));

      const geminiContents = structuredTurns.map(t => ({
        role: t.role,
        parts: [{ text: t.text }]
      }));

      for (const model of uniqueModels) {
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;

          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents: geminiContents,
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.25
              }
            }),
            signal: AbortSignal.timeout(15000)
          });

          if (!res.ok) {
            const errorBody = await res.text().catch(() => '');
            console.warn(`[AI SDR] Modelo ${model} retornou ${res.status}: ${errorBody.slice(0, 120)}. Tentando próximo...`);
            continue;
          }

          const data = await res.json();
          const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawText) {
            const cleanJson = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
            return JSON.parse(cleanJson) as AIQualificationResult;
          }
        } catch (mErr) {
          console.warn(`[AI SDR] Exceção com modelo ${model}:`, mErr);
        }
      }
    }

    // 2. Groq (compatível com OpenAI Chat Completions)
    if (settings.ai_provider === 'groq' || apiKey.startsWith('gsk_')) {
      const groqKey = settings.ai_api_key?.startsWith('gsk_')
        ? settings.ai_api_key
        : (process.env.GROQ_API_KEY || apiKey);

      const chatMessages = [
        { role: 'system', content: systemInstruction },
        ...structuredTurns.map(t => ({
          role: t.role === 'model' ? 'assistant' : 'user',
          content: t.text
        }))
      ];

      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${groqKey}`
        },
        body: JSON.stringify({
          model: settings.ai_model && !settings.ai_model.includes('gemini') ? settings.ai_model : 'llama-3.3-70b-versatile',
          messages: chatMessages,
          response_format: { type: 'json_object' },
          temperature: 0.25
        }),
        signal: AbortSignal.timeout(15000)
      });

      if (res.ok) {
        const data = await res.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          return JSON.parse(content) as AIQualificationResult;
        }
      }
    }

    // 3. OpenAI (se configurada)
    if (settings.ai_provider === 'openai' || apiKey.startsWith('sk-')) {
      const openAiKey = settings.ai_api_key?.startsWith('sk-')
        ? settings.ai_api_key
        : (process.env.OPENAI_API_KEY || apiKey);

      const chatMessages = [
        { role: 'system', content: systemInstruction },
        ...structuredTurns.map(t => ({
          role: t.role === 'model' ? 'assistant' : 'user',
          content: t.text
        }))
      ];

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${openAiKey}`
        },
        body: JSON.stringify({
          model: settings.ai_model && !settings.ai_model.includes('gemini') ? settings.ai_model : 'gpt-4o-mini',
          messages: chatMessages,
          response_format: { type: 'json_object' },
          temperature: 0.25
        }),
        signal: AbortSignal.timeout(15000)
      });

      if (res.ok) {
        const data = await res.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          return JSON.parse(content) as AIQualificationResult;
        }
      }
    }
  } catch (err) {
    console.warn('[AI SDR] Erro ao consultar LLM, executando motor contextual inteligente:', err);
  }

  return null;
}

// Controle de deduplicação persistente (globalThis + snapshot resiliente no Supabase para sobreviver a múltiplas lambdas Vercel)
const PROCESSED_INBOUND_LOG_KEY = '__processed_inbound_ids__';
const PROCESSED_ID_TTL_MS = 48 * 60 * 60 * 1000; // 48h

const g = globalThis as unknown as {
  __recentInboundSignatures?: Map<string, number>;
  __processedInboundIds?: Map<string, number>;
  __processedInboundLoadedAt?: number;
  __lastAiReplyTimestampByPhone?: Map<string, number>;
  __isSyncingInbound?: boolean;
};
const recentInboundSignatures: Map<string, number> = (g.__recentInboundSignatures =
  g.__recentInboundSignatures || new Map<string, number>());
const processedInboundIds: Map<string, number> = (g.__processedInboundIds =
  g.__processedInboundIds || new Map<string, number>());
const lastAiReplyTimestampByPhone: Map<string, number> = (g.__lastAiReplyTimestampByPhone =
  g.__lastAiReplyTimestampByPhone || new Map<string, number>());

function pruneProcessedInboundMap(map: Map<string, number>): void {
  const now = Date.now();
  for (const [id, ts] of map.entries()) {
    if (now - ts > PROCESSED_ID_TTL_MS) {
      map.delete(id);
    }
  }
  if (map.size > 600) {
    const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 600);
    map.clear();
    for (const [id, ts] of sorted) {
      map.set(id, ts);
    }
  }
}

async function loadProcessedInboundIds(): Promise<Map<string, number>> {
  const now = Date.now();
  if (g.__processedInboundLoadedAt && now - g.__processedInboundLoadedAt < 3000) {
    return processedInboundIds;
  }

  if (supabase) {
    try {
      const { data } = await supabase
        .from('automation_logs')
        .select('details')
        .eq('lead_phone', PROCESSED_INBOUND_LOG_KEY)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data?.details) {
        const parsed = JSON.parse(data.details) as Record<string, number>;
        if (parsed && typeof parsed === 'object') {
          for (const [id, ts] of Object.entries(parsed)) {
            if (typeof ts === 'number' && now - ts <= PROCESSED_ID_TTL_MS) {
              const prev = processedInboundIds.get(id) || 0;
              if (ts > prev) processedInboundIds.set(id, ts);
            }
          }
        }
      }
      g.__processedInboundLoadedAt = now;
    } catch {
      // Fallback silencioso para memória
    }
  }

  pruneProcessedInboundMap(processedInboundIds);
  return processedInboundIds;
}

async function markInboundIdsProcessed(ids: string[]): Promise<void> {
  const cleanIds = ids.map(id => (id || '').trim()).filter(Boolean);
  if (cleanIds.length === 0) return;

  const now = Date.now();
  for (const id of cleanIds) {
    processedInboundIds.set(id, now);
  }
  pruneProcessedInboundMap(processedInboundIds);
  g.__processedInboundLoadedAt = now;

  if (supabase) {
    try {
      const payloadObj: Record<string, number> = {};
      for (const [id, ts] of processedInboundIds.entries()) {
        payloadObj[id] = ts;
      }
      await supabase.from('automation_logs').delete().eq('lead_phone', PROCESSED_INBOUND_LOG_KEY);
      await supabase.from('automation_logs').insert([
        {
          event_type: 'system',
          details: JSON.stringify(payloadObj),
          lead_phone: PROCESSED_INBOUND_LOG_KEY
        }
      ]);
    } catch {
      // Fallback silencioso
    }
  }
}

export interface IncomingMessageMeta {
  pushName?: string;
  senderJid?: string;
  chatJid?: string;
  msgId?: string;
  timestamp?: string;
  source?: 'webhook' | 'polling' | 'manual_sim';
  simulated?: boolean;
}

/**
 * Detecta duplicidade de mensagem inbound comparando com o histórico persistido no banco (proteção cross-lambda)
 */
function isDuplicateInboundAgainstHistory(
  existingHistory: AutomationMessage[],
  incomingText: string,
  meta?: IncomingMessageMeta
): boolean {
  if (meta?.simulated) return false;
  const normIncoming = normalizeText(incomingText);
  if (!normIncoming || existingHistory.length === 0) return false;

  const nowMs = Date.now();
  const parsedMetaTs = meta?.timestamp ? new Date(meta.timestamp).getTime() : NaN;
  const hasMetaTs = !Number.isNaN(parsedMetaTs);

  let lastSameInboundIdx = -1;
  let lastOutboundIdx = -1;

  for (let i = 0; i < existingHistory.length; i++) {
    const m = existingHistory[i];
    if (m.direction === 'outbound') {
      lastOutboundIdx = i;
    } else if (m.direction === 'inbound' && normalizeText(m.content) === normIncoming) {
      lastSameInboundIdx = i;
    }
  }

  if (lastSameInboundIdx === -1) return false;

  const lastSameInbound = existingHistory[lastSameInboundIdx];
  const savedTimeMs = new Date(lastSameInbound.created_at).getTime();
  const ageSinceSavedMs = nowMs - savedTimeMs;

  // Regra A: mesma mensagem inbound ainda sem resposta outbound posterior (em até 10 min)
  // Bloqueia loops de polling quando o robô está pausado, lead qualificado, desqualificado ou em takeover humano!
  if (lastOutboundIdx < lastSameInboundIdx && ageSinceSavedMs < 10 * 60 * 1000) {
    return true;
  }

  // Regra B: duplicata quase-simultânea mesmo após balão outbound (corrida webhook + retry de timeout)
  // Permite que um lead responda "Sim" novamente em um novo turno legítimo após ler a resposta da IA!
  if (lastOutboundIdx > lastSameInboundIdx) {
    const lastOutboundMs = new Date(existingHistory[lastOutboundIdx].created_at).getTime();
    const ageSinceOutboundMs = nowMs - lastOutboundMs;
    if (ageSinceOutboundMs < 4 * 1000 || ageSinceSavedMs < 10 * 1000) {
      return true;
    }
    if (normIncoming.length > 18 && ageSinceSavedMs < 60 * 1000) {
      return true;
    }
  } else if (ageSinceSavedMs < 20 * 1000) {
    return true;
  }

  // Regra C: item vindo de polling cujo timestamp é anterior/igual à entrega que o webhook já processou
  if (meta?.source === 'polling' && ageSinceSavedMs < 3 * 60 * 1000) {
    if (!hasMetaTs) {
      return ageSinceSavedMs < 20 * 1000;
    }
    if (parsedMetaTs <= savedTimeMs + 10 * 1000) {
      return true;
    }
    if (lastOutboundIdx > lastSameInboundIdx) {
      const lastOutboundMs = new Date(existingHistory[lastOutboundIdx].created_at).getTime();
      if (parsedMetaTs <= lastOutboundMs + 3 * 1000) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Processa uma mensagem recebida do WhatsApp via Webhook ou Polling (/api/inbound)
 */
export async function processIncomingWhatsAppMessage(
  rawPhone: string,
  incomingText: string,
  meta?: IncomingMessageMeta
): Promise<{
  success: boolean;
  replied: boolean;
  duplicate?: boolean;
  lead?: AutomationLead;
  qualification?: AIQualificationResult;
}> {
  const cleanIncoming = cleanPhoneDigits(rawPhone);
  const normalizedPhone = toDialablePhone(rawPhone);
  const trimmedText = (incomingText || '').trim();

  if (!trimmedText) {
    return { success: true, replied: false };
  }

  // 1. Bloqueio estrito de grupos, comunidades e canais do WhatsApp
  if (isWhatsAppGroup(rawPhone) || isWhatsAppGroup(cleanIncoming) || isWhatsAppGroup(normalizedPhone)) {
    console.log(`[AI SDR] Mensagem de grupo do WhatsApp ignorada (${rawPhone}). A IA não participa de grupos.`);
    return { success: true, replied: false };
  }

  // 2. Bloqueio permanente de contatos excluídos do pipeline
  if (isBlacklistedPhone(rawPhone) || isBlacklistedPhone(cleanIncoming) || isBlacklistedPhone(normalizedPhone)) {
    console.log(`[AI SDR] Mensagem recebida de contato excluído/bloqueado (${rawPhone}). Ignorando silenciosamente.`);
    return { success: true, replied: false };
  }

  // 2.5 Deduplicação persistente por msgId (quando informado pelo webhook ou polling)
  if (meta?.msgId && !meta.simulated) {
    const processedMap = await loadProcessedInboundIds();
    if (processedMap.has(meta.msgId)) {
      console.log(`[AI SDR Dedup] Mensagem ${meta.msgId} de ${rawPhone} já processada (ID persistido). Ignorando duplicata.`);
      return { success: true, replied: false, duplicate: true };
    }
  }

  const leads = await getAutomationLeads();

  // Localiza o lead ESTRITAMENTE por correspondência confiável de número de telefone
  let lead = leads.find(l => isSamePhone(l.phone, rawPhone));

  // Fallback 1: se chatJid trouxer o telefone (formato 5584...@s.whatsapp.net)
  if (!lead && meta?.chatJid && !meta.chatJid.includes('@lid') && !meta.chatJid.includes('@g.us')) {
    lead = leads.find(l => isSamePhone(l.phone, meta.chatJid!));
  }
  // Fallback 2: se senderJid trouxer o telefone (formato 5584...@s.whatsapp.net)
  if (!lead && meta?.senderJid && !meta.senderJid.includes('@lid') && !meta.senderJid.includes('@g.us')) {
    lead = leads.find(l => isSamePhone(l.phone, meta.senderJid!));
  }

  // 3. REGRA CRÍTICA DE SEGURANÇA: A IA SDR DEVE RESPONDER EXCLUSIVAMENTE A LEADS LEGÍTIMOS DO PIPELINE!
  if (!lead) {
    console.log(`[AI SDR] 🛑 Contato desconhecido (${rawPhone}). Nenhuma correspondência estrita de telefone no pipeline. Mensagem ignorada.`);
    return { success: true, replied: false };
  }

  // Se o lead ainda está pendente (nunca foi disparado), não deve responder como se estivesse em conversa ativa
  if (lead.status === 'pending') {
    console.log(`[AI SDR] ⚠️ Lead ${lead.company_name} (${lead.phone}) ainda está como 'pending' na fila. Mensagem ignorada.`);
    return { success: true, replied: false };
  }

  const canonicalDigits = cleanPhoneDigits(lead.phone) || cleanIncoming;

  // Deduplicação em memória (trava curta de 6s contra requisições concorrentes simultâneas no mesmo processo)
  const dedupKey = `${canonicalDigits}:${normalizeText(trimmedText)}`;
  if (!meta?.simulated) {
    const lastSeen = recentInboundSignatures.get(dedupKey) || 0;
    if (Date.now() - lastSeen < 6000) {
      if (meta?.msgId) await markInboundIdsProcessed([meta.msgId]);
      return { success: true, replied: false, duplicate: true, lead };
    }
  }

  // 4. Se o telefone do lead estiver na lista de exclusão/bloqueio
  if (isBlacklistedPhone(lead.phone)) {
    console.log(`[AI SDR] Lead ${lead.company_name} (${lead.phone}) está na lista de exclusão. Nenhuma resposta será enviada.`);
    return { success: true, replied: false };
  }

  const targetPhone = lead.phone;

  // 4.5 Deduplicação contra o banco de dados Supabase (protege entre múltiplas instâncias serverless na Vercel!)
  const existingHistory = await getAutomationMessages(targetPhone);
  if (isDuplicateInboundAgainstHistory(existingHistory, trimmedText, meta)) {
    console.log(`[AI SDR Dedup] Mensagem duplicada de ${lead.company_name} (${targetPhone}) bloqueada via histórico persistido: "${trimmedText.slice(0, 60)}"`);
    if (meta?.msgId) await markInboundIdsProcessed([meta.msgId]);
    recentInboundSignatures.set(dedupKey, Date.now());
    return { success: true, replied: false, duplicate: true, lead };
  }

  // Marca imediatamente como processada ANTES de salvar/responder para fechar janelas de corrida
  recentInboundSignatures.set(dedupKey, Date.now());
  if (meta?.msgId) {
    await markInboundIdsProcessed([meta.msgId]);
  }

  const nowIso = new Date().toISOString();

  // 5. Se o operador humano já assumiu a conversa, a IA NÃO deve responder automaticamente
  if (lead.human_takeover) {
    await addAutomationMessage(targetPhone, 'inbound', 'lead', trimmedText, { skipDedup: Boolean(meta?.simulated) });
    await updateAutomationLead(targetPhone, {
      last_reply_at: nowIso,
      status: lead.status === 'qualified' ? 'qualified' : 'chatting'
    });
    await addAutomationLog('reply', `💬 Resposta recebida de ${lead.company_name} (Operador no controle - IA não respondeu): "${trimmedText}"`, targetPhone);
    return { success: true, replied: false, lead };
  }

  // 6. 🛡️ Se o contato JÁ ESTÁ desqualificado, a IA NÃO deve enviar novas mensagens
  if (lead.status === 'disqualified' || lead.interest_level === 'none') {
    const wasInactiveDisqualified =
      (lead.qualification_notes || '').toLowerCase().includes('inatividade') ||
      (lead.qualification_notes || '').toLowerCase().includes('parou de responder');
    if (!wasInactiveDisqualified) {
      await addAutomationMessage(targetPhone, 'inbound', 'lead', trimmedText, { skipDedup: Boolean(meta?.simulated) });
      await updateAutomationLead(targetPhone, {
        last_reply_at: nowIso
      });
      await addAutomationLog('reply', `💬 Mensagem de contato desqualificado (${lead.company_name}): "${trimmedText.slice(0, 80)}" (IA não responde contatos desqualificados)`, targetPhone);
      return { success: true, replied: false, lead };
    }
    // Se foi desqualificado apenas por inatividade e voltou a responder, reativa imediatamente para 'chatting'
    console.log(`[AI SDR Reativação] Lead ${lead.company_name} voltou a responder após inatividade. Reativando para 'chatting'.`);
    lead.status = 'chatting';
    lead.interest_level = 'medium';
  }

  // Registra mensagem recebida no histórico apenas para leads legítimos e ativos
  const savedInbound = await addAutomationMessage(targetPhone, 'inbound', 'lead', trimmedText, {
    skipDedup: Boolean(meta?.simulated)
  });

  const currentLead: AutomationLead = lead;
  const settings = await getAutomationSettings();
  const activeProfile = resolveAutomationProfileId(settings.profile);

  // 0. Se o robô estiver pausado pelo operador (is_active: false), a IA NÃO envia mensagens automáticas!
  if (!settings.is_active) {
    console.log(`[AI SDR] ⏸️ Robô pausado pelo operador. Mensagem de ${currentLead.company_name} salva no chat, mas a IA NÃO responde em modo pausa.`);
    await updateAutomationLead(targetPhone, {
      last_reply_at: nowIso,
      status: 'chatting'
    });
    await addAutomationLog(
      'reply',
      `💬 Resposta recebida de ${currentLead.company_name} (${targetPhone}): "${trimmedText.slice(0, 80)}" (Robô Pausado - IA em repouso)`,
      targetPhone
    );
    return {
      success: true,
      replied: false,
      lead: { ...currentLead, status: 'chatting', last_reply_at: nowIso }
    };
  }

  const history = [...existingHistory, savedInbound];

  // 0.1 Se o lead já é qualificado ou está em human_takeover, a IA NÃO responde nada!
  if (currentLead.status === 'qualified' || currentLead.human_takeover) {
    console.log(`[AI SDR] Lead ${currentLead.company_name} (${targetPhone}) já está QUALIFICADO. IA em silêncio absoluto.`);
    await addAutomationLog(
      'reply',
      `💬 Mensagem recebida de ${currentLead.company_name} (${targetPhone}): "${trimmedText.slice(0, 80)}" (Lead qualificado - Atendimento exclusivo humano)`,
      targetPhone
    );
    return {
      success: true,
      replied: false,
      lead: { ...currentLead, status: 'qualified', human_takeover: true, last_reply_at: nowIso }
    };
  }

  // 1. Tenta qualificação via LLM com Memória Evolutiva, senão usa Heurística Contextual Multi-Estágio
  let rawAnalysis = await callLLM(settings, currentLead, trimmedText, history);
  if (!rawAnalysis) {
    rawAnalysis = await analyzeHeuristic(currentLead, trimmedText, history, activeProfile);
  }

  // 1.2 Aplica Guardrail determinístico ("Anti-Sim-Cego" + URA + Negação) sobre a decisão final
  const analysis = await validateQualificationDecision({
    result: rawAnalysis,
    lead: currentLead,
    incomingText: trimmedText,
    history,
    profile: activeProfile
  });

  const isNowQualified = analysis.qualificationStatus === 'qualified' || analysis.interestLevel === 'high';
  const finalOutcome: 'qualified' | 'disqualified' | 'chatting' = isNowQualified
    ? 'qualified'
    : analysis.qualificationStatus === 'disqualified'
      ? 'disqualified'
      : 'chatting';

  // 1.5 APRENDIZADO CONTÍNUO AUTOMÁTICO COM CADA CLIENTE ATENDIDO
  await recordClientInteractionLearning({
    profile: activeProfile,
    lead: currentLead,
    incomingText: trimmedText,
    aiReply: analysis.replyMessage || '',
    history,
    outcome: finalOutcome,
    notes: analysis.notes
  }).catch(err => console.warn('[AI Learning] Erro ao registrar aprendizado:', err));

  // 2. Se o lead foi QUALIFICADO: move para Qualificados e NÃO RESPONDE MAIS NADA (ou envia cordialidade de encerramento se já havia promessa)
  if (isNowQualified) {
    await updateAutomationLead(targetPhone, {
      status: 'qualified',
      interest_level: 'high',
      human_takeover: true,
      qualification_notes: analysis.notes || `[QUENTE] Qualificado: "${trimmedText.slice(0, 100)}"`,
      last_reply_at: nowIso
    });

    const consultantLabel = activeProfile === 'sergio' ? 'Sérgio' : 'Gustavo';
    await notifyLeadQualified(
      {
        ...currentLead,
        status: 'qualified',
        qualification_notes: analysis.notes || `Respondeu com interesse: "${trimmedText.slice(0, 70)}"`
      },
      `🔥 Lead Qualificado! "${trimmedText.slice(0, 60)}" — Pronto para ${consultantLabel} assumir!`
    ).catch(() => {});

    await addAutomationLog(
      'qualified',
      `🔥 Lead ${currentLead.company_name} (${targetPhone}) QUALIFICADO + Padrão salvo no Cérebro da IA! Movido para Qualificados para ${consultantLabel} assumir. Mensagem: "${trimmedText}"`,
      targetPhone
    );

    return {
      success: true,
      replied: false,
      lead: {
        ...currentLead,
        status: 'qualified',
        interest_level: 'high',
        human_takeover: true,
        qualification_notes: analysis.notes,
        last_reply_at: nowIso
      },
      qualification: analysis
    };
  }

  // 3. Atualiza os dados do lead no banco para "chatting" ou "disqualified"
  const updatedStatus = analysis.qualificationStatus || 'chatting';
  await updateAutomationLead(targetPhone, {
    status: updatedStatus,
    interest_level: analysis.interestLevel,
    qualification_notes: analysis.notes,
    last_reply_at: nowIso
  });

  await addAutomationLog(
    'reply',
    `💬 Resposta recebida de ${currentLead.company_name} (${targetPhone}): "${trimmedText.slice(0, 80)}". Status: [${updatedStatus.toUpperCase()} · ${(analysis.interestLevel || 'medium').toUpperCase()}] • IA atualizou classificação.`,
    targetPhone
  );

  // 🛡️ Se o status for desqualificado, verifica se já enviou mensagem de despedida/encerramento anteriormente
  if (updatedStatus === 'disqualified') {
    const alreadySentClosing = history.some(
      m =>
        m.direction === 'outbound' &&
        (m.content.toLowerCase().includes('agradeço') ||
          m.content.toLowerCase().includes('respeitamos') ||
          m.content.toLowerCase().includes('encerramos') ||
          m.content.toLowerCase().includes('disposição'))
    );
    if (alreadySentClosing) {
      console.log(`[AI SDR Anti-Spam] Contato ${targetPhone} já recebeu encerramento anteriormente. Nenhuma nova mensagem enviada.`);
      return {
        success: true,
        replied: false,
        lead: { ...currentLead, status: 'disqualified', interest_level: 'none', last_reply_at: nowIso },
        qualification: analysis
      };
    }
  }

  // 4. Envia a resposta automática via WhatsApp Service (com proteção anti-spam)
  const lastReplyTime = lastAiReplyTimestampByPhone.get(canonicalDigits) || 0;
  const isWithinCooldown = Date.now() - lastReplyTime < 8000;

  if (analysis.replyMessage && !isWithinCooldown) {
    lastAiReplyTimestampByPhone.set(canonicalDigits, Date.now());
    try {
      const sendRes = await sendWhatsAppHumanBubbles(
        {
          phone: targetPhone,
          message: analysis.replyMessage,
          is_reply: true
        },
        async (bubbleText, index, total) => {
          await addAutomationMessage(targetPhone, 'outbound', 'ai', bubbleText);
          await addAutomationLog('dispatch', `🤖 IA SDR enviou balão [${index + 1}/${total}] para ${currentLead.company_name}: "${bubbleText}"`, targetPhone);
        }
      );
      if (!sendRes.success && !sendRes.queued) {
        await addAutomationLog('error', `⚠️ Falha ao enfileirar resposta da IA para ${currentLead.company_name}: ${sendRes.error || sendRes.message}`, targetPhone);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      console.error('[AI SDR] Falha ao enviar resposta no WhatsApp:', err);
      await addAutomationLog('error', `⚠️ Erro de conexão ao responder ${currentLead.company_name}: ${msg}`, targetPhone);
    }
  } else if (analysis.replyMessage && isWithinCooldown) {
    console.log(`[AI SDR Anti-Spam] Resposta suprimida para ${targetPhone}: mensagem recente já enviada há menos de 8s.`);
  }

  return {
    success: true,
    replied: Boolean(analysis.replyMessage && !isWithinCooldown),
    lead: {
      ...currentLead,
      status: updatedStatus,
      interest_level: analysis.interestLevel,
      qualification_notes: analysis.notes,
      last_reply_at: nowIso
    },
    qualification: analysis
  };
}

/**
 * Sincroniza mensagens recebidas do buffer /api/inbound do microserviço Go
 * Com deduplicação persistida no Supabase (cross-lambda) e agrupamento por contato.
 */
export async function syncInboundWhatsAppMessages(): Promise<number> {
  if (g.__isSyncingInbound) return 0;
  g.__isSyncingInbound = true;
  let processedCount = 0;

  try {
    const inboundList = await getWhatsAppInbound();
    if (!inboundList || inboundList.length === 0) {
      return 0;
    }

    const persistedProcessed = await loadProcessedInboundIds();
    const newlyClaimedIds: string[] = [];

    // Agrupa itens inéditos por número de telefone para responder ao contexto completo se o cliente mandou 2-3 frases seguidas
    const groupedByPhone = new Map<
      string,
      {
        phone: string;
        messages: string[];
        msgIds: string[];
        latestTimestamp?: string;
        pushName?: string;
        senderJid?: string;
        chatJid?: string;
      }
    >();

    for (const item of inboundList) {
      if (!item || !item.id || !item.phone || !item.message) continue;
      if (persistedProcessed.has(item.id)) {
        await clearWhatsAppInbound(item.id);
        continue;
      }

      persistedProcessed.set(item.id, Date.now());
      newlyClaimedIds.push(item.id);

      const phoneKey = cleanPhoneDigits(item.phone) || item.phone;
      const cleanMsg = item.message.trim();
      const existing = groupedByPhone.get(phoneKey);
      if (existing) {
        if (!existing.messages.some(m => normalizeText(m) === normalizeText(cleanMsg))) {
          existing.messages.push(cleanMsg);
        }
        existing.msgIds.push(item.id);
        if (item.timestamp) existing.latestTimestamp = item.timestamp;
      } else {
        groupedByPhone.set(phoneKey, {
          phone: item.phone,
          messages: [cleanMsg],
          msgIds: [item.id],
          latestTimestamp: item.timestamp,
          pushName: item.push_name,
          senderJid: item.sender_jid,
          chatJid: item.chat_jid
        });
      }
    }

    // Persiste os IDs no Supabase e limpa no microserviço Go ANTES de processar para evitar corrida entre lambdas
    if (newlyClaimedIds.length > 0) {
      await markInboundIdsProcessed(newlyClaimedIds);
      await Promise.allSettled(newlyClaimedIds.map(id => clearWhatsAppInbound(id)));
    }

    for (const group of groupedByPhone.values()) {
      const combinedMessage = group.messages.join(' ');
      console.log(`[AI SDR Polling] 📩 Mensagem detectada (${group.messages.length} balão(ões)) de ${group.phone}: "${combinedMessage}"`);
      const res = await processIncomingWhatsAppMessage(group.phone, combinedMessage, {
        pushName: group.pushName,
        senderJid: group.senderJid,
        chatJid: group.chatJid,
        timestamp: group.latestTimestamp,
        source: 'polling'
      });
      if (!res.duplicate) {
        processedCount++;
      }
    }
  } catch (err) {
    console.warn('[AI SDR Polling] Erro ao sincronizar /api/inbound:', err);
  } finally {
    g.__isSyncingInbound = false;
  }

  return processedCount;
}
