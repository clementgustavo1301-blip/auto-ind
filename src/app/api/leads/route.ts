import { NextResponse } from 'next/server';
import { scrapeLeads } from '@/lib/scraper';
import { scrapeSerpAPI } from '@/lib/outscraper';
import { AILearningState, Lead } from '@/types';
import { filterLeadsWithWhatsApp } from '@/lib/phone';
import {
  computeAdaptiveGustavoScore,
  expandSmartSearchQuery,
  getAILearningState,
  recordMiningOutcome
} from '@/lib/aiLearning';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const LEADS_PER_BATCH = 100;

function shuffle<T>(items: T[]) {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }

  return shuffled;
}

function selectBatch(leads: Lead[], learningState?: AILearningState) {
  const leadsByScore = new Map<number, Lead[]>();

  for (const lead of leads) {
    // Agrupa em faixas de 5 pontos do Score Adaptativo para manter a prioridade de conversão com variedade dentro da mesma faixa
    const rawScore = computeAdaptiveGustavoScore(lead, learningState);
    const bucket = Math.round(rawScore / 5) * 5;
    const group = leadsByScore.get(bucket) || [];
    group.push(lead);
    leadsByScore.set(bucket, group);
  }

  return [...leadsByScore.entries()]
    .sort(([scoreA], [scoreB]) => scoreB - scoreA)
    .flatMap(([, group]) => shuffle(group))
    .slice(0, LEADS_PER_BATCH);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const city = searchParams.get('city');
    const country = searchParams.get('country');
    const source = searchParams.get('source') || 'osm';
    const noSite = searchParams.get('noSite') === 'true';
    const excludedIds = new Set(
      (searchParams.get('excludeIds') || '')
        .split(',')
        .filter(Boolean)
    );

    if (!category || !city || !country) {
      return NextResponse.json(
        { error: 'Categoria, Cidade e País são obrigatórios' },
        { status: 400 }
      );
    }

    const learningState = await getAILearningState().catch(() => undefined);

    if (source === 'serpapi') {
      // Se já houveram exclusões (paginação/novas extrações), usa expansão inteligente de query para trazer leads inéditos!
      let customQuery: string | undefined;
      if (excludedIds.size > 0) {
        const exp = await expandSmartSearchQuery('gustavo', category, city, true);
        customQuery = exp.expandedQuery;
      }

      const result = await scrapeSerpAPI(category, city, country, { customQuery });
      const filtered = noSite ? result.leads.filter(l => !l.website) : result.leads;
      let validWhatsAppLeads = await filterLeadsWithWhatsApp(filtered);
      let unseenLeads = validWhatsAppLeads.filter(lead => !excludedIds.has(lead.id));

      // Se a query literal já foi exaurida, faz uma segunda varredura automática com a próxima variação expandida do nicho
      if (unseenLeads.length < 5) {
        const exp = await expandSmartSearchQuery('gustavo', category, city, true);
        if (exp.expandedQuery.toLowerCase() !== (customQuery || category).toLowerCase()) {
          const extraResult = await scrapeSerpAPI(category, city, country, {
            customQuery: exp.expandedQuery,
            maxPages: 4
          });
          const extraFiltered = noSite ? extraResult.leads.filter(l => !l.website) : extraResult.leads;
          const extraValid = await filterLeadsWithWhatsApp(extraFiltered);
          const mergedMap = new Map<string, Lead>();
          for (const l of [...validWhatsAppLeads, ...extraValid]) {
            mergedMap.set(l.id, l);
          }
          validWhatsAppLeads = Array.from(mergedMap.values());
          unseenLeads = validWhatsAppLeads.filter(lead => !excludedIds.has(lead.id));
        }
      }

      await recordMiningOutcome({
        profile: 'gustavo',
        segment: category,
        city,
        freshLeadsFound: unseenLeads.length
      }).catch(() => {});

      return NextResponse.json({
        leads: selectBatch(unseenLeads, learningState),
        credits: result.credits,
        renewalDate: result.renewalDate,
        source: 'serpapi',
        exhausted: excludedIds.size > 0 && unseenLeads.length === 0,
      }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    } else {
      const leads = await scrapeLeads(category, city, country);
      const filtered = noSite ? leads.filter(l => !l.website) : leads;
      let validWhatsAppLeads = await filterLeadsWithWhatsApp(filtered);

      let credits: number | null = null;
      let usedSource = 'osm';
      if (validWhatsAppLeads.length === 0 && process.env.SERPAPI_KEY) {
        try {
          const serpResult = await scrapeSerpAPI(category, city, country);
          const serpFiltered = noSite ? serpResult.leads.filter(l => !l.website) : serpResult.leads;
          const serpWhatsApp = await filterLeadsWithWhatsApp(serpFiltered);
          if (serpWhatsApp.length > 0) {
            validWhatsAppLeads = serpWhatsApp;
            credits = serpResult.credits ?? null;
            usedSource = 'serpapi';
          }
        } catch (e) {
          console.warn('[LeadsRoute] Fallback OSM -> SerpAPI falhou:', e);
        }
      }

      const unseenLeads = validWhatsAppLeads.filter(lead => !excludedIds.has(lead.id));

      await recordMiningOutcome({
        profile: 'gustavo',
        segment: category,
        city,
        freshLeadsFound: unseenLeads.length
      }).catch(() => {});

      return NextResponse.json({
        leads: selectBatch(unseenLeads, learningState),
        credits,
        source: usedSource,
        exhausted: excludedIds.size > 0 && unseenLeads.length === 0,
      }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Erro interno do servidor';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}
