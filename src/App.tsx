import type {
  Board,
  Order,
  ShopState,
  Stock,
  Kind,
  Format,
  Paths,
  Point,
  Part,
  PlacedPart,
} from './types'
import type { LucideIcon } from 'lucide-react'
type PieceDrag = { mode: 'piece'; sx: number; sy: number; p: PlacedPart; dx: number; dy: number }
type ViewDrag = {
  mode: 'hand' | 'orbit'
  x: number
  y: number
  pan: Point
  angle: number
  tilt: number
}
type Pointer = React.PointerEvent<Element>
import { LiveRotation } from './LiveRotation'
import { layoutKey } from './manualRotation'
import { compactLeft } from './compactContours'
import { BoardCanvas } from './BoardCanvas'
import { snapPiece, snapRadius, type SnapGuide } from './snapPiece'
import { InstanceRotation } from './InstanceRotation'
import { PartsTable } from './PartsTable'
import { ConfirmRemoval, NewOrderForm, OrderNameInput, Orders } from './Orders'
import { useCalculation } from './useCalculation'
import { flushSync } from 'react-dom'
import { outline } from './contours'
import { Vector } from './Vector'
import { Economy } from './Economy'
import { Receipt } from './Receipt'
import React, { useEffect, useRef, useState } from 'react'
import {
  Layers3,
  Plus,
  Minus,
  Maximize,
  Expand,
  Box,
  Sun,
  Moon,
  Settings2,
  Trash2,
  PanelLeft,
  Download,
  Hand,
  MousePointer2,
  Rotate3D,
  ArrowLeft,
  Ruler,
  ListOrdered,
  X,
  ChevronDown,
} from 'lucide-react'
import { sample, bar, dims } from './model'
import { Drawing, colors } from './Map'
import { Add } from './Import'
import { presets, modeHint, chooseBlank, selectStock } from './stockModes'
import {
  storageKey as key,
  load,
  readSession,
  changeProject,
  fresh,
  finishOrder,
  deleteOrder,
  deleteRemnant,
  nextOrderName,
} from './session'
import { Orbit } from './Orbit'
import { Dashboard } from './Dashboard'
import { Source } from './Source'
function Icon({
  icon: I,
  title,
  onClick,
  on,
}: {
  icon: LucideIcon
  title: string
  onClick: () => void
  on?: boolean
}) {
  return (
    <button
      className="icon"
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={on}
      onClick={onClick}
    >
      <I size={17} />
    </button>
  )
}
function Modal({ children, close }: { children: React.ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
    ref.current?.querySelector<HTMLButtonElement>('[data-confirm-removal]')?.focus()
  }, [])
  return (
    <dialog ref={ref} onCancel={close}>
      <Icon icon={X} title="Закрыть" onClick={close} />
      {children}
    </dialog>
  )
}
function dxf(board: Board) {
  const a: (string | number)[] = ['0', 'SECTION', '2', 'ENTITIES']
  const entity = (type: string, layer: string, ...data: number[]) =>
    a.push(0, type, 8, layer, ...data)
  const rect = (x: number, y: number, w: number, h: number, layer: string) => {
    const pts = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ]
    pts.forEach(([x1, y1], i) => {
      const [x2, y2] = pts[(i + 1) % 4]
      entity('LINE', layer, 10, x1, 20, y1, 11, x2, 21, y2)
    })
  }
  function loops(paths: Paths, layer: string) {
    for (const ring of paths)
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i],
          [u, v] = ring[(i + 1) % ring.length]
        entity('LINE', layer, 10, x, 20, board.h - y, 11, u, 21, board.h - v)
      }
  }
  if (board.contour) loops(outline(board), 'STOCK')
  else if (board.disc) entity('CIRCLE', 'STOCK', 10, board.w / 2, 20, board.h / 2, 40, board.w / 2)
  else rect(0, 0, +board.w, +board.h, 'STOCK')
  for (const p of board.parts) {
    const y = board.h - p.y - p.h
    if (p.contour) loops(outline(p), 'PARTS')
    else if (p.circle) entity('CIRCLE', 'PARTS', 10, p.x + p.w / 2, 20, y + p.h / 2, 40, p.w / 2)
    else rect(p.x, y, p.w, p.h, 'PARTS')
  }
  const url = URL.createObjectURL(
      new Blob([[...a, 0, 'ENDSEC', 0, 'EOF'].join('\r\n')], { type: 'application/dxf' }),
    ),
    link = document.createElement('a')
  link.href = url
  link.download = board.id + '.dxf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export default function App() {
  const [s, S] = useState(load),
    [page, P] = useState(() => (s.source && !s.completed ? -1 : 0)),
    [three, T] = useState(false),
    [labels, L] = useState(true),
    [nums, N] = useState(false),
    [active, A] = useState<string | null>(null),
    [modal, M] = useState(() => (location.hash === '#archive-map' ? 'history' : '')),
    [dark, D] = useState(() => localStorage.getItem('pilix-dark') === '1'),
    [hide, H] = useState(() => innerWidth < 820),
    [wide, W] = useState(400),
    [zoom, Z] = useState(1),
    [pan, Y] = useState<Point>([0, 0]),
    [saved, Q] = useState(true)
  const [showCatalog, Catalog] = useState(!location.hash || location.hash === '#orders')
  const catalog = showCatalog || s.emptyCatalog
  const [deletion, setDeletion] = useState<Order | null>(null)
  const { calc: workspace, busy } = useCalculation(s, !catalog)
  const calc = {
    ...workspace,
    boards: React.useMemo(() => workspace.boards.filter((b) => b.parts.length), [workspace.boards]),
  }
  const [printing, Print] = useState(false)
  useEffect(() => {
    const before = () => flushSync(() => Print(true)),
      after = () => Print(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])
  function orders() {
    location.hash = 'orders'
    Catalog(true)
    Editor(false)
    M('')
    if (document.fullscreenElement) document.exitFullscreen()
  }
  const [editor, Editor] = useState(location.hash === '#editor'),
    [tool, Tool] = useState('piece'),
    [angle, Angle] = useState(28),
    [tilt, Tilt] = useState(36),
    [ghost, Ghost] = useState<(PlacedPart & { valid: boolean; guide: SnapGuide | null }) | null>(
      null,
    ),
    [notice, Notice] = useState('')
  const [liveUid, Live] = useState<string | null>(null)
  const pendingTurn = useRef<string | null>(null)
  useEffect(() => {
    Live(pendingTurn.current)
    pendingTurn.current = null
  }, [editor, page, three, s.source, tool])
  const space = useRef(false),
    drag = useRef<PieceDrag | ViewDrag | null>(null),
    svg = useRef<SVGSVGElement>(null),
    viewport = useRef<HTMLDivElement>(null),
    serial = useRef(localStorage.getItem(key))
  function navigate(open: boolean) {
    Catalog(false)
    location.hash = open ? 'editor' : 'order'
    Editor(open)
    Notice('')
    if (!open && document.fullscreenElement) document.exitFullscreen()
  }
  useEffect(() => {
    const route = () => {
      Catalog(!location.hash || location.hash === '#orders')
      Editor(location.hash === '#editor')
      if (location.hash === '#archive-map') M('history')
      else if (location.hash !== '#editor') M('')
    }
    window.addEventListener('hashchange', route)
    return () => window.removeEventListener('hashchange', route)
  }, [])
  const edit = <K extends keyof Order>(k: K, v: Order[K]) =>
      S((prev) => {
        if (prev.source && ['w', 'h', 't', 'kind', 'material'].includes(k)) return prev
        const next = { ...prev, [k]: v }
        if (
          (k === 'minRemnant' || k === 'returnPercent') &&
          prev.manualBase?.key === layoutKey(prev)
        ) {
          next.manualBase = { ...prev.manualBase, key: layoutKey(next) }
        }
        return next
      }),
    part = React.useCallback(
      (id: string, k: keyof Part, v: string | number) =>
        S((prev) => ({
          ...prev,
          parts: prev.parts.map((p) => (p.id === id ? { ...p, [k]: v } : p)),
        })),
      [],
    )
  const remove = React.useCallback(
    (id: string) => S((prev) => ({ ...prev, parts: prev.parts.filter((p) => p.id !== id) })),
    [],
  )
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('pilix-dark', dark ? '1' : '0')
  }, [dark])
  useEffect(() => {
    try {
      const latest = localStorage.getItem(key)
      if (latest !== serial.current && latest) {
        serial.current = latest
        S(readSession(latest))
        return
      }
      const value = JSON.stringify(s)
      if (value !== latest) localStorage.setItem(key, value)
      serial.current = value
      Q(true)
    } catch {
      Q(false)
    }
  }, [s])
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === key && e.newValue && e.newValue !== serial.current) {
        serial.current = e.newValue
        S(readSession(e.newValue))
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  async function commitSession(
    update: (state: ShopState) => ShopState,
    conflict = 'Данные изменились. Проверьте их и повторите действие.',
  ) {
    const before = JSON.stringify(s)
    const apply = () => {
      if (localStorage.getItem(key) !== before) throw Error(conflict)
      const next = update(s)
      const value = JSON.stringify(next)
      localStorage.setItem(key, value)
      serial.current = value
      S(next)
    }
    if (navigator.locks) await navigator.locks.request(key, apply)
    else apply()
  }
  async function complete(returns: Stock[]) {
    await commitSession(
      (current) => finishOrder(current, calc.boards, returns),
      'Заказ изменился. Закройте приёмку и проверьте актуальную карту.',
    )
    M('')
    navigate(false)
  }
  async function createOrder(name: string) {
    await commitSession((current) => fresh(current, name))
    P(0)
    M('source')
    navigate(true)
  }
  async function confirmOrderDeletion() {
    if (!deletion) return
    await commitSession((current) => deleteOrder(current, deletion))
    setDeletion(null)
    orders()
  }
  async function removeStock(item: Stock) {
    await commitSession((current) => deleteRemnant(current, item))
    if (s.source === item.id && !s.completed) {
      P(0)
      Live(null)
      Ghost(null)
    }
  }
  async function storeItem(item: Stock, original: Stock | null, extra: Stock[] = []) {
    await commitSession((current) => {
      if (original && !current.inventory.includes(original))
        throw Error('Остаток изменился. Откройте его на складе ещё раз.')
      const update = <T extends Order>(order: T): T =>
        !order.completed && order.source === item.id
          ? {
              ...order,
              kind: item.kind,
              w: item.w,
              h: item.h,
              t: item.t,
              material: item.mat,
              positions: {},
              manualBase: null,
            }
          : order
      return {
        ...update(current),
        projects: current.projects.map(update),
        inventory: original
          ? [...current.inventory.map((row) => (row === original ? item : row)), ...extra]
          : [...current.inventory, item, ...extra],
      }
    })
    if (original && original.id === s.source && !s.completed) {
      P(-1)
      Live(null)
      Ghost(null)
      fit()
    }
  }
  function pick(item: Stock | null) {
    M('')
    navigate(true)
    H(false)
    P(-1)
    S((current) => {
      const prev =
        current.completed || current.emptyCatalog ? fresh(current, nextOrderName(current)) : current
      if (!item) return chooseBlank(prev)
      return selectStock(prev, item)
    })
  }
  const fit = () => {
    Z(1)
    Y([0, 0])
    Angle(28)
    Tilt(36)
  }
  useEffect(() => {
    fit()
  }, [s.w, s.h, s.kind, s.source, three, page, workspace.boards])
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (
        e.code === 'Space' &&
        !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(
          e.target instanceof Element ? e.target.tagName : '',
        )
      ) {
        space.current = true
        e.preventDefault()
      }
    }
    function up() {
      space.current = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up)
    }
  }, [])
  const source = s.inventory.find((i) => i.id === s.source)
  const stocked: Board | undefined = source && {
    id: source.id,
    stock: true,
    signature: '',
    disc: source.shape === 'Круг',
    contour: source.contour,
    w: +source.w,
    h: +source.h,
    parts: [],
    cuts: [],
    free: [],
    used: 0,
  }
  const inspect = editor && !s.completed && stocked && (page === -1 || !calc.boards.length)
  const canvasBoards =
    stocked && !workspace.boards.some((b) => b.id === stocked.id)
      ? [stocked, ...workspace.boards]
      : workspace.boards
  const emptyBlank: Board | null =
    !catalog && editor && !busy && !s.completed && !s.parts.length && +s.w > 0 && +s.h > 0
      ? {
          id: s.kind + ' 1',
          signature: '',
          w: +s.w,
          h: +s.h,
          parts: [],
          cuts: [],
          free: [],
          used: 0,
        }
      : null
  const board = inspect
    ? calc.boards.find((b) => b.stock && b.id === source?.id) || stocked
    : calc.boards[Math.max(0, Math.min(page, calc.boards.length - 1))] || emptyBlank
  const boardStock = board?.stock ? s.inventory.find((item) => item.id === board.id) : undefined
  const cutStock = modal.startsWith('cut-stock:')
    ? s.inventory.find((item) => item.id === modal.slice('cut-stock:'.length))
    : undefined
  const view = board
      ? {
          ...s,
          ...(boardStock && !s.completed ? { kind: boardStock.kind, t: boardStock.t } : {}),
          boundary: board.contour,
          disc: board.disc,
          w: board.w,
          h: board.h,
        }
      : s,
    long = bar(s)
  function stock(kind: Kind, dim?: Format) {
    if (s.source) return
    S((prev) => (prev.source ? prev : chooseBlank(prev, kind, dim)))
    fit()
  }
  const number = (k: 'k' | 'm' | 'w' | 'h' | 't', title: string) => (
    <label
      key={k}
      title={
        s.source && ['w', 'h', 't'].includes(k)
          ? 'Размер складской заготовки. Чтобы исправить замеры, откройте Склад остатков → Изменить.'
          : title
      }
    >
      {title}
      <input
        readOnly={!!s.source && ['w', 'h', 't'].includes(k)}
        type="number"
        min="0"
        step="any"
        value={s.source ? view[k] : s[k]}
        onChange={(e) => edit(k, e.target.value)}
      />
    </label>
  )
  function mapPoint(e: Pointer) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    )
  }
  function startPiece(e: Pointer, p: PlacedPart) {
    if (tool !== 'piece' || space.current || three || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    viewport.current?.setPointerCapture(e.pointerId)
    const at = mapPoint(e)
    drag.current = {
      mode: 'piece',
      sx: e.clientX,
      sy: e.clientY,
      p,
      dx: at.x - p.x,
      dy: at.y - p.y,
    }
    Notice('')
  }
  function startView(e: Pointer) {
    if (
      (e.target instanceof Element && e.target.closest('button,input,select,label,.toolbar')) ||
      drag.current
    )
      return
    const mode =
      three && tool === 'orbit' && !space.current
        ? 'orbit'
        : tool === 'hand' || space.current || e.button === 1
          ? 'hand'
          : null
    if (!mode) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { mode, x: e.clientX, y: e.clientY, pan, angle, tilt }
  }
  function position(e: Pointer, d: PieceDrag) {
    const at = mapPoint(e)
    const piece = { ...d.p, x: Math.round(at.x - d.dx), y: long ? 0 : Math.round(at.y - d.dy) }
    return snapPiece(view, piece, board!.parts, snapRadius(svg.current))
  }
  function motion(e: Pointer) {
    const d = drag.current
    if (!d || !board) return
    if (d.mode === 'piece') {
      const { piece, guide, valid } = position(e, d)
      Ghost({ ...piece, guide, valid })
      return
    }
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (d.mode === 'orbit') {
      Angle(d.angle + dx * 0.5)
      Tilt(Math.max(8, Math.min(85, d.tilt + dy * 0.35)))
    } else Y([d.pan[0] + dx, d.pan[1] + dy])
  }
  function finish(e: Pointer) {
    const d = drag.current
    drag.current = null
    Ghost(null)
    if (d?.mode !== 'piece' || !board) return
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) {
      if (!long && !d.p.circle) Live(d.p.uid)
      return
    }
    const { piece: p, valid } = position(e, d)
    if (!valid) {
      Notice('Положение не сохранено. Проверьте границу заготовки и зазор на пропил.')
      return
    }
    const coords = Object.fromEntries(
      board.parts.map((q) => [q.uid, q.uid === p.uid ? { x: p.x, y: p.y } : { x: q.x, y: q.y }]),
    )
    edit('positions', { ...s.positions, [board.id]: { signature: board.signature, coords } })
    Notice('Положение сохранено')
  }
  function turnFromList(uid: string) {
    const i = calc.boards.findIndex((b) => b.parts.some((p) => p.uid === uid))
    if (i < 0) return
    pendingTurn.current = page !== i || three || tool !== 'piece' ? uid : null
    M('')
    P(i)
    T(false)
    Tool('piece')
    Live(uid)
    if (innerWidth < 820) H(true)
  }
  const livePiece = !three && tool === 'piece' && board?.parts.find((p) => p.uid === liveUid)
  function compactMap() {
    if (!board) return
    const parts = compactLeft(s, board)
    if (parts.every((p, i) => p === board.parts[i])) {
      Notice('Детали уже сдвинуты влево до упора')
      return
    }
    const coords = Object.fromEntries(parts.map(({ uid, x, y }) => [uid, { x, y }]))
    edit('positions', { ...s.positions, [board.id]: { signature: board.signature, coords } })
    Live(null)
    Notice('Детали сдвинуты влево')
  }
  function saveRotation(piece: PlacedPart) {
    if (!board || piece.angle == null) return
    const angle = piece.angle
    const index = Number(piece.uid.split('/').at(-1))
    const boards = workspace.boards.map((b) =>
      b.id !== board.id
        ? b
        : {
            ...b,
            parts: b.parts.map((p) => (p.uid === piece.uid ? piece : p)),
            cuts: [],
            free: [],
            changed: true,
          },
    )
    const next = {
      ...s,
      positions: {},
      parts: s.parts.map((p) =>
        p.id === piece.id ? { ...p, instanceAngles: { ...p.instanceAngles, [index]: angle } } : p,
      ),
    }
    next.manualBase = { key: layoutKey(next), boards }
    S(next)
    Live(null)
    Notice('Положение и угол сохранены')
  }
  const instanceRow = modal.startsWith('instance:')
    ? s.parts.find((p) => p.id === modal.slice(9).split('/')[0])
    : undefined
  const tools = (
    <>
      <Icon
        icon={Hand}
        title="Рука • перемещать карту"
        on={tool === 'hand'}
        onClick={() => Tool('hand')}
      />
      {three ? (
        <Icon
          icon={Rotate3D}
          title="Орбита • вращать заготовку"
          on={tool === 'orbit'}
          onClick={() => Tool('orbit')}
        />
      ) : (
        <Icon
          icon={MousePointer2}
          title="Перемещать детали мышью или пальцем"
          on={tool === 'piece'}
          onClick={() => Tool('piece')}
        />
      )}
      <i />
      <Icon icon={Minus} title="Уменьшить" onClick={() => Z(Math.max(0.3, zoom / 1.25))} />
      <span className="mono">{Math.round(zoom * 100)}%</span>
      <Icon icon={Plus} title="Увеличить" onClick={() => Z(Math.min(6, zoom * 1.25))} />
      <Icon icon={Maximize} title="Вписать в экран" onClick={fit} />
      <i />
      <Icon
        icon={Ruler}
        title={three ? 'Размеры заготовки' : 'Размеры деталей'}
        on={labels}
        onClick={() => L(!labels)}
      />{' '}
      {!three && (board?.cuts.length ?? 0) > 0 && (
        <Icon icon={ListOrdered} title="Порядок прямых резов" on={nums} onClick={() => N(!nums)} />
      )}
    </>
  )
  return (
    <>
      {catalog ? (
        <Orders
          s={s}
          remove={(order) => {
            setDeletion(order)
            M('delete-order')
          }}
          create={() => M('new')}
          stock={() => M('rack')}
          open={(i) => {
            const selected = i >= 0 ? changeProject(s, i) : s
            if (i >= 0) S(selected)
            P(selected.source && !selected.completed ? -1 : 0)
            H(innerWidth < 820)
            navigate(!selected.completed)
            if (selected.completed) {
              location.hash = 'archive-map'
              M('history')
            }
          }}
        />
      ) : !editor || s.completed ? (
        <Dashboard
          orders={orders}
          edit={edit}
          s={s}
          calc={calc}
          newOrder={() => M('new')}
          finish={() => M('finish')}
          open={() => {
            if (s.completed) {
              P(0)
              M('history')
            } else {
              navigate(true)
              M('')
            }
          }}
          stock={() => M('rack')}
          dark={dark}
          toggle={() => D(!dark)}
          change={(i) => {
            S(changeProject(s, i))
            P(0)
          }}
        />
      ) : (
        <div className="workspace" style={{ '--inspector': wide + 'px' } as React.CSSProperties}>
          <header>
            <button
              className="backArrow"
              aria-label="К сводке заказа"
              title="К сводке заказа"
              onClick={() => navigate(false)}
            >
              <ArrowLeft size={20} />
            </button>
            <b className="brand">
              <Layers3 />
              Pilix
            </b>
            <OrderNameInput
              key={s.name}
              session={s}
              rename={(name) => edit('name', name)}
              notify={Notice}
            />
            <button
              className="material"
              onClick={() => {
                H(false)
                document.querySelector<HTMLInputElement>('#material')?.focus()
              }}
            >
              {s.material} · {dims(s)[2]} мм
            </button>
            <div
              className="kpis"
              title="(Детали + полезная площадь возврата) / вся площадь материала. Подробности в экономике раскроя."
            >
              {busy
                ? 'Расчёт остатков…'
                : calc.actual && (
                    <>
                      <b>{(calc.actual.eff * 100).toFixed(1)}%</b> с возвратом ·{' '}
                      <b>{calc.boards.length}</b> заг.
                    </>
                  )}
            </div>
            <Icon icon={dark ? Sun : Moon} title="Сменить тему" onClick={() => D(!dark)} />
          </header>
          <div className="body">
            {!hide && (
              <aside>
                <div className="sectionTitle">
                  <h2>Заготовка</h2>
                  <Icon icon={PanelLeft} title="Скрыть инспектор" onClick={() => H(true)} />
                </div>
                <div className="stock">
                  <button
                    className="sourceButton"
                    onClick={() => M('source')}
                    title="Выбрать новую заготовку или остаток из ячейки"
                  >
                    {s.source ? 'Первый остаток · ' + s.source : 'Новая заготовка / со склада'}
                  </button>
                  {boardStock && !boardStock.reserved && !long && (
                    <button className="cutoutStart" onClick={() => M('cut-stock:' + boardStock.id)}>
                      Вырезать из остатка
                    </button>
                  )}
                  <label>
                    Тип заготовки
                    <select
                      disabled={!!source}
                      value={s.kind}
                      onChange={(e) => stock(e.target.value as Kind)}
                    >
                      {Object.keys(presets).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <p className="modeHint">
                    {boardStock
                      ? [boardStock.id, boardStock.slot && 'Ячейка ' + boardStock.slot]
                          .filter(Boolean)
                          .join(' · ')
                      : modeHint[s.kind]}
                  </p>
                  <label>
                    Материал
                    <input
                      list="materials"
                      id="material"
                      readOnly={!!s.source}
                      title={
                        s.source
                          ? 'Материал выбранного остатка. Изменения доступны на складе.'
                          : 'Введите материал или выберите из списка'
                      }
                      value={s.material}
                      onChange={(e) => edit('material', e.target.value)}
                    />
                    <datalist id="materials">
                      {['ЛДСП · Дуб', 'Фанера', 'Сосна', 'Сталь'].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </datalist>
                  </label>
                  <div className="dimensions">
                    {number('w', board?.disc && !long ? 'Диаметр, мм' : 'Длина, мм')}
                    {!(board?.disc && !long) &&
                      number('h', s.kind === 'Кругляк' ? 'Диаметр, мм' : 'Ширина, мм')}
                    {s.kind !== 'Кругляк' && number('t', 'Толщина, мм')}
                  </div>
                  {!s.source && s.kind === 'Лист' && (
                    <div className="presets">
                      {[
                        [2800, 2070],
                        [2440, 1220],
                      ].map(([w, h]) => (
                        <button key={w} onClick={() => stock('Лист', [w, h, s.t])}>
                          {w} × {h}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <Economy s={s} calc={calc} edit={edit} />
                <details className="saw">
                  <summary>
                    <Settings2 size={16} />
                    Параметры реза <ChevronDown size={15} />
                  </summary>
                  <div className="dimensions">
                    {number('k', 'Пропил, мм')}
                    {number('m', long ? 'Отступ с торцов, мм' : 'Обрезка края, мм')}
                  </div>
                </details>
                <div className="sectionTitle">
                  <h2>
                    Детали <small>{s.parts.length}</small>
                  </h2>
                  <button
                    title="Создать детали или загрузить таблицу и плоский контур DXF / CDW"
                    onClick={() => M('add')}
                  >
                    <Plus size={15} />
                    Добавить
                  </button>
                </div>
                <PartsTable
                  parts={s.parts}
                  active={active}
                  long={long}
                  A={A}
                  part={part}
                  remove={remove}
                  M={M}
                />
                <button className="legacy" onClick={orders}>
                  Все заказы и архив
                </button>
                <button className="legacy" onClick={() => M('rack')}>
                  Склад остатков
                </button>
                <div
                  className="resize"
                  role="separator"
                  aria-label="Ширина инспектора"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key.startsWith('Arrow'))
                      W(Math.max(350, Math.min(560, wide + (e.key === 'ArrowLeft' ? -10 : 10))))
                  }}
                  onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                  onPointerMove={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId))
                      W(Math.max(350, Math.min(560, e.clientX)))
                  }}
                />
              </aside>
            )}
            <main>
              <nav>
                {hide && (
                  <Icon
                    icon={PanelLeft}
                    title="Открыть заготовку и детали"
                    onClick={() => H(false)}
                  />
                )}
                <h1>Карта раскроя</h1>
                <div className="seg">
                  <button
                    aria-pressed={!three}
                    title="Вид сверху и ручное расположение деталей"
                    onClick={() => {
                      T(false)
                      Tool('piece')
                    }}
                  >
                    2D
                  </button>
                  <button
                    aria-pressed={three}
                    title="Объёмный вид. Потяните для вращения"
                    onClick={() => {
                      T(true)
                      Tool('orbit')
                    }}
                  >
                    <Box size={14} />
                    3D
                  </button>
                </div>
                <Icon
                  icon={Expand}
                  title="На весь экран"
                  onClick={() => {
                    H(true)
                    if (document.fullscreenElement) document.exitFullscreen()
                    else
                      document
                        .querySelector('.workspace')
                        ?.requestFullscreen?.()
                        .catch(() => {})
                  }}
                />
                <button
                  disabled={
                    busy ||
                    !s.parts.length ||
                    (s.optimizedKey === layoutKey(s) &&
                      !s.manualBase &&
                      !Object.keys(s.positions || {}).length)
                  }
                  onClick={() => {
                    S((prev) => ({
                      ...prev,
                      optimizedKey: layoutKey(prev),
                      manualBase: null,
                      positions: {},
                    }))
                    Live(null)
                    P(0)
                  }}
                >
                  Оптимизировать
                </button>
                <button disabled={!board?.parts.length || busy} onClick={() => M('export')}>
                  <Download size={16} />
                  Экспорт
                </button>
              </nav>
              <div
                className={'viewport mode-' + tool}
                ref={viewport}
                onPointerDown={startView}
                onPointerMove={motion}
                onPointerUp={finish}
                onPointerCancel={() => {
                  drag.current = null
                  Ghost(null)
                }}
              >
                {(s.manualBase || Object.keys(s.positions || {}).length > 0) && (
                  <div className="resetLayout" onPointerDown={(e) => e.stopPropagation()}>
                    {board && board.parts.length > 1 && board.parts.some((p) => p.contour) && (
                      <button onClick={compactMap}>Уплотнить влево</button>
                    )}
                    <button
                      onClick={() => {
                        S((prev) => ({
                          ...prev,
                          manualBase: null,
                          positions: {},
                          optimizedKey: layoutKey(prev),
                        }))
                        Live(null)
                        Notice('Автоматическая раскладка восстановлена')
                      }}
                    >
                      Вернуть автораскладку
                    </button>
                  </div>
                )}
                <div className="caption">
                  {board?.stock
                    ? 'Остаток ' + board.id
                    : s.kind + ' ' + String(Math.max(1, page + 1)).padStart(2, '0')}
                  <small>
                    {board?.disc ? 'Ø ' + view.w + ' × ' + view.t : dims(view).join(' × ')} мм
                    {inspect && board && !board.parts.length && s.parts.length
                      ? ' · на этом остатке деталей нет'
                      : ''}
                  </small>
                </div>
                {busy ? (
                  <div className="skeleton">Пересчёт раскроя…</div>
                ) : livePiece && board ? (
                  <LiveRotation
                    key={livePiece.uid}
                    s={view}
                    b={board}
                    p={livePiece}
                    labels={labels}
                    nums={nums}
                    zoom={zoom}
                    pan={pan}
                    close={() => Live(null)}
                    save={saveRotation}
                  />
                ) : board ? (
                  <div
                    className="stage"
                    style={{
                      transform: 'translate(' + pan[0] + 'px,' + pan[1] + 'px) scale(' + zoom + ')',
                    }}
                  >
                    {three ? (
                      <Orbit
                        s={view}
                        b={board}
                        angle={angle}
                        tilt={tilt}
                        labels={labels}
                        active={active}
                        select={A}
                      />
                    ) : canvasBoards.length > 1 ? (
                      <BoardCanvas
                        s={s}
                        boards={canvasBoards}
                        returnsByBoard={calc.returnsByBoard}
                        labels={labels}
                        numbers={nums}
                        canDrag={() => tool === 'piece' && !space.current}
                        turn={turnFromList}
                        notice={Notice}
                        save={(boards, id) => {
                          S((prev) => ({
                            ...prev,
                            positions: {},
                            manualBase: { key: layoutKey(prev), boards },
                          }))
                          P(boards.filter((b) => b.parts.length).findIndex((b) => b.id === id))
                          Notice('Положение сохранено')
                        }}
                      />
                    ) : (
                      <Drawing
                        s={view}
                        b={board}
                        returns={calc.returnsByBoard?.[board.id]}
                        ghost={ghost}
                        onPiece={startPiece}
                        labels={labels}
                        numbers={nums}
                        active={active}
                        select={A}
                        svgRef={svg}
                      />
                    )}
                  </div>
                ) : (
                  <div className="empty">
                    <h2>{calc.error ? 'Проверьте спецификацию' : 'Добавьте первую деталь'}</h2>
                    <p>
                      {calc.error ||
                        'Выберите заготовку, затем введите размеры деталей или загрузите таблицу.'}
                    </p>
                    <button onClick={() => (calc.error ? H(false) : M('add'))}>
                      {calc.error ? 'Открыть инспектор' : 'Добавить детали'}
                    </button>
                  </div>
                )}
                <div className="toolbar">{tools}</div>
              </div>
              <div className="legend">
                <span>
                  <i />
                  Детали
                </span>
                <span title="Материал, автоматически выбранный для возврата на склад">
                  <i />
                  {three || livePiece || !board?.parts.length ? 'Свободный материал' : 'К возврату'}
                </span>
                <span>
                  <i />
                  Обрезка края и пропил
                </span>
                {!three && !livePiece && !!board?.parts.length && (
                  <span className="smallOffcut">
                    <i /> Мелкие остатки
                  </span>
                )}
              </div>
              <div className="returnStrip">
                <div>
                  <strong>Возврат на склад</strong>
                  <small role="status">
                    {busy
                      ? 'Пересчёт по карте…'
                      : calc.actual
                        ? `Автоподбор · ${calc.actual.count} шт. по заказу`
                        : 'Добавьте детали для расчёта'}
                  </small>
                </div>
                <button
                  disabled={busy || !calc.boards.length || !!s.completed}
                  onClick={() => M('finish')}
                >
                  Проверить остатки
                </button>
              </div>
              <div className="sheetbar">
                {stocked && source && !calc.boards.some((b) => b.stock && b.id === source.id) && (
                  <button aria-pressed={!!inspect} onClick={() => P(-1)}>
                    Остаток {source.id} · без деталей
                  </button>
                )}
                {calc.boards.map((b, i) => (
                  <button key={b.id} aria-pressed={b.id === board?.id} onClick={() => P(i)}>
                    <Drawing s={{ ...s, w: b.w, h: b.h }} b={b} mini />
                    <span>
                      {b.stock ? 'Остаток ' + b.id : s.kind + ' ' + (i + 1)}
                      <small>Занято {((b.fill ?? 0) * 100).toFixed(1)}%</small>
                    </span>
                  </button>
                ))}
              </div>
              <div className="status">
                {saved ? 'На этом устройстве' : 'Хранилище заполнено'}
                <span role="status">
                  {notice ||
                    (three
                      ? 'Потяните для вращения · рука для перемещения'
                      : 'Нажмите деталь для поворота · перетащите для перемещения')}
                </span>
              </div>
            </main>
          </div>
        </div>
      )}
      {modal && (s.parts || ['new', 'rack', 'delete-order'].includes(modal)) && (
        <Modal close={() => M('')}>
          {modal.startsWith('instance:') && instanceRow ? (
            <InstanceRotation
              onMap={turnFromList}
              row={instanceRow}
              initial={Number(modal.split('/').at(-1))}
              boards={calc.boards}
              close={() => M('')}
              save={(id, i, value) =>
                S((prev) => ({
                  ...prev,
                  parts: prev.parts.map((p) =>
                    p.id === id ? { ...p, instanceAngles: { ...p.instanceAngles, [i]: value } } : p,
                  ),
                }))
              }
            />
          ) : modal.startsWith('vector:') ? (
            <Vector
              initial={s.parts.find((p) => p.id === modal.slice(7))}
              apply={(shape) => {
                edit(
                  'parts',
                  s.parts.map((p) => (p.id === modal.slice(7) ? { ...p, ...shape } : p)),
                )
                M('')
              }}
            />
          ) : modal === 'finish' && !s.completed ? (
            calc.boards.length ? (
              <Receipt
                s={s}
                boards={calc.boards}
                returnsByBoard={calc.returnsByBoard!}
                close={() => M('')}
                commit={complete}
              />
            ) : (
              <p role="status">
                {busy ? 'Обновляем раскрой…' : calc.error || 'Нет деталей для приёмки.'}
              </p>
            )
          ) : modal === 'history' ? (
            <>
              <h2>{s.name}</h2>
              <p>Завершён · Принято остатков: {s.completed?.returns.length}</p>
              <select aria-label="Карта" value={page} onChange={(e) => P(+e.target.value)}>
                {calc.boards.map((b, i) => (
                  <option value={i} key={i}>
                    {b.id}
                  </option>
                ))}
              </select>
              {board && <Drawing s={view} b={board} labels />}
            </>
          ) : modal === 'delete-order' && deletion ? (
            <ConfirmRemoval
              title={'Удалить заказ «' + deletion.name + '»?'}
              confirm={confirmOrderDeletion}
              cancel={() => M('')}
            >
              <p>
                {deletion.completed
                  ? 'Из архива будут удалены заказ и его карты раскроя.'
                  : 'Будут удалены заказ, его детали и карты раскроя.'}
              </p>
            </ConfirmRemoval>
          ) : modal === 'new' ? (
            <NewOrderForm session={s} create={createOrder} />
          ) : modal.startsWith('cut-stock:') && !cutStock ? (
            <p role="alert">Этот остаток уже списан со склада.</p>
          ) : modal === 'rack' || modal === 'source' || cutStock ? (
            <Source
              s={s}
              manage={modal !== 'source'}
              initialItem={cutStock}
              pick={pick}
              close={() => M('')}
              save={storeItem}
              remove={removeStock}
            />
          ) : modal === 'add' ? (
            <Add
              s={s}
              close={() => M('')}
              apply={(items) => {
                const next = { ...s, parts: [...s.parts, ...items] }
                if (
                  items.some(
                    (p) =>
                      !p.name.trim() ||
                      +p.w <= 0 ||
                      (!long && p.shape !== 'Круг' && +p.h <= 0) ||
                      !Number.isInteger(+p.q) ||
                      +p.q < 1,
                  ) ||
                  next.parts.reduce((a, p) => a + Number(p.q), 0) > 2000
                )
                  throw Error('Проверьте размеры и количество. Лимит — 2000 экземпляров.')
                S(next)
              }}
            />
          ) : (
            <>
              <h2>Экспорт раскроя</h2>
              <p>
                PDF содержит все заготовки. DXF содержит контуры выбранной заготовки в миллиметрах
                для подготовки программы в CAM.
              </p>
              <footer>
                <button disabled={!board} onClick={() => board && dxf(board)}>
                  DXF · {page + 1}
                </button>
                <button className="primary" onClick={() => window.print()}>
                  Печать / PDF
                </button>
              </footer>
            </>
          )}
        </Modal>
      )}
      {printing && !catalog && (
        <div className="print">
          {!editor && (
            <section>
              <h1>{s.name} · Закупка материала</h1>
              <p>
                {s.material} · со склада {calc.boards.filter((b) => b.stock).length} шт. · к закупке{' '}
                {calc.boards.filter((b) => !b.stock).length} шт.
              </p>
            </section>
          )}
          {calc.boards.map((b, i) => (
            <article key={i}>
              <h1>
                {s.name} · {s.kind} {i + 1}
              </h1>
              <p>
                {s.material} · {dims({ ...s, w: b.w, h: b.h }).join(' × ')} мм · пропил {s.k} мм
              </p>
              <Drawing s={{ ...s, w: b.w, h: b.h }} b={b} labels numbers />
            </article>
          ))}
        </div>
      )}
    </>
  )
}
