import { useId, useLayoutEffect, useRef, useState, useMemo, type PointerEvent } from 'react'
import { outline, svgPath, usableBoundary } from './contours'
import { EdgePicker, edgeOptions } from './OrbitEdges'
import { nearestEdge } from './editorGeometry'
import { svgPoint } from './useWheelZoom'
import { Edging } from './Edging'
import { colors } from './Map'
import { Dimension, DimensionMarkers } from './OrbitDimension'
import type { Measure } from './OrbitDimension'
import type { Board, CalculationInput, PlacedPart, Point } from './types'
import './orbit.css'

type Vertex = [number, number, number]
interface Face {
  vertices: Vertex[]
  fill: string
  depth: number
  kind: 'wall' | 'end'
  part?: PlacedPart
}
interface OrbitProps {
  s: CalculationInput
  b: Board
  angle: number
  tilt: number
  zoom: number
  pan: Point
  canPick: boolean
  fitView: () => void
  labels: boolean
  active?: string | null
  select: (id: string | null) => void
}

// Keep arrows and dimension text legible even for very long stock or narrow viewports.
function useDiagramSize() {
  const ref = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState<Point>([600, 320])
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setSize([width, height])
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  return { ref, size }
}

export function Orbit({
  s,
  b,
  angle,
  tilt,
  zoom,
  pan,
  canPick,
  fitView,
  labels,
  active,
  select,
}: OrbitProps) {
  const uid = useId().replace(/:/g, '')
  const {
    ref,
    size: [screenWidth, screenHeight],
  } = useDiagramSize()
  const [picked, pick] = useState('')
  const [preview, peek] = useState<string | null>(null)
  const press = useRef<{ x: number; y: number; key: string } | null>(null)
  const a = (angle * Math.PI) / 180,
    e = (tilt * Math.PI) / 180
  const ca = Math.cos(a),
    sa = Math.sin(a),
    ce = Math.cos(e),
    se = Math.sin(e)
  const { w, h } = b
  const rim = outline(b)
  const disc = !!b.disc && !b.contour
  const log = s.kind === 'Кругляк' && !disc && !b.contour
  const t = log ? h : Number(s.t)
  const point = ([x, y, z]: Vertex): Point => [ca * x - sa * y, (sa * x + ca * y) * se - z * ce]
  const depth = ([x, y, z]: Vertex) => (sa * x + ca * y) * ce + z * se
  const color = (p: PlacedPart) =>
    colors[
      Math.max(
        0,
        s.parts.findIndex((row) => row.id === p.id),
      ) % colors.length
    ]
  const top = ([x, y]: Point) => point([x, y, t])
  const bottom = ([x, y]: Point) => point([x, y, 0])
  const faces: Face[] = []
  const measures: Measure[] = []
  const corners = rim.flatMap((ring) => ring.flatMap((v) => [bottom(v), top(v)]))
  const min = (axis: 0 | 1) => corners.reduce((v, p) => Math.min(v, p[axis]), Infinity)
  const max = (axis: 0 | 1) => corners.reduce((v, p) => Math.max(v, p[axis]), -Infinity)
  const x = min(0),
    y = min(1),
    width = max(0) - x,
    height = max(1) - y
  const unit =
    Math.max(
      width / Math.max(screenWidth * 0.45, screenWidth - 170),
      height / Math.max(screenHeight * 0.47, screenHeight - 80),
    ) / zoom
  const vw = screenWidth * unit,
    vh = screenHeight * unit
  const center: Point = [x + width / 2, y + height / 2]
  const left = center[0] - vw / 2 - pan[0] * unit,
    topY = center[1] - vh / 2 - pan[1] * unit
  const viewBox = [left, topY, vw, vh].join(' ')

  function face(vertices: Vertex[], fill: string, part?: PlacedPart) {
    faces.push({
      vertices,
      fill,
      part,
      kind: 'wall',
      depth: vertices.reduce((v, p) => v + depth(p), 0) / vertices.length,
    })
  }
  if (log) {
    const n = 48,
      r = h / 2
    const ring = (x: number, i: number): Vertex => [
      x,
      r * (1 + Math.cos((i * 2 * Math.PI) / n)),
      r * (1 + Math.sin((i * 2 * Math.PI) / n)),
    ]
    const stations = [...new Set([0, ...b.parts.flatMap((p) => [p.x, p.x + p.w]), w])].sort(
      (a, b) => a - b,
    )
    for (let j = 1; j < stations.length; j++) {
      const l = stations[j - 1],
        right = stations[j]
      const p = b.parts.find((p) => p.x < right && p.x + p.w > l)
      for (let i = 0; i < n; i++) {
        const theta = ((i + 0.5) * 2 * Math.PI) / n
        if (Math.cos(theta) * ca * ce + Math.sin(theta) * se < 0) continue
        const light = Math.sin(theta) * 0.7 - Math.cos(theta) * sa * 0.3
        const fill = p ? color(p) : `hsl(80 23% ${66 + light * 12}%)`
        face([ring(l, i), ring(right, i), ring(right, i + 1), ring(l, i + 1)], fill, p)
      }
    }
    const end = sa >= 0 ? w : 0
    for (const x of [0, w])
      faces.push({
        vertices: Array.from({ length: n }, (_, i) => ring(x, i)),
        fill: '#d2b798',
        depth: x === end ? Infinity : -Infinity,
        kind: 'end',
      })
    // The lower silhouette is a generator parallel to the log axis.
    const side = ca >= 0 ? 1 : -1
    const ry = side * se,
      rz = -side * ca * ce,
      radiusScale = r / Math.hypot(ry, rz)
    const y = r + ry * radiusScale,
      z = r + rz * radiusScale
    measures.push({
      kind: 'length',
      title: 'Длина',
      value: w,
      from: point([0, y, z]),
      to: point([w, y, z]),
      offset: 19,
    })
    const capSide = (end === w ? ca : -ca) >= 0 ? 1 : -1
    measures.push({
      kind: 'diameter',
      title: 'Диаметр сечения',
      value: h,
      from: point([end, r, 0]),
      to: point([end, r, h]),
      offset: 14 + (r * Math.abs(sa)) / unit,
      outward: [capSide, 0],
    })
  } else {
    for (const ring of rim) {
      for (let i = 0; i < ring.length; i++) {
        const u = ring[i],
          v = ring[(i + 1) % ring.length]
        const dx = v[0] - u[0],
          dy = v[1] - u[1],
          length = Math.hypot(dx, dy)
        if (!length) continue
        const light = (dy * ca + dx * sa) / length
        face(
          [
            [...u, 0],
            [...v, 0],
            [...v, t],
            [...u, t],
          ],
          `hsl(34 24% ${63 + 7 * light}%)`,
        )
      }
    }
    if (disc) {
      // A diameter parallel to the screen crosses the physical disc centre at every angle.
      const r = w / 2
      measures.push({
        kind: 'diameter',
        title: 'Диаметр пластины',
        value: w,
        from: top([r - r * ca, r + r * sa]),
        to: top([r + r * ca, r - r * sa]),
        offset: 0,
        outward: [0, -1],
      })
    } else {
      const nearX = sa >= 0 ? w : 0,
        nearY = ca >= 0 ? h : 0
      // Extension lines start at the outermost material, including for a chamfered corner.
      const vertices = rim.flat()
      function extremity(axis: 0 | 1, maximize: boolean, facing: number): Point {
        const other = axis === 0 ? 1 : 0
        return vertices.reduce((best, p) => {
          const delta = (p[axis] - best[axis]) * (maximize ? 1 : -1)
          return delta > 1e-8 ||
            (Math.abs(delta) < 1e-8 && Math.abs(p[other] - facing) < Math.abs(best[other] - facing))
            ? p
            : best
        })
      }
      measures.push(
        {
          kind: 'length',
          title: 'Длина',
          value: w,
          from: bottom([0, nearY]),
          to: bottom([w, nearY]),
          witnesses: [bottom(extremity(0, false, nearY)), bottom(extremity(0, true, nearY))],
          offset: 20,
        },
        {
          kind: 'width',
          title: 'Ширина',
          value: h,
          from: bottom([nearX, 0]),
          to: bottom([nearX, h]),
          witnesses: [bottom(extremity(1, false, nearX)), bottom(extremity(1, true, nearX))],
          offset: 20,
        },
      )
    }
    const right = rim.flat().reduce((best, p) => (top(p)[0] > top(best)[0] ? p : best))
    measures.push({
      kind: 'thickness',
      title: 'Толщина',
      value: t,
      from: bottom(right),
      to: top(right),
      offset: 18,
      outward: [1, 0],
    })
  }

  const edges = useMemo(() => (b.contour?.length ? edgeOptions(rim) : []), [rim, b.contour])
  const shown = preview ?? picked
  const side = edges.find((edge) => edge.key === shown)
  const projected = edges.length ? rim.map((r) => r.map(top)) : []
  const ring = side && projected[side.loop]
  const edge = side &&
    ring && {
      kind: 'edge' as const,
      title: side.title,
      value: side.length,
      from: ring[side.index],
      to: ring[(side.index + 1) % ring.length],
      offset: 18,
    }
  if (edge) measures.push(edge)
  const outside =
    edge &&
    [edge.from, edge.to].some(([u, v]) => u < left || u > left + vw || v < topY || v > topY + vh)
  const insetPad = Math.max(width, height) * 0.06
  function keyAt(event: PointerEvent<SVGSVGElement>) {
    if (!canPick || !edges.length) return null
    const hit = nearestEdge(projected, svgPoint(event.currentTarget, event), 7 * unit)
    return hit ? hit.ring + '/' + hit.index : null
  }
  function hover(event: PointerEvent<SVGSVGElement>) {
    if (event.buttons || event.pointerType === 'touch') {
      const d = press.current
      if (d && Math.hypot(event.clientX - d.x, event.clientY - d.y) >= 4) press.current = null
      peek(null)
      return
    }
    peek(keyAt(event))
  }
  function start(event: PointerEvent<SVGSVGElement>) {
    const key = keyAt(event)
    press.current = key && event.button === 0 ? { key, x: event.clientX, y: event.clientY } : null
  }
  function finish(event: PointerEvent<SVGSVGElement>) {
    const d = press.current
    press.current = null
    if (d && Math.hypot(d.x - event.clientX, d.y - event.clientY) < 4) {
      pick(d.key)
      peek(null)
    }
  }
  const matrix = `matrix(${ca} ${sa * se} ${-sa} ${ca * se} 0 ${-t * ce})`
  return (
    <div className="orbitScene">
      <svg
        ref={ref}
        className="drawing"
        aria-label="Объёмный вид заготовки"
        role="img"
        viewBox={viewBox}
        style={{ cursor: preview ? 'pointer' : undefined }}
        onPointerDown={start}
        onPointerMove={hover}
        onPointerUp={finish}
        onPointerLeave={() => peek(null)}
        onPointerCancel={() => {
          press.current = null
          peek(null)
        }}
      >
        <DimensionMarkers uid={uid} unit={unit} />
        {faces
          .sort((a, b) => a.depth - b.depth)
          .map((f, i) => (
            <polygon
              key={i}
              data-face={f.kind}
              points={f.vertices.map((v) => point(v).join(',')).join(' ')}
              fill={f.fill}
              stroke={f.kind === 'end' ? '#675846' : f.fill}
              strokeWidth={f.kind === 'end' ? 1 : 0.6}
              vectorEffect="non-scaling-stroke"
              onMouseEnter={() => select(f.part?.id ?? null)}
              onMouseLeave={() => select(null)}
            />
          ))}
        {!log && (
          <g transform={matrix}>
            <path
              data-face="top"
              d={svgPath(rim)}
              fill="#c4b197"
              fillRule="evenodd"
              stroke="#756b5b"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <path d={svgPath(usableBoundary(s, b))} fill="#d3dfbd" fillRule="evenodd" />
            {b.parts.map((p) => (
              <g key={p.uid} onMouseEnter={() => select(p.id)} onMouseLeave={() => select(null)}>
                <path
                  d={svgPath(outline(p))}
                  fill="none"
                  stroke="#ad9374"
                  strokeWidth={2 * Number(s.k)}
                />
                <path
                  d={svgPath(outline(p))}
                  fill={color(p)}
                  fillRule="evenodd"
                  stroke={active === p.id ? '#0069bc' : '#5a6d75'}
                  vectorEffect="non-scaling-stroke"
                />
                <Edging
                  p={p}
                  spec={s.parts.find((row) => row.id === p.id)}
                  id={uid + p.uid.replace(/[^a-z0-9]/gi, '')}
                />
              </g>
            ))}
          </g>
        )}
        {labels &&
          b.parts.map((p) => {
            const [px, py] = point([p.x + p.w / 2, p.y + p.h / 2, t])
            return (
              <text
                key={p.uid}
                x={px}
                y={py}
                textAnchor="middle"
                fill="#203341"
                fontSize={Math.min(p.w / 8, p.h / 5, width * 0.018)}
              >
                {p.label}
              </text>
            )
          })}
        {edge && ring && (
          <g
            data-active-edge={shown}
            data-preview={preview !== null}
            pointerEvents="none"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d={svgPath([ring])}
              stroke="#1765ad"
              strokeWidth="1.8"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={edge.from[0]}
              y1={edge.from[1]}
              x2={edge.to[0]}
              y2={edge.to[1]}
              stroke="white"
              strokeWidth="7"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={edge.from[0]}
              y1={edge.from[1]}
              x2={edge.to[0]}
              y2={edge.to[1]}
              stroke="currentColor"
              strokeWidth="4"
              vectorEffect="non-scaling-stroke"
            />
            {[edge.from, edge.to].map(([x, y], i) => (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={4 * unit}
                fill="white"
                stroke="currentColor"
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        )}
        {measures.map((m) => (
          <Dimension key={m.kind} measure={m} center={center} unit={unit} uid={uid} />
        ))}
      </svg>
      {edge && outside && (
        <button
          className="edgeOverview"
          title="Показать всю заготовку"
          aria-label="Показать всю заготовку"
          onClick={fitView}
        >
          <svg
            aria-hidden="true"
            viewBox={[x - insetPad, y - insetPad, width + insetPad * 2, height + insetPad * 2].join(
              ' ',
            )}
          >
            <path
              d={svgPath(projected)}
              fill="#d3dfbd"
              fillRule="evenodd"
              stroke="#847862"
              vectorEffect="non-scaling-stroke"
            />
            <rect
              x={left}
              y={topY}
              width={vw}
              height={vh}
              fill="#ffffff52"
              stroke="var(--link)"
              strokeDasharray="3 2"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={edge.from[0]}
              y1={edge.from[1]}
              x2={edge.to[0]}
              y2={edge.to[1]}
              stroke={preview !== null ? '#bd2166' : '#155e9d'}
              vectorEffect="non-scaling-stroke"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
          Вся заготовка
        </button>
      )}
      {edges.length > 0 && (
        <EdgePicker edges={edges} value={picked} shown={shown} preview={peek} pick={pick} />
      )}
    </div>
  )
}
