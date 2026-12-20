import type {
  AcceptedPiece,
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
import { useWheelZoom, clampZoom } from './useWheelZoom'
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
  ClipboardList,
  FolderOpen,
  Warehouse,
  ChevronRight,
  LayoutGrid,
  List,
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
import { bar, dims } from './model'
import { Drawing, MapPreview } from './Map'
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
import { BoardGallery, BoardRail, ReturnReview } from './Boards'
import { allSheets, BoardChooser, partCount, percent, pieces, pos, scraps } from './Workshop'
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
function Modal({
  children,
  close,
  className,
}: {
  children: React.ReactNode
  close: () => void
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
    ref.current?.querySelector<HTMLButtonElement>('[data-confirm-removal]')?.focus()
  }, [])
  return (
    <dialog className={className} ref={ref} onCancel={close}>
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
    [wide, W] = useState(244),
    [zoom, Z] = useState(1),
    [pan, Y] = useState<Point>([0, 0]),
    [saved, Q] = useState(true)
  const [focused, focus] = useState<string | null>(null)
  const [allMode, setAllMode] = useState(location.hash === '#editor-all')
  const [showCatalog, Catalog] = useState(!location.hash || location.hash === '#orders')
  const catalog = showCatalog || s.emptyCatalog
  const [deletion, setDeletion] = useState<Order | null>(null)
  const { calc: workspace, busy } = useCalculation(s, !catalog)
  useEffect(() => {
    const mq = window.matchMedia('(max-width:819px)')
    const sync = () => H(mq.matches)
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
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
  const [editor, Editor] = useState(location.hash === '#editor' || location.hash === '#editor-all'),
    [tool, Tool] = useState('piece'),
    [angle, Angle] = useState(28),
    [tilt, Tilt] = useState(36),
    [ghost, Ghost] = useState<(PlacedPart & { valid: boolean; guides: SnapGuide[] }) | null>(null),
    [notice, Notice] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => Notice(''), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])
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
  useWheelZoom(
    viewport,
    (event, factor) => {
      const surface = viewport.current?.querySelector(three ? '.orbitScene .drawing' : '.stage')
      if (!surface || drag.current || event.buttons) return
      const next = clampZoom(zoom * factor, 6)
      if (next === zoom) return
      const bounds = surface.getBoundingClientRect()
      // 2D uses a CSS transform. The orbit camera pans inside its SVG viewBox.
      const dx = event.clientX - bounds.left - bounds.width / 2 - (three ? pan[0] : 0)
      const dy = event.clientY - bounds.top - bounds.height / 2 - (three ? pan[1] : 0)
      Y([pan[0] + dx * (1 - next / zoom), pan[1] + dy * (1 - next / zoom)])
      Z(next)
    },
    editor && !catalog && !s.completed,
  )
  function navigate(open: boolean) {
    Catalog(false)
    if (location.hash !== (open ? '#editor' : '#order'))
      history.pushState(null, '', open ? '#editor' : '#order')
    setAllMode(false)
    Editor(open)
    Notice('')
    if (!open && document.fullscreenElement) document.exitFullscreen()
  }
  useEffect(() => {
    const route = () => {
      Catalog(!location.hash || location.hash === '#orders')
      Editor(location.hash === '#editor' || location.hash === '#editor-all')
      setAllMode(location.hash === '#editor-all')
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
  async function complete(returns: Stock[], accepted: AcceptedPiece[]) {
    await commitSession(
      (current) => finishOrder(current, calc.boards, returns, accepted),
      'Заказ изменился. Закройте приёмку и проверьте актуальную карту.',
    )
    M('')
    navigate(false)
  }
  async function createOrder(name: string) {
    await commitSession((current) => fresh(current, name))
    P(0)
    focus(null)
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
    // Keep an edge tap and the orbit drag on the same SVG. Capturing on
    // the parent would retarget pointerup before the edge can be selected.
    const surface =
      mode === 'orbit' && e.target instanceof SVGElement ? e.target.closest('svg') : null
    const receiver = surface || e.currentTarget
    receiver.setPointerCapture(e.pointerId)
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
      const { piece, guides, valid } = position(e, d)
      Ghost({ ...piece, guides, valid })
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
  function showBoards(all: boolean) {
    setAllMode(all)
    Live(null)
    if (editor) history.replaceState(null, '', all ? '#editor-all' : '#editor')
    fit()
  }
  function selectBoard(i: number) {
    showBoards(false)
    P(i)
    focus(null)
  }
  const focusPart = React.useCallback(
    (id: string) => {
      const i = calc.boards.findIndex((b) => b.parts.some((p) => p.id === id))
      if (i >= 0 && (!board?.parts.some((p) => p.id === id) || allMode)) selectBoard(i)
      focus(id)
    },
    [calc.boards, board, allMode],
  )
  function turnFromList(uid: string) {
    showBoards(false)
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
  const selectedPart =
    active ?? (board?.parts.some((p) => p.id === focused) ? focused : board?.parts[0]?.id)
  const index = board ? calc.boards.indexOf(board) : -1
  const multiple = canvasBoards.length > 1
  const allVisible = allMode && multiple && !three
  const regionCount = board ? (calc.returnsByBoard?.[board.id]?.length ?? 0) : 0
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
      <Icon icon={Minus} title="Уменьшить" onClick={() => Z(clampZoom(zoom / 1.25, 6))} />
      <span className="mono">{Math.round(zoom * 100)}%</span>
      <Icon icon={Plus} title="Увеличить" onClick={() => Z(clampZoom(zoom * 1.25, 6))} />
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
          dark={dark}
          toggle={() => D(!dark)}
          open={(order, target) => {
            const i = s.projects.indexOf(order)
            const selected = i >= 0 ? changeProject(s, i) : s
            if (i >= 0) S(selected)
            P(selected.source && !selected.completed && target === 'map' ? -1 : 0)
            H(innerWidth < 820)
            focus(null)
            A(null)
            Live(null)
            T(false)
            Tool('piece')
            navigate(target === 'map' && !selected.completed)
            if (target === 'review') M('review')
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
              M('history')
            } else {
              navigate(true)
              M('')
            }
          }}
          stock={() => M('rack')}
          dark={dark}
          toggle={() => D(!dark)}
          page={page}
          choose={P}
          review={() => M('review')}
          enlarge={() => M('history')}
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
            <div className="spacer" />
            <div className="kpis" title="Использование площади материала во всём заказе">
              {busy
                ? 'Расчёт остатков…'
                : calc.actual &&
                  !!calc.actual.total && (
                    <>
                      <span>
                        На детали <b>{percent(calc.actual.used / calc.actual.total)}</b>
                      </span>
                      <span>
                        С учётом возврата <b>{percent(calc.actual.eff)}</b>
                      </span>
                    </>
                  )}
            </div>
            <button
              className="plain summaryLink"
              aria-label="Сводка заказа"
              onClick={() => navigate(false)}
            >
              <ClipboardList size={17} />
              <span>Сводка заказа</span>
            </button>
            <i className="divider" />
            <Icon icon={dark ? Sun : Moon} title="Сменить тему" onClick={() => D(!dark)} />
          </header>
          <div className="body">
            {!hide && (
              <>
                <div className="hideAside" onClick={() => H(true)} />
                <aside>
                  <div className="inspectorBody">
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
                        <span>
                          <strong>{s.material || 'Выберите материал'}</strong>
                          <small>
                            {source ? 'Остаток ' + source.id : s.kind} ·{' '}
                            {s.kind === 'Кругляк' ? 'Ø ' + view.h : view.t} мм
                          </small>
                        </span>
                        <ChevronDown size={16} />
                      </button>
                      {boardStock && !boardStock.reserved && !long && (
                        <button
                          className="cutoutStart"
                          onClick={() => M('cut-stock:' + boardStock.id)}
                        >
                          Вырезать из остатка
                        </button>
                      )}
                      <details
                        className="blankSettings"
                        key={s.source || s.name}
                        open={!!source || !s.parts.length}
                      >
                        <summary title="Изменить тип, материал и размеры">
                          <span>Формат, мм</span>
                          <strong>{board?.disc ? 'Ø ' + view.w : view.w + ' × ' + view.h}</strong>
                          <ChevronDown size={14} />
                        </summary>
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
                      </details>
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
                    <div className="cutInfo">
                      <span>Пропил {s.k} мм</span>
                      <span>Отступ {s.m} мм</span>
                    </div>
                    <div className="sectionTitle">
                      <h2>
                        Детали <small>{partCount(s)} шт.</small>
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
                      active={selectedPart ?? null}
                      focusPart={focusPart}
                      long={long}
                      A={A}
                      part={part}
                      remove={remove}
                      M={M}
                    />
                  </div>
                  <div className="inspectorFoot">
                    <button className="plain" aria-label="Все заказы и архив" onClick={orders}>
                      <FolderOpen size={16} />
                      Заказы и архив
                    </button>
                    <button className="plain" aria-label="Склад остатков" onClick={() => M('rack')}>
                      <Warehouse size={16} />
                      Склад остатков <small>{s.inventory.length}</small>
                    </button>
                  </div>
                  <div
                    className="resize"
                    role="separator"
                    aria-label="Ширина инспектора"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key.startsWith('Arrow'))
                        W(Math.max(232, Math.min(560, wide + (e.key === 'ArrowLeft' ? -10 : 10))))
                    }}
                    onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                    onPointerMove={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId))
                        W(Math.max(232, Math.min(560, e.clientX)))
                    }}
                  />
                </aside>
              </>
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
                  className="primary"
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
                <button
                  className="exportBtn"
                  aria-label="Экспорт"
                  disabled={!board?.parts.length || busy}
                  onClick={() => M('export')}
                >
                  <Download size={16} />
                  <span>Экспорт</span>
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
                  {index >= 0 ? (
                    <BoardChooser
                      kind={s.kind}
                      boards={calc.boards}
                      index={index}
                      choose={selectBoard}
                      gallery={() => M('gallery')}
                      extra={allVisible ? allSheets(s.kind) : undefined}
                    />
                  ) : (
                    <strong>{board?.stock ? 'Остаток ' + board.id : s.kind}</strong>
                  )}
                  <small>
                    {allVisible
                      ? canvasBoards.length + ' шт.'
                      : (board?.disc ? 'Ø ' + view.w + ' × ' + view.t : dims(view).join(' × ')) +
                        ' мм'}
                    {inspect && board && !board.parts.length && s.parts.length
                      ? ' · на этом остатке деталей нет'
                      : ''}
                  </small>
                  <div className="spacer" />
                  {board && (
                    <span>
                      {pieces(allVisible ? partCount(s) : board.parts.length)} ·{' '}
                      {scraps(allVisible ? (calc.actual?.count ?? 0) : regionCount)}
                    </span>
                  )}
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
                      transform: three
                        ? undefined
                        : 'translate(' + pan[0] + 'px,' + pan[1] + 'px) scale(' + zoom + ')',
                    }}
                  >
                    {three ? (
                      <Orbit
                        key={board.id}
                        canPick={tool === 'orbit'}
                        fitView={() => {
                          Z(1)
                          Y([0, 0])
                        }}
                        s={view}
                        b={board}
                        angle={angle}
                        tilt={tilt}
                        zoom={zoom}
                        pan={pan}
                        labels={labels}
                        active={selectedPart}
                        select={A}
                      />
                    ) : allVisible ? (
                      <BoardCanvas
                        s={s}
                        boards={canvasBoards}
                        active={selectedPart}
                        select={A}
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
                        onRegion={tool === 'piece' && !livePiece ? () => M('finish') : undefined}
                        ghost={ghost}
                        onPiece={startPiece}
                        labels={labels}
                        numbers={nums}
                        active={selectedPart}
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
                {!three && (
                  <span>
                    <i className="selKey" />
                    Выбрано
                  </span>
                )}
                <span>
                  <i className="hatch" />
                  {three || livePiece || !board?.parts.length ? 'Свободный материал' : 'На склад'}
                </span>
                <span className="wideKey">
                  <i className="kerfKey" />
                  Обрезка и пропил
                </span>
                {!three && !livePiece && !!board?.parts.length && (
                  <span className="wideKey">
                    <i className="wasteKey" />
                    Мелкие остатки
                  </span>
                )}
                <span className="units">Размеры в мм</span>
              </div>
              {board && (
                <div className="phoneParts">
                  <div className="sectionTitle">
                    <h2>
                      Детали <small>{board.parts.length} шт.</small>
                    </h2>
                    <button className="plain link" onClick={() => H(false)}>
                      <List size={15} />
                      Все детали
                    </button>
                  </div>
                  {s.parts.map((part, i) => {
                    const q = board.parts.filter((p) => p.id === part.id).length
                    return q ? (
                      <button
                        key={part.id}
                        className={
                          'plain phonePart' + (part.id === selectedPart ? ' selected' : '')
                        }
                        onClick={() => focus(part.id)}
                      >
                        <span className="seq">{pos(i)}</span>
                        <span>
                          {part.name}
                          <small>
                            {part.w}
                            {long ? '' : ' × ' + part.h} мм
                          </small>
                        </span>
                        <span>{q} шт.</span>
                      </button>
                    ) : null
                  })}
                </div>
              )}
              <div className="editorRail">
                {stocked && source && !calc.boards.some((b) => b.stock && b.id === source.id) && (
                  <button
                    className="unused"
                    aria-pressed={!!inspect}
                    onClick={() => selectBoard(-1)}
                  >
                    Остаток {source.id} · без деталей
                  </button>
                )}
                <BoardRail
                  s={s}
                  boards={calc.boards}
                  index={allVisible ? -1 : index}
                  choose={selectBoard}
                  regions={calc.returnsByBoard}
                  active={selectedPart}
                  tone="editor"
                />
                {multiple && !three && (
                  <button
                    className="icon"
                    aria-label={allSheets(s.kind)}
                    title={allSheets(s.kind) + ' · перенос деталей между заготовками'}
                    aria-pressed={allVisible}
                    onClick={() => showBoards(!allMode)}
                  >
                    <LayoutGrid size={17} />
                  </button>
                )}
                <div className="spacer" />
                <button
                  className="returnStrip"
                  disabled={busy || !calc.boards.length}
                  aria-label="Проверить остатки"
                  onClick={() => M('finish')}
                >
                  <span>
                    <small role="status">
                      {busy
                        ? 'Пересчёт по карте…'
                        : calc.actual
                          ? 'На склад · ' + calc.actual.count + ' шт.'
                          : 'Возврат на склад'}
                    </small>
                    Проверить остатки
                  </span>
                  <ChevronRight size={16} />
                </button>
              </div>
              {(!saved || notice) && (
                <div className="status" role="status" onClick={() => Notice('')}>
                  {saved ? notice : 'Хранилище заполнено'}
                </div>
              )}
            </main>
          </div>
        </div>
      )}
      {modal === 'gallery' && (
        <BoardGallery
          s={s}
          boards={calc.boards}
          index={index}
          choose={selectBoard}
          close={() => M('')}
          regions={calc.returnsByBoard}
        />
      )}
      {modal === 'review' && (
        <ReturnReview
          s={s}
          calc={calc}
          close={() => M('')}
          choose={P}
          action={() => M(s.completed ? 'order-stock' : 'finish')}
        />
      )}
      {modal && modal !== 'review' && modal !== 'gallery' && (
        <Modal
          key={modal}
          className={
            modal === 'finish'
              ? 'fullDialog finishDialog'
              : modal === 'rack' || modal === 'order-stock'
                ? 'fullDialog stockDialog'
                : modal === 'history'
                  ? 'historyDialog'
                  : ''
          }
          close={() => M('')}
        >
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
                initialIndex={Math.max(0, index)}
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
              {s.completed && (
                <p>Завершён · Принято остатков на склад — {s.completed.returns.length}</p>
              )}
              <select
                aria-label="Карта"
                value={Math.max(index, 0)}
                onChange={(e) => P(+e.target.value)}
              >
                {calc.boards.map((b, i) => (
                  <option value={i} key={i}>
                    {b.id}
                  </option>
                ))}
              </select>
              {board && (
                <MapPreview
                  key={board.id}
                  s={view}
                  b={board}
                  returns={calc.returnsByBoard?.[board.id]}
                />
              )}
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
          ) : modal === 'rack' || modal === 'order-stock' || modal === 'source' || cutStock ? (
            <Source
              s={s}
              manage={modal !== 'source'}
              fromOrder={modal === 'order-stock'}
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
                  DXF · {board?.id}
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
              <Drawing
                s={{ ...s, w: b.w, h: b.h }}
                b={b}
                labels
                numbers
                returns={calc.returnsByBoard?.[b.id]}
              />
            </article>
          ))}
        </div>
      )}
    </>
  )
}
