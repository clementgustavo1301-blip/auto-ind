'use client';

import { FormEvent, KeyboardEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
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

    const result = await signInOperator(email, password);

    if (result.error) {
      setError(result.error);
      setIsSubmitting(false);
      return;
    }

    router.replace('/');
    router.refresh();
  };

  const transitionConfig = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div className="min-h-screen bg-[#f6f9f7] text-[#2b3a31] font-sans flex flex-col justify-between">
      {/* Barra institucional esmeralda no topo */}
      <header className="bg-[#0a3d2a] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-6 h-6 rounded-[7px] bg-[#178a5c] text-[#7fe0b0] font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
              LC
            </span>
            <span className="text-xs font-semibold tracking-wide truncate">
              PORTAL LEADCORE
            </span>
            <span className="hidden sm:inline text-white/40" aria-hidden="true">
              ·
            </span>
            <span className="hidden sm:inline text-xs text-white/75 truncate">
              Prospecção B2B e Inteligência SDR
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#7fe0b0] shrink-0">
            <ShieldCheck size={14} />
            <span>Acesso protegido</span>
          </span>
        </div>
      </header>

      {/* Cartão central de acesso (Blueprint PortalClientePage) */}
      <main
        id="conteudo-principal"
        className="flex-1 flex items-center justify-center px-4 py-10 sm:py-16"
      >
        <motion.section
          aria-label="Acesso ao Portal LeadCore"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={transitionConfig}
          className="w-full max-w-[420px] pt-card p-6 sm:p-8 flex flex-col gap-5"
        >
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f6b43] bg-[#f1f8f3] border border-[#b8dec9] px-2.5 py-0.5 rounded-full">
              Área do operador
            </span>
            <h1 className="text-2xl font-semibold tracking-tight text-[#111815]">
              Acesse sua conta
            </h1>
            <p className="text-sm text-[#5e6e64] leading-relaxed">
              Entre com seu e-mail e senha para acompanhar prospecções, campanhas no WhatsApp e o piloto automático.
            </p>
          </div>

          {!supabaseReady && (
            <div
              role="alert"
              className="p-3.5 rounded-[12px] bg-[#fdf6e7] border border-[#f2d9a2] flex items-start gap-2.5 text-xs text-[#7a4b06]"
            >
              <AlertTriangle className="w-4 h-4 text-[#f0b040] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Configuração do Supabase pendente</p>
                <p className="leading-relaxed">
                  Defina <code className="bg-white/75 px-1 rounded font-mono">NEXT_PUBLIC_SUPABASE_URL</code> e{' '}
                  <code className="bg-white/75 px-1 rounded font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> em{' '}
                  <code className="bg-white/75 px-1 rounded font-mono">.env.local</code>.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="flex items-start gap-2.5 p-3.5 rounded-[12px] bg-[#fdeceb] border border-[#f3c9c6] text-[#8a1f1d]"
            >
              <span aria-hidden="true" className="font-bold text-sm leading-5 shrink-0">
                ✕
              </span>
              <div className="min-w-0 text-xs">
                <h2 className="font-semibold">Não foi possível entrar</h2>
                <p className="mt-0.5 break-words leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          {isCheckingSession ? (
            <div
              aria-live="polite"
              className="py-10 flex flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed border-[#cdd9d1] bg-[#f6f9f7]"
            >
              <div className="w-7 h-7 rounded-full border-2 border-[#e1e8e3] border-t-[#0f6b43] animate-spin" />
              <p className="text-xs font-medium text-[#5e6e64]">
                Verificando sua sessão...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="operator-email"
                  className="text-xs font-medium text-[#2b3a31]"
                >
                  E-mail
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
                  placeholder="nome@empresa.com.br"
                  className="w-full min-h-[46px] px-3.5 rounded-[10px] bg-[#f6f9f7] text-[#111815] text-[16px] sm:text-sm border border-[#cdd9d1] placeholder:text-[#5e6e64]/70 focus:outline-none focus:bg-white focus:border-[#0f6b43] transition-colors disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="operator-password"
                    className="text-xs font-medium text-[#2b3a31]"
                  >
                    Senha
                  </label>
                  {capsLockActive && (
                    <span
                      role="status"
                      className="text-[11px] font-semibold bg-[#fdf6e7] text-[#7a4b06] px-2 py-0.5 rounded-full border border-[#f2d9a2]"
                    >
                      ! Caps Lock ativado
                    </span>
                  )}
                </div>

                <div className="relative flex items-center">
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
                    placeholder="Digite sua senha"
                    className="w-full min-h-[46px] pl-3.5 pr-12 rounded-[10px] bg-[#f6f9f7] text-[#111815] text-[16px] sm:text-sm border border-[#cdd9d1] placeholder:text-[#5e6e64]/70 focus:outline-none focus:bg-white focus:border-[#0f6b43] transition-colors disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    aria-pressed={showPassword}
                    className="absolute right-1.5 min-h-[38px] min-w-[38px] rounded-[8px] text-[#5e6e64] hover:text-[#0a3d2a] hover:bg-[#e3f1e8] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="pt-btn mt-1 w-full min-h-[46px] rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white font-semibold text-sm flex items-center justify-center gap-2 px-5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-[0_6px_16px_-10px_rgba(10,61,42,0.65)]"
              >
                <span>{isSubmitting ? 'Entrando...' : 'Entrar no portal'}</span>
                <ArrowRight size={16} strokeWidth={2.2} />
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-[#e1e8e3] flex items-start gap-2.5 text-xs text-[#5e6e64]">
            <Lock size={14} className="text-[#0f6b43] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Contas de operador são criadas diretamente no painel de autenticação do Supabase (<code className="bg-[#f6f9f7] border border-[#e1e8e3] px-1 py-0.2 rounded font-mono text-[11px] text-[#2b3a31]">auth.users</code>).
            </p>
          </div>
        </motion.section>
      </main>

      <footer className="border-t border-[#e1e8e3] bg-white text-[#5e6e64] px-4 sm:px-6 py-3.5 text-xs">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Portal LeadCore · Prospecção B2B</span>
          <span className="text-[#0a3d2a] font-medium">Sessão autenticada</span>
        </div>
      </footer>
    </div>
  );
}
