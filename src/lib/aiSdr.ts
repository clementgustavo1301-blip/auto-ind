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

interface AIQualificationResult {
  replyMessage: string;
  interestLevel: InterestLevel;
  qualificationStatus: AutomationLeadStatus;
  notes: string;
  shouldNotifyHuman: boolean;
}

/**
 * Normaliza texto removendo acentos, pontuação e espaços extras
 */
function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-.,!?;:()_—]/g, ' ')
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

  if (t.length <= 50 && politeTokens.some(token => t === token || t.startsWith(token + ' ') || t.endsWith(' ' + token) || t.includes(' ' + token + ' '))) {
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
      text.includes('contato') ||
      text.includes('falar') ||
      text.includes('falara') ||
      text.includes('chama') ||
      text.includes('chamar') ||
      text.includes('chamara') ||
      text.includes('proposta') ||
      text.includes('preparar') ||
      text.includes('preparando') ||
      text.includes('apresentar') ||
      text.includes('tabela') ||
      text.includes('formalizar') ||
      text.includes('repassei') ||
      text.includes('repassar') ||
      text.includes('analise detalhada');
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
  return recentInbound.slice(-4).join(' | ');
}

/**
 * Gera argumento consultivo personalizado por segmento para o Gustavo (Tech & Design Studio)
 */
function buildGustavoSegmentPitch(lead: AutomationLead): string {
  const seg = normalizeText(lead.segment || '');
  const company = lead.company_name || 'sua empresa';
  const city = lead.city || 'sua região';

  if (seg.includes('clinica') || seg.includes('medica') || seg.includes('odonto') || seg.includes('dentista') || seg.includes('saude')) {
    return `Nós ajudamos clínicas em ${city} a captarem mais pacientes particulares pelo Google e por IAs (como ChatGPT), com páginas de alta conversão integradas ao WhatsApp.\n\nPosso pedir para o Gustavo te mandar uma análise rápida de como a ${company} aparece hoje para novos pacientes?`;
  }
  if (seg.includes('advocacia') || seg.includes('advogado') || seg.includes('juridic')) {
    return `Nosso studio estrutura o posicionamento digital de escritórios em ${city} para serem recomendados no Google e em buscas de IA quando clientes procuram especialistas na sua área.\n\nFaz sentido o Gustavo te enviar um diagnóstico rápido da presença digital da ${company}?`;
  }
  if (seg.includes('imobiliaria') || seg.includes('construtora') || seg.includes('arquitetura') || seg.includes('engenharia')) {
    return `Nós criamos sites de alta conversão e posicionamento no Google e IAs para destacar os projetos e imóveis da ${company} e atrair clientes mais qualificados no WhatsApp.\n\nPosso pedir para o Gustavo te mandar um diagnóstico rápido do que identificamos na região de ${city}?`;
  }
  if (seg.includes('contabil') || seg.includes('consultoria')) {
    return `Nós ajudamos empresas de ${lead.segment || 'consultoria'} a gerarem mais demanda B2B posicionando a marca no topo do Google e nas recomendações de IA.\n\nGostaria que o Gustavo te enviasse uma análise rápida da presença digital da ${company}?`;
  }
  return `O Gustavo lidera um studio especializado em criação de sites de alta conversão, sistemas sob medida e posicionamento para empresas serem recomendadas no Google e em IAs.\n\nGostaria de receber uma análise rápida da presença digital da ${company}?`;
}

/**
 * Gera argumento técnico personalizado por segmento para o Sérgio (Sal Industrial / LeadCore)
 */
function buildSergioSegmentPitch(lead: AutomationLead): string {
  const company = lead.company_name || 'sua indústria';
  const details = guessSaltDetails(`${lead.company_name} ${lead.segment || ''}`);
  const mainApp = details.applications[0]?.toLowerCase() || 'processos industriais';
  const mainTypes = details.types.slice(0, 2).join(' e ').toLowerCase() || 'sal grosso, moído e refinado';

  return `Somos distribuidores diretos de ${mainTypes} de alta pureza para ${mainApp}, com fornecimento contínuo em sacaria de 25kg ou Big Bag.\n\nVocês utilizam sal atualmente na operação da ${company} para compararmos uma cotação sem compromisso?`;
}

/**
 * Gera argumento consultivo personalizado por segmento para o Gustavo EcoPrev (Direito Trabalhista)
 */
function buildGustavoEcoPrevPitch(lead: AutomationLead): string {
  const seg = normalizeText(lead.segment || '');
  const company = lead.company_name || 'seu escritório';

  if (seg.includes('empresarial') || seg.includes('patronal')) {
    return `Buscamos firmar parceria entre a Ecoclinic (clínica especializada em medicina ocupacional) e escritórios trabalhistas empresariais, disponibilizando médicos especialistas em medicina ocupacional para elaborar laudos periciais, previdenciários e pareceres técnicos com CID-10/CID-11, nexo causal e capacidade laborativa via EcoPrev (${ECOPREV_URL}).\n\nFaz sentido o Gustavo te apresentar como funciona essa parceria para ${company}?`;
  }
  if (seg.includes('previdenci') || seg.includes('acidente') || seg.includes('inss') || seg.includes('ocupacional')) {
    return `Buscamos firmar parceria entre a Ecoclinic (clínica especializada em medicina ocupacional) e advogados e escritórios trabalhistas/previdenciários, disponibilizando médicos especialistas em medicina ocupacional para elaborar laudos periciais, previdenciários e pareceres técnicos com CID-10/CID-11, nexo causal e concausalidade via EcoPrev (${ECOPREV_URL}).\n\nPosso pedir para o Gustavo te apresentar essa parceria na prática para ${company}?`;
  }
  return `Buscamos firmar parceria entre a Ecoclinic (clínica especializada em medicina ocupacional) e escritórios e advogados trabalhistas, disponibilizando médicos especialistas em medicina ocupacional para emitir laudos periciais, previdenciários, trabalhistas e pareceres técnicos via EcoPrev (${ECOPREV_URL}).\n\nFaz sentido o Gustavo te apresentar como funciona essa parceria para ${company}?`;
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
  const text = combinedText.toLowerCase();
  const normIncoming = normalizeText(combinedText);

  // Quantas mensagens a IA já enviou depois do disparo inicial
  const outboundMessages = history.filter(m => m.direction === 'outbound');
  const aiFollowUpCount = Math.max(0, outboundMessages.length - 1);

  // 1. Padrões de Rejeição / Desinteresse (Desqualifica e apenas agradece/despede-se)
  const rejectionPatterns = [
    'não temos interesse', 'nao temos interesse',
    'não tenho interesse', 'nao tenho interesse',
    'sem interesse', 'não quero', 'nao quero',
    'não precisamos', 'nao precisamos', 'não preciso', 'nao preciso',
    'não usamos', 'nao usamos', 'não utilizamos', 'nao utilizamos',
    'não trabalhamos com sal', 'nao trabalhamos com sal', 'não consumimos', 'nao consumimos',
    'já temos fornecedor', 'ja temos fornecedor', 'já temos fornecedores', 'ja temos fornecedores',
    'já temos site', 'ja temos site', 'já temos equipe', 'ja temos equipe',
    'já temos agência', 'ja temos agencia', 'já temos assessoria', 'ja temos assessoria',
    'já tem alguém que faz', 'ja tem alguem que faz', 'já tem alguem que faz', 'ja tem alguém que faz',
    'já tem alguém', 'ja tem alguem', 'já tenho alguém', 'ja tenho alguem',
    'já tem quem faz', 'ja tem quem faz', 'já tem quem faça', 'ja tem quem faca',
    'já tenho quem faça', 'ja tenho quem faca', 'já temos quem faça', 'ja temos quem faca',
    'já tem pessoa que faz', 'ja tem pessoa que faz', 'já tem gente que faz', 'ja tem gente que faz',
    'já cuidamos disso', 'ja cuidamos disso', 'já fazemos internamente', 'ja fazemos internamente',
    'já temos quem cuide', 'ja temos quem cuide', 'já tem quem cuide', 'ja tem quem cuide',
    'já temos alguém que cuida', 'ja temos alguem que cuida', 'já tem alguém que cuida', 'ja tem alguem que cuida',
    'já é feito', 'ja e feito', 'já temos empresa', 'ja temos empresa',
    'já temos', 'ja temos', 'já tenho', 'ja tenho',
    'favor retirar', 'retirar meu número', 'retire meu numero',
    'número errado', 'numero errado', 'engano',
    'não obrigado', 'nao obrigado', 'não obrigada', 'nao obrigada',
    'agradeço mas não', 'agradeco mas nao', 'obrigado mas não', 'obrigada mas não',
    'obrigado mas ja', 'obrigado mas já', 'obrigada mas ja', 'obrigada mas já',
    'pare de mandar', 'não mande mais', 'nao mande mais',
    ...(profile === 'gustavo_ecoprev'
      ? [
          'não atuamos com trabalhista', 'nao atuamos com trabalhista',
          'não fazemos trabalhista', 'nao fazemos trabalhista',
          'não atuamos nessa área', 'nao atuamos nessa area',
          'não trabalhamos com perícia', 'nao trabalhamos com pericia',
          'já temos perito', 'ja temos perito',
          'já temos médico perito', 'ja temos medico perito',
          'já temos assistente técnico', 'ja temos assistente tecnico',
          'já temos parceiro', 'ja temos parceiro'
        ]
      : [])
  ];

  for (const pattern of rejectionPatterns) {
    if (text.includes(pattern)) {
      return {
        replyMessage: profile === 'sergio'
          ? 'Perfeito! Agradeço muito pelo retorno e pela atenção.\n\nSe precisarem de cotações no futuro, ficamos à disposição. Tenha um excelente dia! 🙏'
          : 'Perfeito! Agradeço muito pelo retorno e pela atenção.\n\nQualquer coisa no futuro, estamos à disposição. Tenha um excelente dia! 🙏',
        interestLevel: 'none',
        qualificationStatus: 'disqualified',
        notes: `Lead informou não ter interesse ou já possui responsável: "${incomingText.slice(0, 100)}"`,
        shouldNotifyHuman: false
      };
    }
  }

  // 1.1 Regra de Handoff e Encerramento: se a IA já prometeu o contato e o lead agradece
  const alreadyPromisedContact = checkAlreadyPromisedContact(history);
  if (alreadyPromisedContact && isThankYouOrPoliteClosing(incomingText)) {
    return {
      replyMessage: profile === 'sergio'
        ? 'Por nada!\n\nEm breve nosso consultor comercial fala com você. Tenha um excelente dia! 😊'
        : profile === 'gustavo_ecoprev'
          ? 'Por nada!\n\nEm breve o Gustavo fala com você para apresentar o EcoPrev. Tenha um excelente dia! 😊'
          : 'Por nada!\n\nEm breve o Gustavo fala com você. Tenha um excelente dia! 😊',
      interestLevel: 'high',
      qualificationStatus: 'qualified',
      notes: 'Lead agradeceu após confirmação de contato. Atendimento transferido definitivamente para o humano.',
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
        replyMessage: `Nós somos de Mossoró - RN, maior polo salineiro do Brasil, e atendemos indústrias de todo o país com logística dedicada.\n\nVocês utilizam sal industrial na operação da ${lead.company_name}?`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: 'Lead perguntou a localização; informado Mossoró - RN.',
        shouldNotifyHuman: false
      };
    }
    if (profile === 'gustavo_ecoprev') {
      return {
        replyMessage: `O Gustavo e a Ecoclinic Medicina do Trabalho ficam em Mossoró - RN, mas atendemos escritórios de todo o Brasil de forma 100% online pelo EcoPrev.\n\nVocês atuam com casos trabalhistas que precisam de parecer médico-pericial ou organização documental?`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: 'Lead perguntou a localização; informado Mossoró - RN (atendimento online nacional pelo EcoPrev).',
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Nós somos de Mossoró - RN e atendemos empresas de todo o Brasil de forma 100% digital.\n\nPosso pedir para o Gustavo te enviar uma análise rápida da presença digital da ${lead.company_name}?`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      notes: 'Lead perguntou a localização; informado Mossoró - RN.',
      shouldNotifyHuman: false
    };
  }

  // 2. Padrões de Interesse Explícito (Qualifica e NÃO RESPONDE MAIS NADA para o operador humano assumir)
  const explicitInterestPatterns = [
    'tenho interesse', 'temos interesse', 'tenho sim', 'temos sim', 'tenho mto interesse',
    'estou interessado', 'estou interessada', 'to interessado', 'to interessada', 'interessante',
    'me interessa', 'interessa', 'tenho interesse sim',
    'vou ouvir', 'vai ouvir', 'vou escutar', 'pode falar', 'pode mandar', 'pode mandar audio',
    'pode mandar áudio', 'manda audio', 'manda áudio', 'mande audio', 'mande áudio',
    'manda que eu escuto', 'manda que eu ouco', 'manda que eu ouço', 'manda ai', 'manda aí',
    'mande ai', 'mande aí', 'fala ai', 'fala aí', 'pode enviar', 'vou ver', 'pode passar',
    'pode mostrar', 'quero ver', 'mostra ai', 'mostra aí', 'me mostra',
    'pode me chamar gustavo', 'pode chamar o gustavo', 'pode chamar gustavo', 'pode chamar',
    'chama o gustavo', 'chama gustavo', 'chama ai', 'chama aí', 'me chama', 'me chame',
    'pode me ligar', 'pode ligar', 'fala comigo', 'fale comigo', 'fala com o gustavo',
    'chama no whats', 'chama no whatsapp', 'chama no zap',
    'quero saber mais', 'quero entender mais', 'saber mais', 'entender mais',
    'quero saber mais sobre o servico', 'quero saber mais sobre o serviço',
    'como funciona o servico', 'como funciona o serviço', 'como funciona',
    'como e o servico', 'como é o serviço', 'como voces trabalham', 'como vocês trabalham',
    'o que voces fazem', 'o que vocês fazem', 'quais servicos', 'quais serviços',
    'me explica melhor', 'me passe mais detalhes', 'mais detalhes', 'mais informacoes', 'mais informações',
    'gostaria de saber mais', 'gostaria de entender melhor', 'gostaria de conhecer',
    'quero o servico', 'quero o serviço', 'quero os servicos', 'quero os serviços',
    'quero contratar', 'quero fazer', 'pode fazer', 'vamos fazer', 'vamos fechar',
    'tenho interesse em fazer', 'tenho interesse em contratar', 'preciso do servico', 'preciso do serviço',
    'quero proposta', 'quero cotacao', 'quero cotação', 'me manda a tabela', 'manda a tabela',
    'envia a tabela', 'pode mandar a tabela', 'quanto custa', 'qual o valor', 'qual o preco',
    'qual o preço', 'gostaria de uma cotacao', 'gostaria de uma cotação',
    'solicito orcamento', 'solicito orçamento', 'orçamento', 'orcamento',
    'usamos sal', 'utilizamos sal', 'compramos sal', 'consumimos sal', 'precisamos de sal',
    'quero demonstracao', 'quero demonstração', 'ver demonstracao', 'ver demonstração',
    'solicitar demonstracao', 'solicitar demonstração', 'quais os planos', 'qual o plano',
    'credenciamento', 'quero testar',
    'como funciona a parceria', 'quero saber da parceria', 'interesse na parceria'
  ];

  // Se a IA já perguntou se pode mandar diagnóstico/cotação (aiFollowUpCount >= 1) e o cliente responde "sim", "pode", "claro", "ok", "com certeza" -> qualifica!
  const shortAffirmativeAfterPitch = [
    'sim', 'pode', 'pode sim', 'claro', 'com certeza', 'bora', 'vamos', 'quero', 'quero sim', 'positivo', 'beleza pode'
  ];
  const isAffirmativeToFollowUp = aiFollowUpCount >= 1 && shortAffirmativeAfterPitch.includes(normIncoming);

  if (isAffirmativeToFollowUp || explicitInterestPatterns.some(pattern => text.includes(pattern))) {
    return {
      replyMessage: '', // Silêncio imediato para o humano assumir!
      interestLevel: 'high',
      qualificationStatus: 'qualified',
      notes: `Lead demonstrou interesse claro / autorizou contato: "${incomingText.slice(0, 100)}"`,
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
          notes: `Respondido com diretriz aprendida: "${rule.lesson.slice(0, 60)}"`,
          shouldNotifyHuman: false
        };
      }
    }
  } catch {
    // Segue fluxo normal
  }

  // 3. Caso o lead confirme que é o responsável ("sou eu", "eu mesmo", "sim sou eu", "eu que cuido", "comigo mesmo")
  const decisionMakerPatterns = [
    'sou eu', 'eu mesmo', 'eu mesma', 'sim sou eu', 'comigo mesmo', 'comigo mesma',
    'eu que cuido', 'sou o responsavel', 'sou a responsavel', 'fala comigo mesmo', 'isso mesmo sou eu'
  ];
  if (decisionMakerPatterns.some(p => normIncoming.includes(p)) || (aiFollowUpCount === 0 && normIncoming === 'sim')) {
    if (profile === 'sergio') {
      return {
        replyMessage: `Prazer em falar com você! 😊\n\n${buildSergioSegmentPitch(lead)}`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `Lead confirmou ser o responsável na ${lead.company_name}. Apresentada solução de sal industrial.`,
        shouldNotifyHuman: false
      };
    }
    if (profile === 'gustavo_ecoprev') {
      return {
        replyMessage: `Prazer em falar com você! 😊\n\n${buildGustavoEcoPrevPitch(lead)}`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `Lead confirmou atuar/ser responsável em ${lead.company_name}. Apresentado EcoPrev.`,
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Prazer em falar com você! 😊\n\n${buildGustavoSegmentPitch(lead)}`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      notes: `Lead confirmou ser o responsável na ${lead.company_name}. Apresentado diagnóstico digital.`,
      shouldNotifyHuman: false
    };
  }

  // 4. Caso o lead pergunte "quem fala?", "do que se trata?", "qual o assunto?"
  const whoIsSpeakingPatterns = [
    'quem fala', 'quem e', 'quem gostaria', 'do que se trata', 'qual assunto', 'qual o assunto',
    'sobre o que', 'de qual empresa', 'que empresa'
  ];
  if (whoIsSpeakingPatterns.some(p => normIncoming.includes(p))) {
    if (profile === 'sergio') {
      return {
        replyMessage: `Aqui é da equipe comercial da LeadCore Sal Industrial.\n\n${buildSergioSegmentPitch(lead)}`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `Lead perguntou quem fala / assunto. Explicado fornecimento de sal industrial.`,
        shouldNotifyHuman: false
      };
    }
    if (profile === 'gustavo_ecoprev') {
      return {
        replyMessage: `Aqui é da equipe do Gustavo, estamos firmando parceria entre a Ecoclinic (clínica especializada em medicina ocupacional) e escritórios trabalhistas por meio do EcoPrev (${ECOPREV_URL}).\n\n${buildGustavoEcoPrevPitch(lead)}`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `Lead perguntou quem fala / assunto. Explicada parceria de medicina ocupacional e EcoPrev.`,
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Aqui é da equipe do Gustavo, nosso studio é especializado em posicionamento no Google/IAs, sites de alta conversão e sistemas sob medida.\n\n${buildGustavoSegmentPitch(lead)}`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      notes: `Lead perguntou quem fala / assunto. Explicado trabalho do studio do Gustavo.`,
      shouldNotifyHuman: false
    };
  }

  // 5. Dúvidas técnicas de Sal Industrial (frete, pedido mínimo, embalagem, laudo)
  if (profile === 'sergio') {
    const logisticsPatterns = ['pedido minimo', 'quantidade minima', 'sacaria', 'big bag', 'frete', 'entrega', 'laudo', 'granulometria'];
    if (logisticsPatterns.some(p => normIncoming.includes(p))) {
      return {
        replyMessage: `Trabalhamos tanto com sacaria de 25kg quanto Big Bag de 1.000kg, com laudo técnico de pureza e entrega programada para ${lead.city || 'sua região'}.\n\nQual tipo de sal e volume médio vocês costumam utilizar na ${lead.company_name} para montarmos sua cotação?`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `Lead tirou dúvida técnica sobre fornecimento/logística de sal.`,
        shouldNotifyHuman: false
      };
    }
  }

  // 5.1 Dúvidas técnicas sobre EcoPrev (parecer, perícia, CID, nexo, timbrado, link)
  if (profile === 'gustavo_ecoprev') {
    const ecoPrevTopicPatterns = [
      'laudo', 'parecer', 'pericia', 'perito', 'crm', 'cid', 'nexo',
      'concausalidade', 'prontuario', 'exame', 'timbrado', 'plataforma',
      'ecoprev', 'link', 'site'
    ];
    if (ecoPrevTopicPatterns.some(p => normIncoming.includes(p))) {
      return {
        replyMessage: `No EcoPrev (${ECOPREV_URL}), o escritório envia exames, laudos e receitas em PDF ou imagem em um protocolo único; a plataforma monta a linha do tempo clínica com datas, CRM, medicações e CID-10/CID-11.\n\nUm Médico do Trabalho da Ecoclinic revisa os anexos lado a lado e emite o parecer oficial no papel timbrado, com Histórico Profissional, Análise Documental, Discussão Técnica/Nexo Causal e Conclusão Pericial. Posso pedir para o Gustavo te mostrar na prática?`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `Lead tirou dúvida sobre o funcionamento/parecer técnico do EcoPrev.`,
        shouldNotifyHuman: false
      };
    }
  }

  // 6. Resposta Contextual sem repetição (varia conforme o estágio da conversa)
  if (profile === 'sergio') {
    if (aiFollowUpCount === 0) {
      return {
        replyMessage: `Olá, tudo bem?\n\n${buildSergioSegmentPitch(lead)}`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `1º retorno em conversa: "${incomingText.slice(0, 80)}"`,
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Entendi perfeitamente!\n\nSe vocês utilizam sal grosso, moído ou refinado no processo da ${lead.company_name}, posso pedir para nosso consultor te enviar a tabela atualizada direto da salina. Pode ser por aqui mesmo?`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      notes: `Continuação de conversa (turno ${aiFollowUpCount + 1}): "${incomingText.slice(0, 80)}"`,
      shouldNotifyHuman: false
    };
  }

  if (profile === 'gustavo_ecoprev') {
    if (aiFollowUpCount === 0) {
      return {
        replyMessage: `Olá, tudo bem?\n\n${buildGustavoEcoPrevPitch(lead)}`,
        interestLevel: 'medium',
        qualificationStatus: 'chatting',
        notes: `1º retorno em conversa (EcoPrev): "${incomingText.slice(0, 80)}"`,
        shouldNotifyHuman: false
      };
    }
    return {
      replyMessage: `Perfeito!\n\nPosso pedir para o Gustavo te mandar uma explicação rápida sobre a parceria com médicos especialistas em medicina ocupacional para laudos periciais e previdenciários via EcoPrev (${ECOPREV_URL}) para ${lead.company_name}?`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      notes: `Continuação de conversa (EcoPrev, turno ${aiFollowUpCount + 1}): "${incomingText.slice(0, 80)}"`,
      shouldNotifyHuman: false
    };
  }

  // Perfil Gustavo (varia conforme o turno para nunca repetir a mesma mensagem)
  if (aiFollowUpCount === 0) {
    return {
      replyMessage: `Olá, tudo bem?\n\n${buildGustavoSegmentPitch(lead)}`,
      interestLevel: 'medium',
      qualificationStatus: 'chatting',
      notes: `1º retorno em conversa: "${incomingText.slice(0, 80)}"`,
      shouldNotifyHuman: false
    };
  }

  return {
    replyMessage: `Perfeito!\n\nPosso pedir para o Gustavo te mandar um áudio bem rápido por aqui mesmo explicando esse ponto que notamos na presença digital da ${lead.company_name}?`,
    interestLevel: 'medium',
    qualificationStatus: 'chatting',
    notes: `Continuação de conversa (turno ${aiFollowUpCount + 1}): "${incomingText.slice(0, 80)}"`,
    shouldNotifyHuman: false
  };
}

/**
 * Executa chamada à API de IA (Google Gemini ou OpenAI) enriquecida com a Memória Evolutiva
 */
async function callLLM(
  settings: AutomationSettings,
  lead: AutomationLead,
  incomingText: string,
  history: AutomationMessage[]
): Promise<AIQualificationResult | null> {
  const apiKey = settings.ai_api_key || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  try {
    const activeProfile = resolveAutomationProfileId(settings.profile);
    const formattedHistory = history.map(m => `${m.sender === 'lead' ? 'Lead' : (m.sender === 'human' ? 'Consultor Humano' : 'SDR')}: ${m.content}`).join('\n');
    const combinedIncoming = buildEffectiveInboundText(incomingText, history);
    const evolutionaryContext = await buildEvolutionaryPromptContext(activeProfile, lead);

    const saltContext = activeProfile === 'sergio'
      ? (() => {
          const d = guessSaltDetails(`${lead.company_name} ${lead.segment || ''}`);
          return `\nInteligência Industrial do Lead:\n- Aplicações prováveis de sal: ${d.applications.join(', ')}\n- Tipos de sal recomendados: ${d.types.join(', ')}`;
        })()
      : '';

    const ecoPrevContext = activeProfile === 'gustavo_ecoprev'
      ? `\nContexto Verificado do Produto EcoPrev (Ecoclinic Medicina do Trabalho):\n- Site oficial: ${ECOPREV_URL}\n- Fluxo em 4 etapas: (1) envio do dossiê em PDF/imagem e relato ocupacional em protocolo único; (2) triagem inteligente automática com linha do tempo clínica (datas, médicos assistentes, CRM, medicações, CID-10/CID-11); (3) revisão lado a lado por Médico do Trabalho da Ecoclinic com autonomia clínica total; (4) entrega do Parecer Técnico Médico-Pericial no papel timbrado oficial com código verificável (ECO-...).\n- Estrutura oficial do parecer: 1. Histórico Profissional e Queixa Principal | 2. Análise Documental e de Imagens | 3. Discussão Técnica e Nexo Causal (concausalidade e capacidade laborativa) | 4. Conclusão Pericial.\n- Planos/valores/prazos: NÃO constam publicamente no site. NUNCA invente preços, prazos ou estatísticas — encaminhe ao Gustavo para demonstração e informações comerciais exatas.`
      : '';

    const fallbackPrompt = activeProfile === 'gustavo_ecoprev'
      ? `Você é o assistente comercial do Gustavo buscando firmar parcerias entre a Ecoclinic (clínica especializada em medicina ocupacional) e advogados e escritórios trabalhistas, disponibilizando médicos especialistas em medicina ocupacional para laudos periciais, previdenciários e pareceres técnicos por meio da plataforma EcoPrev (${ECOPREV_URL}).`
      : activeProfile === 'sergio'
        ? 'Você é o SDR da distribuidora de sal industrial LeadCore.'
        : 'Você é o assistente comercial do Gustavo (Studio de Desenvolvimento Web & Branding).';

    const interestExamples = activeProfile === 'sergio'
      ? `- Disser que ESTÁ INTERESSADO (ex: "tenho interesse", "estou interessado", "to interessado", "tenho sim", "interessante", "usamos sal sim", "compramos sal").`
      : activeProfile === 'gustavo_ecoprev'
        ? `- Disser que ESTÁ INTERESSADO (ex: "tenho interesse", "estou interessado", "to interessado", "tenho sim", "interessante", "quero demonstração", "quero conhecer").`
        : `- Disser que ESTÁ INTERESSADO (ex: "tenho interesse", "estou interessado", "to interessado", "tenho sim", "interessante").`;

    const requestExamples = activeProfile === 'sergio'
      ? `- OU disser que QUER O SERVIÇO/COTAÇÃO / quer saber mais / pediu valor, tabela ou proposta (ex: "quanto custa?", "qual o valor?", "como funciona?", "quero saber mais", "manda a tabela").`
      : activeProfile === 'gustavo_ecoprev'
        ? `- OU pedir DEMONSTRAÇÃO / credenciamento / planos / valores / proposta ou quiser saber mais (ex: "quanto custa?", "quais os planos?", "como funciona?", "quero demonstração", "quero saber mais", "quero testar").`
        : `- OU disser que QUER O SERVIÇO / quer saber mais / pediu valor, orçamento ou proposta (ex: "quanto custa?", "qual o valor?", "como funciona?", "quero saber mais", "manda proposta").`;

    const disqualifyExamples = activeProfile === 'sergio'
      ? `   - Disser que NÃO QUER, NÃO TEM INTERESSE, NÃO USA SAL ou NÃO PRECISA (ex: "não quero", "não temos interesse", "não preciso", "não utilizamos sal", "obrigado mas não").\n   - OU disser que JÁ TEM FORNECEDOR fixo ou responsável (ex: "já temos fornecedor", "já temos quem forneça").`
      : activeProfile === 'gustavo_ecoprev'
        ? `   - Disser que NÃO QUER, NÃO TEM INTERESSE, NÃO ATUA NA ÁREA TRABALHISTA/PERÍCIA ou NÃO PRECISA (ex: "não quero", "não temos interesse", "não atuamos com trabalhista", "obrigado mas não").\n   - OU disser que JÁ TEM MÉDICO PERITO, assistente técnico ou parceiro fixo (ex: "já temos perito", "já temos assistente técnico", "já temos parceiro").`
        : `   - Disser que NÃO QUER, NÃO TEM INTERESSE ou NÃO PRECISA (ex: "não quero", "não temos interesse", "não preciso", "obrigado mas não").\n   - OU disser que JÁ TEM ALGUÉM QUE FAZ ISSO, que já tem agência, equipe interna, parceiro ou responsável (ex: "já temos alguém que faz isso", "já temos agência", "já tem quem faça", "já cuidamos disso internamente").`;

    const chattingInvite = activeProfile === 'sergio'
      ? 'uma cotação'
      : activeProfile === 'gustavo_ecoprev'
        ? 'uma apresentação prática do EcoPrev'
        : 'uma análise';

    const systemPrompt = `
${settings.ai_prompt || fallbackPrompt}
Dados da Empresa do Lead:
- Nome: ${lead.company_name}
- Cidade: ${lead.city}
- Segmento: ${lead.segment}${saltContext}${ecoPrevContext}
${evolutionaryContext}
Histórico da conversa até agora:
${formattedHistory}

Última(s) mensagem(ns) enviada(s) pelo lead:
"${combinedIncoming}"

REGRAS DE VERACIDADE E LOCALIZAÇÃO (RIGOR ABSOLUTO - NÃO INVENTE NADA):
- PROIBIDO INVENTAR QUALQUER INFORMAÇÃO: NUNCA invente preços, valores, prazos, nomes de clientes atendidos, resultados fictícios, endereços, telefone ou condições que não estão escritos aqui. Se o lead perguntar um preço, prazo ou detalhe específico que você não sabe, diga de forma simples e transparente que ${activeProfile === 'sergio' ? 'nosso consultor comercial' : 'o Gustavo'} passará essa informação exata em seguida.
- LOCALIZAÇÃO (MOSSORÓ - RN APENAS SE PERGUNTAREM): Você/${activeProfile === 'sergio' ? 'a empresa' : activeProfile === 'gustavo_ecoprev' ? 'o Gustavo e a Ecoclinic Medicina do Trabalho' : 'Gustavo'} é de Mossoró - RN (e atende ${activeProfile === 'gustavo_ecoprev' ? 'escritórios' : 'empresas'} de todo o Brasil). Porém, você SÓ deve falar que é de Mossoró - RN SE o lead perguntar explicitamente de onde você é, qual sua cidade ou onde fica a empresa. Se o lead NÃO perguntar de onde você é, NUNCA mencione Mossoró por conta própria.
- ANTI-REPETIÇÃO: Leia o histórico acima com atenção. NUNCA repita uma explicação ou pergunta que já foi enviada antes na conversa. Responda diretamente ao que o cliente acabou de dizer, adaptando o argumento para o segmento "${lead.segment || 'da empresa'}".

REGRAS OBRIGATÓRIAS E RESTRITAS DE STATUS (SIGA COM RIGOR ABSOLUTO):
1. "qualified": Atribua "qualified" (interestLevel "high", "shouldNotifyHuman": true e "replyMessage": "") IMEDIATAMENTE se o lead:
   ${interestExamples}
   - OU disser que VAI OUVIR ou pode mandar/falar/mostrar (ex: "vou ouvir", "pode falar", "manda aí", "pode mandar áudio", "pode mandar", "fala aí", "vou escutar", "quero ver", "pode mostrar").
   - OU disser que PODE CHAMAR ${activeProfile === 'sergio' ? 'O CONSULTOR' : 'GUSTAVO'} ou pode falar com ele (ex: "pode me chamar", "pode chamar o Gustavo", "chama aí", "chama no zap").
   ${requestExamples}
2. "disqualified" (REGRA CRÍTICA DE DESPEDIDA SEM INSISTÊNCIA):
   Atribua "disqualified" (interestLevel: "none", "shouldNotifyHuman": false) IMEDIATAMENTE se o lead:
${disqualifyExamples}
   - OU pedir para retirar o número ou parar de enviar mensagens.
   
   REGRA DE RESPOSTA AO DESQUALIFICAR (RIGOR OBRIGATÓRIO):
   - NUNCA insista, NÃO tente contornar a objeção e NÃO faça novas perguntas!
   - APENAS agradeça educadamente pelo retorno e se despeça cordialmente.
   Exemplo de resposta: "Perfeito! Agradeço muito pelo retorno e pela atenção.\\n\\nQualquer coisa no futuro, estamos à disposição. Tenha um excelente dia! 🙏"
3. "chatting": Para QUALQUER outra resposta (como saudações "olá", "bom dia", "tudo bem?", "sou eu mesmo", dúvidas iniciais "quem é?", "do que se trata?"), o status DEVE ser estritamente "chatting" (interestLevel "medium"). Conduza a conversa de forma consultiva, natural e específica para o segmento "${lead.segment}", convidando o lead a receber ${chattingInvite}.

DIRETRIZ DE HUMANIZAÇÃO OBRIGATÓRIA (MENSAGENS CURTAS EM BALÕES SEPARADOS):
- NUNCA envie blocos grandes de texto ou mensagens longas. Mensagens longas parecem robô e diminuem a resposta.
- Divida sempre sua resposta em 2 ou 3 frases curtas, separadas por quebra de linha dupla (\\n\\n), para serem entregues como balões separados de conversa no WhatsApp.
- Seja informal, amigável e direto como alguém digitando no WhatsApp pelo celular.

Responda em formato estritamente JSON:
{
  "replyMessage": "Sua resposta amigável e curta, dividida em 2 ou 3 frases curtas separadas por \\n\\n para formar balões separados no WhatsApp (ou vazio '' se qualified).",
  "interestLevel": "high" | "medium" | "none" | "unknown",
  "qualificationStatus": "qualified" | "disqualified" | "chatting",
  "notes": "Resumo do que o lead precisa ou respondeu em 1 frase.",
  "shouldNotifyHuman": true/false
}
`;

    // 1. Google Gemini (Cascata otimizada com modelos reais e rápidos)
    if (settings.ai_provider === 'gemini' || apiKey.startsWith('AIza') || apiKey.startsWith('AQ') || Boolean(process.env.GEMINI_API_KEY)) {
      const configuredModel = settings.ai_model && !settings.ai_model.includes('3.5') && !settings.ai_model.includes('3.1')
        ? settings.ai_model
        : 'gemini-2.5-flash';
      const modelsToTry = [
        configuredModel,
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.0-flash',
        'gemini-flash-lite-latest',
        'gemini-1.5-flash'
      ];
      const uniqueModels = Array.from(new Set(modelsToTry));

      for (const model of uniqueModels) {
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: systemPrompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.35
              }
            })
          });

          if (!res.ok) {
            const errorBody = await res.text().catch(() => '');
            console.warn(`[AI SDR] Modelo ${model} retornou ${res.status}: ${errorBody.slice(0, 100)}. Tentando próximo da cascata...`);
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

    // 2. OpenAI (se configurada)
    if (settings.ai_provider === 'openai' || apiKey.startsWith('sk-')) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: settings.ai_model || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: 'Responda estritamente em formato JSON.' },
            { role: 'user', content: systemPrompt }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.35
        })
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

// Controle de deduplicação com persistência em globalThis para sobreviver a re-renderizações e múltiplos workers
const g = globalThis as unknown as {
  __recentInboundSignatures?: Map<string, number>;
  __processedInboundIds?: Set<string>;
  __lastAiReplyTimestampByPhone?: Map<string, number>;
  __isSyncingInbound?: boolean;
};
const recentInboundSignatures: Map<string, number> = (g.__recentInboundSignatures =
  g.__recentInboundSignatures || new Map<string, number>());
const processedInboundIds: Set<string> = (g.__processedInboundIds =
  g.__processedInboundIds || new Set<string>());
const lastAiReplyTimestampByPhone: Map<string, number> = (g.__lastAiReplyTimestampByPhone =
  g.__lastAiReplyTimestampByPhone || new Map<string, number>());

/**
 * Processa uma mensagem recebida do WhatsApp via Webhook ou Polling (/api/inbound)
 */
export async function processIncomingWhatsAppMessage(
  rawPhone: string,
  incomingText: string,
  meta?: {
    pushName?: string;
    senderJid?: string;
    chatJid?: string;
  }
): Promise<{
  success: boolean;
  replied: boolean;
  lead?: AutomationLead;
  qualification?: AIQualificationResult;
}> {
  const cleanIncoming = cleanPhoneDigits(rawPhone);
  const normalizedPhone = toDialablePhone(rawPhone);
  const trimmedText = (incomingText || '').trim();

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

  // Deduplicação em janela de 15 segundos para evitar que Webhook e Polling executem a mesma mensagem
  const dedupKey = `${canonicalDigits}:${trimmedText.toLowerCase()}`;
  const lastSeen = recentInboundSignatures.get(dedupKey) || 0;
  if (Date.now() - lastSeen < 15000) {
    return { success: true, replied: false };
  }
  recentInboundSignatures.set(dedupKey, Date.now());

  // 4. Se o telefone do lead estiver na lista de exclusão/bloqueio
  if (isBlacklistedPhone(lead.phone)) {
    console.log(`[AI SDR] Lead ${lead.company_name} (${lead.phone}) está na lista de exclusão. Nenhuma resposta será enviada.`);
    return { success: true, replied: false };
  }

  const targetPhone = lead.phone;
  const nowIso = new Date().toISOString();

  // 5. Se o operador humano já assumiu a conversa, a IA NÃO deve responder automaticamente
  if (lead.human_takeover) {
    await addAutomationMessage(targetPhone, 'inbound', 'lead', trimmedText);
    await updateAutomationLead(targetPhone, {
      last_reply_at: nowIso,
      status: lead.status === 'qualified' ? 'qualified' : 'chatting'
    });
    await addAutomationLog('reply', `💬 Resposta recebida de ${lead.company_name} (Operador no controle - IA não respondeu): "${trimmedText}"`, targetPhone);
    return { success: true, replied: false, lead };
  }

  // 6. 🛡️ Se o contato JÁ ESTÁ desqualificado, a IA NÃO deve enviar novas mensagens
  if (lead.status === 'disqualified' || lead.interest_level === 'none') {
    const wasInactiveDisqualified = (lead.qualification_notes || '').toLowerCase().includes('inatividade') ||
                                    (lead.qualification_notes || '').toLowerCase().includes('parou de responder');
    if (!wasInactiveDisqualified) {
      await addAutomationMessage(targetPhone, 'inbound', 'lead', trimmedText);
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
  await addAutomationMessage(targetPhone, 'inbound', 'lead', trimmedText);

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

  const history = await getAutomationMessages(targetPhone);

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
  let analysis = await callLLM(settings, currentLead, trimmedText, history);
  if (!analysis) {
    analysis = await analyzeHeuristic(currentLead, trimmedText, history, activeProfile);
  }

  const isNowQualified = analysis.qualificationStatus === 'qualified' || analysis.interestLevel === 'high';
  const finalOutcome: 'qualified' | 'disqualified' | 'chatting' = isNowQualified
    ? 'qualified'
    : (analysis.qualificationStatus === 'disqualified' ? 'disqualified' : 'chatting');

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

  // 2. Se o lead foi QUALIFICADO: move para Qualificados e NÃO RESPONDE MAIS NADA
  if (isNowQualified) {
    await updateAutomationLead(targetPhone, {
      status: 'qualified',
      interest_level: 'high',
      human_takeover: true,
      qualification_notes: analysis.notes || `Qualificado: "${trimmedText.slice(0, 100)}"`,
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
      `🔥 Lead ${currentLead.company_name} (${targetPhone}) QUALIFICADO + Padrão salvo no Cérebro da IA! Movido para Qualificados em silêncio para ${consultantLabel} assumir. Mensagem: "${trimmedText}"`,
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
    `💬 Resposta recebida de ${currentLead.company_name} (${targetPhone}): "${trimmedText.slice(0, 80)}". Status: [${updatedStatus.toUpperCase()}] • IA aprendeu com a interação.`,
    targetPhone
  );

  // 🛡️ Se o status for desqualificado, verifica se já enviou mensagem de despedida/encerramento anteriormente
  if (updatedStatus === 'disqualified') {
    const alreadySentClosing = history.some(m => m.direction === 'outbound' && (
      m.content.toLowerCase().includes('agradeço') ||
      m.content.toLowerCase().includes('respeitamos') ||
      m.content.toLowerCase().includes('encerramos') ||
      m.content.toLowerCase().includes('disposição')
    ));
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
  const isWithinCooldown = (Date.now() - lastReplyTime) < 8000;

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
    lead: { ...currentLead, status: updatedStatus, interest_level: analysis.interestLevel, last_reply_at: nowIso },
    qualification: analysis
  };
}

/**
 * Sincroniza mensagens recebidas do buffer /api/inbound do microserviço Go
 * Agrupa mensagens consecutivas do mesmo contato antes de processar para evitar respostas picadas!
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

    // Agrupa itens inéditos por número de telefone para responder ao contexto completo se o cliente mandou 2-3 frases seguidas
    const groupedByPhone = new Map<string, {
      phone: string;
      messages: string[];
      pushName?: string;
      senderJid?: string;
      chatJid?: string;
    }>();

    for (const item of inboundList) {
      if (!item || !item.id || !item.phone || !item.message) continue;
      if (processedInboundIds.has(item.id)) {
        await clearWhatsAppInbound(item.id);
        continue;
      }

      processedInboundIds.add(item.id);
      if (processedInboundIds.size > 500) {
        const firstKey = processedInboundIds.values().next().value;
        if (firstKey) processedInboundIds.delete(firstKey);
      }

      await clearWhatsAppInbound(item.id);

      const phoneKey = cleanPhoneDigits(item.phone) || item.phone;
      const existing = groupedByPhone.get(phoneKey);
      if (existing) {
        existing.messages.push(item.message.trim());
      } else {
        groupedByPhone.set(phoneKey, {
          phone: item.phone,
          messages: [item.message.trim()],
          pushName: item.push_name,
          senderJid: item.sender_jid,
          chatJid: item.chat_jid
        });
      }
    }

    for (const group of groupedByPhone.values()) {
      const combinedMessage = group.messages.join(' ');
      console.log(`[AI SDR Polling] 📩 Mensagem detectada (${group.messages.length} balão(ões)) de ${group.phone}: "${combinedMessage}"`);
      await processIncomingWhatsAppMessage(group.phone, combinedMessage, {
        pushName: group.pushName,
        senderJid: group.senderJid,
        chatJid: group.chatJid,
      });
      processedCount++;
    }
  } catch (err) {
    console.warn('[AI SDR Polling] Erro ao sincronizar /api/inbound:', err);
  } finally {
    g.__isSyncingInbound = false;
  }

  return processedCount;
}
