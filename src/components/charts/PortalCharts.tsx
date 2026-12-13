'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { abreviarNumero, tetoGrafico } from '@/lib/formatters';

/**
 * Mede a largura real do container em pixels via ResizeObserver
 * (evita viewBox elástico que encolhe fontes no mobile).
 */
export function useContainerWidth(defaultWidth = 420) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(defaultWidth);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 60) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, width };
}

/**
 * Interpolação cúbica monotônica de Fritsch–Carlson.
 * Garante curva suave sem overshoot (nunca cria picos ou vales falsos).
 */
function buildFritschCarlsonPath(points: Array<{ x: number; y: number }>): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${points[0].x} ${points[0].y}`;
  if (n === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    const dxi = Math.max(0.0001, points[i + 1].x - points[i].x);
    const dyi = points[i + 1].y - points[i].y;
    dx.push(dxi);
    dy.push(dyi);
    slopes.push(dyi / dxi);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      const common = dx[i - 1] + dx[i];
      tangents[i] =
        (3 * common) /
        ((common + dx[i]) / slopes[i - 1] + (common + dx[i - 1]) / slopes[i]);
    }
  }

  // Ajuste de monotonicidade Fritsch–Carlson
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const scale = 3 / h;
        tangents[i] = scale * a * slopes[i];
        tangents[i + 1] = scale * b * slopes[i];
      }
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i] / 3;
    const cp1x = points[i].x + segDx;
    const cp1y = points[i].y + tangents[i] * segDx;
    const cp2x = points[i + 1].x - segDx;
    const cp2y = points[i + 1].y - tangents[i + 1] * segDx;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return d;
}

/**
 * Caminho SVG de retângulo com apenas os cantos superiores arredondados (topoRedondo).
 */
function topoRedondoPath(x: number, y: number, w: number, h: number, r = 5): string {
  const radius = Math.min(r, w / 2, h);
  if (h <= 0 || w <= 0) return '';
  if (radius <= 0.5) {
    return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
  }
  return [
    `M ${x} ${y + h}`,
    `V ${y + radius}`,
    `Q ${x} ${y} ${x + radius} ${y}`,
    `H ${x + w - radius}`,
    `Q ${x + w} ${y} ${x + w} ${y + radius}`,
    `V ${y + h}`,
    'Z',
  ].join(' ');
}

/* ============================================================================
   1. ANEL DE PROGRESSO (AnelProgresso) — pathLength={100}
   ============================================================================ */
interface AnelProgressoProps {
  percentual: number;
  tamanho?: number;
  traco?: number;
  rotuloCentro?: string;
  subtituloCentro?: string;
  corDestaque?: string;
  corTrilha?: string;
  tema?: 'claro' | 'escuro';
  ariaLabel?: string;
}

export function AnelProgresso({
  percentual,
  tamanho = 148,
  traco = 13,
  rotuloCentro,
  subtituloCentro,
  corDestaque,
  corTrilha,
  tema = 'claro',
  ariaLabel,
}: AnelProgressoProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentual)));
  const r = (tamanho - traco) / 2;
  const cx = tamanho / 2;
  const cy = tamanho / 2;

  const trackColor = corTrilha || (tema === 'escuro' ? 'rgba(255,255,255,0.16)' : '#e3ece6');
  const activeColor = corDestaque || (tema === 'escuro' ? '#7fe0b0' : '#0f6b43');
  const textPrimary = tema === 'escuro' ? '#ffffff' : '#111815';
  const textSub = tema === 'escuro' ? 'rgba(255,255,255,0.74)' : '#5e6e64';

  const mainFontSize = tamanho >= 130 ? 28 : tamanho >= 88 ? 19 : 14;
  const subFontSize = tamanho >= 130 ? 11.5 : 10;

  return (
    <svg
      width={tamanho}
      height={tamanho}
      role="img"
      aria-label={ariaLabel || `${clamped}% concluído`}
      className="shrink-0 overflow-visible"
    >
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={trackColor}
        strokeWidth={traco}
      />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={activeColor}
        strokeWidth={traco}
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray={`${clamped} 100`}
        transform={`rotate(-90 ${cx} ${cy})`}
        style={{ transition: 'stroke-dasharray 360ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      />
      <text
        x={cx}
        y={subtituloCentro ? cy - 2 : cy + 1}
        textAnchor="middle"
        dominantBaseline="middle"
        fill={textPrimary}
        fontSize={mainFontSize}
        fontWeight={600}
        className="tabular-nums font-heading"
      >
        {rotuloCentro ?? `${clamped}%`}
      </text>
      {subtituloCentro && (
        <text
          x={cx}
          y={cy + (tamanho >= 130 ? 18 : 13)}
          textAnchor="middle"
          dominantBaseline="middle"
          fill={textSub}
          fontSize={subFontSize}
          fontWeight={500}
        >
          {subtituloCentro}
        </text>
      )}
    </svg>
  );
}

/* ============================================================================
   2. CURVA DE ÁREA MONOTÔNICA (CurvaAreaSvg) — Fritsch–Carlson
   ============================================================================ */
export interface CurvaPonto {
  rotulo: string;
  valor: number;
  detalhe?: string;
}

interface CurvaAreaSvgProps {
  dados: CurvaPonto[];
  altura?: number;
  tema?: 'claro' | 'escuro';
  unidade?: string;
  ariaLabel: string;
  tituloTabela?: string;
}

export function CurvaAreaSvg({
  dados,
  altura = 186,
  tema = 'claro',
  unidade = 'leads',
  ariaLabel,
  tituloTabela = 'Período',
}: CurvaAreaSvgProps) {
  const gradId = useId();
  const { ref, width } = useContainerWidth(460);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const safeData = useMemo(
    () => (dados.length > 0 ? dados : [{ rotulo: 'Hoje', valor: 0 }]),
    [dados]
  );

  const padLeft = 36;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 28;
  const chartW = Math.max(80, width - padLeft - padRight);
  const chartH = Math.max(60, altura - padTop - padBottom);

  const maxVal = Math.max(...safeData.map((d) => d.valor), 1);
  const topo = tetoGrafico(maxVal);

  const points = useMemo(() => {
    const n = safeData.length;
    return safeData.map((d, i) => {
      const x = n === 1 ? padLeft + chartW / 2 : padLeft + (i / (n - 1)) * chartW;
      const y = padTop + chartH - (d.valor / topo) * chartH;
      return { x, y, ...d, index: i };
    });
  }, [safeData, padLeft, chartW, padTop, chartH, topo]);

  const maxPointIdx = useMemo(() => {
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i].valor > points[best].valor) best = i;
    }
    return best;
  }, [points]);

  const linePath = useMemo(() => buildFritschCarlsonPath(points), [points]);
  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const first = points[0];
    const last = points[points.length - 1];
    const baseline = padTop + chartH;
    return `${linePath} L ${last.x.toFixed(2)} ${baseline} L ${first.x.toFixed(2)} ${baseline} Z`;
  }, [linePath, points, padTop, chartH]);

  const strokeColor = tema === 'escuro' ? '#7fe0b0' : '#0f6b43';
  const gridColor = tema === 'escuro' ? 'rgba(255,255,255,0.12)' : '#e6ede8';
  const axisText = tema === 'escuro' ? 'rgba(255,255,255,0.68)' : '#5e6e64';
  const labelText = tema === 'escuro' ? '#ffffff' : '#111815';

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveIdx((prev) => (prev === null ? 0 : Math.min(points.length - 1, prev + 1)));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveIdx((prev) => (prev === null ? points.length - 1 : Math.max(0, prev - 1)));
    } else if (e.key === 'Escape') {
      setActiveIdx(null);
    }
  };

  const activePoint = activeIdx !== null ? points[activeIdx] : null;
  const clampedTooltipLeft = activePoint
    ? Math.min(Math.max(activePoint.x, 74), Math.max(74, width - 74))
    : 0;

  return (
    <div ref={ref} className="w-full relative">
      <div
        tabIndex={0}
        role="img"
        aria-label={ariaLabel}
        onKeyDown={handleKeyDown}
        onMouseLeave={() => setActiveIdx(null)}
        onBlur={() => setActiveIdx(null)}
        className="relative w-full rounded-[10px] outline-none"
      >
        <svg width={width} height={altura} className="block overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={tema === 'escuro' ? '#7fe0b0' : '#34b27b'}
                stopOpacity={tema === 'escuro' ? 0.34 : 0.24}
              />
              <stop
                offset="100%"
                stopColor={tema === 'escuro' ? '#7fe0b0' : '#34b27b'}
                stopOpacity={0.01}
              />
            </linearGradient>
          </defs>

          {/* 3 linhas horizontais limpas: 0, topo/2, topo */}
          {[0, topo / 2, topo].map((tick) => {
            const y = padTop + chartH - (tick / topo) * chartH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={gridColor}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill={axisText}
                  fontSize={11}
                  className="tabular-nums"
                >
                  {abreviarNumero(tick)}
                </text>
              </g>
            );
          })}

          {/* Área e curva Fritsch–Carlson */}
          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Linha guia do ponto ativo */}
          {activePoint && (
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={padTop + chartH}
              stroke={strokeColor}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.7}
            />
          )}

          {/* Pontos interativos + rótulo só no pico e no último ponto */}
          {points.map((pt, i) => {
            const isPeak = i === maxPointIdx && pt.valor > 0;
            const isLast = i === points.length - 1;
            const isActive = activeIdx === i;
            const showLabel = isPeak || isLast;
            const showXTick =
              points.length <= 7 || i === 0 || i === points.length - 1 || i % 2 === 0;

            return (
              <g key={`${pt.rotulo}-${i}`}>
                {/* Zona de captura invisível para mouse */}
                <rect
                  x={pt.x - chartW / Math.max(points.length * 2, 2)}
                  y={padTop}
                  width={chartW / Math.max(points.length, 1)}
                  height={chartH + padBottom}
                  fill="transparent"
                  onMouseEnter={() => setActiveIdx(i)}
                  className="cursor-pointer"
                />

                {(showLabel || isActive) && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 5 : 3.5}
                    fill={strokeColor}
                    stroke={tema === 'escuro' ? '#0a3d2a' : '#ffffff'}
                    strokeWidth={2}
                  />
                )}

                {showLabel && !isActive && (
                  <text
                    x={pt.x}
                    y={Math.max(12, pt.y - 10)}
                    textAnchor={i === points.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}
                    fill={labelText}
                    fontSize={11.5}
                    fontWeight={600}
                    className="tabular-nums"
                  >
                    {pt.valor}
                  </text>
                )}

                {showXTick && (
                  <text
                    x={pt.x}
                    y={altura - 6}
                    textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
                    fill={axisText}
                    fontSize={11}
                  >
                    {pt.rotulo}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Tooltip travado dentro das bordas do container */}
        {activePoint && (
          <div
            style={{
              left: `${clampedTooltipLeft}px`,
              top: `${Math.max(6, activePoint.y - 48)}px`,
              transform: 'translateX(-50%)',
            }}
            className="pointer-events-none absolute z-20 px-2.5 py-1.5 rounded-[8px] bg-[#111815] text-white text-[11.5px] shadow-lg whitespace-nowrap"
          >
            <div className="font-semibold tabular-nums">
              {activePoint.rotulo}: {activePoint.valor} {unidade}
            </div>
            {activePoint.detalhe && (
              <div className="text-[10.5px] text-[#7fe0b0]">{activePoint.detalhe}</div>
            )}
          </div>
        )}
      </div>

      {/* Fallback tabular obrigatório (<details> Ver em tabela) */}
      <details className="pt-tabela">
        <summary
          className={
            tema === 'escuro'
              ? 'text-white/80 hover:bg-white/10 hover:text-white'
              : 'text-[#5e6e64] hover:bg-[#f1f8f3] hover:text-[#0a3d2a]'
          }
        >
          Ver em tabela
        </summary>
        <div className="mt-2 bg-white text-[#2b3a31] border border-[#e1e8e3] rounded-[8px] overflow-hidden p-2">
          <table className="pt-tabela-grid">
            <thead>
              <tr>
                <th>{tituloTabela}</th>
                <th className="text-right">Quantidade</th>
              </tr>
            </thead>
            <tbody>
              {safeData.map((row, idx) => (
                <tr key={`${row.rotulo}-${idx}`}>
                  <td data-rotulo={tituloTabela}>{row.rotulo}</td>
                  <td data-rotulo="Quantidade" className="text-right font-mono font-semibold tabular-nums">
                    {row.valor} {unidade}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/* ============================================================================
   3. COLUNAS EMPILHADAS (ColunasEmpilhadasSvg) — gap 2px + topoRedondo + dimming
   ============================================================================ */
export interface ColunaSegmento {
  chave: string;
  rotulo: string;
  cor: string;
}

export interface ColunaItem {
  rotulo: string;
  valores: Record<string, number>;
}

interface ColunasEmpilhadasSvgProps {
  dados: ColunaItem[];
  series: ColunaSegmento[];
  altura?: number;
  ariaLabel: string;
}

export function ColunasEmpilhadasSvg({
  dados,
  series,
  altura = 196,
  ariaLabel,
}: ColunasEmpilhadasSvgProps) {
  const { ref, width } = useContainerWidth(420);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const padLeft = 34;
  const padRight = 14;
  const padTop = 24;
  const padBottom = 28;
  const chartW = Math.max(80, width - padLeft - padRight);
  const chartH = Math.max(60, altura - padTop - padBottom);

  const totals = useMemo(
    () =>
      dados.map((d) => series.reduce((sum, s) => sum + Math.max(0, d.valores[s.chave] || 0), 0)),
    [dados, series]
  );

  const maxTotal = Math.max(...totals, 1);
  const topo = tetoGrafico(maxTotal);
  const colStep = chartW / Math.max(dados.length, 1);
  const barW = Math.min(38, Math.max(14, colStep * 0.56));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveIdx((prev) => (prev === null ? 0 : Math.min(dados.length - 1, prev + 1)));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveIdx((prev) => (prev === null ? dados.length - 1 : Math.max(0, prev - 1)));
    } else if (e.key === 'Escape') {
      setActiveIdx(null);
    }
  };

  const activeCol = activeIdx !== null ? dados[activeIdx] : null;
  const activeX = activeIdx !== null ? padLeft + activeIdx * colStep + colStep / 2 : 0;
  const clampedTooltipLeft = Math.min(Math.max(activeX, 78), Math.max(78, width - 78));

  return (
    <div ref={ref} className="w-full relative">
      {/* Legenda compacta */}
      <div className="flex flex-wrap items-center gap-3 mb-2 text-[11.5px] text-[#5e6e64]">
        {series.map((s) => (
          <span key={s.chave} className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: s.cor }} />
            <span>{s.rotulo}</span>
          </span>
        ))}
      </div>

      <div
        tabIndex={0}
        role="img"
        aria-label={ariaLabel}
        onKeyDown={handleKeyDown}
        onMouseLeave={() => setActiveIdx(null)}
        onBlur={() => setActiveIdx(null)}
        className="relative w-full rounded-[10px] outline-none"
      >
        <svg width={width} height={altura} className="block overflow-visible">
          {[0, topo / 2, topo].map((tick) => {
            const y = padTop + chartH - (tick / topo) * chartH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e6ede8"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#5e6e64"
                  fontSize={11}
                  className="tabular-nums"
                >
                  {abreviarNumero(tick)}
                </text>
              </g>
            );
          })}

          {dados.map((item, idx) => {
            const cx = padLeft + idx * colStep + colStep / 2;
            const x = cx - barW / 2;
            const total = totals[idx];
            const isDimmed = activeIdx !== null && activeIdx !== idx;

            const nonZeroSeries = series.filter((s) => (item.valores[s.chave] || 0) > 0);
            let currentBottom = padTop + chartH;

            return (
              <g
                key={`${item.rotulo}-${idx}`}
                style={{ opacity: isDimmed ? 0.45 : 1, transition: 'opacity 160ms ease' }}
                onMouseEnter={() => setActiveIdx(idx)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + idx * colStep}
                  y={padTop}
                  width={colStep}
                  height={chartH + padBottom}
                  fill="transparent"
                />

                {nonZeroSeries.map((s, sIdx) => {
                  const val = item.valores[s.chave] || 0;
                  const rawH = (val / topo) * chartH;
                  const gap = sIdx > 0 ? 2 : 0;
                  const segH = Math.max(2, rawH - gap);
                  const y = currentBottom - segH - gap;
                  currentBottom = y;
                  const isTopSlice = sIdx === nonZeroSeries.length - 1;

                  return isTopSlice ? (
                    <path key={s.chave} d={topoRedondoPath(x, y, barW, segH, 5)} fill={s.cor} />
                  ) : (
                    <rect key={s.chave} x={x} y={y} width={barW} height={segH} fill={s.cor} />
                  );
                })}

                {total > 0 && (
                  <text
                    x={cx}
                    y={Math.max(12, currentBottom - 7)}
                    textAnchor="middle"
                    fill="#111815"
                    fontSize={11.5}
                    fontWeight={600}
                    className="tabular-nums"
                  >
                    {abreviarNumero(total)}
                  </text>
                )}

                <text
                  x={cx}
                  y={altura - 6}
                  textAnchor="middle"
                  fill="#5e6e64"
                  fontSize={11}
                >
                  {item.rotulo}
                </text>
              </g>
            );
          })}
        </svg>

        {activeCol && activeIdx !== null && (
          <div
            style={{
              left: `${clampedTooltipLeft}px`,
              top: '4px',
              transform: 'translateX(-50%)',
            }}
            className="pointer-events-none absolute z-20 px-3 py-2 rounded-[10px] bg-[#111815] text-white text-[11.5px] shadow-lg whitespace-nowrap"
          >
            <div className="font-semibold mb-1">
              {activeCol.rotulo} · Total {totals[activeIdx]}
            </div>
            <div className="space-y-0.5">
              {series.map((s) => (
                <div key={s.chave} className="flex items-center justify-between gap-3 tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-white/80">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.cor }} />
                    {s.rotulo}
                  </span>
                  <span className="font-semibold">{activeCol.valores[s.chave] || 0}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <details className="pt-tabela">
        <summary className="text-[#5e6e64] hover:bg-[#f1f8f3] hover:text-[#0a3d2a]">
          Ver em tabela
        </summary>
        <div className="mt-2 bg-white border border-[#e1e8e3] rounded-[8px] overflow-hidden p-2">
          <table className="pt-tabela-grid">
            <thead>
              <tr>
                <th>Dia</th>
                {series.map((s) => (
                  <th key={s.chave} className="text-right">
                    {s.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dados.map((row, idx) => (
                <tr key={`${row.rotulo}-${idx}`}>
                  <td data-rotulo="Dia">{row.rotulo}</td>
                  {series.map((s) => (
                    <td
                      key={s.chave}
                      data-rotulo={s.rotulo}
                      className="text-right font-mono tabular-nums"
                    >
                      {row.valores[s.chave] || 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/* ============================================================================
   4. ROSCA INTERATIVA (RoscaSvg) — pathLength={100} + foco na legenda (+4px)
   ============================================================================ */
export interface RoscaFatia {
  id: string;
  rotulo: string;
  valor: number;
  cor: string;
}

interface RoscaSvgProps {
  fatias: RoscaFatia[];
  subtituloCentro: string;
  ariaLabel: string;
}

export function RoscaSvg({ fatias, subtituloCentro, ariaLabel }: RoscaSvgProps) {
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const total = useMemo(
    () => fatias.reduce((sum, f) => sum + Math.max(0, f.valor), 0),
    [fatias]
  );

  const nonZero = useMemo(() => fatias.filter((f) => f.valor > 0), [fatias]);
  const gap = nonZero.length > 1 ? 1.4 : 0;
  const size = 144;
  const baseStroke = 16;
  const r = 52;
  const cx = size / 2;
  const cy = size / 2;

  const segments = useMemo(() => {
    return nonZero.reduce<Array<RoscaFatia & { pct: number; dashLen: number; start: number }>>(
      (acc, f) => {
        const pct = total > 0 ? (f.valor / total) * 100 : 0;
        const dashLen = Math.max(0.8, pct - gap);
        const prev = acc[acc.length - 1];
        const start = prev ? prev.start + prev.pct : 0;
        return [...acc, { ...f, pct, dashLen, start }];
      },
      []
    );
  }, [nonZero, total, gap]);

  const focusedSlice = focusedId ? fatias.find((f) => f.id === focusedId) : null;
  const centerValue = focusedSlice ? focusedSlice.valor : total;
  const centerSub = focusedSlice ? focusedSlice.rotulo : subtituloCentro;

  return (
    <div className="w-full">
      <div className="flex flex-col sm:flex-row items-center gap-5">
        <svg
          width={size}
          height={size}
          role="img"
          aria-label={ariaLabel}
          className="shrink-0 overflow-visible"
        >
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#eef3f0"
            strokeWidth={baseStroke}
          />
          {segments.map((seg) => {
            const isFocused = focusedId === seg.id;
            const isDimmed = focusedId !== null && !isFocused;
            return (
              <circle
                key={seg.id}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={seg.cor}
                strokeWidth={isFocused ? baseStroke + 4 : baseStroke}
                pathLength={100}
                strokeDasharray={`${seg.dashLen} 100`}
                strokeDashoffset={-seg.start}
                transform={`rotate(-90 ${cx} ${cy})`}
                onMouseEnter={() => setFocusedId(seg.id)}
                onMouseLeave={() => setFocusedId(null)}
                style={{
                  opacity: isDimmed ? 0.35 : 1,
                  transition: 'stroke-width 160ms ease, opacity 160ms ease',
                  cursor: 'pointer',
                }}
              />
            );
          })}
          <text
            x={cx}
            y={cy - 4}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#111815"
            fontSize={24}
            fontWeight={600}
            className="tabular-nums font-heading"
          >
            {centerValue}
          </text>
          <text
            x={cx}
            y={cy + 15}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#5e6e64"
            fontSize={11}
          >
            {centerSub.length > 15 ? `${centerSub.slice(0, 14)}…` : centerSub}
          </text>
        </svg>

        <ul className="flex-1 w-full space-y-1.5">
          {fatias.map((item) => {
            const pct = total > 0 ? Math.round((item.valor / total) * 100) : 0;
            const isFocused = focusedId === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onMouseEnter={() => setFocusedId(item.id)}
                  onMouseLeave={() => setFocusedId(null)}
                  onFocus={() => setFocusedId(item.id)}
                  onBlur={() => setFocusedId(null)}
                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[8px] text-[13px] transition-colors cursor-pointer text-left ${
                    isFocused ? 'bg-[#f1f8f3] text-[#0a3d2a]' : 'hover:bg-[#f6f9f7] text-[#2b3a31]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: item.cor }}
                    />
                    <span className="truncate font-medium">{item.rotulo}</span>
                  </span>
                  <span className="font-mono text-[12.5px] font-semibold text-[#111815] tabular-nums shrink-0">
                    {item.valor} <span className="text-[#5e6e64] font-normal">· {pct}%</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <details className="pt-tabela">
        <summary className="text-[#5e6e64] hover:bg-[#f1f8f3] hover:text-[#0a3d2a]">
          Ver em tabela
        </summary>
        <div className="mt-2 bg-white border border-[#e1e8e3] rounded-[8px] overflow-hidden p-2">
          <table className="pt-tabela-grid">
            <thead>
              <tr>
                <th>Categoria</th>
                <th className="text-right">Quantidade</th>
                <th className="text-right">Participação</th>
              </tr>
            </thead>
            <tbody>
              {fatias.map((f) => (
                <tr key={f.id}>
                  <td data-rotulo="Categoria">{f.rotulo}</td>
                  <td data-rotulo="Quantidade" className="text-right font-mono tabular-nums">
                    {f.valor}
                  </td>
                  <td data-rotulo="Participação" className="text-right font-mono tabular-nums">
                    {total > 0 ? Math.round((f.valor / total) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/* ============================================================================
   5. RANKING HORIZONTAL (BarrasRankingSvg) — Nome ACIMA = zero corte no mobile
   ============================================================================ */
export interface BarraRankingItem {
  rotulo: string;
  valor: number;
  detalhe?: string;
}

interface BarrasRankingSvgProps {
  itens: BarraRankingItem[];
  unidade?: string;
  vazioTexto?: string;
}

export function BarrasRankingSvg({
  itens,
  unidade = '',
  vazioTexto = 'Sem dados suficientes no período.',
}: BarrasRankingSvgProps) {
  const maxVal = Math.max(...itens.map((i) => i.valor), 1);

  if (itens.length === 0) {
    return <p className="text-[13px] text-[#5e6e64] py-4">{vazioTexto}</p>;
  }

  return (
    <div className="w-full">
      <div className="space-y-3.5">
        {itens.map((item, idx) => {
          const widthPct = Math.max(4, Math.round((item.valor / maxVal) * 100));
          return (
            <div key={`${item.rotulo}-${idx}`} className="space-y-1.5">
              {/* Nome ACIMA da barra garante leitura completa até em 360px */}
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-medium text-[#111815] leading-snug break-words">
                  {item.rotulo}
                </span>
                <span className="font-mono text-[12.5px] font-semibold text-[#0a3d2a] tabular-nums shrink-0">
                  {item.valor}
                  {unidade ? ` ${unidade}` : ''}
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#eef3f0] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${widthPct}%`,
                    background: 'linear-gradient(90deg, #0f6b43 0%, #34b27b 100%)',
                    transition: 'width 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </div>
              {item.detalhe && (
                <p className="text-[11.5px] text-[#5e6e64]">{item.detalhe}</p>
              )}
            </div>
          );
        })}
      </div>

      <details className="pt-tabela">
        <summary className="text-[#5e6e64] hover:bg-[#f1f8f3] hover:text-[#0a3d2a]">
          Ver em tabela
        </summary>
        <div className="mt-2 bg-white border border-[#e1e8e3] rounded-[8px] overflow-hidden p-2">
          <table className="pt-tabela-grid">
            <thead>
              <tr>
                <th>Segmento / Item</th>
                <th className="text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((item, idx) => (
                <tr key={`${item.rotulo}-${idx}`}>
                  <td data-rotulo="Item">{item.rotulo}</td>
                  <td data-rotulo="Total" className="text-right font-mono font-semibold tabular-nums">
                    {item.valor}
                    {unidade ? ` ${unidade}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
