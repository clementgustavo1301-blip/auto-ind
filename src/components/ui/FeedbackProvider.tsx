'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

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

  const handleConfirmResult = useCallback(
    (result: boolean) => {
      setPendingConfirm((current) => {
        if (current) {
          current.resolve(result);
        }
        return null;
      });
    },
    []
  );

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

  const getToastAccent = (variant: ToastVariant) => {
    switch (variant) {
      case 'success':
        return {
          bar: 'bg-emerald-600',
          icon: <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={2.25} />,
        };
      case 'error':
        return {
          bar: 'bg-red-600',
          icon: <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" strokeWidth={2.25} />,
        };
      case 'warning':
        return {
          bar: 'bg-amber-500',
          icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={2.25} />,
        };
      default:
        return {
          bar: 'bg-zinc-900',
          icon: <Info className="w-4 h-4 text-zinc-800 shrink-0 mt-0.5" strokeWidth={2.25} />,
        };
    }
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Toast Stack - Swiss Industrial Hairline */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed top-4 right-4 z-[120] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => {
            const accent = getToastAccent(item.variant);
            return (
              <motion.div
                key={item.id}
                role={item.variant === 'error' ? 'alert' : 'status'}
                initial={prefersReducedMotion ? false : { opacity: 0, y: -12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-auto bg-white border border-zinc-900 shadow-lg flex overflow-hidden"
              >
                <div className={`w-1 shrink-0 ${accent.bar}`} />
                <div className="flex-1 p-3.5 flex items-start gap-2.5 min-w-0">
                  {accent.icon}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-zinc-950 leading-snug">{item.title}</p>
                    {item.description && (
                      <p className="text-[11px] text-zinc-600 mt-0.5 leading-relaxed break-words">
                        {item.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(item.id)}
                    aria-label="Fechar notificação"
                    className="p-1 -m-1 text-zinc-400 hover:text-zinc-900 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Confirm Dialog Modal - Swiss Industrial Hairline */}
      <AnimatePresence>
        {pendingConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="swiss-confirm-title"
            aria-describedby="swiss-confirm-desc"
            className="fixed inset-0 z-[130] bg-zinc-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => handleConfirmResult(false)}
          >
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white border-t-2 sm:border border-zinc-900 shadow-2xl overflow-hidden pb-safe"
            >
              <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-2 h-2 shrink-0 ${
                      pendingConfirm.destructive ? 'bg-red-600' : 'bg-[#d9f500] border border-zinc-900'
                    }`}
                  />
                  <h3
                    id="swiss-confirm-title"
                    className="text-sm font-bold uppercase tracking-wide text-zinc-950 truncate"
                  >
                    {pendingConfirm.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleConfirmResult(false)}
                  aria-label="Fechar confirmação"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-4">
                <p id="swiss-confirm-desc" className="text-sm text-zinc-700 leading-relaxed">
                  {pendingConfirm.description}
                </p>
              </div>

              <div className="px-5 py-3.5 bg-[#f5f5f3] border-t border-zinc-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleConfirmResult(false)}
                  className="btn-swiss min-h-[44px] px-4 py-2 bg-white hover:bg-zinc-100 text-zinc-800 border border-zinc-300 text-xs font-semibold uppercase tracking-wider cursor-pointer"
                >
                  {pendingConfirm.cancelLabel || 'Cancelar'}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmResult(true)}
                  className={`btn-swiss min-h-[44px] px-5 py-2 text-xs font-bold uppercase tracking-wider border cursor-pointer ${
                    pendingConfirm.destructive
                      ? 'bg-red-600 hover:bg-red-700 text-white border-red-700'
                      : 'bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] border-zinc-950'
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
