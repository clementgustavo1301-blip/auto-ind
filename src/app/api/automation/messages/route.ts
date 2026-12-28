import { NextResponse } from 'next/server';
import {
  getAutomationMessages,
  addAutomationMessage,
  getAutomationSettings,
  getAutomationLeads,
  updateAutomationLead,
  addAutomationLog,
  persistCurrentlyTyping,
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

    const [recentMessages, leads] = await Promise.all([
      getAutomationMessages(phone),
      getAutomationLeads()
    ]);
    let matchedLead = leads.find(l => isSamePhone(l.phone, phone)) || null;

    await persistCurrentlyTyping({
      phone,
      company_name: matchedLead?.company_name || phone,
      started_at: new Date().toISOString(),
      estimated_duration_sec: Math.max(6, Math.min(18, Math.round(String(content).length * 0.12))),
      message_preview: String(content).slice(0, 80)
    });

    // Envia no WhatsApp via WhatsApp Service (is_reply: true para digitação rápida sem cooldown de prospecção fria)
    let sendResult;
    try {
      sendResult = await sendWhatsAppMessage({ phone, message: content, is_reply: true, skip_interval_check: true });
    } finally {
      // Mantém visível por breve janela enquanto o Go digita e depois deixa expirar ou limpa em seguida
      setTimeout(() => {
        persistCurrentlyTyping(null).catch(() => {});
      }, 5000);
    }

    // Salva mensagem manual como enviada por humano
    const message = await addAutomationMessage(phone, 'outbound', 'human', content);

    // Se o lead ainda estava "Na fila" ('pending'), promove imediatamente para "Disparado" ('sent')
    if ((sendResult.success || sendResult.queued) && matchedLead && matchedLead.status === 'pending') {
      const nowIso = new Date().toISOString();
      const dispatchedAt = matchedLead.dispatched_at || nowIso;
      await updateAutomationLead(
        matchedLead.phone,
        {
          status: 'sent',
          dispatched_at: dispatchedAt
        },
        matchedLead.id
      );
      matchedLead = {
        ...matchedLead,
        status: 'sent',
        dispatched_at: dispatchedAt
      };
      await addAutomationLog(
        'dispatch',
        `✉️ Mensagem manual enviada para ${matchedLead.company_name}. Status movido de Na fila para DISPARADO.`,
        matchedLead.phone
      );
    }

    // Aprende automaticamente o estilo e resposta do operador humano (Gustavo / EcoPrev / Sérgio)
    try {
      const settings = await getAutomationSettings();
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

    return NextResponse.json({
      success: Boolean(sendResult.success || sendResult.queued),
      message,
      lead: matchedLead
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Erro ao enviar mensagem manual';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}
