'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'title' | 'variant'>> {
  id: string;
  description?: string;
}

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

interface FeedbackContextValue {
  toast: (input: ToastInput) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const prefersReducedMotion = useReducedMotion();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, variant = 'info', durationMs = 4200 }: ToastInput) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title, description, variant }, ...prev].slice(0, 4));

      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ ...options, resolve });
    });
  }, []);

  const handleConfirmResult = useCallback((result: boolean) => {
    setPendingConfirm((current) => {
      if (current) current.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pendingConfirm) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleConfirmResult(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingConfirm, handleConfirmResult]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const getToastStyle = (variant: ToastVariant) => {
    switch (variant) {
      case 'success':
        return { symbol: '✓', bg: '#e3f1e8', border: '#b8dec9', badgeBg: '#34b27b', ink: '#0a3d2a' };
      case 'error':
        return { symbol: '✕', bg: '#fdeeee', border: '#f3c9c6', badgeBg: '#cf4a48', ink: '#8a1f1d' };
      case 'warning':
        return { symbol: '!', bg: '#fdf6e7', border: '#f2d9a2', badgeBg: '#f0b040', ink: '#7a4b06' };
      default:
        return { symbol: 'i', bg: '#ffffff', border: '#e1e8e3', badgeBg: '#0f6b43', ink: '#111815' };
    }
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Pilha de Toasts — Codificação Tripla (cor + símbolo + texto) */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed top-4 right-4 z-[120] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => {
            const st = getToastStyle(item.variant);
            return (
              <motion.div
                key={item.id}
                role={item.variant === 'error' ? 'alert' : 'status'}
                initial={prefersReducedMotion ? false : { opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 20 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                style={{ backgroundColor: st.bg, borderColor: st.border, color: st.ink }}
                className="pointer-events-auto border rounded-[12px] p-3.5 shadow-[0_10px_28px_-14px_rgba(16,40,28,0.28)] flex items-start gap-2.5"
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: st.badgeBg }}
                  className="w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5"
                >
                  {st.symbol}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold leading-snug">{item.title}</p>
                  {item.description && (
                    <p className="text-[12px] opacity-85 mt-0.5 leading-relaxed break-words">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  aria-label="Fechar notificação"
                  className="p-1 -m-1 opacity-60 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Modal de Confirmação Acessível */}
      <AnimatePresence>
        {pendingConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="portal-confirm-title"
            aria-describedby="portal-confirm-desc"
            className="fixed inset-0 z-[130] bg-[#0a2319]/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => handleConfirmResult(false)}
          >
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white border border-[#e1e8e3] rounded-t-[20px] sm:rounded-[18px] shadow-[0_24px_48px_-20px_rgba(10,40,28,0.4)] overflow-hidden pb-safe"
            >
              <div className="px-5 py-4 border-b border-[#e1e8e3] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 ${
                      pendingConfirm.destructive ? 'bg-[#cf4a48]' : 'bg-[#0f6b43]'
                    }`}
                  >
                    {pendingConfirm.destructive ? '!' : '?'}
                  </span>
                  <h3
                    id="portal-confirm-title"
                    className="text-[15.5px] font-semibold text-[#111815] truncate"
                  >
                    {pendingConfirm.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleConfirmResult(false)}
                  aria-label="Fechar confirmação"
                  className="min-h-[36px] min-w-[36px] rounded-[8px] flex items-center justify-center text-[#5e6e64] hover:text-[#111815] hover:bg-[#f1f8f3] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-4">
                <p id="portal-confirm-desc" className="text-[14px] text-[#2b3a31] leading-relaxed">
                  {pendingConfirm.description}
                </p>
              </div>

              <div className="px-5 py-3.5 bg-[#f6f9f7] border-t border-[#e1e8e3] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleConfirmResult(false)}
                  className="pt-btn min-h-[44px] px-4 py-2 bg-white hover:bg-[#f1f8f3] text-[#2b3a31] border border-[#e1e8e3] rounded-[8px] text-[13px] font-medium cursor-pointer"
                >
                  {pendingConfirm.cancelLabel || 'Cancelar'}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmResult(true)}
                  className={`pt-btn min-h-[44px] px-5 py-2 rounded-[8px] text-[13px] font-semibold text-white cursor-pointer ${
                    pendingConfirm.destructive
                      ? 'bg-[#cf4a48] hover:bg-[#b53a38]'
                      : 'bg-[#0f6b43] hover:bg-[#0c4f36]'
                  }`}
                >
                  {pendingConfirm.confirmLabel || 'Confirmar'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    return {
      toast: () => {},
      confirm: async () => false,
    };
  }
  return ctx;
}
