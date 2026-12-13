'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Lead } from '../types';
import { formatPhoneDisplay } from '@/lib/phone';
import { nomeProprio } from '@/lib/formatters';
import { CopyButton } from '@/components/ui/CopyButton';
import { ArrowUpRight, Globe, Instagram, MapPin, MessageCircle, Search } from 'lucide-react';

interface LeadCardProps {
  lead: Lead;
  index: number;
}

export function LeadCard({ lead, index }: LeadCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const displayName = nomeProprio(lead.name);
  const displayCategory = nomeProprio(lead.category);
  const displayCity = nomeProprio(lead.city);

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
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.025, 0.2), ease: [0.22, 1, 0.36, 1] }}
      className="pt-card p-5 flex flex-col justify-between gap-4 hover:border-[#b8dec9] transition-colors"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-[15.5px] font-semibold text-[#111815] leading-snug break-words">
              {displayName}
            </h3>
            <div className="flex items-center flex-wrap gap-2 mt-1.5">
              <span className="px-2.5 py-0.5 rounded-full bg-[#f1f8f3] border border-[#d6eadc] text-[#0c4f36] text-[12px] font-medium">
                {displayCategory}
              </span>
              <span className="inline-flex items-center gap-1 text-[12.5px] text-[#5e6e64]">
                <MapPin size={13} className="shrink-0" />
                <span className="truncate">
                  {displayCity}, {lead.country}
                </span>
              </span>
            </div>
          </div>

          <span className="font-mono text-[11.5px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-[#eef3f0] text-[#5e6e64] shrink-0">
            #{String(index).padStart(2, '0')}
          </span>
        </div>

        {/* Metadados em <dl> semântico */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-[#e1e8e3]">
          <div className="rounded-[10px] bg-[#f6f9f7] border border-[#e6ede8] px-3 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <dt className="text-[11px] text-[#5e6e64]">WhatsApp</dt>
              <dd
                className={`font-mono text-[12.5px] font-semibold tabular-nums truncate mt-0.5 ${
                  lead.whatsapp ? 'text-[#0f6b43]' : 'text-[#5e6e64]'
                }`}
              >
                {lead.whatsapp ? formatPhoneDisplay(lead.whatsapp) : 'Não informado'}
              </dd>
            </div>
            {lead.whatsapp && (
              <CopyButton
                value={lead.whatsapp}
                toastMessage={`WhatsApp de ${displayName} copiado`}
                compact
              />
            )}
          </div>

          <div className="rounded-[10px] bg-[#f6f9f7] border border-[#e6ede8] px-3 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <dt className="text-[11px] text-[#5e6e64]">Presença digital</dt>
              <dd className="mt-0.5 truncate">
                {cleanWebsiteLabel ? (
                  <span className="text-[12.5px] font-medium text-[#2b3a31]">
                    {cleanWebsiteLabel}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#8a1f1d]">
                    <span aria-hidden="true">!</span> Sem site · Oportunidade
                  </span>
                )}
              </dd>
            </div>
            {lead.website && (
              <CopyButton
                value={lead.website}
                toastMessage={`Site de ${displayName} copiado`}
                compact
              />
            )}
          </div>
        </dl>
      </div>

      {/* Ações Fitts' Law (>= 44px) */}
      <div className="flex items-center gap-2 pt-3 border-t border-[#e1e8e3]">
        {lead.whatsapp ? (
          <a
            href={`https://wa.me/${lead.whatsapp.replace(/\D/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="pt-btn flex-1 min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2"
          >
            <MessageCircle size={15} className="shrink-0" />
            <span>Abrir WhatsApp</span>
          </a>
        ) : (
          <div className="flex-1 min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#eef3f0] text-[#5e6e64] text-[13px] inline-flex items-center justify-center gap-2">
            <MessageCircle size={15} className="shrink-0" />
            <span>Sem WhatsApp</span>
          </div>
        )}

        {lead.website && (
          <a
            href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`}
            target="_blank"
            rel="noopener noreferrer"
            className="pt-btn min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#f1f8f3] hover:bg-[#e3f1e8] text-[#0a3d2a] border border-[#d0e5d7] text-[13px] font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Globe size={14} className="shrink-0" />
            <span>Site</span>
            <ArrowUpRight size={13} className="shrink-0" />
          </a>
        )}

        <a
          href={instagramHref}
          target="_blank"
          rel="noopener noreferrer"
          title={lead.instagram ? `Instagram: ${lead.instagram}` : 'Buscar Instagram no Google'}
          aria-label={
            lead.instagram
              ? `Abrir Instagram de ${displayName}`
              : `Buscar Instagram de ${displayName}`
          }
          className="pt-btn min-h-[44px] min-w-[44px] px-3 py-2 rounded-[10px] bg-white hover:bg-[#f1f8f3] text-[#2b3a31] hover:text-[#0a3d2a] border border-[#e1e8e3] hover:border-[#b8dec9] inline-flex items-center justify-center gap-1"
        >
          <Instagram size={16} />
          {!lead.instagram && <Search size={11} className="text-[#5e6e64]" />}
        </a>
      </div>
    </motion.article>
  );
}
