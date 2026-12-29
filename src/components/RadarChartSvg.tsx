import React from 'react';
import { RADAR_ITEMS } from '../data/discQuestions';
import type { RadarItem } from '../types/toca';

interface RadarChartSvgProps {
  scores: Record<string, number>;
  topIds?: string[];
  items?: RadarItem[];
}

export const RadarChartSvg: React.FC<RadarChartSvgProps> = ({
  scores,
  topIds = [],
  items = RADAR_ITEMS,
}) => {
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const maxRadius = 104;
  const levels = [1, 2, 3, 4, 5];
  const count = items.length;

  const getPoint = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * maxRadius * ratio,
      y: cy + Math.sin(angle) * maxRadius * ratio,
      angle,
    };
  };

  const dataPoints = items.map((item, idx) => {
    const raw = Number(scores[item.id] ?? 0);
    const clamped = Math.max(0, Math.min(5, raw));
    return {
      item,
      score: clamped,
      ...getPoint(idx, clamped / 5),
    };
  });

  const polygonPoints = dataPoints.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

  return (
    <div className="w-full flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[340px] h-auto overflow-visible"
        role="img"
        aria-label="Gráfico Radar de Aptidões Práticas de 8 eixos (escala de 1 a 5)"
      >
        <defs>
          <radialGradient id="tocaRadarFill" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#D99B26" stopOpacity="0.44" />
            <stop offset="100%" stopColor="#9E532B" stopOpacity="0.22" />
          </radialGradient>
        </defs>

        {/* Anéis de referência (1 a 5) */}
        {levels.map((level) => {
          const ringPoints = items
            .map((_, idx) => {
              const pt = getPoint(idx, level / 5);
              return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={level}
              points={ringPoints}
              fill={level % 2 === 0 ? 'rgba(74, 43, 24, 0.16)' : 'none'}
              stroke={level === 5 ? 'rgba(217, 155, 38, 0.42)' : 'rgba(217, 155, 38, 0.18)'}
              strokeWidth={level === 5 ? 1.25 : 0.9}
              strokeDasharray={level === 3 ? '3 3' : undefined}
            />
          );
        })}

        {/* Eixos radiais */}
        {items.map((item, idx) => {
          const outer = getPoint(idx, 1);
          return (
            <line
              key={item.id}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="rgba(237, 224, 209, 0.16)"
              strokeWidth={0.9}
            />
          );
        })}

        {/* Rótulos numéricos dos níveis no eixo vertical */}
        {levels.map((level) => (
          <text
            key={`lvl-${level}`}
            x={cx + 5}
            y={cy - (maxRadius * level) / 5 + 3}
            fill="rgba(237, 224, 209, 0.45)"
            fontSize="9"
            className="tabular-nums"
          >
            {level}
          </text>
        ))}

        {/* Polígono de pontuação */}
        <polygon
          points={polygonPoints}
          fill="url(#tocaRadarFill)"
          stroke="#D99B26"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Pontos e rótulos dos 8 eixos */}
        {dataPoints.map((pt, idx) => {
          const isTop = topIds.includes(pt.item.id);
          const labelPos = getPoint(idx, 1.24);
          const cos = Math.cos(pt.angle);
          const sin = Math.sin(pt.angle);
          const textAnchor = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle';
          const dy = sin > 0.35 ? 10 : sin < -0.35 ? -4 : 3;

          return (
            <g key={pt.item.id}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isTop ? 5.2 : 3.8}
                fill={isTop ? '#D99B26' : '#EDE0D1'}
                stroke={isTop ? '#8C2318' : '#141210'}
                strokeWidth={isTop ? 2 : 1.5}
              />
              <text
                x={labelPos.x}
                y={labelPos.y + dy}
                textAnchor={textAnchor}
                fill={isTop ? '#D99B26' : '#EDE0D1'}
                fontSize="10.5"
                fontWeight={isTop ? 700 : 500}
              >
                {pt.item.shortLabel}
              </text>
              <text
                x={labelPos.x}
                y={labelPos.y + dy + 12}
                textAnchor={textAnchor}
                fill={isTop ? '#EDE0D1' : 'rgba(237, 224, 209, 0.65)'}
                fontSize="9.5"
                className="tabular-nums"
              >
                {pt.score}/5
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
