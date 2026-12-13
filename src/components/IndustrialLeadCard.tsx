'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { IndustrialLead } from '@/types';
import { formatPhoneDisplay } from '@/lib/phone';
import { CopyButton } from '@/components/ui/CopyButton';
import { Activity, ArrowUpRight, Building2, Globe, MapPin, MessageCircle } from 'lucide-react';

interface IndustrialLeadCardProps {
  lead: IndustrialLead;
  index: number;
}

export function IndustrialLeadCard({ lead, index }: IndustrialLeadCardProps) {
  const prefersReducedMotion = useReducedMotion();

  const getPotentialStyle = (potential: string) => {
    switch (potential) {
      case 'Alto':
        return {
          badge: 'bg-emerald-50 text-emerald-800 border-emerald-400',
          bar: 'bg-emerald-600',
        };
      case 'Médio':
        return {
          badge: 'bg-amber-50 text-amber-800 border-amber-400',
          bar: 'bg-amber-500',
        };
      case 'Baixo':
        return {
          badge: 'bg-red-50 text-red-700 border-red-300',
          bar: 'bg-red-500',
        };
      default:
        return {
          badge: 'bg-zinc-100 text-zinc-700 border-zinc-300',
          bar: 'bg-zinc-500',
        };
    }
  };

  const potentialStyle = getPotentialStyle(lead.consumptionPotential);
  const clampedScore = Math.max(0, Math.min(100, Number(lead.score) || 0));
  const formattedCnpj = lead.cnpj
    ? lead.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
    : null;

  return (
    <motion.article
      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.03, 0.25), ease: [0.22, 1, 0.36, 1] }}
      className="group bg-white border border-zinc-200 hover:border-zinc-900 transition-colors p-5 flex flex-col justify-between gap-4"
    >
      <div className="flex flex-col gap-3.5">
        {/* Cabeçalho: Índice + Potencial + Nome */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className="font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 bg-[#f5f5f3] border border-zinc-200 text-zinc-600 group-hover:bg-zinc-950 group-hover:text-[#d9f500] group-hover:border-zinc-950 transition-colors">
                #{String(index).padStart(2, '0')}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 border font-mono text-[10px] font-bold uppercase tracking-wider ${potentialStyle.badge}`}
              >
                <Activity size={11} strokeWidth={2.5} />
                {lead.consumptionPotential} Potencial
              </span>
            </div>

            <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-zinc-950 leading-snug break-words">
              {lead.name}
            </h3>
            {lead.razaoSocial && (
              <p className="font-mono text-[11px] text-zinc-500 uppercase mt-0.5 break-words">
                {lead.razaoSocial}
              </p>
            )}
          </div>
        </div>

        {/* Segmento & Localidade */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#f5f5f3] border border-zinc-200 font-mono text-[11px] text-zinc-700">
            <Building2 size={12} strokeWidth={2.2} className="shrink-0 text-zinc-500" />
            <span>{lead.category}</span>
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
            <MapPin size={12} strokeWidth={2.2} className="shrink-0 text-zinc-400" />
            <span>
              {lead.city}, {lead.country}
            </span>
          </span>
        </div>

        {/* Industry Score Visual Meter + Justificativa */}
        <div className="bg-[#f5f5f3] border border-zinc-200 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-zinc-500">
              Industry Score
            </span>
            <span className="font-mono text-sm font-extrabold text-zinc-950 tabular-nums">
              {clampedScore}
              <span className="text-zinc-400 text-xs font-normal">/100</span>
            </span>
          </div>
          <div className="w-full h-1.5 bg-zinc-200 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${potentialStyle.bar}`}
              style={{ width: `${clampedScore}%` }}
            />
          </div>
          <p className="text-xs text-zinc-700 leading-relaxed pt-1 border-t border-zinc-200/80">
            {lead.justification}
          </p>
        </div>

        {/* Dados Receita Federal (Tabela Técnica) */}
        {formattedCnpj && (
          <div className="border border-zinc-200 bg-white">
            <div className="px-3 py-1.5 bg-[#fafaf9] border-b border-zinc-200 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-zinc-700">
                Receita Federal
              </span>
              <CopyButton
                value={formattedCnpj}
                label="CNPJ"
                toastMessage={`CNPJ ${formattedCnpj} copiado`}
                compact
              />
            </div>
            <div className="p-3 space-y-1.5 font-mono text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] uppercase text-zinc-400 shrink-0">CNPJ</span>
                <span className="font-bold text-zinc-950 tabular-nums">{formattedCnpj}</span>
              </div>
              {lead.cnae && (
                <div className="flex items-baseline justify-between gap-3 pt-1.5 border-t border-zinc-100">
                  <span className="text-[10px] uppercase text-zinc-400 shrink-0">CNAE</span>
                  <span className="text-[11px] text-zinc-800 text-right break-words">
                    {lead.cnae}
                  </span>
                </div>
              )}
              {lead.porteReceita && (
                <div className="flex items-baseline justify-between gap-2 pt-1.5 border-t border-zinc-100">
                  <span className="text-[10px] uppercase text-zinc-400 shrink-0">Porte</span>
                  <span className="text-[11px] font-semibold text-zinc-900">
                    {lead.porteReceita}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Aplicações & Tipos de Produto */}
        {(lead.expectedApplications?.length > 0 || lead.expectedSaltTypes?.length > 0) && (
          <div className="flex flex-col gap-2 pt-1">
            {lead.expectedApplications?.length > 0 && (
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 block mb-1">
                  Aplicações Prováveis
                </span>
                <div className="flex flex-wrap gap-1">
                  {lead.expectedApplications.slice(0, 5).map((app) => (
                    <span
                      key={app}
                      className="text-[11px] font-mono px-2 py-0.5 bg-[#f5f5f3] text-zinc-800 border border-zinc-200"
                    >
                      {app}
                    </span>
                  ))}
                  {lead.expectedApplications.length > 5 && (
                    <span className="text-[11px] font-mono px-2 py-0.5 bg-zinc-100 text-zinc-500 border border-zinc-200">
                      +{lead.expectedApplications.length - 5}
                    </span>
                  )}
                </div>
              </div>
            )}

            {lead.expectedSaltTypes?.length > 0 && (
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 block mb-1">
                  Tipo de Insumo
                </span>
                <div className="flex flex-wrap gap-1">
                  {lead.expectedSaltTypes.map((type) => (
                    <span
                      key={type}
                      className="text-[11px] font-mono px-2 py-0.5 bg-[#d9f500]/25 text-zinc-900 border border-zinc-300"
                    >
                      {type}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rodapé de Contato + Cópia 1-Clique */}
      <div className="pt-3 border-t border-zinc-200 flex flex-col gap-2.5">
        {lead.whatsapp && (
          <div className="flex items-center justify-between gap-2 bg-[#f5f5f3] border border-zinc-200 px-3 py-1.5">
            <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums truncate">
              {formatPhoneDisplay(lead.whatsapp)}
            </span>
            <CopyButton
              value={lead.whatsapp}
              toastMessage={`WhatsApp de ${lead.name} copiado`}
              compact
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {lead.whatsapp ? (
            <a
              href={`https://wa.me/${lead.whatsapp.replace(/\D/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-swiss min-h-[44px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5"
            >
              <MessageCircle size={15} strokeWidth={2.4} className="shrink-0" />
              <span>WhatsApp</span>
            </a>
          ) : (
            <div className="min-h-[44px] px-3 py-2 bg-zinc-100 text-zinc-400 border border-dashed border-zinc-300 font-mono text-xs uppercase flex items-center justify-center gap-1.5">
              <MessageCircle size={14} className="shrink-0" />
              <span>Sem WPP</span>
            </div>
          )}

          {lead.website ? (
            <a
              href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-swiss min-h-[44px] px-3 py-2 bg-white hover:bg-zinc-950 text-zinc-900 hover:text-white border border-zinc-300 hover:border-zinc-950 font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5"
            >
              <Globe size={14} strokeWidth={2.2} className="shrink-0" />
              <span>Website</span>
              <ArrowUpRight size={13} strokeWidth={2.4} className="shrink-0" />
            </a>
          ) : (
            <div className="min-h-[44px] px-3 py-2 bg-red-50 text-red-700 border border-red-200 font-mono text-xs font-semibold uppercase flex items-center justify-center gap-1.5">
              <Globe size={14} className="shrink-0" />
              <span>Sem Site</span>
            </div>
          )}
        </div>
      </div>
    </motion.article>
  );
}
