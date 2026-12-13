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
    <div className="bg-white border border-zinc-200">
      {/* Barra Superior de Fonte & Filtro */}
      <div className="px-4 sm:px-5 py-3 border-b border-zinc-200 bg-[#fafaf9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex border border-zinc-300 bg-white w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSource('serpapi')}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 font-mono text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              source === 'serpapi'
                ? 'bg-zinc-950 text-[#d9f500]'
                : 'bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950'
            }`}
          >
            <Zap size={13} strokeWidth={2.4} className="shrink-0" />
            <span>Google Maps</span>
            <span
              className={`text-[10px] tabular-nums ${
                source === 'serpapi' ? 'text-zinc-300' : 'text-zinc-400'
              }`}
            >
              250/mês
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSource('osm')}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 font-mono text-xs font-semibold flex items-center justify-center gap-2 border-l border-zinc-300 transition-colors cursor-pointer ${
              source === 'osm'
                ? 'bg-zinc-950 text-[#d9f500]'
                : 'bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950'
            }`}
          >
            <Globe size={13} strokeWidth={2.4} className="shrink-0" />
            <span>OpenStreetMap</span>
            <span
              className={`text-[10px] ${source === 'osm' ? 'text-zinc-300' : 'text-zinc-400'}`}
            >
              Gratuito
            </span>
          </button>
        </div>

        {/* Toggle: Apenas sem site */}
        <label
          className={`min-h-[40px] px-3.5 py-1.5 border font-mono text-xs font-semibold flex items-center gap-2.5 cursor-pointer select-none transition-colors ${
            noSite
              ? 'bg-red-50 text-red-800 border-red-500'
              : 'bg-white text-zinc-700 border-zinc-300 hover:border-zinc-900'
          }`}
        >
          <input
            type="checkbox"
            checked={noSite}
            onChange={(e) => setNoSite(e.target.checked)}
            className="sr-only"
          />
          <span
            className={`w-4 h-4 border flex items-center justify-center shrink-0 transition-colors ${
              noSite ? 'bg-red-600 border-red-600 text-white' : 'border-zinc-400 bg-white'
            }`}
          >
            {noSite && <Check size={11} strokeWidth={3} />}
          </span>
          <span>Apenas sem site</span>
          <span className="text-[10px] uppercase tracking-wider opacity-75 hidden sm:inline">
            Oportunidades
          </span>
        </label>
      </div>

      {/* Formulário Principal */}
      <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          {/* Alvo / Nicho */}
          <div className="md:col-span-5 flex flex-col gap-1.5">
            <label
              htmlFor="local-niche"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600 flex items-center gap-1.5"
            >
              <Building2 size={13} strokeWidth={2.2} />
              <span>Alvo / Nicho</span>
            </label>
            <div className="relative">
              <input
                id="local-niche"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Ex: Clínicas de Estética, Restaurantes..."
                className="w-full min-h-[46px] pl-3.5 pr-9 py-2.5 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:outline-none transition-colors"
                required
              />
              {category && (
                <button
                  type="button"
                  onClick={() => setCategory('')}
                  aria-label="Limpar nicho"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Cidade */}
          <div className="md:col-span-3 flex flex-col gap-1.5">
            <label
              htmlFor="local-city"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600 flex items-center gap-1.5"
            >
              <MapPin size={13} strokeWidth={2.2} />
              <span>Cidade</span>
            </label>
            <input
              id="local-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Ex: Chapecó"
              className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:outline-none transition-colors"
              required
            />
          </div>

          {/* País */}
          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label
              htmlFor="local-country"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600"
            >
              País
            </label>
            <input
              id="local-country"
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Brasil"
              className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:outline-none transition-colors"
              required
            />
          </div>

          {/* CTA Extrair */}
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isLoading}
              className="btn-swiss w-full min-h-[46px] px-4 py-2.5 bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-bold text-xs uppercase tracking-[0.1em] border border-zinc-950 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <RefreshCw size={15} className="animate-spin shrink-0" />
                  <span>Buscando...</span>
                </>
              ) : (
                <>
                  <Search size={15} strokeWidth={2.5} className="shrink-0" />
                  <span>Extrair</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Atalhos Rápidos de Nicho */}
        <div className="pt-3 border-t border-zinc-100 flex items-center gap-1.5 flex-wrap">
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-400 mr-1">
            Atalhos:
          </span>
          {QUICK_NICHES.map((niche) => {
            const isSelected = category.toLowerCase() === niche.toLowerCase();
            return (
              <button
                key={niche}
                type="button"
                onClick={() => setCategory(niche)}
                className={`px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#d9f500] text-zinc-950 border-zinc-950 font-semibold'
                    : 'bg-[#f5f5f3] text-zinc-600 border-zinc-200 hover:border-zinc-900 hover:text-zinc-950'
                }`}
              >
                {niche}
              </button>
            );
          })}
        </div>
      </form>
    </div>
  );
}
