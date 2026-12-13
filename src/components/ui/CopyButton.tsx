'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useFeedback } from './FeedbackProvider';

interface CopyButtonProps {
  value: string;
  label?: string;
  toastMessage?: string;
  className?: string;
  iconSize?: number;
  compact?: boolean;
}

export function CopyButton({
  value,
  label,
  toastMessage,
  className = '',
  iconSize = 14,
  compact = false,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const { toast } = useFeedback();

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (toastMessage) {
        toast({ title: toastMessage, variant: 'success', durationMs: 2200 });
      }
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ title: 'Não foi possível copiar para a área de transferência', variant: 'error' });
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copiado!' : label ? `Copiar ${label}` : 'Copiar'}
      aria-label={label ? `Copiar ${label}` : 'Copiar'}
      className={`btn-swiss inline-flex items-center justify-center gap-1.5 border transition-colors cursor-pointer shrink-0 ${
        copied
          ? 'bg-emerald-50 text-emerald-700 border-emerald-500'
          : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-900 hover:text-zinc-950'
      } ${compact ? 'px-2 py-1 text-[11px] min-h-[30px]' : 'px-2.5 py-1.5 text-xs min-h-[36px]'} ${className}`}
    >
      {copied ? <Check size={iconSize} strokeWidth={2.5} /> : <Copy size={iconSize} strokeWidth={2} />}
      {label && <span className="font-mono font-medium">{copied ? 'Copiado' : label}</span>}
    </button>
  );
}
