'use client';

import { FormEvent, KeyboardEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  getOperatorSession,
  isSupabaseConfigured,
  signInOperator,
} from '@/lib/auth';

export default function LoginPage() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authStepText, setAuthStepText] = useState('AGUARDANDO CREDENCIAIS DO OPERADOR');

  const supabaseReady = isSupabaseConfigured();

  useEffect(() => {
    let active = true;

    async function checkExistingSession() {
      const session = await getOperatorSession();
      if (!active) return;

      if (session) {
        router.replace('/');
        return;
      }
      setIsCheckingSession(false);
    }

    checkExistingSession();

    return () => {
      active = false;
    };
  }, [router]);

  const handleKeyState = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLockActive(event.getModifierState('CapsLock'));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    setAuthStepText('VALIDANDO CREDENCIAIS NO SUPABASE AUTH...');

    const result = await signInOperator(email, password);

    if (result.error) {
      setError(result.error);
      setIsSubmitting(false);
      setAuthStepText('FALHA NA AUTENTICAÇÃO // ACESSO NEGADO');
      return;
    }

    setAuthStepText('SESSÃO AUTORIZADA // REDIRECIONANDO...');
    router.replace('/');
    router.refresh();
  };

  const transitionConfig = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div className="min-h-screen bg-[#f5f5f3] text-[#111113] font-sans selection:bg-[#d9f500] selection:text-zinc-950 relative overflow-hidden flex flex-col justify-between">
      {/* Barra superior fina de precisão */}
      <div className="h-1 w-full bg-zinc-950 z-20" />

      {/* Trilho Vertical Lateral (Desktop XL) */}
      <aside
        aria-label="Telemetria do Sistema"
        className="hidden xl:flex fixed left-0 top-1 bottom-0 w-12 bg-zinc-950 text-zinc-400 z-20 flex-col items-center justify-between py-6 border-r border-zinc-900"
      >
        <span className="w-6 h-6 bg-[#d9f500] text-zinc-950 font-mono text-[10px] font-black flex items-center justify-center">
          LC
        </span>
        <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.25em] text-zinc-400 [writing-mode:vertical-rl] rotate-180">
          LEADCORE // B2B EXTRACTION TERMINAL
        </div>
        <span className="font-mono text-[10px] text-zinc-500">v2.6</span>
      </aside>

      {/* Conteúdo Principal — Grade Suíça Assimétrica */}
      <main className="relative z-10 w-full max-w-4xl mx-auto px-4 sm:px-8 xl:pl-20 py-10 sm:py-16 flex flex-col gap-6">
        <motion.header
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={transitionConfig}
          className="flex flex-col gap-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] text-zinc-600">
              <span className="w-2 h-2 bg-[#d9f500] border border-zinc-900 inline-block" />
              <span>Security Gate // Autenticação Obrigatória</span>
            </div>

            <div className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-zinc-600">
              <Database size={12} className="text-zinc-800" />
              <span>Provisionamento via Banco</span>
            </div>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-[-0.03em] leading-[1.02] text-zinc-950">
            Acesso ao Terminal{' '}
            <span className="bg-[#d9f500] px-2.5 py-0.5 inline-block border border-zinc-950">
              LeadCore
            </span>
          </h1>
        </motion.header>

        {/* Cofre de Autenticação Suíço */}
        <motion.section
          aria-label="Formulário de Login do Operador"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...transitionConfig, delay: prefersReducedMotion ? 0 : 0.06 }}
          className="w-full max-w-xl bg-white border border-zinc-200 border-t-2 border-t-zinc-950 p-6 sm:p-8 flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-zinc-200">
            <div className="flex items-center gap-2">
              <Terminal size={15} className="text-zinc-900" />
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-900">
                Credenciais de Operador
              </span>
            </div>
            <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-zinc-950 text-[#d9f500]">
              TLS · JWT
            </span>
          </div>

          {!supabaseReady && (
            <div
              role="alert"
              className="p-3.5 bg-amber-50 border border-amber-300 border-l-4 border-l-amber-500 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-bold uppercase text-amber-950">Variáveis do Supabase Ausentes</p>
                <p className="font-mono text-[11px] text-amber-900 leading-relaxed">
                  Configure <code className="bg-amber-100 px-1">NEXT_PUBLIC_SUPABASE_URL</code> e{' '}
                  <code className="bg-amber-100 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> em{' '}
                  <code className="bg-amber-100 px-1">.env.local</code>.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-300 border-l-4 border-l-red-600"
            >
              <AlertTriangle className="text-red-600 shrink-0 w-5 h-5 mt-0.5" />
              <div className="min-w-0">
                <h2 className="text-red-800 font-bold uppercase text-xs">Acesso Recusado</h2>
                <p className="font-mono text-xs text-red-900 mt-0.5 break-words">{error}</p>
              </div>
            </div>
          )}

          {isCheckingSession ? (
            <div
              aria-live="polite"
              className="py-10 flex flex-col items-center justify-center gap-3 border border-dashed border-zinc-300 bg-[#fafaf9]"
            >
              <div className="w-7 h-7 border-2 border-zinc-950 border-t-[#d9f500] animate-spin" />
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-700">
                Verificando sessão ativa...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="operator-email"
                  className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-700 flex items-center justify-between"
                >
                  <span>01 // E-mail do Operador</span>
                  <span className="text-[10px] text-zinc-400">Obrigatório</span>
                </label>
                <input
                  id="operator-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={isSubmitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operador@empresa.com.br"
                  className="w-full min-h-[46px] px-3.5 bg-[#f5f5f3] text-zinc-950 font-mono text-sm border border-zinc-300 placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-zinc-950 transition-colors disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="operator-password"
                    className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-700"
                  >
                    02 // Chave de Acesso
                  </label>
                  {capsLockActive && (
                    <span
                      role="status"
                      className="font-mono text-[10px] font-bold uppercase bg-[#d9f500] text-zinc-950 px-1.5 py-0.5 border border-zinc-900"
                    >
                      Caps Lock Ativo
                    </span>
                  )}
                </div>

                <div className="relative flex items-stretch">
                  <input
                    id="operator-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    disabled={isSubmitting}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={handleKeyState}
                    onKeyDown={handleKeyState}
                    placeholder="••••••••••••"
                    className="w-full min-h-[46px] pl-3.5 pr-12 bg-[#f5f5f3] text-zinc-950 font-mono text-sm border border-zinc-300 placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-zinc-950 transition-colors disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    aria-pressed={showPassword}
                    className="w-12 bg-zinc-950 text-[#d9f500] hover:bg-zinc-800 border-y border-r border-zinc-950 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-swiss mt-1 w-full min-h-[48px] bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-bold uppercase tracking-[0.1em] text-xs border border-zinc-950 flex items-center justify-between px-5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="flex items-center gap-2.5">
                  <KeyRound size={16} strokeWidth={2.4} />
                  <span>{isSubmitting ? 'Autenticando...' : 'Liberar Terminal'}</span>
                </span>
                <ArrowRight size={17} strokeWidth={2.4} />
              </button>
            </form>
          )}

          {/* Telemetria & Regra de Provisionamento */}
          <div className="pt-4 border-t border-zinc-200 flex flex-col gap-2.5">
            <div
              aria-live="polite"
              className="bg-zinc-950 text-zinc-200 px-3 py-2 font-mono text-[11px] uppercase flex items-center justify-between gap-2"
            >
              <span className="truncate text-[#d9f500]">&gt; {authStepText}</span>
              <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
            </div>

            <div className="bg-[#f5f5f3] border border-zinc-200 p-3 flex items-start gap-2">
              <Lock size={14} className="text-zinc-600 shrink-0 mt-0.5" />
              <p className="font-mono text-[11px] text-zinc-600 leading-relaxed">
                Auto-cadastro desativado. Novos operadores devem ser provisionados diretamente na tabela{' '}
                <code className="bg-white border border-zinc-300 px-1 text-zinc-950 font-semibold">
                  auth.users
                </code>{' '}
                no Supabase.
              </p>
            </div>
          </div>
        </motion.section>
      </main>

      <footer className="relative z-10 border-t border-zinc-200 bg-white text-zinc-500 px-4 sm:px-8 xl:pl-20 py-3 font-mono text-[11px] uppercase flex flex-wrap items-center justify-between gap-2">
        <span>LeadCore // B2B Extraction Engine</span>
        <span className="text-zinc-900 font-semibold">Zero-Trust Session Guard</span>
      </footer>
    </div>
  );
}
