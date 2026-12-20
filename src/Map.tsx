import type { Board, CalculationInput, Paths, PlacedPart } from './types'
import type { SnapGuide } from './snapPiece'
import { Edging } from './Edging'
import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { bounds, outline, svgPath, usableBoundary } from './contours'
import { millimeters as mm } from './Measures'
import { labelFrame } from './labelFrame'
import { pos } from './Workshop'
import { minZoom, useDrawingZoom } from './useWheelZoom'

export type MapStyle = 'editor' | 'summary' | 'receipt'
interface DrawingProps {
  s: CalculationInput
  b: Board
  returns?: Paths[]
  labels?: boolean
  numbers?: boolean
  active?: string | null
  select?: (id: string | null) => void
  mini?: boolean
  tone?: MapStyle
  svgRef?: React.RefObject<SVGSVGElement>
  onPiece?: (e: React.PointerEvent<SVGGElement>, p: PlacedPart) => void
  onRegion?: (index: number) => void
  ghost?: (PlacedPart & { valid: boolean; guides: SnapGuide[] }) | null
  overlay?: React.ReactNode
  interaction?: React.ReactNode
  windowBox?: number[]
}
export const colors = ['#d7eaf7', '#e8eef5', '#bdd9eb', '#d8e6e9', '#dce1f6']
const summaryColors = ['#f5e1c4', '#f9eddb', '#efcfaa', '#f1e0cf', '#e9c6a9']
export function Drawing({
  s,
  b,
  returns,
  labels = false,
  numbers = false,
  active,
  select,
  mini = false,
  tone = 'editor',
  svgRef,
  onPiece,
  onRegion,
  ghost,
  overlay,
  interaction,
  windowBox,
}: DrawingProps) {
  const uid = useId().replace(/:/g, '')
  const [canvas, setCanvas] = useState([1050, 760])
  const compact = canvas[0] <= 480
  const { w, h } = b,
    extent = Math.max(w, h),
    outer = !mini && tone === 'editor' && !windowBox && !compact
  const pad = extent * (outer ? 0.044 : 0.002)
  const box =
    windowBox ||
    (outer ? [-pad, -pad, w + pad * 1.25, h + pad * 1.17] : [-pad, -pad, w + 2 * pad, h + 2 * pad])
  const local = useRef<SVGSVGElement>(null),
    ref = svgRef ?? local
  useLayoutEffect(() => {
    if (mini || !ref.current) return
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setCanvas([width, height])
    })
    resize.observe(ref.current)
    return () => resize.disconnect()
  }, [mini, ref])
  // Size annotations in screen pixels while fitting the sheet. Zoom scales the labels too.
  const unit = mini ? extent / 330 : Math.max(box[2] / canvas[0], box[3] / canvas[1])
  const textUnit = Math.min(unit, extent / 400)
  const border = svgPath(outline(b))
  const inner = useMemo(() => svgPath(usableBoundary(s, b)), [s.kind, s.m, b])
  const specs = useMemo(() => new Map(s.parts.map((p, i) => [p.id, i])), [s.parts])
  const step = unit * (mini ? 5 : 10)
  const rec = tone === 'receipt',
    summary = tone === 'summary'
  const muted = '#9faeb0',
    green = '#17634d'
  const hatch = 'url(#' + uid + 'hat)'
  const axisSize = Math.min(14 * unit, pad * 0.53)
  return (
    <svg
      ref={ref}
      role="img"
      aria-label="Карта раскроя"
      viewBox={box.join(' ')}
      className="drawing"
    >
      <defs>
        <clipPath id={uid + 'board'}>
          <path d={border} clipRule="evenodd" />
        </clipPath>
        <pattern id={uid + 'hat'} width={step} height={step} patternUnits="userSpaceOnUse">
          <rect width={step} height={step} fill={rec ? '#d4eee2' : '#eaf5ee'} />
          <path
            d={'M0 ' + step + 'L' + step + ' 0'}
            stroke={rec ? '#acd6c4' : '#c3dfd1'}
            strokeWidth={step * 0.105}
          />
        </pattern>
      </defs>
      <g clipPath={'url(#' + uid + 'board)'}>
        <path d={border} fill="#dfd5bf" fillRule="evenodd" />
        <path d={inner} fill={returns || rec ? '#e1e5e4' : '#edf6f1'} fillRule="evenodd" />
        {b.cuts.map(([x, y, u, v], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={Math.max(+s.k, u - x)}
            height={Math.max(+s.k, v - y)}
            fill="#dfd5bf"
          />
        ))}
        {returns?.map((paths, i) => {
          const d = svgPath(paths)
          const frame = bounds(paths)
          const size = mm(frame.w) + ' × ' + mm(frame.h)
          const region = mini ? frame : labelFrame(paths)
          const cx = region.x + region.w / 2,
            cy = region.y + region.h / 2
          const large = region.w > 305 * unit && region.h > 90 * unit
          const fs = Math.min(
            textUnit * (large ? 18 : 13),
            region.h * 0.36,
            region.w / ((size.length + (large ? 3 : 0)) * 0.64),
          )
          return (
            <g
              key={i}
              className={onRegion ? 'mapRegion' : ''}
              onClick={onRegion ? () => onRegion(i) : undefined}
            >
              <title>{(s.completed ? 'Возврат' : 'На склад') + ' · ' + size + ' мм'}</title>
              <path
                data-return-region=""
                d={d}
                fill={hatch}
                fillRule="evenodd"
                stroke="#90b5a2"
                strokeWidth={mini ? 0.65 : 1}
                vectorEffect="non-scaling-stroke"
              />
              {!mini && fs / unit >= 10 && (
                <g textAnchor="middle" fill={green} pointerEvents="none">
                  {large && (
                    <text x={cx} y={cy - fs * 0.3} fontSize={fs * 0.92} fontWeight={500}>
                      {s.completed ? 'На склад при завершении' : 'На склад'}
                    </text>
                  )}
                  <text x={cx} y={cy + fs * (large ? 1.05 : 0.33)} fontSize={fs} fontWeight={600}>
                    {size}
                    {large ? ' мм' : ''}
                  </text>
                </g>
              )}
            </g>
          )
        })}
        {b.parts.map((original, i) => {
          const p = ghost?.uid === original.uid && ghost ? { ...original, ...ghost } : original
          const idx = specs.get(p.id) ?? i,
            spec = s.parts[idx]
          const paths = outline(p),
            d = svgPath(paths),
            selected = active === p.id && !rec && !summary
          const angle = p.angle ?? (p.rotate ? 90 : 0)
          const dims = p.circle
            ? 'Ø ' + mm(p.w)
            : mm(spec?.w ?? p.w) +
              ' × ' +
              mm(['Кругляк', 'Профиль'].includes(s.kind) ? p.h : (spec?.h ?? p.h))
          const detail = dims + (angle ? ' · ' + mm(angle) + '°' : '')
          const frame = !mini && p.contour ? labelFrame(paths) : p
          const { x, y } = frame,
            cx = x + frame.w / 2,
            cy = y + frame.h / 2
          const fw = frame.w * (p.circle ? 0.72 : 1),
            fh = frame.h * (p.circle ? 0.72 : 1)
          const num = pos(idx)
          const line1 = rec || summary || !labels ? p.label : detail
          const line2 = rec || !labels ? '' : summary ? detail : p.label
          const font = Math.min(
            textUnit * (compact ? 15 : rec ? 14 : summary ? 16 : fw < 190 * unit ? 17 : 22),
            fh / (line2 ? 3.2 : 1.75),
            fw / Math.max(1, line1.length * 0.68),
          )
          const subFont = Math.min(
            font * (summary ? 0.9 : 0.7),
            fw / Math.max(1, line2.length * 0.7),
          )
          const badgeSize = Math.min(
            (compact ? 12 : 14) * textUnit,
            fw / (num.length * 0.7 + 1),
            fh * 0.59,
          )
          const badgeW = badgeSize * (num.length * 0.65 + 0.85),
            badgeH = badgeSize * 1.55
          const badgeOnly =
            font / unit < 10.5 || (!rec && ((fw < 125 * unit && fh < 80 * unit) || fh < 48 * unit))
          const corner =
            !p.circle &&
            ((fh > 95 * unit && fw > 115 * unit) || (fw > 150 * unit && fh > 57 * unit))
          const badgeX = corner && !badgeOnly ? x + Math.min(7 * unit, fw * 0.04) : cx - badgeW / 2
          const badgeY = corner && !badgeOnly ? y + Math.min(7 * unit, fh * 0.06) : cy - badgeH / 2
          const ink = selected ? '#184666' : rec ? '#53676c' : '#233641'
          const band = selected ? '#1d4b6c' : summary ? '#fffbf5' : '#f1f5f8'
          const invalid = ghost?.uid === p.uid && !ghost?.valid
          return (
            <g
              key={p.uid ?? i}
              data-piece={p.uid}
              data-position={num}
              onPointerDown={(e) => onPiece?.(e, p)}
              onMouseEnter={() => select?.(p.id)}
              onMouseLeave={() => select?.(null)}
            >
              <title>
                {num} · {p.label}
                {p.uid ? ' №' + (Number(p.uid.split('/').at(-1)) + 1) : ''} · {dims} мм
                {angle ? ' · ' + mm(angle) + '°' : ''}
                {onPiece && !p.circle ? ' · Нажмите, чтобы задать угол' : ''}
              </title>
              <path
                d={d}
                fill="none"
                stroke="#dfd5bf"
                strokeWidth={2 * Number(s.k)}
                strokeLinejoin="round"
              />
              <path
                d={d}
                fill={
                  summary
                    ? summaryColors[idx % summaryColors.length]
                    : rec
                      ? '#f7f8f8'
                      : selected
                        ? '#d7eaf7'
                        : 'white'
                }
                fillRule="evenodd"
                stroke={invalid ? '#b73b20' : selected ? '#1b496a' : rec ? '#a1afac' : muted}
                strokeWidth={mini ? 0.75 : invalid || selected ? 2.5 : 1.2}
                vectorEffect="non-scaling-stroke"
              />
              {!mini && <Edging p={p} spec={spec} id={uid + 'edge' + i} />}
              {!mini && (
                <g textAnchor="middle" fill={ink} pointerEvents="none">
                  {!badgeOnly && (
                    <>
                      <text
                        x={cx}
                        y={cy + (line2 ? -0.05 : 0.33) * font}
                        fontSize={font}
                        fontWeight={rec ? 400 : summary ? 500 : 600}
                      >
                        {rec && fw > unit * (line1.length + 5) * 9 ? num + '  ' : ''}
                        {line1}
                      </text>
                      {line2 && subFont / unit >= 9 && (
                        <text x={cx} y={cy + subFont * 1.35} fontSize={subFont}>
                          {line2}
                        </text>
                      )}
                    </>
                  )}
                  {(badgeOnly || (corner && !rec)) && (
                    <g data-part-number={num}>
                      {!rec && (
                        <rect
                          x={badgeX}
                          y={badgeY}
                          width={badgeW}
                          height={badgeH}
                          rx={badgeSize * 0.27}
                          fill={band}
                          stroke="#52667936"
                          strokeWidth={unit * 0.8}
                        />
                      )}
                      <text
                        x={badgeX + badgeW / 2}
                        y={badgeY + badgeSize * 1.14}
                        fontSize={badgeSize}
                        fontWeight={600}
                        fill={selected ? 'white' : ink}
                      >
                        {num}
                      </text>
                    </g>
                  )}
                  {!badgeOnly && !corner && !rec && (
                    <text
                      x={cx}
                      y={cy - font * 1.18}
                      fontSize={Math.min(badgeSize, fh * 0.16)}
                      fontWeight={600}
                    >
                      {num}
                    </text>
                  )}
                </g>
              )}
            </g>
          )
        })}
        {numbers &&
          b.cuts.map(([x, y, u, v], i) => (
            <text
              key={i}
              x={(x + u) / 2}
              y={(y + v) / 2}
              fill="#7a3214"
              stroke="white"
              paintOrder="stroke"
              strokeWidth={unit * 3}
              fontSize={textUnit * 16}
            >
              {i + 1}
            </text>
          ))}
        {overlay}
      </g>
      <path
        d={border}
        fill="none"
        stroke="#617580"
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      {outer && (
        <g
          fontSize={axisSize}
          fontWeight={500}
          textAnchor="middle"
          fill="var(--ink)"
          pointerEvents="none"
        >
          {([w, h] as const).map((length, i) => {
            const a = axisSize * 0.48,
              y = -pad * 0.46,
              gap = axisSize * 3.6
            if (length < gap * 2) return null
            return (
              <g key={i} transform={i ? 'translate(0 ' + h + ') rotate(-90)' : undefined}>
                <path
                  d={`M0 0 V${y - a * 1.8} M${-a} ${y + a} l${2 * a} ${-2 * a} M0 ${y} H${length / 2 - gap} M${length / 2 + gap} ${y} H${length} M${length} 0 V${y - a * 1.8} M${length - a} ${y + a} l${2 * a} ${-2 * a}`}
                  stroke="var(--ruler)"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                />
                <text x={length / 2} y={y + axisSize * 0.34}>
                  {b.disc ? 'Ø ' : ''}
                  {mm(length)} мм
                </text>
              </g>
            )
          })}
        </g>
      )}
      {interaction}
      {ghost && <SnapGuides guides={ghost.guides} />}
    </svg>
  )
}

export function SnapGuides({ guides }: { guides: SnapGuide[] }) {
  const dots = guides
    .flatMap((g) => g.touches)
    .map(([x, y]) => 'M' + x + ' ' + y + 'h0')
    .join('')
  return (
    <g pointerEvents="none" stroke="#cc2880" strokeWidth="3" strokeLinecap="round">
      {guides.map(({ start, end }, i) => (
        <line
          key={i}
          data-snap-guide=""
          x1={start[0]}
          y1={start[1]}
          x2={end[0]}
          y2={end[1]}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {dots && (
        <>
          <path d={dots} stroke="white" strokeWidth="9" vectorEffect="non-scaling-stroke" />
          <path d={dots} strokeWidth="6" vectorEffect="non-scaling-stroke" data-snap-contacts="" />
        </>
      )}
    </g>
  )
}

export function MapPreview({ s, b, returns }: Pick<DrawingProps, 's' | 'b' | 'returns'>) {
  const pad = Math.max(b.w, b.h) * 0.002
  const { svg, camera, panEvents, zoom, changeZoom, reset } = useDrawingZoom(b.w, b.h, [pad, pad])
  return (
    <>
      <div className="previewScale">
        <button
          aria-label="Уменьшить карту"
          disabled={zoom <= minZoom}
          onClick={() => changeZoom(zoom / 1.5)}
        >
          −
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button
          aria-label="Приблизить карту"
          disabled={zoom >= 16}
          onClick={() => changeZoom(zoom * 1.5)}
        >
          +
        </button>
        <button onClick={reset}>Вписать</button>
      </div>
      <div className="previewCanvas" {...panEvents}>
        <Drawing
          s={s}
          b={b}
          returns={returns}
          tone="summary"
          labels
          svgRef={svg}
          windowBox={camera}
        />
      </div>
    </>
  )
}
