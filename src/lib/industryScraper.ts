import { IndustrialLead } from '../types';
import { calculateIndustryScore, guessSaltDetails } from './industryScoring';
import { discoverCnpjViaSearch } from './cnpjDiscovery';
import { fetchCompanyData } from './brasilAPI';
import { filterLeadsWithWhatsApp, isLikelyMobilePhone } from './phone';
import {
  expandSmartSearchQuery,
  getAILearningState,
  recordMiningOutcome
} from './aiLearning';

/**
 * Resgata telefone celular/WhatsApp escondido em textos, descrições ou links do Google Maps
 */
function rescueMobileFromTextOrLinks(place: Record<string, unknown>, website?: string): string | undefined {
  if (website && /(?:wa\.me|api\.whatsapp\.com\/send\?phone=)(\d+)/i.test(website)) {
    const match = website.match(/(?:wa\.me|api\.whatsapp\.com\/send\?phone=)(\d+)/i);
    if (match && match[1]) return '+' + match[1];
  }

  if (place.links && typeof place.links === 'object') {
    for (const val of Object.values(place.links as Record<string, unknown>)) {
      const match = String(val).match(/(?:wa\.me|api\.whatsapp\.com\/send\?phone=)(\d+)/i);
      if (match && match[1]) {
        return '+' + match[1];
      }
    }
  }

  // Varre description/snippet em busca de celular brasileiro (ex: (11) 98888-7777)
  const textBlob = `${place.description || ''} ${place.snippet || ''} ${place.address || ''}`;
  const brMobileMatch = textBlob.match(/(?:\+?55\s?)?\(?[1-9]{2}\)?\s?9\d{4}[-\s]?\d{4}/);
  if (brMobileMatch && isLikelyMobilePhone(brMobileMatch[0])) {
    return brMobileMatch[0];
  }

  return undefined;
}

/**
 * Constrói queries industriais enriquecidas com as expansões adaptativas que mais convertem no Sal
 */
async function buildAdaptiveIndustrialQueries(
  segments: string[],
  city: string,
  state: string,
  country: string
): Promise<string[]> {
  const locationParts = [];
  if (city) locationParts.push(city);
  if (state) locationParts.push(state);
  if (country) locationParts.push(country);

  const baseLocation = `em ${locationParts.join(', ')}`;

  if (segments.length === 0 || segments.includes('Todos os segmentos')) {
    return [
      `fazenda de gado e pecuária ${baseLocation}`,
      `confinamento bovino e criação de boi ${baseLocation}`,
      `fazenda agropecuária e haras ${baseLocation}`,
      `casa agropecuária sal mineral e ração ${baseLocation}`,
      `fábrica de ração e suplemento mineral ${baseLocation}`,
      `indústria de laticínios e frigorífico ${baseLocation}`
    ];
  }

  const queries = new Set<string>();

  for (const segment of segments) {
    // 1. Puxa a variação inteligente atual do motor de aprendizado para este segmento
    const smartExp = await expandSmartSearchQuery('sergio', segment, city || state || 'Brasil', true);
    queries.add(`${smartExp.expandedQuery} ${baseLocation}`);

    const s = segment.toLowerCase();
    const isLivestockOrFarm =
      s.includes('fazenda') ||
      s.includes('gado') ||
      s.includes('boi') ||
      s.includes('bovino') ||
      s.includes('pecuária') ||
      s.includes('pecuaria') ||
      s.includes('confinamento') ||
      s.includes('haras') ||
      s.includes('agropecuária') ||
      s.includes('agropecuaria') ||
      s.includes('criação') ||
      s.includes('criacao') ||
      s.includes('animal');

    if (isLivestockOrFarm) {
      queries.add(`${segment} ${baseLocation}`);
      if (s.includes('fazenda') || s.includes('gado') || s.includes('boi') || s.includes('pecuár') || s.includes('pecuar')) {
        queries.add(`fazenda de gado e pecuária ${baseLocation}`);
        queries.add(`criação de gado bovino nelore ${baseLocation}`);
      }
      if (s.includes('confinamento')) {
        queries.add(`confinamento de gado bovino ${baseLocation}`);
        queries.add(`fazenda engorda de boi ${baseLocation}`);
      }
      if (s.includes('haras') || s.includes('criação') || s.includes('criacao')) {
        queries.add(`haras e fazenda criação de animais ${baseLocation}`);
      }
      if (s.includes('agropecuár') || s.includes('agropecuar') || s.includes('nutrição') || s.includes('nutricao') || s.includes('sal mineral')) {
        queries.add(`casa agropecuária e sal mineral ${baseLocation}`);
        queries.add(`distribuidora de nutrição animal e ração ${baseLocation}`);
      }
    } else {
      queries.add(`indústria ${segment} ${baseLocation}`);
      queries.add(`fábrica de ${segment} ${baseLocation}`);
    }

    if (s.includes('tratamento de água') || s.includes('saneamento') || s.includes('efluentes')) {
      queries.add(`estação de tratamento de água e efluentes ${baseLocation}`);
      queries.add(`tratamento de água industrial e caldeiras ${baseLocation}`);
      queries.add(`empresa de saneamento ${baseLocation}`);
    } else if (s.includes('química') || s.includes('petroquímica') || s.includes('limpeza') || s.includes('detergente') || s.includes('sabões')) {
      queries.add(`indústria química e saneantes ${baseLocation}`);
      queries.add(`fábrica de produtos de limpeza e detergentes ${baseLocation}`);
      queries.add(`fábrica de cloro e hipoclorito ${baseLocation}`);
    } else if (s.includes('petróleo') || s.includes('perfuração')) {
      queries.add(`óleo e gás perfuração ${baseLocation}`);
      queries.add(`serviços de perfuração de poços ${baseLocation}`);
    } else if (s.includes('alimentícia') || s.includes('frigorífico') || s.includes('carnes') || s.includes('alimento') || s.includes('laticínios')) {
      queries.add(`indústria de laticínios e queijaria ${baseLocation}`);
      queries.add(`frigorífico e processamento de carnes ${baseLocation}`);
      queries.add(`fábrica de alimentos e conservas ${baseLocation}`);
    } else if (s.includes('têxtil') || s.includes('confecção')) {
      queries.add(`tinturaria e beneficiamento têxtil ${baseLocation}`);
      queries.add(`indústria têxtil e tecelagem ${baseLocation}`);
    } else if (s.includes('curtume') || s.includes('couro')) {
      queries.add(`curtume e beneficiamento de couro ${baseLocation}`);
    } else if (s.includes('pesca') || s.includes('pescado')) {
      queries.add(`frigorífico e beneficiamento de pescados ${baseLocation}`);
    } else if (s.includes('ração') || s.includes('racao') || s.includes('sal mineral')) {
      queries.add(`fábrica de ração e suplemento mineral ${baseLocation}`);
    }
  }

  return Array.from(queries);
}

export async function scrapeIndustries(
  country: string,
  state: string,
  city: string,
  segments: string[],
  quantity: number,
  excludeIds: string[] = []
): Promise<{ leads: IndustrialLead[]; credits?: number; renewalDate?: string; exhausted: boolean }> {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) {
    throw new Error('SERPAPI_KEY não configurada. Crie uma conta grátis em serpapi.com.');
  }

  const learningState = await getAILearningState();
  const queries = await buildAdaptiveIndustrialQueries(segments, city, state, country);
  const allPlaces = new Map<string, Record<string, unknown>>();
  let credits: number | undefined;
  let renewalDate: string | undefined;

  const targetRawPlaces = Math.max(quantity * 4, 60);

  for (const query of queries) {
    if (allPlaces.size >= targetRawPlaces) break;

    console.log(`[IndustryScraper Adaptive] Buscando: "${query}"...`);

    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google_maps');
    url.searchParams.set('q', query);
    url.searchParams.set('hl', 'pt');
    url.searchParams.set('type', 'search');
    url.searchParams.set('api_key', apiKey);

    let currentUrl = url.toString();
    let pagesFetched = 0;
    const MAX_PAGES = 5;

    while (pagesFetched < MAX_PAGES && allPlaces.size < targetRawPlaces) {
      const res = await fetch(currentUrl);
      if (!res.ok) break;

      const data = await res.json();
      const places = data?.local_results || [];
      for (const place of places) {
        if (place.place_id && !excludeIds.includes(place.place_id)) {
          allPlaces.set(place.place_id, place);
        }
      }

      pagesFetched++;

      if (data?.serpapi_pagination?.next) {
        currentUrl = data.serpapi_pagination.next + `&api_key=${apiKey}`;
      } else {
        break;
      }
    }
  }

  const rawPlaces = Array.from(allPlaces.values());
  const processedLeads: IndustrialLead[] = [];

  for (const place of rawPlaces) {
    const name = String(place.title || '');
    const category = String(place.type || '');
    const snippet = String(place.description || '');

    if (!name || name === 'Sem Nome') continue;

    const scoring = calculateIndustryScore(name, category, snippet, segments, '', learningState);

    let phone = (place.phone || place.unformatted_phone || undefined) as string | undefined;
    const website = (place.website || undefined) as string | undefined;

    if (!phone || !isLikelyMobilePhone(phone)) {
      if (place.unformatted_phone && isLikelyMobilePhone(String(place.unformatted_phone))) {
        phone = String(place.unformatted_phone);
      } else {
        const rescued = rescueMobileFromTextOrLinks(place, website);
        if (rescued) phone = rescued;
      }
    }

    let instagram: string | undefined;
    if (place.links && typeof place.links === 'object') {
      const instaLink = Object.entries(place.links as Record<string, unknown>).find(([key]) =>
        key.toLowerCase().includes('instagram')
      );
      if (instaLink) {
        instagram = String(instaLink[1]).split('instagram.com/')[1]?.split(/[?/]/)[0];
      }
    }

    const { applications, types } = guessSaltDetails(`${name} ${category} ${snippet}`);

    processedLeads.push({
      id: String(place.place_id),
      name,
      category,
      city,
      state,
      country,
      website,
      whatsapp: phone,
      instagram,
      cnpj: undefined,
      companySize: 'Desconhecido',
      mainActivity: category,
      expectedApplications: applications,
      expectedSaltTypes: types,
      consumptionPotential: scoring.potential,
      score: scoring.score,
      justification: scoring.justification,
    });
  }

  // Descarta leads sem WhatsApp ou com telefone fixo e remove ruídos de varejo (score <= 15)
  const validWhatsAppLeads = (await filterLeadsWithWhatsApp(processedLeads)).filter(
    l => l.score > 15
  );

  validWhatsAppLeads.sort((a, b) => b.score - a.score);

  // Registra o resultado no motor de aprendizado contínuo
  await recordMiningOutcome({
    profile: 'sergio',
    segment: segments[0] || 'Indústria',
    city: city || state || 'Brasil',
    freshLeadsFound: validWhatsAppLeads.length
  }).catch(() => {});

  try {
    const accountRes = await fetch(`https://serpapi.com/account.json?api_key=${apiKey}`);
    if (accountRes.ok) {
      const accountData = await accountRes.json();
      credits = accountData.total_searches_left;

      const renewalDayStr = process.env.SERPAPI_RENEWAL_DAY;
      if (renewalDayStr) {
        const renewalDay = parseInt(renewalDayStr, 10);
        const today = new Date();
        const currentMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const nextRenewal = new Date(today.getFullYear(), today.getMonth(), renewalDay);

        if (currentMidnight.getTime() >= nextRenewal.getTime()) {
          nextRenewal.setMonth(nextRenewal.getMonth() + 1);
        }

        const diffTime = nextRenewal.getTime() - currentMidnight.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        renewalDate = `em ${diffDays} dias`;
      }
    }
  } catch (e) {
    console.error('Erro ao pegar conta serpapi', e);
  }

  let finalLeads = validWhatsAppLeads.slice(0, quantity);

  const leadsToEnrich = finalLeads.slice(0, 10);
  const remainingLeads = finalLeads.slice(10);
  console.log(`[IndustryScraper] Iniciando enriquecimento de ${leadsToEnrich.length} leads prioritários...`);

  const enrichedTopLeads = await Promise.all(leadsToEnrich.map(async (lead) => {
    try {
      const cnpj = await discoverCnpjViaSearch(lead.name, city, state, country);
      if (cnpj) {
        lead.cnpj = cnpj;
        const companyData = await fetchCompanyData(cnpj);

        if (companyData) {
          lead.razaoSocial = companyData.razao_social;
          lead.cnae = companyData.cnae_fiscal_descricao;
          lead.cnaesSecundarios = companyData.cnaes_secundarios.map(c => c.descricao);
          lead.porteReceita = companyData.descricao_porte;
          lead.capitalSocial = companyData.capital_social;

          const newScoring = calculateIndustryScore(
            lead.name,
            lead.category,
            '',
            segments,
            lead.cnae,
            learningState
          );

          if (newScoring.score > lead.score) {
            lead.score = newScoring.score;
            lead.consumptionPotential = newScoring.potential;
            lead.justification = newScoring.justification;
          }
        }
      }
    } catch (e) {
      console.error(`Erro ao enriquecer lead ${lead.name}:`, e);
    }

    return lead;
  }));

  finalLeads = [...enrichedTopLeads, ...remainingLeads];
  finalLeads.sort((a, b) => b.score - a.score);

  return {
    leads: finalLeads,
    credits,
    renewalDate,
    exhausted: validWhatsAppLeads.length <= quantity
  };
}
