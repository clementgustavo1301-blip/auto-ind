import { NextResponse } from 'next/server';
import {
  getAutomationLeads,
  deleteAutomationLead,
  deleteDisqualifiedLeads,
  updateAutomationLead,
  addAutomationLog
} from '@/lib/automation';
import { isSamePhone } from '@/lib/phone';
import type { AutomationLeadStatus, InterestLevel } from '@/types';

export const dynamic = 'force-dynamic';

const VALID_STATUSES: AutomationLeadStatus[] = [
  'pending',
  'sent',
  'chatting',
  'qualified',
  'disqualified',
  'no_reply'
];

const VALID_INTEREST_LEVELS: InterestLevel[] = [
  'high',
  'medium',
  'low',
  'none',
  'unknown'
];

export async function GET() {
  try {
    const leads = await getAutomationLeads();
    return NextResponse.json({ leads }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Erro ao carregar leads';
    return NextResponse.json(
      { error: msg },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, phone, status, interest_level, human_takeover, qualification_notes } = body || {};

    if (!id && !phone) {
      return NextResponse.json(
        { error: 'Informe "id" ou "phone" do lead para reclassificar.' },
        { status: 400 }
      );
    }

    const leads = await getAutomationLeads();
    const target = leads.find(
      l => (id && l.id === id) || (phone && isSamePhone(l.phone, String(phone)))
    );

    if (!target) {
      return NextResponse.json(
        { error: 'Lead não encontrado no pipeline.' },
        { status: 404 }
      );
    }

    const updates: Partial<{
      status: AutomationLeadStatus;
      interest_level: InterestLevel;
      human_takeover: boolean;
      qualification_notes: string;
      dispatched_at: string;
    }> = {};

    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        return NextResponse.json({ error: 'Status inválido.' }, { status: 400 });
      }
      updates.status = status;
      if (status === 'sent' && !target.dispatched_at) {
        updates.dispatched_at = new Date().toISOString();
      }
    }

    if (interest_level !== undefined) {
      if (!VALID_INTEREST_LEVELS.includes(interest_level)) {
        return NextResponse.json({ error: 'Nível de interesse inválido.' }, { status: 400 });
      }
      updates.interest_level = interest_level;
    }

    if (typeof human_takeover === 'boolean') {
      updates.human_takeover = human_takeover;
    } else if (updates.status === 'qualified') {
      updates.human_takeover = true;
    } else if ((updates.status === 'chatting' || updates.status === 'sent') && target.status === 'qualified') {
      // Se o operador rebaixou de Qualificado para Em conversa/Disparado, devolve controle para a IA se desejado
      updates.human_takeover = false;
    }

    if (typeof qualification_notes === 'string') {
      updates.qualification_notes = qualification_notes.trim();
    } else if (updates.status || updates.interest_level) {
      const statusLabel = updates.status || target.status;
      const interestLabel = updates.interest_level || target.interest_level;
      updates.qualification_notes = `[MANUAL · ${statusLabel.toUpperCase()} / ${interestLabel.toUpperCase()}] Classificação ajustada pelo operador.`;
    }

    const ok = await updateAutomationLead(target.phone, updates, target.id);
    if (!ok) {
      return NextResponse.json(
        { error: 'Não foi possível atualizar a classificação do lead.' },
        { status: 500 }
      );
    }

    const updatedLead = { ...target, ...updates };
    await addAutomationLog(
      'system',
      `🏷️ Lead "${target.company_name}" reclassificado manualmente para [${updatedLead.status.toUpperCase()} · ${(updatedLead.interest_level || 'unknown').toUpperCase()}].`,
      target.phone
    );

    return NextResponse.json(
      { success: true, lead: updatedLead },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Erro ao reclassificar lead';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || undefined;
    const phone = searchParams.get('phone') || undefined;
    const isDisqualified = searchParams.get('disqualified') === 'true';

    if (isDisqualified) {
      const count = await deleteDisqualifiedLeads();
      return NextResponse.json({
        success: true,
        deleted_count: count,
        message: `${count} leads desqualificados excluídos com sucesso.`
      });
    }

    if (!id && !phone) {
      return NextResponse.json(
        { error: 'Informe "id" ou "phone" do lead para exclusão.' },
        { status: 400 }
      );
    }

    const success = await deleteAutomationLead({ id, phone });
    return NextResponse.json({
      success,
      message: success ? 'Lead excluído com sucesso.' : 'Lead não encontrado.'
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Erro ao excluir lead';
    return NextResponse.json(
      { error: msg },
      { status: 500 }
    );
  }
}
