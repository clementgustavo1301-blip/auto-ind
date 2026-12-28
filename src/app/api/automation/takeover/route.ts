import { NextResponse } from 'next/server';
import { getAutomationLeads, updateAutomationLead, addAutomationLog } from '@/lib/automation';
import { isSamePhone } from '@/lib/phone';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { phone, takeover } = await request.json();

    if (!phone) {
      return NextResponse.json({ error: 'Telefone é obrigatório' }, { status: 400 });
    }

    const leads = await getAutomationLeads();
    const matched = leads.find(l => isSamePhone(l.phone, phone));
    const success = await updateAutomationLead(phone, {
      human_takeover: Boolean(takeover)
    }, matched?.id);

    await addAutomationLog(
      'system',
      `Operador humano ${takeover ? 'ASSUMIU a conversa' : 'DEVOLVEU o controle para a IA'} do lead ${matched?.company_name || phone}.`,
      phone
    );

    return NextResponse.json({ success, human_takeover: Boolean(takeover) });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao alterar controle da conversa' },
      { status: 500 }
    );
  }
}
