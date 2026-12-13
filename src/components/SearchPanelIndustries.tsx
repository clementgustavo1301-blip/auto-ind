'use client';

import { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  Factory,
  Layers,
  MapPin,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';

export type IndustrySearchParams = {
  country: string;
  state: string;
  city: string;
  segments: string[];
  applications: string[];
  saltTypes: string[];
  companySize: string;
  quantity: number;
};

interface SearchPanelIndustriesProps {
  onSearch: (params: IndustrySearchParams) => void;
  isLoading: boolean;
}

const SEGMENTOS_INDUSTRIAIS = [
  'Indústria Química',
  'Indústria Petroquímica',
  'Indústria de Petróleo e Gás',
  'Perfuração de Poços',
  'Tratamento de Água',
  'Tratamento de Efluentes',
  'Saneamento',
  'Indústria de Limpeza',
  'Produtos de Limpeza',
  'Fabricação de Detergentes',
  'Fabricação de Sabões',
  'Indústria Têxtil',
  'Curtumes',
  'Indústria Alimentícia',
  'Frigoríficos',
  'Indústria de Conservação de Alimentos',
  'Indústria de Processamento de Carnes',
  'Indústria de Pescados',
  'Indústria de Laticínios',
  'Indústria Farmacêutica',
  'Indústria de Cosméticos',
  'Indústria de Higiene',
  'Fabricação de Cloro e Derivados',
  'Fabricação de Hipoclorito',
  'Indústria de Plásticos',
  'Indústria de Borracha',
  'Indústria de Papel e Celulose',
  'Indústria de Vidro',
  'Indústria Metalúrgica',
  'Mineração',
  'Indústria de Fertilizantes',
  'Indústria Agroquímica',
  'Indústria de Ração Animal',
  'Indústria de Biodiesel',
  'Indústria de Biocombustíveis',
  'Usinas',
  'Indústrias de Processos Químicos',
  'Outras indústrias',
  'Todos os segmentos',
];

const APLICACOES_SAL = [
  'Tratamento de água',
  'Tratamento de efluentes',
  'Regeneração de sistemas de abrandamento de água',
  'Produção de cloro',
  'Produção de hipoclorito',
  'Processos químicos',
  'Perfuração de poços',
  'Petróleo e gás',
  'Processamento de alimentos',
  'Conservação',
  'Processamento de carnes',
  'Processamento de pescados',
  'Produção de sabão',
  'Produção de detergentes',
  'Indústria têxtil',
  'Curtimento de couro',
  'Produção farmacêutica',
  'Produção de cosméticos',
  'Processos industriais diversos',
  'Outro uso industrial',
];

const TIPOS_SAL = [
  'Sal industrial',
  'Sal grosso industrial',
  'Sal refinado industrial',
  'Sal granulado',
  'Cloreto de sódio industrial',
  'Sal para tratamento de água',
  'Sal para processos químicos',
  'Sal para regeneração de resinas',
  'Outro',
];

const SECTOR_PRESETS: Array<{
  label: string;
  segments: string[];
  applications: string[];
  saltTypes: string[];
}> = [
  {
    label: 'Química & Água',
    segments: ['Indústria Química', 'Tratamento de Água', 'Tratamento de Efluentes', 'Saneamento'],
    applications: ['Tratamento de água', 'Tratamento de efluentes', 'Processos químicos'],
    saltTypes: ['Sal para tratamento de água', 'Sal para processos químicos'],
  },
  {
    label: 'Alimentos & Frigoríficos',
    segments: ['Indústria Alimentícia', 'Frigoríficos', 'Indústria de Laticínios', 'Indústria de Pescados'],
    applications: ['Processamento de alimentos', 'Conservação', 'Processamento de carnes'],
    saltTypes: ['Sal refinado industrial', 'Sal grosso industrial'],
  },
  {
    label: 'Limpeza & Detergentes',
    segments: ['Indústria de Limpeza', 'Produtos de Limpeza', 'Fabricação de Detergentes', 'Fabricação de Sabões'],
    applications: ['Produção de sabão', 'Produção de detergentes'],
    saltTypes: ['Sal industrial', 'Cloreto de sódio industrial'],
  },
  {
    label: 'Têxtil & Curtumes',
    segments: ['Indústria Têxtil', 'Curtumes'],
    applications: ['Indústria têxtil', 'Curtimento de couro'],
    saltTypes: ['Sal grosso industrial', 'Sal granulado'],
  },
];

export function SearchPanelIndustries({ onSearch, isLoading }: SearchPanelIndustriesProps) {
  const [country, setCountry] = useState('Brasil');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');

  const [segments, setSegments] = useState<string[]>([]);
  const [applications, setApplications] = useState<string[]>([]);
  const [saltTypes, setSaltTypes] = useState<string[]>([]);

  const [segmentQuery, setSegmentQuery] = useState('');
  const [appQuery, setAppQuery] = useState('');
  const [showSaltTypes, setShowSaltTypes] = useState(false);

  const [companySize, setCompanySize] = useState('Todas');
  const [quantity, setQuantity] = useState<number>(50);

  const filteredSegments = useMemo(() => {
    const q = segmentQuery.trim().toLowerCase();
    if (!q) return SEGMENTOS_INDUSTRIAIS;
    return SEGMENTOS_INDUSTRIAIS.filter((item) => item.toLowerCase().includes(q));
  }, [segmentQuery]);

  const filteredApplications = useMemo(() => {
    const q = appQuery.trim().toLowerCase();
    if (!q) return APLICACOES_SAL;
    return APLICACOES_SAL.filter((item) => item.toLowerCase().includes(q));
  }, [appQuery]);

  const toggleSelection = (
    item: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (list.includes(item)) {
      setter(list.filter((i) => i !== item));
    } else {
      setter([...list, item]);
    }
  };

  const applyPreset = (preset: (typeof SECTOR_PRESETS)[number]) => {
    setSegments(preset.segments);
    setApplications(preset.applications);
    setSaltTypes(preset.saltTypes);
  };

  const handleClearAll = () => {
    setSegments([]);
    setApplications([]);
    setSaltTypes([]);
    setSegmentQuery('');
    setAppQuery('');
  };

  const totalSelectedFilters = segments.length + applications.length + saltTypes.length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!country.trim()) return;
    onSearch({
      country: country.trim(),
      state: state.trim(),
      city: city.trim(),
      segments,
      applications,
      saltTypes,
      companySize,
      quantity,
    });
  };

  return (
    <div className="bg-white border border-zinc-200">
      {/* Barra de Presets Setoriais */}
      <div className="px-4 sm:px-5 py-3 border-b border-zinc-200 bg-[#fafaf9] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500 flex items-center gap-1 mr-1">
            <Sparkles size={12} className="text-zinc-700" />
            Presets Setoriais:
          </span>
          {SECTOR_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="btn-swiss min-h-[34px] px-2.5 py-1 bg-white hover:bg-zinc-950 hover:text-[#d9f500] text-zinc-700 border border-zinc-300 hover:border-zinc-950 font-mono text-[11px] font-semibold transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {totalSelectedFilters > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="min-h-[34px] px-2.5 py-1 text-zinc-600 hover:text-red-700 border border-zinc-200 hover:border-red-400 bg-white font-mono text-[11px] font-semibold uppercase flex items-center gap-1 cursor-pointer transition-colors"
          >
            <X size={12} />
            <span>Limpar ({totalSelectedFilters})</span>
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-5">
        {/* Linha 1: Localização + Porte + Quantidade */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ind-country"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600 flex items-center gap-1.5"
            >
              <MapPin size={12} strokeWidth={2.2} />
              <span>País *</span>
            </label>
            <input
              id="ind-country"
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Brasil"
              className="w-full min-h-[44px] px-3 py-2 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:outline-none transition-colors"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ind-state"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600"
            >
              Estado / UF
            </label>
            <input
              id="ind-state"
              type="text"
              value={state}
              onChange={(e) => setState(e.target.value)}
              placeholder="Opcional (ex: SP)"
              className="w-full min-h-[44px] px-3 py-2 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:outline-none transition-colors"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ind-city"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600"
            >
              Cidade
            </label>
            <input
              id="ind-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Opcional"
              className="w-full min-h-[44px] px-3 py-2 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:outline-none transition-colors"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ind-size"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600 flex items-center gap-1.5"
            >
              <Layers size={12} strokeWidth={2.2} />
              <span>Porte</span>
            </label>
            <select
              id="ind-size"
              value={companySize}
              onChange={(e) => setCompanySize(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white text-sm font-medium text-zinc-950 focus:outline-none cursor-pointer"
            >
              {['Todas', 'Microempresa', 'Pequena', 'Média', 'Grande', 'Multinacional'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ind-qty"
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600"
            >
              Quantidade
            </label>
            <select
              id="ind-qty"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 py-2 bg-[#f5f5f3] border border-zinc-300 focus:border-zinc-950 focus:bg-white font-mono text-sm font-semibold text-zinc-950 focus:outline-none cursor-pointer tabular-nums"
            >
              {[10, 25, 50, 100, 200, 500].map((s) => (
                <option key={s} value={s}>
                  {s} leads
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Linha 2: Segmentos & Aplicações com Busca Instantânea */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Segmentos Industriais */}
          <div className="border border-zinc-200 flex flex-col">
            <div className="px-3.5 py-2.5 bg-[#fafaf9] border-b border-zinc-200 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-zinc-800 flex items-center gap-1.5">
                <Building2 size={13} strokeWidth={2.2} />
                <span>Segmentos</span>
                <span className="bg-zinc-950 text-[#d9f500] px-1.5 py-0.5 text-[10px] tabular-nums">
                  {segments.length || 'Todos'}
                </span>
              </span>
              {segments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSegments([])}
                  className="font-mono text-[10px] font-semibold uppercase text-zinc-500 hover:text-zinc-950 underline cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="p-2.5 border-b border-zinc-100 relative">
              <Search
                size={13}
                className="absolute left-5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="text"
                value={segmentQuery}
                onChange={(e) => setSegmentQuery(e.target.value)}
                aria-label="Filtrar segmentos industriais"
                placeholder="Buscar entre 39 segmentos..."
                className="w-full min-h-[36px] pl-8 pr-7 py-1.5 bg-[#f5f5f3] border border-zinc-200 focus:border-zinc-950 focus:bg-white text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none"
              />
              {segmentQuery && (
                <button
                  type="button"
                  onClick={() => setSegmentQuery('')}
                  aria-label="Limpar busca de segmentos"
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto p-2.5 flex flex-wrap gap-1.5 custom-scrollbar">
              {filteredSegments.length === 0 ? (
                <span className="text-xs font-mono text-zinc-400 p-2">
                  Nenhum segmento encontrado para &quot;{segmentQuery}&quot;.
                </span>
              ) : (
                filteredSegments.map((seg) => {
                  const active = segments.includes(seg);
                  return (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => toggleSelection(seg, segments, setSegments)}
                      className={`min-h-[32px] px-2.5 py-1 text-xs font-medium border transition-colors text-left cursor-pointer ${
                        active
                          ? 'bg-zinc-950 text-[#d9f500] border-zinc-950 font-semibold'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-900 hover:text-zinc-950'
                      }`}
                    >
                      {seg}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Aplicações do Sal */}
          <div className="border border-zinc-200 flex flex-col">
            <div className="px-3.5 py-2.5 bg-[#fafaf9] border-b border-zinc-200 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-zinc-800 flex items-center gap-1.5">
                <Settings size={13} strokeWidth={2.2} />
                <span>Aplicações Industriais</span>
                <span className="bg-zinc-950 text-[#d9f500] px-1.5 py-0.5 text-[10px] tabular-nums">
                  {applications.length || 'Todas'}
                </span>
              </span>
              {applications.length > 0 && (
                <button
                  type="button"
                  onClick={() => setApplications([])}
                  className="font-mono text-[10px] font-semibold uppercase text-zinc-500 hover:text-zinc-950 underline cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="p-2.5 border-b border-zinc-100 relative">
              <Search
                size={13}
                className="absolute left-5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="text"
                value={appQuery}
                onChange={(e) => setAppQuery(e.target.value)}
                aria-label="Filtrar aplicações industriais"
                placeholder="Buscar entre 20 aplicações..."
                className="w-full min-h-[36px] pl-8 pr-7 py-1.5 bg-[#f5f5f3] border border-zinc-200 focus:border-zinc-950 focus:bg-white text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none"
              />
              {appQuery && (
                <button
                  type="button"
                  onClick={() => setAppQuery('')}
                  aria-label="Limpar busca de aplicações"
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto p-2.5 flex flex-wrap gap-1.5 custom-scrollbar">
              {filteredApplications.length === 0 ? (
                <span className="text-xs font-mono text-zinc-400 p-2">
                  Nenhuma aplicação encontrada para &quot;{appQuery}&quot;.
                </span>
              ) : (
                filteredApplications.map((app) => {
                  const active = applications.includes(app);
                  return (
                    <button
                      key={app}
                      type="button"
                      onClick={() => toggleSelection(app, applications, setApplications)}
                      className={`min-h-[32px] px-2.5 py-1 text-xs font-medium border transition-colors text-left cursor-pointer ${
                        active
                          ? 'bg-[#d9f500] text-zinc-950 border-zinc-950 font-semibold'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-900 hover:text-zinc-950'
                      }`}
                    >
                      {app}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Filtro Opcional Recolhível: Tipos de Sal / Produto */}
        <div className="border border-zinc-200">
          <button
            type="button"
            onClick={() => setShowSaltTypes((prev) => !prev)}
            className="w-full px-3.5 py-2.5 bg-[#fafaf9] hover:bg-zinc-100 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
          >
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-zinc-700 flex items-center gap-2">
              <Factory size={13} strokeWidth={2.2} />
              <span>Tipos de Sal / Insumo (Opcional)</span>
              {saltTypes.length > 0 && (
                <span className="bg-zinc-950 text-[#d9f500] px-1.5 py-0.5 text-[10px] tabular-nums">
                  {saltTypes.length} selecionado(s)
                </span>
              )}
            </span>
            <ChevronDown
              size={15}
              className={`text-zinc-500 transition-transform ${showSaltTypes ? 'rotate-180' : ''}`}
            />
          </button>

          {showSaltTypes && (
            <div className="p-3 border-t border-zinc-200 flex flex-wrap gap-1.5 bg-white">
              {TIPOS_SAL.map((salt) => {
                const active = saltTypes.includes(salt);
                return (
                  <button
                    key={salt}
                    type="button"
                    onClick={() => toggleSelection(salt, saltTypes, setSaltTypes)}
                    className={`min-h-[32px] px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-950 text-[#d9f500] border-zinc-950 font-semibold'
                        : 'bg-[#f5f5f3] text-zinc-700 border-zinc-200 hover:border-zinc-900'
                    }`}
                  >
                    {salt}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Rodapé de Ação */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs font-mono text-zinc-500">
            Campos vazios em segmentos ou aplicações pesquisam todos os setores elegíveis.
          </p>
          <button
            type="submit"
            disabled={isLoading}
            className="btn-swiss w-full sm:w-auto min-h-[48px] px-7 py-3 bg-zinc-950 hover:bg-zinc-800 text-[#d9f500] font-bold text-xs uppercase tracking-[0.1em] border border-zinc-950 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {isLoading ? (
              <>
                <RefreshCw size={16} className="animate-spin shrink-0" />
                <span>Minerando Indústrias...</span>
              </>
            ) : (
              <>
                <Search size={16} strokeWidth={2.5} className="shrink-0" />
                <span>Extrair Leads Industriais</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
