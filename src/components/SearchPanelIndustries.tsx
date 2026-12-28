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
  'Fazenda de Gado',
  'Pecuária de Corte e Leite',
  'Confinamento Bovino',
  'Fazenda Agropecuária',
  'Criação de Gado e Haras',
  'Casa Agropecuária e Nutrição Animal',
  'Fábrica de Ração e Sal Mineral',
  'Indústria de Ração Animal',
  'Frigoríficos',
  'Indústria de Laticínios',
  'Curtumes',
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
  'Indústria Alimentícia',
  'Indústria de Conservação de Alimentos',
  'Indústria de Processamento de Carnes',
  'Indústria de Pescados',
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
  'Indústria de Biodiesel',
  'Indústria de Biocombustíveis',
  'Usinas',
  'Indústrias de Processos Químicos',
  'Outras indústrias',
  'Todos os segmentos',
];

const APLICACOES_SAL = [
  'Suplementação mineral para gado no cocho',
  'Nutrição bovina e pecuária de corte/leite',
  'Mistura de sal mineral e ração animal',
  'Criação de equinos, ovinos e caprinos',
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
  'Sal branco pecuário (gado)',
  'Sal mineral / base para mistura',
  'Sal grosso pecuário e industrial',
  'Sal moído para nutrição animal',
  'Sal industrial',
  'Sal refinado industrial',
  'Sal granulado',
  'Cloreto de sódio industrial',
  'Sal para tratamento de água',
  'Sal para processos químicos',
  'Sal para regeneração de resinas',
  'Outro',
];

const SECTOR_PRESETS = [
  {
    label: 'Pecuária & Fazendas (Gado)',
    segments: [
      'Fazenda de Gado',
      'Pecuária de Corte e Leite',
      'Confinamento Bovino',
      'Fazenda Agropecuária',
      'Criação de Gado e Haras',
      'Casa Agropecuária e Nutrição Animal',
    ],
    applications: [
      'Suplementação mineral para gado no cocho',
      'Nutrição bovina e pecuária de corte/leite',
      'Mistura de sal mineral e ração animal',
    ],
    saltTypes: ['Sal branco pecuário (gado)', 'Sal mineral / base para mistura', 'Sal grosso pecuário e industrial'],
  },
  {
    label: 'Química & Água',
    segments: ['Indústria Química', 'Tratamento de Água', 'Tratamento de Efluentes', 'Saneamento'],
    applications: ['Tratamento de água', 'Tratamento de efluentes', 'Processos químicos'],
    saltTypes: ['Sal para tratamento de água', 'Sal para processos químicos'],
  },
  {
    label: 'Alimentos & Frigoríficos',
    segments: [
      'Indústria Alimentícia',
      'Frigoríficos',
      'Indústria de Laticínios',
      'Indústria de Pescados',
    ],
    applications: ['Processamento de alimentos', 'Conservação', 'Processamento de carnes'],
    saltTypes: ['Sal refinado industrial', 'Sal grosso pecuário e industrial'],
  },
  {
    label: 'Têxtil & Curtumes',
    segments: ['Indústria Têxtil', 'Curtumes'],
    applications: ['Indústria têxtil', 'Curtimento de couro'],
    saltTypes: ['Sal grosso pecuário e industrial', 'Sal granulado'],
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
    setter(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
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
    <div className="pt-card overflow-hidden">
      {/* Presets Setoriais em Pílulas (pt-chips) */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#e1e8e3] bg-[#f6f9f7] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div role="group" aria-label="Combinações prontas por setor" className="pt-chips">
          <span className="text-[12px] font-medium text-[#5e6e64] mr-1">Atalhos por setor:</span>
          {SECTOR_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="pt-btn min-h-[34px] px-3 py-1 rounded-full bg-white hover:bg-[#0c4f36] text-[#2b3a31] hover:text-white border border-[#e1e8e3] hover:border-[#0c4f36] text-[12.5px] font-medium cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {totalSelectedFilters > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="min-h-[34px] px-3 py-1 rounded-full text-[#8a1f1d] bg-[#fdeeee] border border-[#f3c9c6] text-[12px] font-medium inline-flex items-center gap-1 self-start sm:self-auto cursor-pointer"
          >
            <X size={13} />
            <span>Limpar ({totalSelectedFilters})</span>
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-5">
        {/* Localização + Porte + Quantidade */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ind-country"
              className="text-[12.5px] font-medium text-[#2b3a31] flex items-center gap-1.5"
            >
              <MapPin size={13} className="text-[#5e6e64]" />
              <span>País *</span>
            </label>
            <input
              id="ind-country"
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Brasil"
              className="w-full min-h-[44px] px-3 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] text-[#111815] outline-none"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ind-state" className="text-[12.5px] font-medium text-[#2b3a31]">
              Estado / UF
            </label>
            <input
              id="ind-state"
              type="text"
              value={state}
              onChange={(e) => setState(e.target.value)}
              placeholder="Opcional (ex: SP)"
              className="w-full min-h-[44px] px-3 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] text-[#111815] outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ind-city" className="text-[12.5px] font-medium text-[#2b3a31]">
              Cidade
            </label>
            <input
              id="ind-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Opcional"
              className="w-full min-h-[44px] px-3 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] text-[#111815] outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ind-size"
              className="text-[12.5px] font-medium text-[#2b3a31] flex items-center gap-1.5"
            >
              <Layers size={13} className="text-[#5e6e64]" />
              <span>Porte</span>
            </label>
            <select
              id="ind-size"
              value={companySize}
              onChange={(e) => setCompanySize(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] text-[#111815] outline-none cursor-pointer"
            >
              {['Todas', 'Microempresa', 'Pequena', 'Média', 'Grande', 'Multinacional'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ind-qty" className="text-[12.5px] font-medium text-[#2b3a31]">
              Quantidade
            </label>
            <select
              id="ind-qty"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 py-2 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[14px] font-medium text-[#111815] tabular-nums outline-none cursor-pointer"
            >
              {[10, 25, 50, 100, 200, 500].map((s) => (
                <option key={s} value={s}>
                  {s} empresas
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Segmentos e Aplicações com Busca Instantânea */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-[14px] border border-[#e1e8e3] overflow-hidden flex flex-col bg-white">
            <div className="px-3.5 py-2.5 bg-[#f6f9f7] border-b border-[#e1e8e3] flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#111815] flex items-center gap-2">
                <Building2 size={14} className="text-[#0f6b43]" />
                <span>Segmentos industriais</span>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f1e8] text-[#0a3d2a] text-[11px] font-semibold tabular-nums">
                  {segments.length || 'Todos'}
                </span>
              </span>
              {segments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSegments([])}
                  className="text-[12px] text-[#5e6e64] hover:text-[#0a3d2a] underline cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="p-2.5 border-b border-[#eef3f0] relative">
              <Search
                size={14}
                className="absolute left-5 top-1/2 -translate-y-1/2 text-[#5e6e64] pointer-events-none"
              />
              <input
                type="text"
                value={segmentQuery}
                onChange={(e) => setSegmentQuery(e.target.value)}
                aria-label="Filtrar segmentos industriais"
                placeholder="Filtrar entre 39 segmentos…"
                className="w-full min-h-[38px] pl-8 pr-7 py-1.5 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[13px] text-[#111815] outline-none"
              />
              {segmentQuery && (
                <button
                  type="button"
                  onClick={() => setSegmentQuery('')}
                  aria-label="Limpar busca de segmentos"
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#5e6e64] hover:text-[#111815] cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto p-3 flex flex-wrap gap-1.5 custom-scrollbar">
              {filteredSegments.length === 0 ? (
                <span className="text-[12.5px] text-[#5e6e64] p-1">
                  Nenhum segmento encontrado para &quot;{segmentQuery}&quot;.
                </span>
              ) : (
                filteredSegments.map((seg) => {
                  const active = segments.includes(seg);
                  return (
                    <button
                      key={seg}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSelection(seg, segments, setSegments)}
                      className={`min-h-[32px] px-3 py-1 rounded-full text-[12px] font-medium border transition-colors text-left cursor-pointer ${
                        active
                          ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                          : 'bg-[#f6f9f7] text-[#2b3a31] border-[#e1e8e3] hover:bg-[#f1f8f3] hover:border-[#b8dec9]'
                      }`}
                    >
                      {seg}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-[14px] border border-[#e1e8e3] overflow-hidden flex flex-col bg-white">
            <div className="px-3.5 py-2.5 bg-[#f6f9f7] border-b border-[#e1e8e3] flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#111815] flex items-center gap-2">
                <Settings size={14} className="text-[#0f6b43]" />
                <span>Aplicações industriais</span>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f1e8] text-[#0a3d2a] text-[11px] font-semibold tabular-nums">
                  {applications.length || 'Todas'}
                </span>
              </span>
              {applications.length > 0 && (
                <button
                  type="button"
                  onClick={() => setApplications([])}
                  className="text-[12px] text-[#5e6e64] hover:text-[#0a3d2a] underline cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="p-2.5 border-b border-[#eef3f0] relative">
              <Search
                size={14}
                className="absolute left-5 top-1/2 -translate-y-1/2 text-[#5e6e64] pointer-events-none"
              />
              <input
                type="text"
                value={appQuery}
                onChange={(e) => setAppQuery(e.target.value)}
                aria-label="Filtrar aplicações industriais"
                placeholder="Filtrar entre 20 aplicações…"
                className="w-full min-h-[38px] pl-8 pr-7 py-1.5 rounded-[8px] bg-[#f6f9f7] border border-[#e1e8e3] focus:border-[#1e9e63] focus:bg-white text-[13px] text-[#111815] outline-none"
              />
              {appQuery && (
                <button
                  type="button"
                  onClick={() => setAppQuery('')}
                  aria-label="Limpar busca de aplicações"
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#5e6e64] hover:text-[#111815] cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto p-3 flex flex-wrap gap-1.5 custom-scrollbar">
              {filteredApplications.length === 0 ? (
                <span className="text-[12.5px] text-[#5e6e64] p-1">
                  Nenhuma aplicação encontrada para &quot;{appQuery}&quot;.
                </span>
              ) : (
                filteredApplications.map((app) => {
                  const active = applications.includes(app);
                  return (
                    <button
                      key={app}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSelection(app, applications, setApplications)}
                      className={`min-h-[32px] px-3 py-1 rounded-full text-[12px] font-medium border transition-colors text-left cursor-pointer ${
                        active
                          ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                          : 'bg-[#f6f9f7] text-[#2b3a31] border-[#e1e8e3] hover:bg-[#f1f8f3] hover:border-[#b8dec9]'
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

        {/* Filtro Opcional Recolhível: Tipos de Sal */}
        <div className="rounded-[12px] border border-[#e1e8e3] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSaltTypes((prev) => !prev)}
            className="w-full px-4 py-2.5 bg-[#f6f9f7] hover:bg-[#f1f8f3] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
          >
            <span className="text-[13px] font-medium text-[#2b3a31] flex items-center gap-2">
              <Factory size={14} className="text-[#0f6b43]" />
              <span>Tipos de sal ou insumo (opcional)</span>
              {saltTypes.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#0c4f36] text-white text-[11px] font-semibold tabular-nums">
                  {saltTypes.length}
                </span>
              )}
            </span>
            <ChevronDown
              size={15}
              className={`text-[#5e6e64] transition-transform ${showSaltTypes ? 'rotate-180' : ''}`}
            />
          </button>

          {showSaltTypes && (
            <div className="p-3 border-t border-[#e1e8e3] flex flex-wrap gap-1.5 bg-white">
              {TIPOS_SAL.map((salt) => {
                const active = saltTypes.includes(salt);
                return (
                  <button
                    key={salt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSelection(salt, saltTypes, setSaltTypes)}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-[12px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0c4f36] text-white border-[#0c4f36]'
                        : 'bg-[#f6f9f7] text-[#2b3a31] border-[#e1e8e3] hover:bg-[#f1f8f3]'
                    }`}
                  >
                    {salt}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Ação Principal */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[12.5px] text-[#5e6e64]">
            Deixar segmentos ou aplicações em branco consulta todos os setores compatíveis.
          </p>
          <button
            type="submit"
            disabled={isLoading}
            className="pt-btn w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-[10px] bg-[#0f6b43] hover:bg-[#0c4f36] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
          >
            {isLoading ? (
              <>
                <RefreshCw size={15} className="animate-spin shrink-0" />
                <span>Buscando indústrias…</span>
              </>
            ) : (
              <>
                <Search size={15} className="shrink-0" />
                <span>Buscar indústrias</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
