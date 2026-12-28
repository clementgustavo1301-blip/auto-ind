import { AutomationLeadStatus, InterestLevel } from '@/types';

const PREPOSICOES_LOWER = new Set([
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'em',
  'na',
  'nas',
  'no',
  'nos',
  'para',
  'por',
  'com',
  'a',
  'o',
  'as',
  'os',
]);

const SIGLAS_UPPER = new Set([
  'LTDA',
  'ME',
  'EPP',
  'EIRELI',
  'S/A',
  'SA',
  'S.A.',
  'B2B',
  'IA',
  'SEO',
  'CNPJ',
  'CNAE',
  'ASO',
  'PGR',
  'PCMSO',
  'OAB',
  'CID',
  'CRM',
  'TRT',
  'INSS',
  'SST',
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
]);

/**
 * Normaliza textos em CAIXA ALTA bruta vindos do banco ou APIs para leitura humana,
 * preservando preposições em minúsculo e siglas conhecidas em maiúsculo.
 */
export function nomeProprio(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';

  // Só transforma quando o texto está majoritariamente em caixa alta ou todo em minúsculas
  const letters = trimmed.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  const upperCount = (letters.match(/[A-ZÀ-Ý]/g) || []).length;
  const isMostlyUpper = letters.length > 3 && upperCount / letters.length > 0.72;
  const isAllLower = letters.length > 2 && upperCount === 0;

  if (!isMostlyUpper && !isAllLower) return trimmed;

  return trimmed
    .split(' ')
    .map((word, index) => {
      const cleanUpper = word.replace(/[^a-zA-Z0-9/À-ÿ.]/g, '').toUpperCase();
      if (SIGLAS_UPPER.has(cleanUpper)) {
        return word.toUpperCase();
      }
      const lower = word.toLocaleLowerCase('pt-BR');
      if (index > 0 && PREPOSICOES_LOWER.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
    })
    .join(' ');
}

export function pluralizar(count: number, singular: string, plural?: string): string {
  const form = count === 1 ? singular : plural || `${singular}s`;
  return `${count} ${form}`;
}

/**
 * Degraus humanos para eixo Y de gráficos SVG (divisíveis em 2 metades inteiras).
 */
export function tetoGrafico(max: number): number {
  if (max <= 2) return 2;
  const steps = [4, 6, 8, 10, 12, 16, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 300, 500, 1000];
  for (const s of steps) {
    if (max <= s) return s;
  }
  const mag = Math.pow(10, Math.floor(Math.log10(max)));
  return Math.ceil(max / (mag / 2)) * (mag / 2);
}

export function abreviarNumero(value: number): string {
  if (value >= 1000) {
    const k = value / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1).replace('.', ',')} mil`;
  }
  return String(value);
}

/**
 * Codificação Tripla (cor + símbolo fixo + rótulo claro) validada para daltonismo.
 */
export interface StatusVisual {
  icone: '✓' | '!' | '✕' | '…' | '–';
  rotulo: string;
  cor: string;
  fundo: string;
  tinta: string;
  borda: string;
}

export function getAutomationStatusVisual(
  status: AutomationLeadStatus,
  opts?: { isBeingTyped?: boolean; isQualified?: boolean; hasReplied?: boolean }
): StatusVisual {
  if (opts?.isBeingTyped) {
    return {
      icone: '…',
      rotulo: 'Digitando',
      cor: '#1e9e63',
      fundo: '#e3f1e8',
      tinta: '#0a3d2a',
      borda: '#1e9e63',
    };
  }
  if (opts?.isQualified || status === 'qualified') {
    return {
      icone: '✓',
      rotulo: 'Qualificado',
      cor: '#34b27b',
      fundo: '#e3f1e8',
      tinta: '#0a3d2a',
      borda: '#b8dec9',
    };
  }
  if (opts?.hasReplied || status === 'chatting') {
    return {
      icone: '!',
      rotulo: 'Em conversa',
      cor: '#f0b040',
      fundo: '#fdf6e7',
      tinta: '#7a4b06',
      borda: '#f2d9a2',
    };
  }
  if (status === 'disqualified') {
    return {
      icone: '–',
      rotulo: 'Sem interesse',
      cor: '#c3ccc7',
      fundo: '#eef3f0',
      tinta: '#4f5d55',
      borda: '#d8e1dc',
    };
  }
  if (status === 'no_reply') {
    return {
      icone: '✕',
      rotulo: 'Sem resposta',
      cor: '#cf4a48',
      fundo: '#fdeeee',
      tinta: '#8a1f1d',
      borda: '#f3c9c6',
    };
  }
  if (status === 'sent') {
    return {
      icone: '✓',
      rotulo: 'Disparado',
      cor: '#3d7fe0',
      fundo: '#edf4fd',
      tinta: '#1d4c91',
      borda: '#c9ddf8',
    };
  }
  return {
    icone: '…',
    rotulo: 'Na fila',
    cor: '#f3a27a',
    fundo: '#fef3ec',
    tinta: '#8b3b14',
    borda: '#f5d2be',
  };
}

export function getInterestLevelVisual(level?: InterestLevel): {
  simbolo: string;
  rotulo: string;
  fundo: string;
  tinta: string;
  borda: string;
} | null {
  switch (level) {
    case 'high':
      return {
        simbolo: '●',
        rotulo: 'Quente',
        fundo: '#e3f1e8',
        tinta: '#0a3d2a',
        borda: '#b8dec9',
      };
    case 'medium':
      return {
        simbolo: '◐',
        rotulo: 'Morno',
        fundo: '#fdf6e7',
        tinta: '#7a4b06',
        borda: '#f2d9a2',
      };
    case 'low':
      return {
        simbolo: '○',
        rotulo: 'Frio',
        fundo: '#edf4fd',
        tinta: '#1d4c91',
        borda: '#c9ddf8',
      };
    default:
      return null;
  }
}

export function getCampaignStatusVisual(
  status: 'idle' | 'queued' | 'typing' | 'sent' | 'failed' | 'limit_reached'
): StatusVisual {
  switch (status) {
    case 'sent':
      return {
        icone: '✓',
        rotulo: 'Enviado',
        cor: '#34b27b',
        fundo: '#e3f1e8',
        tinta: '#0a3d2a',
        borda: '#b8dec9',
      };
    case 'typing':
      return {
        icone: '…',
        rotulo: 'Digitando',
        cor: '#1e9e63',
        fundo: '#e3f1e8',
        tinta: '#0a3d2a',
        borda: '#1e9e63',
      };
    case 'queued':
      return {
        icone: '…',
        rotulo: 'Na fila',
        cor: '#f3a27a',
        fundo: '#fef3ec',
        tinta: '#8b3b14',
        borda: '#f5d2be',
      };
    case 'failed':
      return {
        icone: '✕',
        rotulo: 'Falha',
        cor: '#cf4a48',
        fundo: '#fdeeee',
        tinta: '#8a1f1d',
        borda: '#f3c9c6',
      };
    case 'limit_reached':
      return {
        icone: '!',
        rotulo: 'Limite diário',
        cor: '#f0b040',
        fundo: '#fdf6e7',
        tinta: '#7a4b06',
        borda: '#f2d9a2',
      };
    default:
      return {
        icone: '–',
        rotulo: 'Aguardando',
        cor: '#c3ccc7',
        fundo: '#eef3f0',
        tinta: '#4f5d55',
        borda: '#d8e1dc',
      };
  }
}
