import { NextResponse } from 'next/server';
import { sendWhatsAppMessage } from '@/lib/whatsapp';
import { insertWhatsAppLog } from '@/lib/supabase';
import { interpolateVariables } from '@/lib/templateInterpolation';
import {
  getAutomationLeads,
  updateAutomationLead,
  addAutomationMessage,
  addAutomationLog
} from '@/lib/automation';
import { isSamePhone } from '@/lib/phone';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { phone, message, media_url, lead_name, company, city, category } = body;

    if (!phone || !message) {
      return NextResponse.json(
        { success: false, error: 'Parâmetros "phone" e "message" são obrigatórios.' },
        { status: 400 }
      );
    }

    // Camada de segurança: garante que qualquer tag {saudacao}, {{nome}}, etc. seja resolvida antes do envio
    const resolvedMessage = interpolateVariables(message, {
      nome: lead_name,
      empresa: company,
      cidade: city,
      categoria: category,
      telefone: phone
    });

    const result = await sendWhatsAppMessage({ phone, message: resolvedMessage, media_url });

    // Registrar log no Supabase
    insertWhatsAppLog({
      phone,
      message: resolvedMessage,
      media_url,
      lead_name,
      company,
      city,
      category,
      status: result.success ? (result.queued ? 'queued' : 'sent') : 'failed',
      queue_id: result.queue_id || undefined,
      error_message: result.error || undefined,
    }).catch(err => console.error('Erro ao gravar log no Supabase:', err));

    // Se o contato existir na fila do Piloto Automático como 'pending', move para 'sent' (Disparado) e grava o contexto
    if (result.success || result.queued) {
      try {
        const autoLeads = await getAutomationLeads();
        const matched = autoLeads.find(l => isSamePhone(l.phone, phone));
        if (matched) {
          await addAutomationMessage(matched.phone, 'outbound', 'human', resolvedMessage);
          if (matched.status === 'pending') {
            const nowIso = new Date().toISOString();
            await updateAutomationLead(
              matched.phone,
              { status: 'sent', dispatched_at: matched.dispatched_at || nowIso },
              matched.id
            );
            await addAutomationLog(
              'dispatch',
              `📤 Disparo via Campanha WPP para ${matched.company_name}. Status movido de Na fila para DISPARADO.`,
              matched.phone
            );
          }
        }
      } catch {
        // Não bloqueia resposta da campanha
      }
    }

    if (!result.success) {
      return NextResponse.json(result, { status: 502 });
    }

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Erro interno ao processar requisição.' },
      { status: 500 }
    );
  }
}
