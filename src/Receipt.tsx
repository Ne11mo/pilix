import type {
  Board,
  AcceptedPiece,
  ShopState,
  NumericInput,
  Paths,
  Point,
  Rect,
  Stock,
  ReturnContours,
} from './types'
import { errorMessage } from './types'
import type { ReceiptPiece } from './editorGeometry'
import { Vector } from './Vector'
import { useAreaSelection, AreaOverlay, AreaControls } from './AreaSelection'
import { area, combine, minSize, remnants, normalized, svgPath, outline } from './contours'
import { editReceiptSelection } from './editorGeometry'
import React, { useRef, useState, useMemo, useEffect } from 'react'
import { BoardRail } from './Boards'
import { labelFrame } from './labelFrame'
import { BoardChooser, Panel, bySheet, boardName, square, scraps } from './Workshop'
import {
  Circle,
  RectangleHorizontal,
  Scissors,
  PenTool,
  Spline,
  Undo2,
  Warehouse,
  Layers3,
  ChevronRight,
  CircleHelp,
  Check,
  Plus,
  Minus,
  Hand as HandIcon,
  Scan,
  List,
  RotateCcw,
} from 'lucide-react'
import { Drawing } from './Map'
import { fits } from './geometry'
import { bar } from './model'

const mm = (v: number) =>
  Number(v).toLocaleString('ru-RU', { useGrouping: false, maximumFractionDigits: 2 })

export function ShapeChoice({
  circle,
  onChange,
}: {
  circle: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <div className="seg" aria-label="Форма остатка">
      {(
        [
          [false, RectangleHorizontal, 'Прямоугольник'],
          [true, Circle, 'Круг'],
        ] as const
      ).map(([value, Icon, text]) => (
        <button
          type="button"
          key={text}
          aria-pressed={circle === value}
          onClick={() => onChange(value)}
        >
          <Icon size={16} />
          {text}
        </button>
      ))}
    </div>
  )
}
function ShapeExample({ mode }: { mode: 'size' | 'cut' | 'keep' | 'points' }) {
  const pattern = React.useId().replace(/:/g, '')
  const shape = {
    size: 'M12 17H93V57H12Z',
    cut: 'M2 3H72V35H122V67H2Z',
    keep: 'M12 12H56V34H112V57H12Z',
    points: 'M12 14H61L86 34H112V57H12Z',
  }
  return (
    <svg className="shapeExample" viewBox="0 0 124 70" aria-hidden="true">
      <defs>
        <pattern id={pattern} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#e1f4eb" />
          <path d="M0 6L6 0" stroke="#bddfd1" />
        </pattern>
      </defs>
      <rect x="2" y="3" width="120" height="64" rx="2" stroke="#bacbcc" fill="#f3f6f5" />
      <path d={shape[mode]} fill={'url(#' + pattern + ')'} stroke="#1b7960" strokeWidth="1.2" />
      {mode === 'size' && (
        <>
          <path
            d="M12 7v7M12 10h26M67 10h26M93 7v7M99 17h8m-4 0v12m0 16v12m-4 0h8"
            stroke="#6c8590"
          />
          <g textAnchor="middle" fill="#213f51" fontSize="10">
            <text x="52" y="13">
              600
            </text>
            <text x="106" y="40">
              300
            </text>
          </g>
        </>
      )}
      {mode === 'cut' && (
        <>
          <path d="M72 3H122V35H72Z" fill="#fce1d2" />
          <path d="M72 3V35H122" stroke="#b44620" strokeDasharray="3 2" fill="none" />
          <path d="M93 15l8 8m-8 0 8-8" stroke="#b44620" strokeWidth="1.5" />
        </>
      )}
      {mode === 'points' && (
        <>
          <path d="M61 14L74 3" stroke="#194968" strokeDasharray="2 2" />
          <circle cx="74" cy="3" r="2.5" fill="#194968" />
          {[
            [12, 14],
            [61, 14],
            [86, 34],
            [112, 34],
            [112, 57],
            [12, 57],
          ].map(([x, y]) => (
            <rect
              key={x + '-' + y}
              x={x - 2.5}
              y={y - 2.5}
              width="5"
              height="5"
              stroke="#194968"
              fill="white"
            />
          ))}
        </>
      )}
    </svg>
  )
}

type Draft = Record<keyof Rect, NumericInput> & { board: number; circle: boolean }
interface ReceiptProps {
  s: ShopState
  initialIndex: number
  returnsByBoard: ReturnContours
  boards: Board[]
  commit: (returns: Stock[], accepted: AcceptedPiece[]) => Promise<void>
  close: () => void
}
type Choice = ReceiptPiece & { skipped?: boolean }
const measure = (p: ReceiptPiece) => (p.circle ? 'Ø ' + mm(p.w) : mm(p.w) + ' × ' + mm(p.h)) + ' мм'
const sum = (values: ReceiptPiece[]) => values.reduce((n, p) => n + area(outline(p)), 0)

export function Receipt({ s, boards, initialIndex, returnsByBoard, commit, close }: ReceiptProps) {
  const automatic = useMemo(
    () =>
      boards.flatMap((b, i) =>
        (returnsByBoard[b.id] ?? []).map((r) => ({
          ...normalized(r),
          board: i,
          uid: crypto.randomUUID(),
        })),
      ),
    [returnsByBoard, boards],
  )
  const [index, I] = useState(initialIndex),
    [choices, setChoices] = useState<Choice[]>(automatic),
    [whole, setWhole] = useState(false),
    [panel, setPanel] = useState<'tools' | 'help' | 'review' | null>(null),
    [draft, D] = useState<Draft | null>(null),
    [err, E] = useState(''),
    [slot, Slot] = useState(''),
    [saving, Save] = useState(false)
  const [vector, VectorMode] = useState(false),
    [previous, Previous] = useState<Choice[] | null>(null)
  const list = useMemo(() => choices.filter((p) => !p.skipped), [choices])
  const grouped = useMemo(() => {
    const groups: { piece: Choice; number: number }[][] = boards.map(() => [])
    choices.forEach((piece, i) => groups[piece.board].push({ piece, number: i + 1 }))
    return groups
  }, [boards, choices])
  const regions = useMemo(() => {
    const selected: ReturnContours = Object.create(null)
    for (const { id } of boards) selected[id] = []
    for (const p of list) selected[boards[p.board].id].push(outline(p))
    return selected
  }, [boards, list])
  function applyChoices(next: Choice[]) {
    Previous(choices)
    setChoices(next)
    E('')
  }
  function toggle(piece: Choice) {
    applyChoices(choices.map((p) => (p === piece ? { ...p, skipped: !p.skipped } : p)))
  }
  function updateList(next: ReceiptPiece[]) {
    const current = next.filter((p) => p.board === index)
    // Keep unchecked suggestions unless an edited contour would overlap them.
    const unchecked = choices.filter(
      (p) => p.board === index && p.skipped && fits(view, p, current),
    )
    applyChoices(
      [...choices.filter((p) => p.board !== index), ...current, ...unchecked].sort(
        (a, b) => a.board - b.board,
      ),
    )
  }
  function reset() {
    applyChoices(
      whole
        ? automatic
        : [
            ...choices.filter((p) => p.board !== index),
            ...automatic.filter((p) => p.board === index),
          ].sort((a, b) => a.board - b.board),
    )
  }
  function choose(i: number) {
    I(i)
    C(null)
    Z(1)
    E('')
    Hand(false)
  }
  const slotRef = useRef<HTMLInputElement>(null)
  const pattern = React.useId().replace(/:/g, '')
  const cut = useAreaSelection(),
    [exclude, Exclude] = useState(false)
  const [zoom, Z] = useState(1),
    [center, C] = useState<Point | null>(null),
    [hand, Hand] = useState(false),
    pan = useRef<{ x: number; y: number; mid: Point; scale: number } | null>(null)

  const b = boards[index],
    long = bar(s),
    view = { ...s, w: b.w, h: b.h, disc: b.disc, boundary: b.contour },
    svg = useRef<SVGSVGElement>(null)
  const pad = Math.max(b.w, b.h) * 0.008,
    mid: Point = center || [b.w / 2, b.h / 2],
    vw = (b.w + 2 * pad) / zoom,
    vh = (b.h + 2 * pad) / zoom
  const camera: [number, number, number, number] = [mid[0] - vw / 2, mid[1] - vh / 2, vw, vh]
  const material = useMemo(() => remnants(s, b), [s, b])
  function toPoint(e: { clientX: number; clientY: number }): Point {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    )
    return [p.x, p.y]
  }
  function changeZoom(next: number, p = mid) {
    const z = Math.max(1, Math.min(16, next))
    C(z === 1 ? null : [p[0] + ((mid[0] - p[0]) * zoom) / z, p[1] + ((mid[1] - p[1]) * zoom) / z])
    Z(z)
  }
  const mapElement = useRef<HTMLDivElement>(null),
    wheelAction = useRef<((e: WheelEvent) => void) | null>(null)
  wheelAction.current = (e) => {
    e.preventDefault()
    changeZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), toPoint(e))
  }
  useEffect(() => {
    const node = mapElement.current
    if (!node) return
    const wheel = (e: WheelEvent) => wheelAction.current?.(e)
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [vector])
  function panStart(e: React.PointerEvent<HTMLDivElement>) {
    if (!hand) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pan.current = { x: e.clientX, y: e.clientY, mid, scale: svg.current!.getScreenCTM()!.a }
  }
  function panMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = pan.current
    if (d) C([d.mid[0] - (e.clientX - d.x) / d.scale, d.mid[1] - (e.clientY - d.y) / d.scale])
  }
  function customArea(region: Paths) {
    try {
      const next = editReceiptSelection(
        material,
        list,
        index,
        region,
        vector ? 'replace' : exclude ? 'remove' : 'keep',
        +s.k,
      )
      updateList(next)
      cut.cancel()
      VectorMode(false)
      E('')
    } catch (error) {
      E(errorMessage(error))
    }
  }
  function startDrawing(remove: boolean) {
    Exclude(remove)
    Hand(false)
    cut.start()
    E('')
  }
  function start() {
    const r = [...b.free].sort((a, c) => c.w * c.h - a.w * a.h)[0]
    D({
      board: index,
      x: r?.x ?? +s.m,
      y: long ? 0 : (r?.y ?? +s.m),
      w: r?.w ?? Math.min(b.w, 100),
      h: long ? b.h : (r?.h ?? Math.min(b.h, 100)),
      circle: false,
    })
    E('')
  }
  const draftFields: [keyof Rect, string][] = [['x', 'X']]
  if (!long) draftFields.push(['y', 'Y'])
  draftFields.push(['w', draft?.circle ? 'Диаметр' : 'Длина'])
  if (!long && !draft?.circle) draftFields.push(['h', 'Ширина'])
  const candidate = draft && {
    ...draft,
    x: +draft.x,
    y: +draft.y,
    w: +draft.w,
    h: draft.circle ? +draft.w : +draft.h,
  }
  const selected = list.filter((piece) => piece.board === index)
  const valid =
    candidate &&
    draft &&
    draftFields.every(([key]) => draft[key] !== '' && Number.isFinite(candidate[key])) &&
    candidate.w > 0 &&
    candidate.h > 0 &&
    fits(view, candidate, selected) &&
    area(combine(outline(candidate), material.flat(), 'difference')) < 0.001
  function add() {
    if (!valid || !candidate)
      return E('Фигура должна целиком помещаться в свободном материале с учётом пропила.')
    updateList([...list, { ...candidate, uid: crypto.randomUUID() }])
    D(null)
    E('')
  }
  function draw(e: React.MouseEvent<HTMLDivElement>) {
    if (hand || cut.active || saving) return
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    )
    if (!draft || !candidate) {
      const hit = (e.target as Element).closest('[data-remnant]')
      if (hit) {
        toggle(choices[Number(hit.getAttribute('data-remnant')) - 1])
        return
      }
      // Test the unselected free material in sheet coordinates, including holes.
      const ctx = document.createElement('canvas').getContext('2d')
      const component = material.find((paths) =>
        ctx?.isPointInPath(new Path2D(svgPath(paths)), pt.x, pt.y, 'evenodd'),
      )
      if (component) {
        const n = normalized(component)
        if (fits(view, n, selected)) {
          updateList([...list, { ...n, board: index, uid: crypto.randomUUID() }])
          E('')
        } else E('Часть этого остатка уже выбрана. Обведите нужную область на карте.')
      }
      return
    }
    D({
      ...draft,
      x: Math.round(pt.x - candidate.w / 2),
      y: long ? 0 : Math.round(pt.y - candidate.h / 2),
    })
  }
  const [dimensions, setDimensions] = useState([930, 490])
  useEffect(() => {
    const map = mapElement.current
    if (!map) return
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setDimensions([width, height])
    })
    resize.observe(map)
    return () => resize.disconnect()
  }, [vector])
  const unit = Math.max(vw / dimensions[0], vh / dimensions[1])
  function renderSelection(p: Choice, number: number) {
    const paths = outline(p),
      frame = labelFrame(paths)
    const { w, h } = frame,
      cx = frame.x + w / 2,
      cy = frame.y + h / 2
    const radius = Math.min(15 * unit, w * 0.42, h * 0.42)
    const color = p.skipped ? '#677980' : '#17654e'
    const size = measure(p)
    const large = w > 300 * unit && h > 48 * unit
    const font =
      Math.min(large ? 19 : 15, (w / unit - 10) / (size.length * 0.61), (h / unit) * 0.32) * unit
    const label = large || (font > 11 * unit && h > 66 * unit)
    const textWidth = font * size.length * 0.55
    const dx = large ? cx - textWidth / 2 - radius : cx
    const dy = label && !large ? cy - font * 0.8 : cy
    return (
      <g key={p.uid} data-remnant={number} aria-label={'Остаток ' + number + ' · ' + size}>
        <title>
          Остаток {number} · {size} · {p.skipped ? 'Добавить на склад' : 'Снять выбор'}
        </title>
        <path
          d={svgPath(paths)}
          fill={p.skipped ? '#edf0ef' : 'url(#' + pattern + ')'}
          fillRule="evenodd"
          stroke={color}
          strokeWidth={p.skipped ? 1 : 1.75}
          vectorEffect="non-scaling-stroke"
        />
        <g textAnchor="middle" pointerEvents="none">
          <circle cx={dx} cy={dy} r={radius} fill={color} />
          <text
            x={dx}
            y={dy + radius * 0.36}
            fill="white"
            fontWeight={600}
            fontSize={radius * (number > 99 ? 0.72 : 1.02)}
          >
            {number}
          </text>
          {label && (
            <text
              x={large ? cx + radius * 1.35 : cx}
              y={cy + font * (large ? 0.34 : 1.35)}
              fill={color}
              fontSize={font}
              fontWeight={600}
            >
              {size}
            </text>
          )}
        </g>
      </g>
    )
  }
  async function finish() {
    if (list.length && !slot.trim()) {
      slotRef.current?.focus()
      return E('Укажите складскую ячейку.')
    }
    Save(true)
    try {
      const accepted = list.map(({ x, y, w, h, contour, circle, board }) => ({
        id: 'О-' + crypto.randomUUID().slice(0, 8),
        boardId: boards[board].id,
        slot: slot.trim(),
        x,
        y,
        w,
        h,
        contour,
        circle,
      }))
      await commit(
        accepted.map((p) => ({
          id: p.id,
          kind: s.kind,
          contour: p.contour,
          shape: p.contour ? 'Контур' : p.circle ? 'Круг' : 'Прямоугольник',
          mat: s.material,
          t: s.kind === 'Кругляк' ? +s.h : +s.t,
          w: p.w,
          h: p.h,
          slot: p.slot,
        })),
        accepted,
      )
    } catch (error) {
      E(errorMessage(error))
      Save(false)
    }
  }
  const editing = !!draft || cut.active || vector
  const scope = whole ? choices : choices.filter((p) => p.board === index)
  const allChosen = scope.every((p) => !p.skipped)
  const currentLabel = boardName(s.kind, b, index)
  const totalArea = square(sum(list))
  const localArea = square(sum(selected))
  const quantity = scraps(list.length)
  const disabled = editing || saving
  const toolOptions = [
    {
      mode: 'size' as const,
      example: long ? 'Например, брусок длиной 600 мм.' : 'Например, заготовка 600 × 300 мм.',
      label: 'Выделить остаток',
      icon: RectangleHorizontal,
      description: long
        ? 'Задайте начало и длину отрезка на свободном участке.'
        : 'Добавьте прямоугольник или круг на свободном участке. Размеры задаются в миллиметрах.',
      action: start,
    },
    {
      mode: 'cut' as const,
      example: selected.length
        ? 'Например, убрать сколотый угол с учётом пропила.'
        : 'Сначала отметьте остаток на карте.',
      label: 'Нарисовать вырез в остатке',
      icon: Scissors,
      description:
        'Уберите повреждённый участок. Вырез внутри создаст отверстие, а сквозной разрез может разделить остаток.',
      action: () => startDrawing(true),
      disabled: !selected.length,
    },
    {
      mode: 'keep' as const,
      example: 'Например, сохранить Г-образную часть листа.',
      label: 'Оставить область по контуру',
      icon: Spline,
      description:
        'Обведите полезную часть. В затронутых остатках сохранится только материал внутри контура.',
      action: () => startDrawing(false),
    },
    {
      mode: 'points' as const,
      example: 'Например, задать косой срез по замерам.',
      label: 'Векторный режим',
      icon: PenTool,
      description:
        'Отредактируйте вершины, дуги и отверстия. Готовый контур заменит выбор на этой заготовке.',
      action: () => {
        Exclude(false)
        VectorMode(true)
        E('')
      },
    },
  ].slice(0, long ? 1 : 4)
  const rows = (i: number) =>
    grouped[i].map(({ piece: p, number }) => (
      <button
        className="receiptRow plain"
        key={p.uid}
        aria-pressed={!p.skipped}
        disabled={disabled}
        onClick={() => toggle(p)}
      >
        <span className="returnNo">{number}</span>
        <span>
          <strong>{measure(p)}</strong>
          <small>{square(area(outline(p)))}</small>
        </span>
        <span className="checkbox">{!p.skipped && <Check size={16} />}</span>
      </button>
    ))
  const back = () => setPanel(null)
  return (
    <>
      <header className="shopTop">
        <b className="brand">
          <Layers3 />
          Pilix
        </b>
        <i className="divider" />
        <button className="plain toOrders" onClick={close}>
          К заказу
        </button>
        <ChevronRight size={16} />
        <strong title={s.name}>{s.name}</strong>
      </header>
      <div className="receipt">
        <div className="mainhead">
          <h2>Завершение заказа</h2>
          <div className="spacer" />
          <span>
            {s.material} · {s.kind === 'Кругляк' ? 'Ø ' + s.h : s.t} мм
          </span>
        </div>
        <div className={'receiptBody' + (editing ? ' drawingMode' : '')}>
          <div className="receiptWork">
            <div className="rhead">
              <BoardChooser
                boards={boards}
                index={index}
                kind={s.kind}
                choose={choose}
                disabled={disabled}
              />
              <small className="format">
                {b.w} × {b.h} мм
              </small>
              <div className="spacer" />
              {!vector && (
                <div className="receiptZoom">
                  <button
                    className="icon"
                    title="Рука"
                    aria-label="Рука"
                    aria-pressed={hand}
                    onClick={() => Hand(!hand)}
                  >
                    <HandIcon size={16} />
                  </button>
                  <button
                    className="icon"
                    aria-label="Уменьшить карту остатков"
                    disabled={zoom <= 1}
                    onClick={() => changeZoom(zoom / 1.5)}
                  >
                    <Minus size={16} />
                  </button>
                  <span>{Math.round(zoom * 100)} %</span>
                  <button
                    className="icon"
                    aria-label="Увеличить карту остатков"
                    disabled={zoom >= 16}
                    onClick={() => changeZoom(zoom * 1.5)}
                  >
                    <Plus size={16} />
                  </button>
                  <button
                    className="icon"
                    title="Вписать"
                    aria-label="Вписать"
                    onClick={() => changeZoom(1)}
                  >
                    <Scan size={16} />
                  </button>
                </div>
              )}
            </div>
            {vector ? (
              <Vector
                boardView={{ ...b, available: material }}
                initialPaths={selected.length ? selected.flatMap(outline) : material.flat()}
                kerf={Number(s.k)}
                cancel={() => VectorMode(false)}
                applyLabel="Принять векторную область"
                apply={(shape) => customArea(outline(shape))}
              />
            ) : (
              <>
                <div
                  className="receiptMap"
                  ref={mapElement}
                  style={{
                    touchAction: 'none',
                    cursor: hand ? 'grab' : editing ? 'crosshair' : 'pointer',
                  }}
                  onClick={draw}
                  onPointerDown={panStart}
                  onPointerMove={panMove}
                  onPointerUp={() => (pan.current = null)}
                  onPointerCancel={() => (pan.current = null)}
                >
                  <Drawing
                    s={view}
                    b={b}
                    svgRef={svg}
                    tone="receipt"
                    windowBox={camera}
                    interaction={
                      cut.active && !hand ? (
                        <AreaOverlay
                          tool={cut}
                          readoutExtent={camera}
                          extent={[camera[0] - vw, camera[1] - vh, 3 * vw, 3 * vh]}
                        />
                      ) : null
                    }
                    overlay={
                      <>
                        <defs>
                          <pattern
                            id={pattern}
                            patternUnits="userSpaceOnUse"
                            width={10 * unit}
                            height={10 * unit}
                          >
                            <rect width={10 * unit} height={10 * unit} fill="#d4eee2" />
                            <path
                              d={'M0 ' + 10 * unit + 'L' + 10 * unit + ' 0'}
                              stroke="#a9d8c6"
                              strokeWidth={unit}
                            />
                          </pattern>
                        </defs>
                        {grouped[index].map(({ piece, number }) => renderSelection(piece, number))}
                        {candidate && candidate.w > 0 && candidate.h > 0 && (
                          <path
                            d={svgPath(outline(candidate))}
                            fill="#ffd188b8"
                            stroke={valid ? '#17654e' : '#b73822'}
                            strokeWidth={2}
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                      </>
                    }
                  />
                </div>
                <div className="legend">
                  <span>
                    <i className="hatch" />
                    На склад
                  </span>
                  <span>
                    <i />
                    Детали
                  </span>
                  <span className="units">
                    Выбрано <b>{localArea}</b>
                  </span>
                </div>
                {cut.active && (
                  <div className="editBox">
                    <p>
                      {exclude
                        ? 'Обведите участок выбранного остатка, который нужно вырезать.'
                        : 'Обведите часть свободного материала для возврата. Она заменит затронутые остатки.'}
                    </p>
                    <AreaControls
                      tool={cut}
                      label={exclude ? 'Применить вырез' : 'Оставить выделенную часть'}
                      apply={customArea}
                    />
                  </div>
                )}
                {draft && (
                  <div className="editBox">
                    <p>
                      Нажмите на карте, чтобы расположить центр фигуры, или укажите координаты
                      левого верхнего угла.
                    </p>
                    {!long && (
                      <ShapeChoice
                        circle={draft.circle}
                        onChange={(circle) => D({ ...draft, circle })}
                      />
                    )}
                    <div className="dimensions">
                      {draftFields.map(([k, label]) => (
                        <label key={k}>
                          {label}, мм
                          <input
                            type="number"
                            step="any"
                            value={draft[k]}
                            onChange={(e) => D({ ...draft, [k]: e.target.value })}
                          />
                        </label>
                      ))}
                    </div>
                    <footer>
                      <button
                        onClick={() => {
                          D(null)
                          E('')
                        }}
                      >
                        Отменить фигуру
                      </button>
                      <button className="primary" onClick={add}>
                        Добавить в приёмку
                      </button>
                    </footer>
                  </div>
                )}
                {!editing && (
                  <>
                    {boards.length > 1 && (
                      <BoardRail
                        s={s}
                        boards={boards}
                        index={index}
                        choose={choose}
                        tone="receipt"
                        counts={grouped.map((g) => g.length)}
                        regions={regions}
                      />
                    )}
                    <div className="editTools">
                      <button onClick={() => (long ? start() : setPanel('tools'))}>
                        <PenTool size={16} />
                        {long ? 'Выделить остаток' : 'Изменить форму остатка'}
                      </button>
                      <button
                        className="plain"
                        aria-label="Как работают инструменты"
                        onClick={() => setPanel('help')}
                      >
                        <CircleHelp size={16} />
                        <span>Как работают инструменты</span>
                      </button>
                      <div className="spacer" />
                      {previous && (
                        <button
                          className="icon"
                          aria-label="Отменить изменение приёмки"
                          title="Отменить изменение приёмки"
                          onClick={() => {
                            setChoices(previous)
                            Previous(null)
                            E('')
                          }}
                        >
                          <Undo2 size={16} />
                        </button>
                      )}
                      <button
                        className="plain"
                        aria-label="Восстановить автоподбор"
                        title={
                          whole
                            ? 'Вернуть подбор по всему заказу'
                            : 'Восстановить автоподбор на этой заготовке'
                        }
                        onClick={reset}
                      >
                        <RotateCcw size={15} />
                        <span>Автоподбор</span>
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
          <div className="receiptSide">
            <div className="sectionTitle">
              <h3>На склад</h3>
              <button
                className="plain"
                aria-label={
                  allChosen
                    ? whole || boards.length === 1
                      ? 'Снять весь выбор'
                      : 'Снять выбор на заготовке'
                    : 'Выбрать все'
                }
                disabled={!scope.length || disabled}
                onClick={() =>
                  applyChoices(
                    choices.map((p) =>
                      whole || p.board === index ? { ...p, skipped: allChosen } : p,
                    ),
                  )
                }
              >
                {allChosen ? (whole ? 'Снять все' : 'Снять выбор') : 'Выбрать все'}
              </button>
            </div>
            <div className="seg">
              <button aria-pressed={!whole} onClick={() => setWhole(false)}>
                <span>{currentLabel}</span>{' '}
                <small>
                  {selected.length}/{grouped[index].length}
                </small>
              </button>
              <button aria-pressed={whole} onClick={() => setWhole(true)}>
                Весь заказ{' '}
                <small>
                  {list.length}/{choices.length}
                </small>
              </button>
            </div>
            <div className="receiptRows" key={whole ? 'all' : index}>
              {whole
                ? boards.map((board, i) => (
                    <section key={board.id}>
                      <button
                        className="plain receiptGroup"
                        disabled={disabled}
                        onClick={() => {
                          choose(i)
                          setWhole(false)
                        }}
                      >
                        {boardName(s.kind, board, i)}
                        <div className="spacer" />
                        {regions[board.id].length} из {grouped[i].length}
                        <ChevronRight size={14} />
                      </button>
                      {rows(i)}
                    </section>
                  ))
                : rows(index)}
              {!scope.length && (
                <p className="modeHint">
                  Нет подходящих остатков. Можно выделить свободный участок вручную.
                </p>
              )}
            </div>
            <div className="receiptFixed">
              <div className="sectionTitle">
                <span>По всему заказу</span>
                <strong>{totalArea}</strong>
              </div>
              {list.length ? (
                <label>
                  Ячейка для возврата
                  <span className="slotField">
                    <Warehouse size={16} />
                    <input
                      ref={slotRef}
                      placeholder="Например, А-02"
                      value={slot}
                      onChange={(e) => {
                        Slot(e.target.value)
                        E('')
                      }}
                    />
                  </span>
                </label>
              ) : (
                <p>На склад ничего не поступит</p>
              )}
              <small>
                Автоподбор учитывает пропил {s.k} мм и минимальный размер остатка {minSize(s)} мм
              </small>
              {err && <p role="alert">{err}</p>}
            </div>
          </div>
        </div>
        <footer className="receiptFooter">
          <div className="receiptSummary">
            <output>
              На склад · {list.length} шт. из {choices.length} · {totalArea}
            </output>
            <small>После подтверждения заказ перейдёт в архив</small>
          </div>
          <button className="plain link" onClick={() => setPanel('review')} disabled={disabled}>
            <List size={16} />
            Проверить {bySheet(s.kind)}
          </button>
          <div className="spacer" />
          <button onClick={close} disabled={saving}>
            Отмена
          </button>
          <button className="primary" disabled={disabled} onClick={finish}>
            <Check size={16} />
            {list.length ? 'Принять остатки и завершить' : 'Завершить без остатков'}
          </button>
        </footer>
      </div>
      {panel === 'review' ? (
        <Panel title={'Остатки ' + bySheet(s.kind)} close={back}>
          <div className="reviewHead">
            <strong>
              {quantity} · {totalArea}
            </strong>
            <small>{slot ? 'Ячейка ' + slot : 'Ячейка не указана'}</small>
          </div>
          {boards.map((board, i) => (
            <section className="reviewBlock" key={board.id}>
              <button
                className="plain"
                onClick={() => {
                  choose(i)
                  back()
                }}
              >
                {boardName(s.kind, board, i)}
                <small>{scraps(regions[board.id].length)}</small>
                <ChevronRight size={16} />
              </button>
              {grouped[i]
                .filter(({ piece }) => !piece.skipped)
                .map(({ piece, number }) => (
                  <div className="reviewItem" key={piece.uid}>
                    <span className="returnNo">{number}</span>
                    <span>{measure(piece)}</span>
                    <b>{square(area(outline(piece)))}</b>
                  </div>
                ))}
            </section>
          ))}
          <footer>
            <button onClick={back}>К приёмке</button>
          </footer>
        </Panel>
      ) : (
        panel && (
          <Panel
            title={panel === 'help' ? 'Как работают инструменты' : 'Изменить форму остатка'}
            close={back}
            wide={panel === 'help'}
          >
            {panel === 'help' && (
              <p>
                Чтобы вернуть остаток целиком, отметьте его на карте или в списке. Для изменения
                формы выберите инструмент.
              </p>
            )}
            <div className={panel === 'help' ? 'toolHelp' : 'toolChoices'}>
              {toolOptions.map(
                ({ action, label, description, icon: Icon, disabled, mode, example }) => (
                  <button
                    key={label}
                    aria-label={label}
                    className="plain toolOption"
                    disabled={disabled}
                    onClick={() => {
                      back()
                      action()
                    }}
                  >
                    {panel === 'help' ? <ShapeExample mode={mode} /> : <Icon size={20} />}
                    <span>
                      <strong>{label}</strong>
                      <small>{description}</small>
                      {(panel === 'help' || disabled) && (
                        <small className="toolExample">{example}</small>
                      )}
                    </span>
                    {panel !== 'help' && <ChevronRight size={16} />}
                  </button>
                ),
              )}
            </div>
            <p className="modeHint">
              Инструменты меняют только текущую заготовку. «Автоподбор» восстанавливает остатки на
              выбранной вкладке.
            </p>
            {panel === 'help' && (
              <footer>
                <button className="primary" onClick={back}>
                  К выбору остатков
                </button>
              </footer>
            )}
          </Panel>
        )
      )}
    </>
  )
}
