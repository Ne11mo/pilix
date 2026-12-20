import type { Board, Paths, Point, Rect } from './types'
import { errorMessage } from './types'
import type { OutlineShape } from './contours'
import { SizeTag, measureText, extentText } from './Measures'
import { useAreaSelection, AreaOverlay, AreaControls } from './AreaSelection'
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  area,
  bounds,
  box,
  combine,
  components,
  grow,
  normalized,
  outline,
  oval,
  signed,
  svgPath,
} from './contours'
import { useDrawingZoom, minZoom, svgPoint } from './useWheelZoom'
import { nearestEdge } from './editorGeometry'
import { readSVG } from './vectorImport'
import { readCADFile } from './cadImport'
import { Scissors } from 'lucide-react'

const modes = ['Выбрать', 'Прямоугольник', 'Окружность', 'Эллипс', 'Многоугольник']
type DragAction = 'move' | 'scale' | 'rotate' | 'node'
interface Drag {
  ring: number
  action: DragAction
  idx: number | null
  indices: number[]
  start: Point
  bb: Rect
  degrees?: number
  inserted?: Paths
}
type VectorShape = Rect & { contour: Paths; shape: 'Контур' }
interface VectorProps {
  initial?: OutlineShape
  initialPaths?: Paths
  cutOnly?: boolean
  boardView?: Board & { available: Paths[] }
  kerf?: number
  applyLabel?: string
  apply: (shape: VectorShape) => void | Promise<void>
  cancel?: () => void
}
// A newly split straight edge has a collinear vertex until the user drags it.
const editPaths = (a: Paths, b: Paths = [], op: 'difference' | 'union' = 'union') =>
  combine(a, b, op, false, true)
const pathAt = (paths: Paths, i: number, fn: (point: Point, index: number) => Point) =>
  paths.map((r, j) => (i === j ? r.map(fn) : r))
export function Vector({
  initial,
  initialPaths,
  cutOnly = false,
  apply,
  cancel,
  boardView,
  kerf = 0,
  applyLabel = 'Применить контур',
}: VectorProps) {
  const [paths, Paths] = useState<Paths>(() =>
    initialPaths
      ? editPaths(initialPaths)
      : initial
        ? editPaths(outline({ ...initial, x: 0, y: 0 }))
        : [],
  )
  const [saving, setSaving] = useState(false)
  const [tool, Tool] = useState(initial || initialPaths?.length ? 'Выбрать' : 'Прямоугольник'),
    [points, Points] = useState<Point[]>([]),
    [op, Op] = useState<'union' | 'difference'>('union'),
    [hist, Hist] = useState<Paths[]>([]),
    [err, E] = useState('')
  const [width, W] = useState(boardView?.w || Number(initial?.w) || 500),
    [height, H] = useState(boardView?.h || Number(initial?.h) || 350)
  const [hand, Hand] = useState(false)
  const {
    svg: ref,
    zoom: lens,
    camera,
    reset,
    changeZoom,
    panEvents,
  } = useDrawingZoom(width, height, [width * 0.08, height * 0.08])
  const [, , vw, vh] = camera
  const [canvas, resize] = useState<Point>([840, 420])
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect
      if (w > 0 && h > 0) resize([w, h])
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [ref])
  const [selected, Select] = useState<number | null>(null),
    [preview, Preview] = useState<Paths | null>(null),
    [cursor, Cursor] = useState<Point | null>(null)
  const [dimA, DA] = useState(''),
    [dimB, DB] = useState('')
  const cut = useAreaSelection(cutOnly),
    [turn, Turn] = useState('0')
  const drag = useRef<Drag | null>(null),
    frame = useRef(0)
  const groups = useMemo(() => components(paths, true), [paths])
  const [marker, mark] = useState<Point | null>(null)
  const [activeNode, setActiveNode] = useState<number | null>(null)
  const displayed = preview || paths
  const round = (n: number) => Math.round(n * 100) / 100
  function save(next: Paths, ring: number | null = null, node: number | null = null) {
    Hist((h) => [...h.slice(-29), paths])
    Paths(next)
    Points([])
    Preview(null)
    Cursor(null)
    Select(ring)
    setActiveNode(node)
    mark(null)
    E('')
  }
  function append(r: Paths) {
    const region = combine(r, [], 'union', true)
    if (op === 'difference') cutRegion(region)
    else save(editPaths(paths, region))
  }
  function coord(e: React.PointerEvent<SVGElement>): Point {
    const [x, y] = svgPoint(ref.current!, e)
    return [round(x), round(y)]
  }
  function snapped(q: Point) {
    const tolerance = 7 / ref.current!.getScreenCTM()!.a
    let dist = tolerance,
      best = q
    for (const ring of [...paths, points])
      for (const p of ring) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1])
        if (d < dist) {
          dist = d
          best = p
        }
      }
    return best
  }
  function primitive(a: Point, b: Point) {
    if (tool === 'Окружность') {
      const r = Math.hypot(a[0] - b[0], a[1] - b[1])
      return oval(a[0] - r, a[1] - r, 2 * r, 2 * r)
    }
    const x = Math.min(a[0], b[0]),
      y = Math.min(a[1], b[1]),
      w = Math.abs(a[0] - b[0]),
      h = Math.abs(a[1] - b[1])
    return tool === 'Эллипс' ? oval(x, y, w, h) : box(x, y, w, h)
  }
  function exact() {
    const a = Number(dimA.replace(',', '.')),
      b = Number(dimB.replace(',', '.'))
    if (
      !dimA.trim() ||
      !Number.isFinite(a) ||
      (tool !== 'Окружность' && (!dimB.trim() || !Number.isFinite(b)))
    ) {
      E('Введите размеры в миллиметрах.')
      return
    }
    if (tool === 'Многоугольник') {
      Points([...points, [a, b]])
      Cursor(null)
      E('')
      return
    }
    if (a <= 0 || (tool !== 'Окружность' && b <= 0)) {
      E('Размеры должны быть положительными.')
      return
    }
    const [x, y] = points[0] || (tool === 'Окружность' ? [a / 2, a / 2] : [0, 0])
    append(
      tool === 'Окружность'
        ? oval(x - a / 2, y - a / 2, a, a)
        : tool === 'Эллипс'
          ? oval(x, y, a, b)
          : box(x, y, a, b),
    )
  }
  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (cut.active) return
    if (tool === 'Выбрать') {
      Select(null)
      return
    }
    const q = snapped(coord(e))
    if (tool === 'Многоугольник' && points.length >= 3 && q === points[0]) {
      append([points])
      return
    }
    if (!points.length || tool === 'Многоугольник') {
      Points([...points, q])
      return
    }
    const shape = primitive(points[0], q)
    if (area(shape) > 0.01) append(shape)
  }
  function begin(
    e: React.PointerEvent<SVGElement>,
    ring: number,
    action: DragAction,
    idx: number | null = null,
    indices = [ring],
  ) {
    if (tool !== 'Выбрать' || e.button !== 0 || drag.current) return
    e.stopPropagation()
    mark(null)
    setActiveNode(idx)
    Select(ring)
    ref.current!.setPointerCapture(e.pointerId)
    const gesture: Drag = {
      ring,
      action,
      idx,
      indices,
      start: coord(e),
      bb: bounds(indices.map((i) => paths[i])),
    }
    drag.current = gesture
    return gesture
  }
  function edgeAt(e: React.PointerEvent<SVGPathElement>) {
    const scale = ref.current!.getScreenCTM()!.a
    const hit = nearestEdge(paths, coord(e), 7 / scale)
    if (!hit) return null
    const { ring, index, point } = hit
    const r = paths[ring]
    // A click near an existing node should grab it, not leave a sliver.
    const next = (index + 1) % r.length
    const distance = (i: number) => Math.hypot(r[i][0] - point[0], r[i][1] - point[1])
    const near = distance(index) < distance(next) ? index : next
    const existing = distance(near) <= Math.max(0.01, 4 / scale)
    return { ring, idx: existing ? near : index + 1, point: existing ? r[near] : point, existing }
  }
  function splitEdge(e: React.PointerEvent<SVGPathElement>) {
    const hit = edgeAt(e)
    if (!hit || e.button !== 0 || drag.current) return
    const { ring, idx, point, existing } = hit
    const gesture = begin(e, ring, 'node', idx)
    if (existing || !gesture) return
    const inserted = paths.slice()
    const r = paths[ring].slice()
    r.splice(idx, 0, [round(point[0]), round(point[1])])
    inserted[ring] = r
    gesture.inserted = inserted
    Preview(inserted)
  }
  function transform(d: Drag, q: Point): Paths {
    const [dx, dy] = q.map((v, i) => v - d.start[i])
    if (d.action === 'rotate') {
      const cx = d.bb.x + d.bb.w / 2,
        cy = d.bb.y + d.bb.h / 2,
        t = Math.atan2(q[1] - cy, q[0] - cx) - Math.atan2(d.start[1] - cy, d.start[0] - cx)
      d.degrees = round((t * 180) / Math.PI)
      return paths.map((r, i) =>
        d.indices.includes(i)
          ? r.map(([x, y]) => [
              round(cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t)),
              round(cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)),
            ])
          : r,
      )
    }
    if (d.action === 'node')
      return pathAt(d.inserted || paths, d.ring, (p, j) => (j === d.idx ? q : p))
    if (d.action === 'move')
      return paths.map((r, i) =>
        d.indices.includes(i) ? r.map(([x, y]) => [round(x + dx), round(y + dy)]) : r,
      )
    const b = d.bb,
      sx = Math.max(0.001, 1 + dx / b.w),
      sy = Math.max(0.001, 1 + dy / b.h)
    return paths.map((r, i) =>
      d.indices.includes(i)
        ? r.map(([x, y]) => [round(b.x + (x - b.x) * sx), round(b.y + (y - b.y) * sy)])
        : r,
    )
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    if (cut.active) return
    const q = coord(e),
      d = drag.current
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      if (d && drag.current === d) {
        Preview(d.inserted && !dragged(d, q) ? d.inserted : transform(d, q))
      } else if (points.length) Cursor(snapped(q))
    })
  }
  function dragged(d: Drag, q: Point) {
    return (
      Math.hypot(q[0] - d.start[0], q[1] - d.start[1]) >
      (d.action === 'node' ? 2 / ref.current!.getScreenCTM()!.a : 0.015)
    )
  }
  function end(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current
    drag.current = null
    cancelAnimationFrame(frame.current)
    if (!d) return
    const q = coord(e)
    if (dragged(d, q)) {
      const edited = transform(d, q)
      const next =
        signed(paths[d.ring]) < 0
          ? editPaths(
              paths.filter((_, i) => i !== d.ring),
              [edited[d.ring]],
              'difference',
            )
          : editPaths(edited)
      if (next.length) {
        const i =
          d.action === 'node'
            ? next.findIndex((r) => r.some(([x, y]) => x === q[0] && y === q[1]))
            : -1
        if (i >= 0)
          save(
            next,
            i,
            next[i].findIndex(([x, y]) => x === q[0] && y === q[1]),
          )
        else save(next)
      } else {
        Preview(null)
        E('Изменение убирает весь материал.')
      }
    } else if (d.inserted) save(d.inserted, d.ring, d.idx)
    else Preview(null)
  }
  const ringIndex = (r: Point[]) =>
    paths.findIndex(
      (path) => path.length === r.length && path.some(([x, y]) => x === r[0][0] && y === r[0][1]),
    )
  const extrema = (r: Point[]) => {
    const values = [Infinity, -Infinity, Infinity, -Infinity],
      ids = [0, 0, 0, 0]
    r.forEach(([x, y], j) => {
      for (const [k, v] of [x, x, y, y].entries())
        if (k % 2 ? v > values[k] : v < values[k]) {
          values[k] = v
          ids[k] = j
        }
    })
    return new Set(ids)
  }
  const groupFor = (i: number) => groups.find((g) => g.some((r) => ringIndex(r) === i))
  const indices = (i: number) => {
    const g = groupFor(i)
    return g && ringIndex(g[0]) === i ? g.map(ringIndex) : [i]
  }
  const ring = selected === null ? undefined : displayed[selected],
    extreme = ring ? extrema(ring) : new Set(),
    bb = selected !== null && ring && bounds(indices(selected).map((i) => displayed[i])),
    rad = 7.5 * Math.max(vw / canvas[0], vh / canvas[1])
  function cutRegion(region: Paths) {
    const result = editPaths(paths, grow(region, kerf), 'difference')
    if (Math.abs(area(paths) - area(result)) < 0.01) {
      E('Выделите участок с материалом.')
      return
    }
    if (!result.length) {
      E('Выделение удаляет всю фигуру. Уменьшите область.')
      return
    }
    save(result)
    cut.cancel()
  }
  function rotateSelected() {
    if (selected === null || !ring || !turn.trim() || !Number.isFinite(+turn)) return
    const ids = indices(selected),
      b = bounds(ids.map((i) => paths[i])),
      cx = b.x + b.w / 2,
      cy = b.y + b.h / 2,
      t = (Number(turn) * Math.PI) / 180
    const rotated: Paths = paths.map((r, i) =>
      ids.includes(i)
        ? r.map(([x, y]) => [
            cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t),
            cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t),
          ])
        : r,
    )
    const next =
      signed(paths[selected]) < 0
        ? editPaths(
            paths.filter((_, i) => i !== selected),
            [rotated[selected]],
            'difference',
          )
        : editPaths(rotated)
    if (next.length) save(next)
    Turn('0')
  }
  function undo() {
    if (points.length) {
      Points(points.slice(0, -1))
      return
    }
    if (!hist.length) return
    Paths(hist[hist.length - 1])
    Hist(hist.slice(0, -1))
    Select(null)
  }
  return (
    <div className="vector">
      {!cutOnly && <h3>Редактор контура</h3>}
      {!cut.active && (
        <button
          type="button"
          className="cutoutStart"
          disabled={!paths.length}
          onClick={() => {
            Points([])
            Cursor(null)
            Select(null)
            Hand(false)
            cut.start()
            E('')
          }}
        >
          <Scissors size={15} />
          Нарисовать вырез на контуре
        </button>
      )}
      {cut.active && <AreaControls tool={cut} label="Вырезать выделенное" apply={cutRegion} />}
      {!cutOnly && (
        <div className="vectorTools" hidden={cut.active}>
          <select
            aria-label="Инструмент фигуры"
            value={tool}
            onChange={(e) => {
              Tool(e.target.value)
              Points([])
              Cursor(null)
              Select(null)
            }}
          >
            {modes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {tool !== 'Выбрать' && (
            <select
              aria-label="Операция с материалом"
              value={op}
              onChange={(e) => Op(e.target.value === 'difference' ? 'difference' : 'union')}
            >
              <option value="union">Добавить материал</option>
              <option value="difference">Вырезать отверстие</option>
            </select>
          )}
          <button type="button" disabled={!hist.length && !points.length} onClick={undo}>
            Отменить шаг
          </button>
        </div>
      )}
      {cutOnly && hist.length > 0 && !cut.active && (
        <button type="button" onClick={undo}>
          Отменить вырез
        </button>
      )}
      <p hidden={cut.active || cutOnly}>
        {tool === 'Выбрать'
          ? 'Нажмите на ребро, чтобы добавить точку. Тяните за точку, чтобы изменить контур, за заливку — чтобы переместить фигуру.'
          : tool === 'Окружность'
            ? 'Укажите центр, затем точку на окружности.'
            : tool === 'Многоугольник'
              ? 'Укажите вершины. Нажмите первую точку, чтобы замкнуть контур.'
              : 'Отметьте два противоположных угла. Близкие вершины притягиваются.'}
      </p>
      <div className="receiptTools">
        <button
          type="button"
          aria-label="Уменьшить векторную карту"
          disabled={lens <= minZoom}
          onClick={() => changeZoom(lens / 1.5)}
        >
          −
        </button>
        <span>{Math.round(lens * 100)}%</span>
        <button
          type="button"
          aria-label="Увеличить векторную карту"
          disabled={lens >= 16}
          onClick={() => changeZoom(lens * 1.5)}
        >
          +
        </button>
        <button type="button" aria-pressed={hand} onClick={() => Hand(!hand)}>
          Рука
        </button>
        <button type="button" onClick={reset}>
          Вписать
        </button>
      </div>
      <svg
        ref={ref}
        className="vectorCanvas"
        {...(hand ? panEvents : {})}
        style={{ touchAction: 'none', cursor: hand ? 'grab' : undefined }}
        viewBox={camera.join(' ')}
        onPointerDown={cutOnly ? undefined : down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={() => {
          drag.current = null
          Preview(null)
          cancelAnimationFrame(frame.current)
        }}
      >
        {boardView && (
          <g pointerEvents="none">
            <path d={svgPath(outline(boardView))} fill="#b9a78b" fillRule="evenodd" />
            {boardView.available.map((r, i) => (
              <path key={i} d={svgPath(r)} fill="#d3dfbd" fillRule="evenodd" />
            ))}
            {boardView.parts.map((p) => (
              <path key={p.uid} d={svgPath(outline(p))} fill="#91a7b3" fillRule="evenodd" />
            ))}
          </g>
        )}
        <path
          d={svgPath(displayed)}
          fill="#91bfc5"
          fillRule="evenodd"
          stroke="#30495d"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
        {!cutOnly &&
          !hand &&
          !cut.active &&
          tool === 'Выбрать' &&
          !preview &&
          groups.map((g, i) => (
            <g key={i}>
              <path
                data-object={i}
                d={svgPath(g)}
                fill="transparent"
                fillRule="evenodd"
                onPointerDown={(e) => begin(e, ringIndex(g[0]), 'move', null, g.map(ringIndex))}
              />
              {g.slice(1).map((hole, j) => (
                <path
                  key={j}
                  d={svgPath([hole])}
                  strokeDasharray="4 4"
                  stroke="#765338"
                  strokeWidth="2"
                  fill="transparent"
                  vectorEffect="non-scaling-stroke"
                  onPointerDown={(e) => begin(e, ringIndex(hole), 'move')}
                />
              ))}
            </g>
          ))}
        {!cutOnly && !cut.active && !hand && tool === 'Выбрать' && !preview && (
          <>
            <path
              data-vector-edges=""
              d={svgPath(paths)}
              fill="none"
              stroke="transparent"
              strokeWidth="12"
              vectorEffect="non-scaling-stroke"
              pointerEvents="stroke"
              style={{ cursor: 'copy' }}
              onPointerMove={(e) => mark(edgeAt(e)?.point ?? null)}
              onPointerLeave={() => mark(null)}
              onPointerDown={splitEdge}
            />
            {marker && (
              <circle
                data-edge-preview=""
                cx={marker[0]}
                cy={marker[1]}
                r={rad * 0.68}
                fill="#1765ad"
                stroke="white"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}
          </>
        )}
        {!hand && !cut.active && tool === 'Выбрать' && selected !== null && bb && ring && (
          <g>
            <rect
              x={bb.x}
              y={bb.y}
              width={bb.w}
              height={bb.h}
              fill="none"
              stroke="#125b9a"
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
            {ring.map(
              ([x, y], j) =>
                (j === activeNode ||
                  extreme.has(j) ||
                  j % Math.max(1, Math.ceil(ring.length / (64 * Math.max(lens, 1)))) === 0) && (
                  <circle
                    key={j}
                    data-node={j}
                    cx={x}
                    cy={y}
                    r={rad * 0.67}
                    fill={j === activeNode ? '#1765ad' : 'white'}
                    stroke={j === activeNode ? 'white' : '#20577a'}
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                    onPointerDown={(e) => begin(e, selected, 'node', j)}
                  />
                ),
            )}
            <rect
              aria-label="Изменить размер"
              x={bb.x + bb.w + rad * 0.35}
              y={bb.y + bb.h + rad * 0.35}
              width={rad * 1.3}
              height={rad * 1.3}
              fill="#174e86"
              onPointerDown={(e) => begin(e, selected, 'scale', null, indices(selected))}
            />
            <line
              x1={bb.x + bb.w / 2}
              x2={bb.x + bb.w / 2}
              y1={bb.y}
              y2={bb.y - rad * 2.7}
              stroke="#174e86"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
            <circle
              data-vector-turn=""
              aria-label="Ручка поворота контура"
              cx={bb.x + bb.w / 2}
              cy={bb.y - rad * 2.7}
              r={rad * 0.9}
              fill="white"
              stroke="#174e86"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              style={{ cursor: 'grab' }}
              onPointerDown={(e) => begin(e, selected, 'rotate', null, indices(selected))}
            />
          </g>
        )}
        {tool !== 'Выбрать' &&
          paths.flatMap((r, i) =>
            r
              .filter((_, j) => j % Math.max(1, Math.ceil(r.length / 18)) === 0)
              .map(([x, y], j) => (
                <circle
                  key={i + '-' + j}
                  cx={x}
                  cy={y}
                  r={rad * 0.35}
                  fill="#32596b"
                  pointerEvents="none"
                />
              )),
          )}
        {points.length > 0 && cursor && tool !== 'Многоугольник' && (
          <path d={svgPath(primitive(points[0], cursor))} fill="#ffc58155" stroke="#b65c19" />
        )}
        <polyline
          points={[...points, ...(tool === 'Многоугольник' && cursor ? [cursor] : [])]
            .map((p) => p.join(','))
            .join(' ')}
          fill="none"
          stroke="#b65c19"
        />
        {points.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={rad * 0.7} fill="#b5501e" />
        ))}
        <SizeTag
          point={cursor || points.at(-1) || null}
          extent={camera}
          text={
            !cut.active && points.length && cursor ? measureText(tool, points.at(-1), cursor) : ''
          }
        />
        {selected != null && bb && (
          <SizeTag
            point={[bb.x + bb.w, bb.y]}
            extent={camera}
            text={
              drag.current?.action === 'rotate'
                ? String(drag.current.degrees ?? 0) + '°'
                : extentText(displayed.filter((_, i) => indices(selected).includes(i)))
            }
          />
        )}
        {cut.active && (
          <AreaOverlay
            tool={cut}
            extent={[camera[0] - vw, camera[1] - vh, 3 * vw, 3 * vh]}
            readoutExtent={camera}
          />
        )}
      </svg>
      {ring && !cut.active && (
        <div className="vectorTools">
          <label>
            Повернуть выбранную фигуру, °
            <input type="number" step="0.01" value={turn} onChange={(e) => Turn(e.target.value)} />
          </label>
          <button type="button" onClick={rotateSelected}>
            Повернуть фигуру
          </button>
        </div>
      )}
      {!cut.active && tool === 'Многоугольник' && (
        <button type="button" disabled={points.length < 3} onClick={() => append([points])}>
          Замкнуть контур
        </button>
      )}
      {!cut.active && tool !== 'Выбрать' && (
        <div className="exactSize" title="Размеры отсчитываются от первой указанной точки.">
          <label>
            {tool === 'Многоугольник'
              ? 'X вершины, мм'
              : tool === 'Окружность'
                ? 'Диаметр, мм'
                : 'Ширина фигуры, мм'}
            <input inputMode="decimal" value={dimA} onChange={(e) => DA(e.target.value)} />
          </label>
          {tool !== 'Окружность' && (
            <label>
              {tool === 'Многоугольник' ? 'Y вершины, мм' : 'Высота фигуры, мм'}
              <input inputMode="decimal" value={dimB} onChange={(e) => DB(e.target.value)} />
            </label>
          )}
          <button type="button" onClick={exact}>
            {tool === 'Многоугольник' ? 'Добавить вершину' : 'Построить по размерам'}
          </button>
        </div>
      )}
      {!cutOnly && !boardView && (
        <div className="dimensions">
          <label>
            Поле по X, мм
            <input type="number" value={width} onChange={(e) => W(Math.max(1, +e.target.value))} />
          </label>
          <label>
            Поле по Y, мм
            <input type="number" value={height} onChange={(e) => H(Math.max(1, +e.target.value))} />
          </label>
        </div>
      )}
      {!cutOnly && (
        <label>
          Импорт контура SVG, DXF или CDW
          <input
            type="file"
            accept=".svg,.dxf,.cdw,image/svg+xml"
            onChange={async (e) => {
              try {
                const f = e.target.files?.[0]
                if (!f) return
                const paths = /\.svg$/i.test(f.name)
                  ? readSVG(await f.text())
                  : (await readCADFile(f)).paths
                const q = normalized(paths)
                save(outline({ ...q, x: 0, y: 0 }))
                if (!boardView) {
                  W(Math.ceil(q.w))
                  H(Math.ceil(q.h))
                  reset()
                }
                Tool('Выбрать')
              } catch (ex) {
                E(errorMessage(ex))
              }
            }}
          />
        </label>
      )}
      {err && <p role="alert">{err}</p>}
      <footer>
        {cancel && (
          <button type="button" onClick={cancel}>
            Закрыть контур
          </button>
        )}
        <button
          type="button"
          className="primary"
          disabled={
            saving || !area(paths) || points.length > 0 || cut.active || (cutOnly && !hist.length)
          }
          onClick={async () => {
            setSaving(true)
            try {
              const { x, y, w, h, contour } = normalized(paths)
              await apply({
                x: boardView ? x : 0,
                y: boardView ? y : 0,
                w,
                h,
                contour,
                shape: 'Контур',
              })
            } catch (ex) {
              E(errorMessage(ex))
            } finally {
              setSaving(false)
            }
          }}
        >
          {applyLabel}
        </button>
      </footer>
    </div>
  )
}
