'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { IndustrialLead } from '@/types';
import { formatPhoneDisplay } from '@/lib/phone';
import { nomeProprio } from '@/lib/formatters';
import { CopyButton } from '@/components/ui/CopyButton';
import { AnelProgresso } from '@/components/charts/PortalCharts';
import { ArrowUpRight, Building2, Globe, MapPin, MessageCircle } from 'lucide-react';

interface IndustrialLeadCardProps {
  lead: IndustrialLead;
  index: number;
}

export function IndustrialLeadCard({ lead, index }: IndustrialLeadCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const displayName = nomeProprio(lead.name);
  const displayRazao = lead.razaoSocial ? nomeProprio(lead.razaoSocial) : null;
  const displayCity = nomeProprio(lead.city);

  const getPotentialVisual = (potential: string) => {
    switch (potential) {
      case 'Alto':
        return {
          icone: '✓',
          badge: 'bg-[#e3f1e8] text-[#0a3d2a] border-[#b8dec9]',
          ring: '#34b27b',
        };
      case 'Médio':
        return {
          icone: '!',
          badge: 'bg-[#fdf6e7] text-[#7a4b06] border-[#f2d9a2]',
          ring: '#f0b040',
        };
      case 'Baixo':
        return {
          icone: '✕',
          badge: 'bg-[#fdeeee] text-[#8a1f1d] border-[#f3c9c6]',
          ring: '#cf4a48',
        };
      default:
        return {
          icone: '–',
          badge: 'bg-[#eef3f0] text-[#4f5d55] border-[#d8e1dc]',
          ring: '#7b8d82',
        };
    }
  };

  const potentialStyle = getPotentialVisual(lead.consumptionPotential);
  const clampedScore = Math.max(0, Math.min(100, Number(lead.score) || 0));
  const formattedCnpj = lead.cnpj
    ? lead.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
    : null;

  return (
    <motion.article
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.025, 0.2), ease: [0.22, 1, 0.36, 1] }}
      className="pt-card p-5 flex flex-col justify-between gap-4 hover:border-[#b8dec9] transition-colors"
    >
      <div className="flex flex-col gap-3.5">
        {/* Cabeçalho com Anel SVG de Score */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className="font-mono text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-[#eef3f0] text-[#5e6e64]">
                #{String(index).padStart(2, '0')}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold ${potentialStyle.badge}`}
              >
                <span aria-hidden="true">{potentialStyle.icone}</span>
                <span>{lead.consumptionPotential} potencial</span>
              </span>
            </div>

            <h3 className="text-[15.5px] font-semibold text-[#111815] leading-snug break-words">
              {displayName}
            </h3>
            {displayRazao && displayRazao !== displayName && (
              <p className="text-[12px] text-[#5e6e64] mt-0.5 break-words">{displayRazao}</p>
            )}
          </div>

          <AnelProgresso
            percentual={clampedScore}
            tamanho={62}
            traco={6}
            rotuloCentro={`${clampedScore}`}
            corDestaque={potentialStyle.ring}
            ariaLabel={`Score industrial ${clampedScore} de 100`}
          />
        </div>

        {/* Segmento & Cidade */}
        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#5e6e64]">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f1f8f3] border border-[#d6eadc] text-[#0c4f36] text-[12px] font-medium">
            <Building2 size={12} className="shrink-0" />
            <span>{nomeProprio(lead.category)}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin size={12} className="shrink-0" />
            <span>
              {displayCity}, {lead.country}
            </span>
          </span>
        </div>

        {/* Justificativa */}
        <p className="text-[12.5px] text-[#2b3a31] bg-[#f6f9f7] border border-[#e6ede8] rounded-[10px] px-3.5 py-2.5 leading-relaxed">
          {lead.justification}
        </p>

        {/* Dados Receita Federal em <dl> */}
        {formattedCnpj && (
          <div className="rounded-[12px] border border-[#e1e8e3] bg-white overflow-hidden">
            <div className="px-3.5 py-2 bg-[#f6f9f7] border-b border-[#e1e8e3] flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#111815]">
                Dados da Receita Federal
              </span>
              <CopyButton
                value={formattedCnpj}
                label="CNPJ"
                toastMessage={`CNPJ ${formattedCnpj} copiado`}
                compact
              />
            </div>
            <dl className="p-3.5 space-y-1.5 text-[12.5px]">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#5e6e64] shrink-0">CNPJ</dt>
                <dd className="font-mono font-semibold text-[#111815] tabular-nums">
                  {formattedCnpj}
                </dd>
              </div>
              {lead.cnae && (
                <div className="flex items-baseline justify-between gap-3 pt-1.5 border-t border-[#eef3f0]">
                  <dt className="text-[#5e6e64] shrink-0">CNAE</dt>
                  <dd className="text-[#2b3a31] text-right break-words">{lead.cnae}</dd>
                </div>
              )}
              {lead.porteReceita && (
                <div className="flex items-baseline justify-between gap-2 pt-1.5 border-t border-[#eef3f0]">
                  <dt className="text-[#5e6e64] shrink-0">Porte</dt>
                  <dd className="font-medium text-[#111815]">{nomeProprio(lead.porteReceita)}</dd>
                </div>
              )}
            </dl>
          </div>
        )}

        {/* Aplicações & Tipos de Insumo */}
        {(lead.expectedApplications?.length > 0 || lead.expectedSaltTypes?.length > 0) && (
          <div className="space-y-2">
            {lead.expectedApplications?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {lead.expectedApplications.slice(0, 4).map((app) => (
                  <span
                    key={app}
                    className="text-[11.5px] px-2.5 py-0.5 rounded-full bg-[#f6f9f7] text-[#2b3a31] border border-[#e1e8e3]"
                  >
                    {app}
                  </span>
                ))}
                {lead.expectedApplications.length > 4 && (
                  <span className="text-[11.5px] px-2.5 py-0.5 rounded-full bg-[#eef3f0] text-[#5e6e64]">
                    +{lead.expectedApplications.length - 4}
                  </span>
                )}
              </div>
            )}

            {lead.expectedSaltTypes?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {lead.expectedSaltTypes.map((type) => (
                  <span
                    key={type}
                    className="text-[11.5px] px-2.5 py-0.5 rounded-full bg-[#fdf6e7] text-[#7a4b06] border border-[#f2d9a2]"
                  >
                    {type}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Contato & Ações (>= 44px) */}
      <div className="pt-3 border-t border-[#e1e8e3] flex flex-col gap-2.5">
        {lead.whatsapp && (
          <div className="flex items-center justify-between gap-2 rounded-[10px] bg-[#f6f9f7] border border-[#e6ede8] px-3 py-1.5">
            <span className="font-mono text-[12.5px] font-semibold text-[#0f6b43] tabular-nums truncate">
              {formatPhoneDisplay(lead.whatsapp)}
            </span>
            <CopyButton
              value={lead.whatsapp}
              toastMessage={`WhatsApp de ${displayName} copiado`}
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
              className="pt-btn min-h-[44px] px-3 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <MessageCircle size={15} className="shrink-0" />
              <span>WhatsApp</span>
            </a>
          ) : (
            <div className="min-h-[44px] px-3 py-2 rounded-[10px] bg-[#eef3f0] text-[#5e6e64] text-[13px] inline-flex items-center justify-center gap-1.5">
              <MessageCircle size={14} className="shrink-0" />
              <span>Sem WhatsApp</span>
            </div>
          )}

          {lead.website ? (
            <a
              href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`}
              target="_blank"
              rel="noopener noreferrer"
              className="pt-btn min-h-[44px] px-3 py-2 rounded-[10px] bg-[#f1f8f3] hover:bg-[#e3f1e8] text-[#0a3d2a] border border-[#d0e5d7] text-[13px] font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Globe size={14} className="shrink-0" />
              <span>Site</span>
              <ArrowUpRight size={13} className="shrink-0" />
            </a>
          ) : (
            <div className="min-h-[44px] px-3 py-2 rounded-[10px] bg-[#fdeeee] text-[#8a1f1d] border border-[#f3c9c6] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5">
              <Globe size={14} className="shrink-0" />
              <span>Sem site</span>
            </div>
          )}
        </div>
      </div>
    </motion.article>
  );
}
