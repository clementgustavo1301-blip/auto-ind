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
      toast({ title: 'Não foi possível copiar o conteúdo', variant: 'error' });
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copiado!' : label ? `Copiar ${label}` : 'Copiar'}
      aria-label={label ? `Copiar ${label}` : 'Copiar'}
      className={`pt-btn inline-flex items-center justify-center gap-1.5 border rounded-[8px] transition-colors cursor-pointer shrink-0 ${
        copied
          ? 'bg-[#e3f1e8] text-[#0a3d2a] border-[#34b27b]'
          : 'bg-white text-[#5e6e64] border-[#e1e8e3] hover:border-[#0f6b43] hover:text-[#0a3d2a] hover:bg-[#f1f8f3]'
      } ${compact ? 'px-2 py-1 text-[11.5px] min-h-[30px]' : 'px-2.5 py-1.5 text-[12.5px] min-h-[36px]'} ${className}`}
    >
      {copied ? <Check size={iconSize} strokeWidth={2.4} /> : <Copy size={iconSize} strokeWidth={1.9} />}
      {label && <span className="font-medium">{copied ? 'Copiado' : label}</span>}
    </button>
  );
}
