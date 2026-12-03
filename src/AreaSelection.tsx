import type { Paths, Point } from './types'
import { SizeTag, extentText } from './Measures'
import React, { useMemo, useRef, useState } from 'react'
import { box, combine, oval, svgPath } from './contours'
import './editorControls.css'

const polygon = 'Многоугольник',
  lasso = 'Лассо'
const modes = [polygon, lasso, 'Прямоугольник', 'Эллипс'] as const
type Mode = (typeof modes)[number]
type AreaTool = ReturnType<typeof useAreaSelection>
type ViewBox = [number, number, number, number]
type MapEvent = React.PointerEvent<SVGGElement>

export function useAreaSelection(initialActive = false) {
  const [active, setActive] = useState(initialActive),
    [mode, setMode] = useState<Mode>(polygon)
  const [points, setPoints] = useState<Point[]>([]),
    [closed, close] = useState(false)
  function reset() {
    setPoints([])
    close(false)
  }
  function start(firstMode: Mode = polygon) {
    reset()
    setMode(firstMode)
    setActive(true)
  }
  function cancel() {
    reset()
    setActive(false)
  }
  function undoPoint() {
    setPoints((prev) => prev.slice(0, -1))
    close(false)
  }
  const paths = useMemo<Paths>(() => {
    if (mode === polygon || mode === lasso) return points.length >= 3 ? [points] : []
    if (points.length < 2) return []
    const a = points[0],
      b = points[points.length - 1],
      x = Math.min(a[0], b[0]),
      y = Math.min(a[1], b[1]),
      w = Math.abs(b[0] - a[0]),
      h = Math.abs(b[1] - a[1])
    if (!w || !h) return []
    return mode === 'Эллипс' ? oval(x, y, w, h) : box(x, y, w, h)
  }, [mode, points])
  return {
    active,
    start,
    cancel,
    reset,
    undoPoint,
    mode,
    changeMode: (m: Mode) => {
      reset()
      setMode(m)
    },
    points,
    setPoints,
    closed,
    close,
    paths,
  }
}

export function AreaControls({
  tool,
  apply,
  label,
}: {
  tool: AreaTool
  apply: (paths: Paths) => void
  label: string
}) {
  const isPolygon = tool.mode === polygon
  return (
    <div className="areaControls">
      <label>
        Выделение области
        <select
          aria-label="Выделение области"
          value={tool.mode}
          onChange={(e) => tool.changeMode(e.target.value as Mode)}
        >
          {modes.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {isPolygon && (
        <>
          <span className="vertexCount">Вершин · {tool.points.length}</span>
          <button type="button" disabled={!tool.points.length} onClick={tool.undoPoint}>
            Убрать вершину
          </button>
        </>
      )}
      <span className="areaHint">
        {isPolygon
          ? 'Отметьте вершины на карте. Нажмите первую точку для замыкания или примените выделение.'
          : tool.mode === lasso
            ? 'Нажмите и обведите область от руки. Отпустите, чтобы замкнуть контур.'
            : 'Протяните от одного угла области до противоположного.'}
      </span>
      <button
        type="button"
        className="primary"
        disabled={!tool.paths.length || (!tool.closed && !isPolygon)}
        onClick={() => apply(combine(tool.paths, [], 'union', true))}
      >
        {label}
      </button>
      <button type="button" onClick={tool.cancel}>
        Отмена выделения
      </button>
    </div>
  )
}

export function AreaOverlay({
  tool,
  extent,
  readoutExtent = extent,
}: {
  tool: AreaTool
  extent: ViewBox
  readoutExtent?: ViewBox
}) {
  const trace = useRef<{ id: number; points: Point[] } | null>(null),
    [cursor, setCursor] = useState<Point | null>(null)
  const isPolygon = tool.mode === polygon
  function point(e: MapEvent): Point {
    const svg = e.currentTarget.ownerSVGElement,
      pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg!.getScreenCTM()!.inverse())
    return [Math.round(pt.x * 100) / 100, Math.round(pt.y * 100) / 100]
  }
  function down(e: MapEvent) {
    if (!e.isPrimary || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const p = point(e)
    if (isPolygon) {
      if (tool.closed) return
      const first = tool.points[0],
        last = tool.points.at(-1),
        scale = e.currentTarget.getScreenCTM()!.a
      if (tool.points.length >= 3 && Math.hypot(p[0] - first[0], p[1] - first[1]) * scale < 8) {
        tool.close(true)
        setCursor(null)
        return
      }
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) * scale < 1) return
      tool.setPoints((prev) => [...prev, p])
      setCursor(null)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    trace.current = { id: e.pointerId, points: [p] }
    tool.setPoints([p])
    tool.close(false)
  }
  function move(e: MapEvent) {
    if (isPolygon) {
      if (!tool.closed && tool.points.length) setCursor(point(e))
      return
    }
    const d = trace.current
    if (!d || d.id !== e.pointerId) return
    const p = point(e),
      start = d.points[0]
    if (tool.mode === lasso) {
      const last = d.points[d.points.length - 1]
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1 / e.currentTarget.getScreenCTM()!.a) return
      d.points.push(p)
    } else d.points = [start, p]
    tool.setPoints([...d.points])
  }
  function end(e: MapEvent) {
    if (trace.current?.id !== e.pointerId) return
    move(e)
    tool.close(true)
    trace.current = null
  }
  const last = tool.points.at(-1),
    marker = Math.min(readoutExtent[2], readoutExtent[3]) * 0.012
  return (
    <g
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerLeave={() => setCursor(null)}
      onPointerCancel={() => {
        trace.current = null
        tool.reset()
        setCursor(null)
      }}
      onClick={(e) => e.stopPropagation()}
      style={{ cursor: 'crosshair', touchAction: 'none' }}
    >
      <rect x={extent[0]} y={extent[1]} width={extent[2]} height={extent[3]} fill="transparent" />
      <path
        d={svgPath(tool.paths)}
        fill="#ff8d4260"
        stroke="#ad4815"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        fillRule="evenodd"
        pointerEvents="none"
      />
      {!tool.paths.length && (
        <polyline
          points={tool.points.map((p) => p.join(',')).join(' ')}
          fill="none"
          stroke="#ad4815"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      )}
      {isPolygon && (
        <g pointerEvents="none">
          {!tool.closed && last && cursor && (
            <line
              x1={last[0]}
              y1={last[1]}
              x2={cursor[0]}
              y2={cursor[1]}
              stroke="#ad4815"
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {tool.points.map(([x, y], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={i === 0 ? marker : marker * 0.7}
              fill={i === 0 ? 'white' : '#ad4815'}
              stroke="#ad4815"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      )}
      <SizeTag point={last ?? null} text={extentText(tool.paths)} extent={readoutExtent} />
    </g>
  )
}
