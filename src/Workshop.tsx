import { useEffect, useRef, type ReactNode } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Layers3,
  Moon,
  Plus,
  Search,
  Sun,
  Warehouse,
  X,
} from 'lucide-react'
import type { Board, Kind, Order, Paths, ShopState } from './types'
import { area } from './contours'

const plurals = new Intl.PluralRules('ru')
export function quantity(n: number, forms: [string, string, string]) {
  const rule = plurals.select(n)
  return n + ' ' + forms[rule === 'one' ? 0 : rule === 'few' ? 1 : 2]
}
export const pieces = (n: number) => quantity(n, ['деталь', 'детали', 'деталей'])
export const scraps = (n: number) => quantity(n, ['остаток', 'остатка', 'остатков'])
export const sheets = (n: number, kind: Kind) =>
  quantity(
    n,
    kind === 'Лист' ? ['лист', 'листа', 'листов'] : ['заготовка', 'заготовки', 'заготовок'],
  )
export const boardName = (kind: Kind, b: Board, i: number) =>
  b.stock ? 'Остаток ' + b.id : kind + ' ' + (i + 1)
export const allSheets = (kind: Kind) => (kind === 'Лист' ? 'Все листы' : 'Все заготовки')
export const bySheet = (kind: Kind) => (kind === 'Лист' ? 'по листам' : 'по заготовкам')
export const partCount = (s: Order) => s.parts.reduce((n, p) => n + (+p.q || 0), 0)
export const pos = (i: number) => String(i + 1).padStart(2, '0')
export const percent = (ratio: number) =>
  (ratio * 100).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' %'
export const square = (mm2: number, precision = 4) =>
  (mm2 / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: precision }) + ' м²'
export const surface = (regions: Paths[]) => regions.reduce((a, p) => a + area(p), 0)
export const matches = (text: string, query: string) => {
  const fold = (s: string) =>
    s
      .toLocaleLowerCase('ru')
      .replaceAll('ё', 'е')
      .replace(/\s+/g, '')
      .replace(/(\d)[xх×](?=\d)/g, '$1×')
  return fold(text).includes(fold(query))
}
export type NavProps = {
  s: ShopState
  dark: boolean
  toggle: () => void
  orders: () => void
  newOrder?: () => void
  stock?: () => void
}
export function WorkshopHeader({ s, dark, toggle, orders, stock, newOrder }: NavProps) {
  return (
    <header className="shopTop">
      <button className="brand plain" aria-label="Pilix" onClick={orders}>
        <Layers3 />
        Pilix
      </button>
      <i className="divider" />
      <button className="plain toOrders" onClick={orders}>
        <FolderOpen size={17} /> Все заказы
      </button>
      {newOrder && (
        <>
          <ChevronRight className="crumb" size={16} />
          <strong className="crumb" title={s.name}>
            {s.name}
          </strong>
        </>
      )}
      <div className="spacer" />
      {newOrder && (
        <button className="plain newOrder" onClick={newOrder}>
          <Plus size={16} />
          Новый заказ
        </button>
      )}
      {stock && (
        <button className="plain toStock" aria-label="Склад остатков" onClick={stock}>
          <Warehouse size={17} />
          Склад остатков <small>{s.inventory.length}</small>
        </button>
      )}
      <i className="divider" />
      <button className="icon" title="Сменить тему" aria-label="Сменить тему" onClick={toggle}>
        {dark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    </header>
  )
}
export function SearchBox({
  value,
  placeholder,
  change,
}: {
  value: string
  placeholder: string
  change: (v: string) => void
}) {
  return (
    <label className="find">
      <Search size={16} />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  )
}
export function Pager({
  page,
  per,
  total,
  go,
}: {
  page: number
  per: number
  total: number
  go: (v: number) => void
}) {
  const count = Math.ceil(total / per)
  if (count <= 1) return null
  const start = Math.max(0, Math.min(page - 2, count - 5))
  return (
    <div className="pager">
      <span>
        {page * per + 1}–{Math.min((page + 1) * per, total)} из {total}
      </span>
      <div className="spacer" />
      <button
        className="icon"
        aria-label="Предыдущая страница"
        onClick={() => go(page - 1)}
        disabled={!page}
      >
        <ChevronLeft size={17} />
      </button>
      {Array.from({ length: Math.min(count, 5) }, (_, n) => start + n).map((i) => (
        <button
          key={i}
          className="icon"
          aria-current={page === i ? 'page' : undefined}
          onClick={() => go(i)}
        >
          {i + 1}
        </button>
      ))}
      <button
        className="icon"
        aria-label="Следующая страница"
        onClick={() => go(page + 1)}
        disabled={page === count - 1}
      >
        <ChevronRight size={17} />
      </button>
    </div>
  )
}

export function BoardChooser({
  boards,
  index,
  kind,
  choose,
  disabled = false,
  extra,
  gallery,
}: {
  boards: Board[]
  index: number
  kind: Kind
  choose: (i: number) => void
  disabled?: boolean
  extra?: string
  gallery?: () => void
}) {
  const active = boards[index]
  if (!active) return null
  const title =
    extra || boardName(kind, active, index) + (boards.length > 1 ? ' из ' + boards.length : '')
  return (
    <div className="boardChooser">
      {boards.length > 1 && (
        <button
          className="icon"
          aria-label="Предыдущая заготовка"
          disabled={disabled || index === 0}
          onClick={() => choose(index - 1)}
        >
          <ChevronLeft size={16} />
        </button>
      )}
      {gallery ? (
        boards.length === 1 && !extra ? (
          <strong>{title}</strong>
        ) : (
          <button className="plain" aria-label="Выбрать заготовку" onClick={gallery}>
            <strong>{title}</strong>
            <ChevronRight className="down" size={14} />
          </button>
        )
      ) : (
        <label>
          <strong>{title}</strong>
          <ChevronRight className="down" size={14} />
          <select
            aria-label="Заготовка"
            value={extra ? -1 : index}
            disabled={disabled}
            onChange={(e) => choose(+e.target.value)}
          >
            {extra && (
              <option value={-1} disabled>
                {extra}
              </option>
            )}
            {boards.map((b, i) => (
              <option key={b.id} value={i}>
                {b.id} · {b.w} × {b.h} мм
              </option>
            ))}
          </select>
        </label>
      )}
      {boards.length > 1 && (
        <button
          className="icon"
          aria-label="Следующая заготовка"
          disabled={disabled || index >= boards.length - 1}
          onClick={() => choose(index + 1)}
        >
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  )
}
export function Panel({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={wide ? 'panel widePanel' : 'panel'}
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
    >
      <button className="icon" aria-label="Закрыть" onClick={close}>
        <X size={18} />
      </button>
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}
