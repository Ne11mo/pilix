import type { Point } from './types'
import { millimeters } from './Measures'

export interface Measure {
  kind: 'length' | 'width' | 'thickness' | 'diameter' | 'edge'
  title: string
  value: number
  from: Point
  to: Point
  // Optional witness points lie on the actual material when its corners are cut off.
  witnesses?: [Point, Point]
  offset: number
  outward?: Point
}

export function Dimension({
  measure,
  center,
  unit,
  uid,
}: {
  measure: Measure
  center: Point
  unit: number
  uid: string
}) {
  const { from, to, kind, value, offset, title, witnesses = [from, to] } = measure
  const dx = to[0] - from[0],
    dy = to[1] - from[1]
  const span = Math.hypot(dx, dy)
  if (span < 1e-8) return null
  const tx = dx / span,
    ty = dy / span
  const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
  const facing = measure.outward ?? [middle[0] - center[0], middle[1] - center[1]]
  const side = -ty * facing[0] + tx * facing[1] >= 0 ? 1 : -1
  const nx = -ty * side,
    ny = tx * side
  const shift = (p: Point, by: number): Point => [p[0] + nx * by * unit, p[1] + ny * by * unit]
  const [a, b] = [shift(from, offset), shift(to, offset)]
  const short = span < 20 * unit
  const arrow = `url(#${uid}-${short ? 'out' : 'in'})`
  const at = shift(middle, offset + 10)
  const label = (kind === 'diameter' ? 'Ø ' : '') + millimeters(value) + ' мм'
  const anchor = Math.abs(nx) > 0.8 ? (nx > 0 ? 'start' : 'end') : 'middle'
  return (
    <g
      className="orbitDimension"
      data-dimension={kind}
      aria-label={`${title} ${label}`}
      pointerEvents="none"
    >
      <title>
        {title} {label}
      </title>
      {!!offset &&
        [a, b].map((p, i) => (
          <line
            key={i}
            className="orbitWitness"
            x1={witnesses[i][0]}
            y1={witnesses[i][1]}
            x2={p[0] + nx * 4 * unit}
            y2={p[1] + ny * 4 * unit}
          />
        ))}
      {short && (
        <line
          x1={a[0] - tx * 11 * unit}
          y1={a[1] - ty * 11 * unit}
          x2={b[0] + tx * 11 * unit}
          y2={b[1] + ty * 11 * unit}
        />
      )}
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} markerStart={arrow} markerEnd={arrow} />
      <text
        x={at[0]}
        y={at[1]}
        textAnchor={anchor}
        dominantBaseline="central"
        fontSize={12 * unit}
        strokeWidth={4 * unit}
      >
        {label}
      </text>
    </g>
  )
}

export function DimensionMarkers({ uid, unit }: { uid: string; unit: number }) {
  return (
    <defs>
      {(['in', 'out'] as const).map((direction) => (
        <marker
          key={direction}
          id={`${uid}-${direction}`}
          markerUnits="userSpaceOnUse"
          markerWidth={7 * unit}
          markerHeight={6 * unit}
          refX={direction === 'in' ? 7 : 0}
          refY="3"
          viewBox="0 0 7 6"
          orient="auto-start-reverse"
        >
          <path d={direction === 'in' ? 'M0 0L7 3L0 6Z' : 'M7 0L0 3L7 6Z'} fill="var(--ink)" />
        </marker>
      ))}
    </defs>
  )
}
