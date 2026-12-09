import type {
  Board,
  CalculationInput,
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
import { Circle, RectangleHorizontal, Scissors } from 'lucide-react'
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
type Draft = Record<keyof Rect, NumericInput> & { board: number; circle: boolean }
type PreviewPiece = Rect & { contour?: Paths; circle?: boolean; uid?: string }
interface ReceiptProps {
  s: CalculationInput
  returnsByBoard: ReturnContours
  boards: Board[]
  commit: (returns: Stock[]) => Promise<void>
  close: () => void
}
export function Receipt({ s, boards, returnsByBoard, commit, close }: ReceiptProps) {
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
  const [index, I] = useState(0),
    [list, L] = useState<ReceiptPiece[]>(automatic),
    [draft, D] = useState<Draft | null>(null),
    [err, E] = useState(''),
    [slot, Slot] = useState(''),
    [saving, Save] = useState(false)
  const [vector, VectorMode] = useState(false),
    [previous, Previous] = useState<ReceiptPiece[] | null>(null)
  function updateList(next: ReceiptPiece[]) {
    Previous(list)
    L(next)
  }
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
  const pad = Math.max(b.w, b.h) * 0.07,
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
    if (hand || cut.active) return
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    )
    if (!draft || !candidate) {
      const node = svg.current!.createSVGPoint()
      node.x = pt.x
      node.y = pt.y
      function contains(paths: Paths) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        path.setAttribute('d', svgPath(paths))
        path.setAttribute('fill-rule', 'evenodd')
        return path.isPointInFill(node)
      }
      const selected = list.filter((p) => p.board === index),
        hit = selected.find((p) => contains(outline(p)))
      if (hit) {
        updateList(list.filter((p) => p !== hit))
        E('')
        return
      }
      const component = material.find(contains)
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
  function renderSelection(p: PreviewPiece, active: boolean) {
    const a = {
      fill: active ? '#ffd188' : '#80b6ee',
      fillOpacity: 0.72,
      stroke: active && !valid ? '#b73822' : '#215580',
      strokeWidth: 2,
      vectorEffect: 'non-scaling-stroke' as const,
    }
    return p.contour ? (
      <path key={p.uid || 'draft'} d={svgPath(outline(p))} fillRule="evenodd" {...a} />
    ) : p.circle ? (
      <circle
        key={p.uid || 'draft'}
        cx={p.x + p.w / 2}
        cy={p.y + p.h / 2}
        r={Math.max(0, p.w / 2)}
        {...a}
      />
    ) : (
      <rect
        key={p.uid || 'draft'}
        x={p.x}
        y={p.y}
        width={Math.max(0, p.w)}
        height={Math.max(0, p.h)}
        {...a}
      />
    )
  }
  async function finish() {
    if (list.length && !slot.trim()) return E('Укажите складскую ячейку.')
    Save(true)
    try {
      await commit(
        list.map((p) => ({
          id: 'О-' + crypto.randomUUID().slice(0, 8),
          kind: s.kind,
          contour: p.contour,
          shape: p.contour ? 'Контур' : p.circle ? 'Круг' : 'Прямоугольник',
          mat: s.material,
          t: +s.t,
          w: p.w,
          h: p.h,
          slot: slot.trim(),
        })),
      )
    } catch (ex) {
      E(errorMessage(ex))
      Save(false)
    }
  }
  return (
    <>
      <h2>Завершить заказ</h2>
      <div className="receiptSummary">
        <div>
          <strong>К возврату по заказу</strong>
          <output>
            {list.length} шт. ·{' '}
            {Number(
              (list.reduce((sum, p) => sum + area(outline(p)), 0) / 1e6).toFixed(4),
            ).toLocaleString('ru-RU', { maximumFractionDigits: 4 })}{' '}
            м²
          </output>
        </div>
        <p>
          Синим выделен материал для склада. Автоподбор учитывает пропил и минимальный размер
          остатка {minSize(s)} мм.
        </p>
      </div>
      <label>
        Заготовка
        <select
          aria-label="Заготовка"
          value={index}
          disabled={!!draft || cut.active || vector}
          onChange={(e) => {
            I(+e.target.value)
            C(null)
            Z(1)
          }}
        >
          {boards.map((v, i) => (
            <option key={i} value={i}>
              {v.id} · {v.w} × {v.h} мм
            </option>
          ))}
        </select>
      </label>
      <div className="boardReturnSummary" aria-live="polite">
        <span>
          Свободно на доске{' '}
          <b>
            {(material.reduce((sum, paths) => sum + area(paths), 0) / 1e6).toLocaleString('ru-RU', {
              maximumFractionDigits: 4,
            })}{' '}
            м²
          </b>
        </span>
        <span>
          Выбрано <b>{selected.length} шт.</b>
        </span>
      </div>
      {!selected.length && (
        <p role="status">
          {automatic.some((p) => p.board === index)
            ? 'На этой заготовке выбор снят.'
            : 'На этой заготовке нет остатков, проходящих по минимальному размеру.'}
        </p>
      )}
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
          <div className="receiptTools">
            <button
              aria-label="Уменьшить карту остатков"
              disabled={zoom <= 1}
              onClick={() => changeZoom(zoom / 1.5)}
            >
              −
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              aria-label="Увеличить карту остатков"
              disabled={zoom >= 16}
              onClick={() => changeZoom(zoom * 1.5)}
            >
              +
            </button>
            <button onClick={() => changeZoom(1)}>Вписать</button>
            <button aria-pressed={hand} onClick={() => Hand(!hand)}>
              Рука
            </button>
          </div>
          {!long && !draft && !cut.active && (
            <div className="receiptTools">
              <button
                type="button"
                className="cutoutStart"
                disabled={!list.some((p) => p.board === index)}
                onClick={() => startDrawing(true)}
              >
                <Scissors size={15} />
                Нарисовать вырез в остатке
              </button>
              <button type="button" onClick={() => startDrawing(false)}>
                Оставить область по контуру
              </button>
              <button
                type="button"
                onClick={() => {
                  Exclude(false)
                  VectorMode(true)
                  E('')
                }}
              >
                Векторный режим
              </button>
            </div>
          )}
          {cut.active && (
            <>
              <p>
                {exclude
                  ? 'Обведите участок синего остатка. Внутренний контур создаст отверстие, а контур через край изменит форму остатка.'
                  : 'Обведите часть свободного материала для возврата. Она заменит затронутые синие остатки.'}
              </p>
              <AreaControls
                tool={cut}
                label={exclude ? 'Применить вырез' : 'Оставить выделенную часть'}
                apply={customArea}
              />
            </>
          )}
          <div
            className="receiptMap"
            ref={mapElement}
            style={{ touchAction: 'none', cursor: hand ? 'grab' : 'crosshair' }}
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
              mini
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
                  {list.filter((p) => p.board === index).map((p) => renderSelection(p, false))}
                  {candidate && renderSelection(candidate, true)}
                </>
              }
            />
          </div>
          {draft ? (
            <>
              <p>
                Нажмите на карте, чтобы расположить центр фигуры, или укажите координаты её левого
                верхнего угла.
              </p>
              {!long && (
                <ShapeChoice circle={draft.circle} onChange={(circle) => D({ ...draft, circle })} />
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
                <button onClick={add}>Добавить в приёмку</button>
              </footer>
            </>
          ) : (
            <button disabled={cut.active} onClick={start}>
              + Выделить остаток
            </button>
          )}
        </>
      )}
      {!draft && !cut.active && !vector && previous && (
        <button
          type="button"
          onClick={() => {
            L(previous)
            Previous(null)
            E('')
          }}
        >
          Отменить изменение приёмки
        </button>
      )}
      {list !== automatic && !draft && !cut.active && !vector && (
        <button
          onClick={() => {
            updateList(automatic)
            E('')
          }}
        >
          Восстановить автоподбор
        </button>
      )}
      {!!list.length && (
        <button disabled={cut.active || vector} onClick={() => updateList([])}>
          Снять весь выбор
        </button>
      )}
      {list.map((p) => (
        <div className="receiptRow" key={p.uid}>
          <span>
            {boards[p.board].id} · {p.circle ? 'Ø ' + mm(p.w) : mm(p.w) + ' × ' + mm(p.h)} мм
          </span>
          <button
            disabled={cut.active || vector}
            onClick={() => updateList(list.filter((q) => q.uid !== p.uid))}
          >
            Убрать
          </button>
        </div>
      ))}
      {!!list.length && (
        <label>
          Ячейка для возврата
          <input value={slot} onChange={(e) => Slot(e.target.value)} />
        </label>
      )}
      {err && <p role="alert">{err}</p>}
      <footer className="receiptFooter">
        <button onClick={close}>Отмена</button>
        <button
          className="primary"
          disabled={!!draft || cut.active || vector || saving}
          onClick={finish}
        >
          {list.length ? 'Принять остатки и завершить' : 'Завершить без остатков'}
        </button>
      </footer>
    </>
  )
}
