'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Lead } from '../types';
import { formatPhoneDisplay } from '@/lib/phone';
import { CopyButton } from '@/components/ui/CopyButton';
import { ArrowUpRight, Globe, Instagram, MapPin, MessageCircle, Search } from 'lucide-react';

interface LeadCardProps {
  lead: Lead;
  index: number;
}

export function LeadCard({ lead, index }: LeadCardProps) {
  const prefersReducedMotion = useReducedMotion();

  const cleanWebsiteLabel = lead.website
    ? lead.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
    : null;

  const instagramHref = lead.instagram
    ? lead.instagram.match(/^https?:\/\//)
      ? lead.instagram
      : lead.instagram.includes('instagram.com')
      ? `https://${lead.instagram.replace(/^\/\//, '')}`
      : `https://instagram.com/${lead.instagram.replace(/^@/, '').replace(/^\//, '').split(/[?/]/)[0]}`
    : `https://www.google.com/search?q=${encodeURIComponent(`${lead.name} ${lead.city} instagram`)}`;

  return (
    <motion.article
      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.03, 0.25), ease: [0.22, 1, 0.36, 1] }}
      className="group bg-white border border-zinc-200 hover:border-zinc-900 transition-colors p-5 flex flex-col justify-between gap-4"
    >
      {/* Topo: Nome, Categoria & Índice */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-zinc-950 leading-snug break-words">
              {lead.name}
            </h3>
            <div className="flex items-center flex-wrap gap-2 mt-1.5">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-zinc-700 bg-[#f5f5f3] px-2 py-0.5 border border-zinc-200">
                {lead.category}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                <MapPin size={13} strokeWidth={2.2} className="shrink-0 text-zinc-400" />
                <span className="truncate">
                  {lead.city}, {lead.country}
                </span>
              </span>
            </div>
          </div>

          <span className="font-mono text-xs font-bold tabular-nums px-2 py-1 bg-[#f5f5f3] border border-zinc-200 text-zinc-500 group-hover:bg-zinc-950 group-hover:text-[#d9f500] group-hover:border-zinc-950 transition-colors shrink-0">
            {String(index).padStart(2, '0')}
          </span>
        </div>

        {/* Telemetria de Contato (Telefone & Website visíveis) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-zinc-100">
          <div className="bg-[#f5f5f3] border border-zinc-200 px-3 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                WhatsApp
              </span>
              <span
                className={`block font-mono text-xs font-bold tabular-nums truncate mt-0.5 ${
                  lead.whatsapp ? 'text-emerald-700' : 'text-zinc-400'
                }`}
              >
                {lead.whatsapp ? formatPhoneDisplay(lead.whatsapp) : 'Indisponível'}
              </span>
            </div>
            {lead.whatsapp && (
              <CopyButton
                value={lead.whatsapp}
                toastMessage={`WhatsApp de ${lead.name} copiado`}
                compact
              />
            )}
          </div>

          <div className="bg-[#f5f5f3] border border-zinc-200 px-3 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Presença Web
              </span>
              {cleanWebsiteLabel ? (
                <span className="block font-mono text-xs font-medium text-zinc-800 truncate mt-0.5">
                  {cleanWebsiteLabel}
                </span>
              ) : (
                <span className="inline-block font-mono text-[11px] font-bold text-red-700 mt-0.5">
                  Sem site · Oportunidade
                </span>
              )}
            </div>
            {lead.website && (
              <CopyButton
                value={lead.website}
                toastMessage={`Website de ${lead.name} copiado`}
                compact
              />
            )}
          </div>
        </div>
      </div>

      {/* Ações Fitts' Law (>= 44px) */}
      <div className="flex items-center gap-2 pt-3 border-t border-zinc-200">
        {lead.whatsapp ? (
          <a
            href={`https://wa.me/${lead.whatsapp.replace(/\D/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-swiss flex-1 min-h-[44px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-2"
          >
            <MessageCircle size={15} strokeWidth={2.4} className="shrink-0" />
            <span>WhatsApp</span>
          </a>
        ) : (
          <div className="flex-1 min-h-[44px] px-3.5 py-2 bg-zinc-100 text-zinc-400 border border-dashed border-zinc-300 font-mono text-xs uppercase flex items-center justify-center gap-2 cursor-not-allowed">
            <MessageCircle size={15} className="shrink-0" />
            <span>Sem WPP</span>
          </div>
        )}

        {lead.website ? (
          <a
            href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-swiss min-h-[44px] px-3.5 py-2 bg-white hover:bg-zinc-950 text-zinc-900 hover:text-white border border-zinc-300 hover:border-zinc-950 font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5"
          >
            <Globe size={14} strokeWidth={2.2} className="shrink-0" />
            <span>Site</span>
            <ArrowUpRight size={13} strokeWidth={2.4} className="shrink-0" />
          </a>
        ) : null}

        <a
          href={instagramHref}
          target="_blank"
          rel="noopener noreferrer"
          title={lead.instagram ? `Instagram: ${lead.instagram}` : 'Buscar Instagram no Google'}
          aria-label={lead.instagram ? `Abrir Instagram de ${lead.name}` : `Buscar Instagram de ${lead.name}`}
          className={`btn-swiss min-h-[44px] min-w-[44px] px-3 py-2 border font-mono text-xs font-semibold flex items-center justify-center gap-1.5 relative transition-colors ${
            lead.instagram
              ? 'bg-zinc-950 text-white border-zinc-950 hover:bg-zinc-800'
              : 'bg-white text-zinc-700 border-zinc-300 hover:border-zinc-950 hover:text-zinc-950'
          }`}
        >
          <Instagram size={16} strokeWidth={2.2} />
          {!lead.instagram && (
            <Search size={10} strokeWidth={2.75} className="text-zinc-400 -ml-0.5" />
          )}
        </a>
      </div>
    </motion.article>
  );
}
