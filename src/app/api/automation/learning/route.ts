import { NextResponse } from 'next/server';
import {
  addCustomLearnedRule,
  deleteLearnedInsight,
  getAILearningSummary
} from '@/lib/aiLearning';
import { getAutomationLeads, getAutomationSettings, addAutomationLog } from '@/lib/automation';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [settings, leads] = await Promise.all([
      getAutomationSettings(),
      getAutomationLeads()
    ]);
    const activeProfile: 'gustavo' | 'sergio' = settings.profile === 'sergio' ? 'sergio' : 'gustavo';
    const summary = await getAILearningSummary(
      activeProfile,
      leads,
      settings.target_segments,
      settings.target_cities
    );

    return NextResponse.json({ summary }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Erro ao carregar memória da IA';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { profile, segment, lesson, effectiveResponse } = body;

    if (!lesson || ! String(lesson).trim()) {
      return NextResponse.json(
        { error: 'A diretriz/lição para a IA é obrigatória.' },
        { status: 400 }
      );
    }

    const settings = await getAutomationSettings();
    const activeProfile: 'gustavo' | 'sergio' =
      profile === 'sergio' || (profile !== 'gustavo' && settings.profile === 'sergio')
        ? 'sergio'
        : 'gustavo';

    const insight = await addCustomLearnedRule({
      profile: activeProfile,
      segment,
      lesson: String(lesson),
      effectiveResponse: effectiveResponse ? String(effectiveResponse) : undefined
    });

    await addAutomationLog(
      'system',
      `🧠 Nova diretriz ensinada ao Cérebro da IA (${activeProfile.toUpperCase()}): "${String(lesson).slice(0, 90)}"`
    );

    const leads = await getAutomationLeads();
    const summary = await getAILearningSummary(
      activeProfile,
      leads,
      settings.target_segments,
      settings.target_cities
    );

    return NextResponse.json({ success: true, insight, summary });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Erro ao salvar diretriz na IA';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID do aprendizado é obrigatório' }, { status: 400 });
    }

    const removed = await deleteLearnedInsight(id);
    const [settings, leads] = await Promise.all([
      getAutomationSettings(),
      getAutomationLeads()
    ]);
    const activeProfile: 'gustavo' | 'sergio' = settings.profile === 'sergio' ? 'sergio' : 'gustavo';
    const summary = await getAILearningSummary(
      activeProfile,
      leads,
      settings.target_segments,
      settings.target_cities
    );

    return NextResponse.json({ success: removed, summary });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Erro ao remover item da memória da IA';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
