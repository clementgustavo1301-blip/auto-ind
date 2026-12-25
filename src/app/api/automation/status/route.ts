import { NextResponse } from 'next/server';
import { 
  getAutomationSettings, 
  getAutomationMetrics, 
  getAutomationLeads, 
  getAutomationLogs,
  calculateNextDispatchSchedule,
  loadPersistedDispatchSchedule,
  getCurrentlyTyping,
  setCurrentlyTyping,
  ensureAutomationWorkerRunning,
  checkAndDisqualifyInactiveLeads,
  resolveAutomationProfileId
} from '@/lib/automation';
import { getWhatsAppQueue, getWhatsAppStatus, setDetectedAppOrigin, updateWhatsAppConfig } from '@/lib/whatsapp';
import { isSamePhone } from '@/lib/phone';
import { syncInboundWhatsAppMessages } from '@/lib/aiSdr';
import { getRecentQualifiedAlerts } from '@/lib/pushNotifications';
import { getAILearningSummary } from '@/lib/aiLearning';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    try {
      setDetectedAppOrigin(new URL(request.url).origin);
    } catch {}
    ensureAutomationWorkerRunning();
    await syncInboundWhatsAppMessages().catch(() => 0);
    await checkAndDisqualifyInactiveLeads().catch(() => 0);

    const [settings, metrics, leads, logs, waQueue, waStatus, qualifiedAlerts] = await Promise.all([
      getAutomationSettings(),
      getAutomationMetrics(),
      getAutomationLeads(),
      getAutomationLogs(40),
      getWhatsAppQueue().catch(() => []),
      getWhatsAppStatus().catch(() => null),
      getRecentQualifiedAlerts().catch(() => []),
      loadPersistedDispatchSchedule().catch(() => null)
    ]);

    // Garante estritamente 1 Lead = 1 Disparo: a métrica reflete os leads reais trabalhados hoje
    const effectiveDispatchedToday = metrics?.dispatchedToday || 0;
    if (metrics) {
      metrics.dispatchedToday = effectiveDispatchedToday;
    }
    if (waStatus) {
      const dailyLimit = settings?.daily_limit || waStatus.daily_limit || 10;
      waStatus.sent_today = effectiveDispatchedToday;
      waStatus.limit_reached = effectiveDispatchedToday >= dailyLimit;
      updateWhatsAppConfig({ sent_today: effectiveDispatchedToday }).catch(() => {});
    }

    // Se o microserviço Go estiver digitando ativamente para alguém na fila ou no status, sincroniza com o estado global
    const typingQueueItem = (waQueue || []).find(q => q.status === 'typing');
    const activeTypingPhone = typingQueueItem?.phone || (waStatus?.is_typing ? waStatus.typing_phone : undefined);

    if (activeTypingPhone) {
      const matchedLead = leads.find(l => isSamePhone(l.phone, activeTypingPhone));
      setCurrentlyTyping({
        phone: activeTypingPhone,
        company_name: matchedLead?.company_name || 'Contato WhatsApp',
        started_at: typingQueueItem?.created_at || new Date().toISOString(),
        estimated_duration_sec: 45,
        message_preview: typingQueueItem?.message?.slice(0, 80)
      });
    } else if (waStatus && !waStatus.is_typing) {
      // Limpa estado antigo se o WhatsApp confirmou que não está mais digitando (após 6s de carência para transição entre balões)
      const prevTyping = getCurrentlyTyping();
      if (prevTyping && Date.now() - new Date(prevTyping.started_at).getTime() > 6000) {
        setCurrentlyTyping(null);
      }
    }

    const nextSchedule = calculateNextDispatchSchedule(settings, leads, metrics);
    const currentlyTyping = getCurrentlyTyping();
    const activeProfile = resolveAutomationProfileId(settings?.profile);
    const aiLearning = await getAILearningSummary(
      activeProfile,
      leads,
      settings?.target_segments || [],
      settings?.target_cities || []
    ).catch(() => null);

    return NextResponse.json({
      settings,
      metrics,
      leads,
      logs,
      next_schedule: nextSchedule,
      currently_typing: currentlyTyping,
      whatsapp_queue: waQueue || [],
      whatsapp_status: waStatus,
      qualified_alerts: qualifiedAlerts || [],
      ai_learning: aiLearning
    }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao obter status da automação' },
      { status: 500 }
    );
  }
}
