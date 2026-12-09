import type { Board, CalculationInput, Paths, PlacedPart } from './types'
import type { SnapGuide } from './snapPiece'
interface DrawingProps {
  s: CalculationInput
  b: Board
  returns?: Paths[]
  labels?: boolean
  numbers?: boolean
  active?: string | null
  select?: (id: string | null) => void
  mini?: boolean
  svgRef?: React.Ref<SVGSVGElement>
  onPiece?: (e: React.PointerEvent<SVGGElement>, p: PlacedPart) => void
  ghost?: (PlacedPart & { valid: boolean; guide?: SnapGuide | null }) | null
  overlay?: React.ReactNode
  interaction?: React.ReactNode
  windowBox?: number[]
}
import { Edging } from './Edging'
import React, { useId } from 'react'
import { outline, svgPath, usableBoundary } from './contours'
import { millimeters } from './Measures'
export const colors = ['#97c8cf', '#eac596', '#a9bfdf', '#c8b7d6', '#becda0']
function labelBox(p: PlacedPart, paths: Paths) {
  const t = paths[0]
  if (paths.length === 1 && t.length === 3) {
    const sides = t.map((_, i) =>
      Math.hypot(t[(i + 1) % 3][0] - t[(i + 2) % 3][0], t[(i + 1) % 3][1] - t[(i + 2) % 3][1]),
    )
    const perimeter = sides.reduce((sum, n) => sum + n, 0)
    const center = (axis: 0 | 1) => t.reduce((sum, v, i) => sum + v[axis] * sides[i], 0) / perimeter
    const radius =
      Math.abs(
        (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1]),
      ) / perimeter
    return { x: center(0), y: center(1), w: radius * 1.7, h: radius }
  }
  return { x: p.x + p.w / 2, y: p.y + p.h / 2, w: p.w * (p.circle ? 0.72 : 0.9), h: p.h * 0.72 }
}
export function Drawing({
  s,
  b,
  returns,
  labels = false,
  numbers = false,
  active,
  select = () => {},
  mini = false,
  svgRef,
  onPiece,
  ghost,
  overlay,
  interaction,
  windowBox,
}: DrawingProps) {
  const uid = useId().replace(/:/g, ''),
    w = +b.w,
    h = +b.h,
    pad = Math.max(w, h) * 0.07,
    fs = pad * 0.26
  const border = svgPath(outline(b)),
    inner = svgPath(usableBoundary(s, b)),
    hatch = 'url(#' + uid + ')'
  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label="Карта раскроя"
      viewBox={(windowBox || [-pad, -pad, w + 2 * pad, h + 2 * pad]).join(' ')}
      className="drawing"
    >
      <defs>
        <clipPath id={uid + 'board'}>
          <path d={border} clipRule="evenodd" />
        </clipPath>
        <pattern id={uid} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#c9b698" />
          <path d="M0 6L6 0" stroke="#755d41" strokeWidth="1.2" />
        </pattern>
      </defs>
      <g clipPath={'url(#' + uid + 'board)'}>
        <path d={border} fill={hatch} fillRule="evenodd" />
        <path d={inner} fill={returns ? '#d9dad6' : '#d3dfbd'} fillRule="evenodd" />
        {returns?.map((paths, i) => (
          <path
            key={i}
            data-return-region=""
            d={svgPath(paths)}
            fill="#d3dfbd"
            fillRule="evenodd"
          />
        ))}
        {b.cuts.map(([x, y, u, v], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={Math.max(+s.k, u - x)}
            height={Math.max(+s.k, v - y)}
            fill={hatch}
          />
        ))}
        {b.parts.map((original, i) => {
          const p = ghost?.uid === original.uid && ghost ? { ...original, ...ghost } : original
          const idx = s.parts.findIndex((r) => r.id === p.id),
            spec = s.parts[idx],
            paths = outline(p),
            d = svgPath(paths)
          const box = labelBox(p, paths),
            angle = p.angle ?? (p.rotate ? 90 : 0)
          const dims = p.circle
            ? 'Ø ' + millimeters(p.w)
            : millimeters(spec?.w ?? p.w) + ' × ' + millimeters(spec?.h ?? p.h)
          const detail = dims + (angle ? ' · ' + millimeters(angle) + '°' : '')
          const size = Math.min(
            fs,
            box.h / (labels ? 2.4 : 1.2),
            box.w / Math.max(1, (p.label?.length || 0) * 0.72),
          )
          const detailSize = Math.min(size * 0.78, box.w / (detail.length * 0.62))
          return (
            <g
              key={i}
              data-piece={p.uid}
              onPointerDown={(e) => onPiece?.(e, p)}
              onMouseEnter={() => select(p.id)}
              onMouseLeave={() => select(null)}
            >
              <title>
                {p.label}
                {p.uid ? ' №' + (Number(p.uid.split('/').at(-1)) + 1) : ''} · {dims} мм
                {angle ? ' · ' + millimeters(angle) + '°' : ''}
                {onPiece && !p.circle ? ' · Нажмите, чтобы задать угол' : ''}
              </title>
              <path
                d={d}
                fill="none"
                stroke={hatch}
                strokeWidth={2 * Number(s.k)}
                strokeLinejoin="round"
              />
              <path
                d={d}
                fill={colors[Math.max(0, idx) % colors.length]}
                fillRule="evenodd"
                stroke={
                  ghost && ghost.uid === p.uid && !ghost.valid
                    ? '#b73b20'
                    : active === p.id
                      ? '#075aa7'
                      : '#4c6368'
                }
                strokeWidth={active === p.id ? 2 : 0.6}
                vectorEffect="non-scaling-stroke"
              />
              <Edging p={p} spec={spec} id={uid + 'edge' + i} />
              {!mini && (
                <g textAnchor="middle" fill="#20343a" pointerEvents="none">
                  <text x={box.x} y={box.y + (labels ? 0 : size * 0.32)} fontSize={size}>
                    {p.label}
                  </text>
                  {labels && (
                    <text
                      x={box.x}
                      y={box.y + detailSize * 1.25}
                      fontFamily="monospace"
                      fontSize={detailSize}
                    >
                      {detail}
                    </text>
                  )}
                </g>
              )}
            </g>
          )
        })}
        {numbers &&
          b.cuts.map(([x, y, u, v], i) => (
            <text key={i} x={(x + u) / 2} y={(y + v) / 2} fill="#7a3214" fontSize={fs}>
              {i + 1}
            </text>
          ))}
        {overlay}
      </g>
      <path
        d={border}
        fill="none"
        stroke="#62726b"
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      {!mini && (
        <g fill="var(--ink)" fontFamily="monospace" fontSize={fs * 0.8}>
          <text x={w / 2} y={h + pad * 0.65} textAnchor="middle">
            {w} мм
          </text>
          <text x="0" y={-pad * 0.35}>
            {b.disc ? 'Ø ' : ''}
            {h} мм
          </text>
        </g>
      )}
      {interaction}
      {ghost?.guide && (
        <line
          data-snap-guide=""
          x1={ghost.guide.start[0]}
          y1={ghost.guide.start[1]}
          x2={ghost.guide.end[0]}
          y2={ghost.guide.end[1]}
          stroke="#cc2880"
          strokeWidth="3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      )}
    </svg>
  )
}
