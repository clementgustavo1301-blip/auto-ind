'use client';

import { useState } from 'react';
import { Building2, Check, Globe, MapPin, RefreshCw, Search, X, Zap } from 'lucide-react';

interface SearchPanelProps {
  onSearch: (params: {
    category: string;
    city: string;
    country: string;
    source: string;
    noSite?: string;
  }) => void;
  isLoading: boolean;
}

const QUICK_NICHES = [
  'Clínicas de Estética',
  'Odontologia',
  'Restaurantes',
  'Advocacia',
  'Advocacia Trabalhista',
  'Academias',
  'Oficinas Mecânicas',
  'Imobiliárias',
  'Arquitetura',
];

export function SearchPanel({ onSearch, isLoading }: SearchPanelProps) {
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('Brasil');
  const [source, setSource] = useState<'osm' | 'serpapi'>('serpapi');
  const [noSite, setNoSite] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!category.trim() || !city.trim() || !country.trim()) return;
    onSearch({
      category: category.trim(),
      city: city.trim(),
      country: country.trim(),
      source,
      ...(noSite ? { noSite: 'true' } : {}),
    });
  };

  return (
    <div className="pt-card overflow-hidden">
      {/* Barra Superior: Fonte & Oportunidades sem site */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#e1e8e3] bg-[#f6f9f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Fonte de dados"
          className="inline-flex p-1 rounded-[10px] bg-[#eef3f0] border border-[#e1e8e3] w-full sm:w-auto"
        >
          <button
            type="button"
            aria-pressed={source === 'serpapi'}
            onClick={() => setSource('serpapi')}
            className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-1.5 rounded-[8px] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              source === 'serpapi'
                ? 'bg-[#0c4f36] text-white font-semibold shadow-xs'
                : 'text-[#5e6e64] hover:text-[#111815]'
            }`}
          >
            <Zap size={13} className="shrink-0" />
            <span>Google Maps</span>
            <span className={`text-[11px] tabular-nums ${source === 'serpapi' ? 'text-[#7fe0b0]' : 'text-[#5e6e64]'}`}>
              250/mês
            </span>
          </button>
          <button
            type="button"
            aria-pressed={source === 'osm'}
            onClick={() => setSource('osm')}
            className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-1.5 rounded-[8px] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              source === 'osm'
                ? 'bg-[#0c4f36] text-white font-semibold shadow-xs'
                : 'text-[#5e6e64] hover:text-[#111815]'
            }`}
          >
            <Globe size={13} className="shrink-0" />
            <span>OpenStreetMap</span>
            <span className={`text-[11px] ${source === 'osm' ? 'text-[#7fe0b0]' : 'text-[#5e6e64]'}`}>
              Gratuito
            </span>
          </button>
        </div>

        <label
          className={`min-h-[40px] px-3.5 py-1.5 rounded-full border text-[12.5px] font-medium inline-flex items-center gap-2 cursor-pointer select-none transition-colors ${
            noSite
              ? 'bg-[#fdeeee] text-[#8a1f1d] border-[#f3c9c6] font-semibold'
              : 'bg-white text-[#2b3a31] border-[#e1e8e3] hover:bg-[#f1f8f3] hover:border-[#b8dec9]'
          }`}
        >
          <input
            type="checkbox"
            checked={noSite}
            onChange={(e) => setNoSite(e.target.checked)}
            className="sr-only"
          />
          <span
            aria-hidden="true"
            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
              noSite ? 'bg-[#cf4a48] border-[#cf4a48] text-white' : 'border-[#b9c8be] bg-white'
            }`}
          >
            {noSite && <Check size={10} strokeWidth={3} />}
          </span>
          <span>Somente empresas sem site</span>
        </label>
      </div>

      {/* Formulário Principal */}
      <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-5 flex flex-col gap-1.5">
            <label
              htmlFor="local-niche"
              className="text-[12.5px] font-medium text-[#2b3a31] flex items-center gap-1.5"
            >
              <Building2 size={14} className="text-[#5e6e64]" />
              <span>Segmento ou nicho</span>
            </label>
            <div className="relative">
              <input
                id="local-niche"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Ex: Clínicas de Estética, Restaurantes…"
                className="w-full min-h-[44px] pl-3.5 pr-9 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] text-[#111815] placeholder:text-[#5e6e64] outline-none transition-colors"
                required
              />
              {category && (
                <button
                  type="button"
                  onClick={() => setCategory('')}
                  aria-label="Limpar nicho"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5e6e64] hover:text-[#111815] cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-3 flex flex-col gap-1.5">
            <label
              htmlFor="local-city"
              className="text-[12.5px] font-medium text-[#2b3a31] flex items-center gap-1.5"
            >
              <MapPin size={14} className="text-[#5e6e64]" />
              <span>Cidade</span>
            </label>
            <input
              id="local-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Ex: Chapecó"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] text-[#111815] placeholder:text-[#5e6e64] outline-none transition-colors"
              required
            />
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label htmlFor="local-country" className="text-[12.5px] font-medium text-[#2b3a31]">
              País
            </label>
            <input
              id="local-country"
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Brasil"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] text-[#111815] placeholder:text-[#5e6e64] outline-none transition-colors"
              required
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isLoading}
              className="pt-btn w-full min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <RefreshCw size={15} className="animate-spin shrink-0" />
                  <span>Buscando…</span>
                </>
              ) : (
                <>
                  <Search size={15} className="shrink-0" />
                  <span>Buscar</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Atalhos Rápidos de Nicho em Chips (pt-chips) */}
        <div className="pt-3 border-t border-[#e1e8e3] flex flex-col gap-2">
          <span className="text-[12px] text-[#5e6e64]">Sugestões rápidas:</span>
          <div role="group" aria-label="Sugestões de nichos" className="pt-chips">
            {QUICK_NICHES.map((niche) => {
              const selected = category.toLowerCase() === niche.toLowerCase();
              return (
                <button
                  key={niche}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCategory(niche)}
                  className={`min-h-[34px] px-3 py-1 rounded-full text-[12.5px] font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                      : 'bg-[#f6f9f7] text-[#2b3a31] border-[#e1e8e3] hover:bg-[#f1f8f3] hover:border-[#b8dec9]'
                  }`}
                >
                  {niche}
                </button>
              );
            })}
          </div>
        </div>
      </form>
    </div>
  );
}
