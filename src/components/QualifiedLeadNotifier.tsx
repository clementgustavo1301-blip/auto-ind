'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Flame, Bell, BellRing, MessageSquare, Bot, X, ExternalLink } from 'lucide-react';
import { formatPhoneDisplay, cleanPhoneDigits } from '@/lib/phone';
import { soundEngine } from '@/lib/sound-effects';
import { nomeProprio } from '@/lib/formatters';

export interface QualifiedAlertItem {
  id: string;
  phone: string;
  company_name: string;
  city: string;
  segment: string;
  notes: string;
  timestamp: string;
}

interface QualifiedLeadNotifierProps {
  onOpenLeadInAutomation: (phone: string) => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const SEEN_ALERTS_KEY = 'leadcore_seen_qualified_alerts_v1';

function getSeenAlertIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_ALERTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function markAlertIdSeen(id: string) {
  if (typeof window === 'undefined' || !id) return;
  try {
    const seen = Array.from(getSeenAlertIds());
    if (!seen.includes(id)) {
      seen.unshift(id);
      window.localStorage.setItem(SEEN_ALERTS_KEY, JSON.stringify(seen.slice(0, 80)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function QualifiedLeadNotifier({ onOpenLeadInAutomation }: QualifiedLeadNotifierProps) {
  const [activeAlert, setActiveAlert] = useState<QualifiedAlertItem | null>(null);
  const [permissionState, setPermissionState] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default');
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const initializedRef = useRef(false);

  const triggerInAppPopup = useCallback((alert: QualifiedAlertItem, triggerLocalOsNotification = false) => {
    if (!alert || !alert.id) return;
    markAlertIdSeen(alert.id);
    setActiveAlert(alert);

    // 1. Toca alerta sonoro industrial ascendente
    try {
      soundEngine.playQualifiedLeadAlert();
    } catch {}

    // 2. Vibra o celular se suportado
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([250, 100, 250, 100, 400]);
      }
    } catch {}

    // 3. Dispara também na barra de notificações do sistema via Service Worker se solicitado
    if (triggerLocalOsNotification && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => {
          if (reg.active) {
            reg.active.postMessage({
              type: 'SHOW_QUALIFIED_NOTIFICATION',
              payload: alert
            });
          } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            reg.showNotification(`🔥 LEAD QUALIFICADO: ${alert.company_name}`, {
              body: `${alert.notes}\n📱 ${formatPhoneDisplay(alert.phone)}`,
              icon: '/icon.svg',
              badge: '/icon.svg',
              tag: `qualified-lead-${cleanPhoneDigits(alert.phone)}`
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, []);

  const syncPushSubscription = useCallback(async (vapidPublicKey?: string) => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return false;
    }

    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      if (Notification.permission !== 'granted') {
        return false;
      }

      let pubKey = vapidPublicKey;
      if (!pubKey) {
        const res = await fetch('/api/push/subscribe', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          pubKey = data.publicKey;
        }
      }
      if (!pubKey) return false;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const convertedKey = urlBase64ToUint8Array(pubKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedKey as BufferSource
        });
      }

      if (sub) {
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub.toJSON() })
        });
        return true;
      }
    } catch (err) {
      console.warn('[PushNotifier] Aviso ao sincronizar Push Subscription:', err);
    }
    return false;
  }, []);

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermissionState('unsupported');
      return;
    }

    setIsSubscribing(true);
    try {
      soundEngine.playMechanicalClick('primary');
      const result = await Notification.requestPermission();
      setPermissionState(result);

      if (result === 'granted') {
        await syncPushSubscription();
        // Envia notificação de confirmação imediata na barra do celular
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification('✅ Alertas de Leads Qualificados Ativados!', {
            body: 'Você receberá um Pop-up + Notificação no celular sempre que a IA qualificar um lead.',
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: 'leadcore-welcome-push'
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.error('[PushNotifier] Erro ao solicitar permissão:', err);
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleTestNotification = useCallback(async () => {
    try {
      soundEngine.playMechanicalClick('primary');
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        setPermissionState(perm);
        if (perm === 'granted') {
          await syncPushSubscription();
        }
      }

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test' })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.alert) {
          triggerInAppPopup(data.alert, data.pushedCount === 0);
        }
      }
    } catch (err) {
      console.error('[PushNotifier] Erro ao testar notificação:', err);
    }
  }, [syncPushSubscription, triggerInAppPopup]);

  // Inicializa Service Worker, verifica permissão e monitora alertas em segundo plano
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!('Notification' in window)) {
      setPermissionState('unsupported');
    } else {
      setPermissionState(Notification.permission);
      if (Notification.permission === 'granted') {
        syncPushSubscription();
      }
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});

      const handleSwMessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data) return;

        if (data.type === 'LEAD_QUALIFIED_PUSH' && data.payload) {
          const alertPayload: QualifiedAlertItem = {
            id: data.payload.id || `push-${Date.now()}`,
            phone: data.payload.phone || '',
            company_name: data.payload.company_name || 'Lead Qualificado',
            city: data.payload.city || '',
            segment: data.payload.segment || '',
            notes: data.payload.notes || 'Lead qualificado pela IA!',
            timestamp: data.payload.timestamp || new Date().toISOString()
          };
          triggerInAppPopup(alertPayload, false);
        } else if (data.type === 'OPEN_QUALIFIED_LEAD' && data.payload?.phone) {
          onOpenLeadInAutomation(data.payload.phone);
        }
      };

      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      };
    }
  }, [onOpenLeadInAutomation, syncPushSubscription, triggerInAppPopup]);

  // Escuta evento customizado disparado pelo polling do AutomationPanel ou faz polling leve próprio
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const processIncomingAlertsList = (alerts: QualifiedAlertItem[], isInitialLoad = false) => {
      if (!Array.isArray(alerts) || alerts.length === 0) return;
      const seen = getSeenAlertIds();

      // Na primeira carga da sessão, marca alertas antigos (mais de 2 minutos atrás) como vistos
      // para não repetir pop-ups velhos ao abrir o app, mas exibe imediatamente se aconteceu nos últimos 2 minutos!
      const nowMs = Date.now();
      for (const item of alerts) {
        if (!item?.id || seen.has(item.id)) continue;
        // Ignora alertas simulados de teste para nunca exibir pop-up de teste
        if (
          item.company_name?.toLowerCase().includes('teste push') ||
          item.phone === '5584999999999'
        ) {
          markAlertIdSeen(item.id);
          continue;
        }
        const itemAgeMs = nowMs - new Date(item.timestamp || 0).getTime();
        if (isInitialLoad && itemAgeMs > 120000) {
          markAlertIdSeen(item.id);
          continue;
        }
        triggerInAppPopup(item, true);
        break;
      }
    };

    const handleCustomAlertEvent = (e: Event) => {
      const customEvent = e as CustomEvent<QualifiedAlertItem[]>;
      if (customEvent.detail) {
        processIncomingAlertsList(customEvent.detail, false);
      }
    };

    const handleManualTestEvent = () => {
      handleTestNotification();
    };

    window.addEventListener('leadcore:qualified-alerts', handleCustomAlertEvent);
    window.addEventListener('leadcore:test-qualified-popup', handleManualTestEvent);

    const pollAlerts = async () => {
      try {
        const res = await fetch('/api/push/subscribe', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const isFirst = !initializedRef.current;
          initializedRef.current = true;
          if (Array.isArray(data.alerts)) {
            processIncomingAlertsList(data.alerts, isFirst);
          }
        }
      } catch {
        // Silencioso
      }
    };

    pollAlerts();
    const interval = setInterval(pollAlerts, 10000);

    return () => {
      window.removeEventListener('leadcore:qualified-alerts', handleCustomAlertEvent);
      window.removeEventListener('leadcore:test-qualified-popup', handleManualTestEvent);
      clearInterval(interval);
    };
  }, [triggerInAppPopup, handleTestNotification]);

  const cleanDigits = activeAlert ? cleanPhoneDigits(activeAlert.phone) : '';
  const whatsappHref = cleanDigits ? `https://wa.me/${cleanDigits}` : '#';

  return (
    <>
      {/* Barra discreta de ativação de Notificações no Celular */}
      {permissionState === 'default' && !bannerDismissed && (
        <div className="bg-[#0a3d2a] text-white border-b border-white/10 px-4 py-2 flex items-center justify-between gap-3 flex-wrap z-40">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-6 h-6 rounded-full bg-[#178a5c] text-[#7fe0b0] flex items-center justify-center shrink-0">
              <BellRing size={13} strokeWidth={2.4} />
            </span>
            <p className="text-xs text-white/90">
              Ative as <strong className="text-[#7fe0b0] font-semibold">notificações push</strong> para receber um aviso imediato quando a IA qualificar um contato.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              type="button"
              onClick={handleEnableNotifications}
              disabled={isSubscribing}
              className="pt-btn min-h-[34px] rounded-full bg-[#178a5c] hover:bg-[#1e9e63] text-white px-3.5 py-1 font-semibold text-xs cursor-pointer flex items-center gap-1.5"
            >
              <Bell size={12} strokeWidth={2.4} />
              <span>{isSubscribing ? 'Ativando...' : 'Ativar alertas'}</span>
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Fechar aviso de notificações"
              className="text-white/65 hover:text-white p-1.5 rounded-[8px] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* POP-UP DE ALTA PRIORIDADE QUANDO UM LEAD É QUALIFICADO */}
      <AnimatePresence>
        {activeAlert && (
          <div className="fixed inset-x-0 top-3 sm:top-5 z-[110] px-3 sm:px-6 flex justify-center pointer-events-none">
            <motion.div
              key={activeAlert.id}
              role="alertdialog"
              aria-label="Contato qualificado pela IA"
              initial={{ opacity: 0, y: -36, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -24, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto w-full max-w-xl bg-white text-[#111815] border border-[#b8dec9] border-t-4 border-t-[#0f6b43] rounded-[18px] shadow-[0_24px_48px_-16px_rgba(10,61,42,0.38)] overflow-hidden"
            >
              {/* Cabeçalho */}
              <div className="bg-[#f1f8f3] px-4 py-3 border-b border-[#e1e8e3] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-[#0f6b43] text-[#7fe0b0] flex items-center justify-center shrink-0">
                    <Flame size={14} strokeWidth={2.4} />
                  </span>
                  <span className="font-semibold text-xs text-[#0a3d2a] truncate">
                    ✓ Contato qualificado · Pronto para fechamento
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveAlert(null)}
                  aria-label="Fechar alerta de lead qualificado"
                  className="pt-btn min-h-[34px] min-w-[34px] rounded-[8px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] hover:bg-[#e3f1e8] transition-colors cursor-pointer shrink-0"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Corpo */}
              <div className="p-4 sm:p-5 flex flex-col gap-3.5">
                <div>
                  <h3 className="text-lg sm:text-xl font-semibold tracking-tight text-[#111815] leading-snug">
                    {nomeProprio(activeAlert.company_name)}
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap mt-2 text-xs">
                    {activeAlert.segment && (
                      <span className="bg-[#f6f9f7] text-[#2b3a31] border border-[#e1e8e3] px-2.5 py-0.5 rounded-full font-medium">
                        {nomeProprio(activeAlert.segment)}
                      </span>
                    )}
                    {activeAlert.city && (
                      <span className="bg-[#f6f9f7] text-[#5e6e64] border border-[#e1e8e3] px-2.5 py-0.5 rounded-full">
                        {nomeProprio(activeAlert.city)}
                      </span>
                    )}
                    {activeAlert.phone && (
                      <span className="bg-[#e3f1e8] text-[#0a3d2a] border border-[#b8dec9] px-2.5 py-0.5 rounded-full font-mono font-semibold tabular-nums">
                        {formatPhoneDisplay(activeAlert.phone)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-[#f6f9f7] border-l-3 border-[#0f6b43] rounded-r-[10px] px-3.5 py-2.5 text-xs sm:text-sm text-[#2b3a31] leading-relaxed">
                  {activeAlert.notes}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const targetPhone = activeAlert.phone;
                      setActiveAlert(null);
                      onOpenLeadInAutomation(targetPhone);
                    }}
                    className="pt-btn min-h-[44px] rounded-[10px] bg-[#0a3d2a] hover:bg-[#0c4f36] text-[#7fe0b0] font-semibold text-xs px-4 py-2.5 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Bot size={15} strokeWidth={2.2} />
                    <span>Abrir no Piloto Automático</span>
                  </button>

                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setActiveAlert(null)}
                    className="pt-btn min-h-[44px] rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-xs px-4 py-2.5 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageSquare size={15} strokeWidth={2.2} />
                    <span>Abrir no WhatsApp</span>
                    <ExternalLink size={13} strokeWidth={2.2} />
                  </a>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
