import { NextResponse } from 'next/server';
import {
  getAutomationMessages,
  addAutomationMessage,
  getAutomationSettings,
  getAutomationLeads,
  addAutomationLog,
  resolveAutomationProfileId
} from '@/lib/automation';
import { sendWhatsAppMessage } from '@/lib/whatsapp';
import { isSamePhone } from '@/lib/phone';
import { recordHumanTakeoverLearning } from '@/lib/aiLearning';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const phone = searchParams.get('phone');

    if (!phone) {
      return NextResponse.json({ error: 'Telefone é obrigatório' }, { status: 400 });
    }

    const messages = await getAutomationMessages(phone);
    return NextResponse.json({ messages }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Erro ao obter mensagens';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { phone, content } = await request.json();

    if (!phone || !content) {
      return NextResponse.json({ error: 'Telefone e mensagem são obrigatórios' }, { status: 400 });
    }

    const recentMessages = await getAutomationMessages(phone);

    // Envia no WhatsApp via WhatsApp Service
    const sendResult = await sendWhatsAppMessage({ phone, message: content });

    // Salva mensagem manual como enviada por humano
    const message = await addAutomationMessage(phone, 'outbound', 'human', content);

    // Aprende automaticamente o estilo e resposta do operador humano (Gustavo / EcoPrev / Sérgio)
    try {
      const [settings, leads] = await Promise.all([
        getAutomationSettings(),
        getAutomationLeads()
      ]);
      const matchedLead = leads.find(l => isSamePhone(l.phone, phone)) || null;
      const activeProfile = resolveAutomationProfileId(settings.profile);

      await recordHumanTakeoverLearning({
        profile: activeProfile,
        lead: matchedLead,
        humanMessage: content,
        recentMessages
      });

      await addAutomationLog(
        'system',
        `🧠 Cérebro da IA absorveu o estilo de resposta manual enviado para ${matchedLead?.company_name || phone}.`,
        phone
      );
    } catch {
      // Não bloqueia envio caso aprendizado falhe
    }

    return NextResponse.json({ success: sendResult.success, message });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Erro ao enviar mensagem manual';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}
