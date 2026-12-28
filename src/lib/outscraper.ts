import { Lead } from '../types';
import { isLikelyMobilePhone } from './phone';
import { computeAdaptiveGustavoScore, getAILearningState } from './aiLearning';

/**
 * Resgata celular/WhatsApp a partir de links, website ou descrições do Google Maps
 */
function rescueWhatsAppFromPlace(place: Record<string, unknown>, website?: string): string | undefined {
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

  const textBlob = `${place.description || ''} ${place.snippet || ''} ${place.address || ''}`;
  const brMobileMatch = textBlob.match(/(?:\+?55\s?)?\(?[1-9]{2}\)?\s?9\d{4}[-\s]?\d{4}/);
  if (brMobileMatch && isLikelyMobilePhone(brMobileMatch[0])) {
    return brMobileMatch[0];
  }

  return undefined;
}

/**
 * SerpAPI Google Maps Scraper com Scoring Evolutivo e Resgate Profundo de WhatsApp
 */
export async function scrapeSerpAPI(
  category: string,
  city: string,
  country: string,
  options?: {
    customQuery?: string;
    maxPages?: number;
    skipAccountCheck?: boolean;
  }
): Promise<{ leads: Lead[]; credits?: number; renewalDate?: string }> {
  const apiKey = process.env.SERPAPI_KEY;

  if (!apiKey) {
    throw new Error('SERPAPI_KEY não configurada. Crie uma conta grátis em serpapi.com e adicione a key ao .env.local');
  }

  const effectiveSearchTerm = options?.customQuery || category;
  const query = `${effectiveSearchTerm} em ${city}, ${country}`;
  console.log(`[SerpAPI] Buscando: "${query}"...`);

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_maps');
  url.searchParams.set('q', query);
  url.searchParams.set('hl', 'pt');
  url.searchParams.set('type', 'search');
  url.searchParams.set('api_key', apiKey);

  let allPlaces: Record<string, unknown>[] = [];
  let currentUrl = url.toString();
  let pagesFetched = 0;
  const MAX_PAGES = options?.maxPages ?? 7;

  while (pagesFetched < MAX_PAGES) {
    console.log(`[SerpAPI] Buscando página ${pagesFetched + 1}...`);
    const res = await fetch(currentUrl);

    if (res.status === 401) {
      if (pagesFetched === 0) throw new Error('API Key do SerpAPI inválida. Verifique o .env.local');
      console.error('[SerpAPI] Erro 401 em página extra. Ignorando e continuando com o que temos.');
      break;
    }

    if (res.status === 429) {
      if (pagesFetched === 0) throw new Error('Limite mensal de buscas SerpAPI atingido (250/mês). Use o OpenStreetMap.');
      console.error('[SerpAPI] Erro 429 em página extra. Ignorando e continuando com o que temos.');
      break;
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`[SerpAPI] Erro ${res.status}:`, errText.slice(0, 300));
      if (pagesFetched === 0) throw new Error(`SerpAPI retornou erro ${res.status}`);
      break;
    }

    const data = await res.json();
    const places = (data?.local_results || []) as Record<string, unknown>[];
    allPlaces = allPlaces.concat(places);
    pagesFetched++;

    if (data?.serpapi_pagination?.next) {
      currentUrl = data.serpapi_pagination.next + `&api_key=${apiKey}`;
    } else {
      break;
    }
  }

  if (allPlaces.length === 0) {
    return { leads: [], credits: undefined };
  }

  console.log(`[SerpAPI] ${allPlaces.length} resultados listados de ${pagesFetched} página(s).`);

  // Deduplica por place_id antes de processar
  const seenPlaceIds = new Set<string>();
  const uniquePlaces = allPlaces.filter((p, idx) => {
    const pid = String(p.place_id || idx);
    if (seenPlaceIds.has(pid)) return false;
    seenPlaceIds.add(pid);
    return true;
  });

  const leads: Lead[] = uniquePlaces.map((place, idx) => {
    let phone = (place.phone || place.unformatted_phone || undefined) as string | undefined;
    const website = (place.website || undefined) as string | undefined;

    if (!phone || !isLikelyMobilePhone(phone)) {
      if (place.unformatted_phone && isLikelyMobilePhone(String(place.unformatted_phone))) {
        phone = String(place.unformatted_phone);
      } else {
        const rescued = rescueWhatsAppFromPlace(place, website);
        if (rescued) phone = rescued;
      }
    }

    let instagram: string | undefined;
    if (place.links && typeof place.links === 'object') {
      const instaLink = Object.entries(place.links as Record<string, unknown>).find(([key]) =>
        key.toLowerCase().includes('instagram')
      );
      if (instaLink) {
        const instaUrl = String(instaLink[1]);
        instagram = instaUrl.split('instagram.com/')[1]?.split(/[?/]/)[0];
      }
    }

    return {
      id: String(place.place_id || idx),
      name: String(place.title || 'Sem Nome'),
      category: String(place.type || category),
      city,
      country,
      website,
      instagram,
      whatsapp: phone,
    };
  });

  const validLeads = leads.filter((l: Lead) => l.name !== 'Sem Nome');
  const learningState = await getAILearningState().catch(() => undefined);

  // Ordenação evolutiva: usa o Score Adaptativo de Oportunidade (sem site / Linktree / nicho campeão + aprendizado real)
  validLeads.sort((a: Lead, b: Lead) => {
    const scoreA = computeAdaptiveGustavoScore(a, learningState);
    const scoreB = computeAdaptiveGustavoScore(b, learningState);
    return scoreB - scoreA;
  });

  let credits: number | undefined;
  let renewalDate: string | undefined;
  if (!options?.skipAccountCheck) {
    try {
      const accountRes = await fetch(`https://serpapi.com/account.json?api_key=${apiKey}`);
      if (accountRes.ok) {
        const accountData = await accountRes.json();
        credits = accountData.total_searches_left;
        console.log(`[SerpAPI] Créditos restantes: ${credits}`);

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
          renewalDate = `em ${diffDays} dias (${nextRenewal.toLocaleDateString('pt-BR')})`;
        } else {
          renewalDate = 'Configure SERPAPI_RENEWAL_DAY no .env.local para ver os dias';
        }
      }
    } catch {
      // Se falhar, não bloqueia
    }
  }

  return { leads: validLeads, credits, renewalDate };
}
