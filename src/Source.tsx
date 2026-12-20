import type { Stock, Kind, NumericInput, ShopState } from './types'
import { errorMessage } from './types'
import { splitStockItem } from './editorGeometry'
import { chooseBlank, modeHint } from './stockModes'
import { Vector } from './Vector'
import { area, outline, svgPath } from './contours'
import { ShapeChoice } from './Receipt'
import { ConfirmRemoval } from './Orders'
import { listOrders } from './session'
import { sample } from './model'
import { Pager, matches, SearchBox, square } from './Workshop'
import { millimeters as mm } from './Measures'
import {
  ArrowLeft,
  ChevronRight,
  FolderOpen,
  Layers3,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Warehouse,
} from 'lucide-react'
import React, { useEffect, useRef, useState } from 'react'

type StockDraft = Omit<Stock, 'id' | 'w' | 'h' | 't' | 'slot'> & {
  id?: string
  w: NumericInput
  h: NumericInput
  t: NumericInput
  slot: string
}
interface SourceProps {
  s: ShopState
  pick: (item: Stock | null) => void
  save: (item: Stock, original: Stock | null, extra?: Stock[]) => Promise<void>
  close: () => void
  manage: boolean
  remove: (item: Stock) => Promise<void>
  initialItem?: Stock
  fromOrder?: boolean
}
export function Source({
  s,
  pick,
  save,
  close,
  manage,
  remove,
  initialItem,
  fromOrder = false,
}: SourceProps) {
  function draftFor(item?: Stock | null, kind: Kind = 'Лист'): StockDraft {
    if (item) return { ...item, slot: item.slot ?? '' }
    const defaults = chooseBlank(s.emptyCatalog ? { ...sample, inventory: [] } : s, kind)
    return {
      kind,
      mat: defaults.material,
      w: defaults.w,
      h: defaults.h,
      t: defaults.t,
      slot: '',
    }
  }
  const [onlyOrder, filterOrder] = useState(fromOrder)
  const [query, search] = useState('')
  const [material, setMaterial] = useState('')
  const [page, go] = useState(0)
  const [inspected, inspect] = useState<Stock | null>(null)
  const per = 8
  const materials = [...new Set(s.inventory.map((i) => i.mat))]
  const received = new Set(s.completed?.returns)
  const results = s.inventory.filter(
    (item) =>
      (!onlyOrder || received.has(item.id)) &&
      (!material || item.mat === material) &&
      matches(
        [item.id, item.mat, item.slot, item.kind, [item.w, item.h, item.t].join('×')].join(' '),
        query,
      ),
  )
  const current = Math.min(page, Math.max(0, Math.ceil(results.length / per) - 1))
  const [creating, setCreating] = useState(!!initialItem)
  const [original, setOriginal] = useState<Stock | null>(initialItem ?? null)
  const [pending, setPending] = useState<Stock | null>(null)
  const [v, V] = useState<StockDraft>(() => draftFor(initialItem))
  const [err, E] = useState('')
  const [drawing, Draw] = useState(!!initialItem)
  const [saving, setSaving] = useState(false)
  const shaped = v.kind === 'Лист' || v.kind === 'Доска'
  const circle = shaped && v.shape === 'Круг'
  const stockForm = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (creating && !drawing) stockForm.current?.scrollIntoView({ block: 'nearest' })
  }, [creating, original, drawing])
  function begin(item: Stock | null) {
    setOriginal(item)
    setCreating(true)
    Draw(false)
    E('')
    V(draftFor(item))
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (drawing || saving) return
    if (
      !v.mat.trim() ||
      !v.slot.trim() ||
      ![v.w, circle ? v.w : v.h, v.kind === 'Кругляк' ? v.h : v.t].every(
        (x) => Number(x) > 0 && Number(x) <= 100000,
      )
    ) {
      E('Укажите материал, ячейку и положительные размеры до 100 000 мм.')
      return
    }
    setSaving(true)
    try {
      const pieces = splitStockItem({
        ...v,
        shape: shaped && v.contour ? 'Контур' : circle ? 'Круг' : 'Прямоугольник',
        contour: shaped ? v.contour : null,
        t: v.kind === 'Кругляк' ? +v.h : +v.t,
        w: +v.w,
        h: circle ? +v.w : +v.h,
        id: v.id || 'О-' + crypto.randomUUID().slice(0, 8),
      })
      await save(pieces[0], original, pieces.slice(1))
      setCreating(false)
      search('')
      setMaterial('')
      if (!original) filterOrder(false)
      go(!original ? Math.floor(s.inventory.length / per) : 0)
      E('')
    } catch (reason) {
      E(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }
  const input = (k: 'mat' | 'slot' | 'w' | 'h' | 't', label: string, type = 'text') => (
    <label>
      {label}
      <input type={type} value={v[k]} onChange={(event) => V({ ...v, [k]: event.target.value })} />
    </label>
  )
  if (initialItem) {
    return (
      <>
        <h2>Вырезать из остатка {initialItem.id}</h2>
        <p>
          {initialItem.mat} · {initialItem.w} × {initialItem.h} × {initialItem.t} мм · пропил {s.k}{' '}
          мм
        </p>
        <Vector
          initial={initialItem}
          cutOnly
          kerf={Number(s.k)}
          cancel={close}
          applyLabel="Сохранить вырез на складе"
          apply={async (shape) => {
            const pieces = splitStockItem({
              ...initialItem,
              shape: shape.shape,
              contour: shape.contour,
              w: shape.w,
              h: shape.h,
            })
            await save(pieces[0], initialItem, pieces.slice(1))
            close()
          }}
        />
      </>
    )
  }
  if (pending) {
    const affected = listOrders(s).filter(
      (order) => !order.completed && order.source === pending.id,
    )
    return (
      <ConfirmRemoval
        title={'Удалить остаток ' + pending.id + '?'}
        cancel={() => setPending(null)}
        confirm={async () => {
          await remove(pending)
          setPending(null)
        }}
      >
        <p>
          {pending.mat} · {pending.w} × {pending.h} × {pending.t} мм · ячейка {pending.slot}.
        </p>
        {!!affected.length && (
          <p>
            В заказах {affected.map((order) => '«' + order.name + '»').join(', ')} карта будет
            пересчитана на закупаемом материале.
          </p>
        )}
        {pending.reserved && <p>Вместе с остатком будет удалён его резерв.</p>}
      </ConfirmRemoval>
    )
  }
  if (inspected) {
    const item = inspected
    return (
      <section className="inspectStock">
        <h2>Остаток {item.id}</h2>
        <StockShape item={item} />
        <h3>{item.mat}</h3>
        <p>
          {item.kind} · {formatStock(item)} · {square(area(outline(item)))}
        </p>
        <p>
          Ячейка {item.slot || 'не указана'}
          {item.reserved && ' · резерв'}
        </p>
        <footer>
          <button onClick={() => inspect(null)}>К списку</button>
          {!item.reserved && (
            <>
              <button
                onClick={() => {
                  inspect(null)
                  begin(item)
                }}
              >
                Изменить
              </button>
              <button className="primary" onClick={() => pick(item)}>
                Открыть в редакторе
              </button>
            </>
          )}
        </footer>
      </section>
    )
  }
  return (
    <div className={manage ? 'stockManager' : 'stockPicker'}>
      {manage && (
        <header className="shopTop">
          <b className="brand">
            <Layers3 />
            Pilix
          </b>
          <i className="divider" />
          <span className="inStock">
            <Warehouse size={16} />
            Склад остатков
          </span>
        </header>
      )}
      <div className={manage ? 'wrap inventory' : 'inventory'}>
        <div className="mainhead">
          <h2>{manage ? 'Склад остатков' : 'Выберите заготовку'}</h2>
          <div className="spacer" />
          {manage && (
            <SearchBox
              placeholder="Материал, номер или ячейка"
              value={query}
              change={(v) => {
                go(0)
                search(v)
              }}
            />
          )}
          {manage && (
            <button
              className="primary"
              aria-label={creating ? 'Скрыть форму' : '+ Принять остаток'}
              onClick={() => (creating ? setCreating(false) : begin(null))}
            >
              <Plus size={16} />
              {creating ? 'Скрыть форму' : 'Принять остаток'}
            </button>
          )}
        </div>
        {!manage && (
          <>
            <button
              className="newBlank"
              onClick={() => pick(null)}
              title="Задать тип материала и размеры вручную"
            >
              Новая заготовка
            </button>
            <div className="sectionTitle">
              <h3>Остатки на складе</h3>
              <button onClick={() => (creating ? setCreating(false) : begin(null))}>
                {creating ? 'Скрыть форму' : '+ Принять остаток'}
              </button>
            </div>
            {!!s.inventory.length && (
              <p className="modeHint">
                Выберите первый остаток. Если места не хватит, Pilix проверит другие подходящие
                остатки перед закупкой.
              </p>
            )}
          </>
        )}
        {creating && (
          <form ref={stockForm} onSubmit={submit}>
            <label>
              Тип
              <select
                value={v.kind}
                onChange={(e) => {
                  const kind = e.target.value as Kind
                  const draft = draftFor(original?.kind === kind ? original : null, kind)
                  V({ ...draft, id: v.id, mat: v.mat, slot: v.slot })
                  Draw(false)
                }}
              >
                {['Лист', 'Доска', 'Кругляк', 'Профиль'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <p className="modeHint">{modeHint[v.kind]}</p>
            {shaped && (
              <ShapeChoice
                circle={circle}
                onChange={(on) => V({ ...v, contour: null, shape: on ? 'Круг' : 'Прямоугольник' })}
              />
            )}
            {shaped && (
              <button type="button" onClick={() => Draw(!drawing)}>
                Редактировать контур и вырезы
              </button>
            )}
            {drawing && (
              <Vector
                initial={circle ? { ...v, h: v.w } : v}
                apply={(shape) => {
                  V({ ...v, w: shape.w, h: shape.h, contour: shape.contour, shape: shape.shape })
                  Draw(false)
                }}
                cancel={() => Draw(false)}
              />
            )}
            {input('mat', 'Материал')}
            {input('slot', 'Ячейка')}
            <div className="dimensions">
              {input('w', circle ? 'Диаметр, мм' : 'Длина, мм', 'number')}
              {!circle && input('h', v.kind === 'Кругляк' ? 'Диаметр, мм' : 'Ширина, мм', 'number')}
              {v.kind !== 'Кругляк' && input('t', 'Толщина, мм', 'number')}
            </div>
            <button type="submit" disabled={drawing || saving}>
              {v.id ? 'Сохранить замеры' : 'Принять на склад'}
            </button>
            {err && <p role="alert">{err}</p>}
          </form>
        )}
        <div className="stockFilters">
          {!manage && (
            <SearchBox
              placeholder="Поиск по складу"
              value={query}
              change={(v) => {
                go(0)
                search(v)
              }}
            />
          )}
          <select
            aria-label="Фильтр по материалу"
            value={material}
            onChange={(e) => {
              setMaterial(e.target.value)
              go(0)
            }}
          >
            <option value="">Все материалы</option>
            {materials.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          {manage && s.completed && (
            <button
              className="plain"
              aria-pressed={onlyOrder}
              onClick={() => {
                filterOrder(!onlyOrder)
                go(0)
              }}
            >
              <FolderOpen size={16} />
              {s.name}
            </button>
          )}
          <div className="spacer" />
          {manage && (
            <button className="plain link" onClick={close}>
              <ArrowLeft size={16} />
              Вернуться
            </button>
          )}
        </div>
        <div className="rackRows">
          {manage && (
            <div className="colHead stockTable">
              <span>Номер</span>
              <span>Материал</span>
              <span>Форма</span>
              <span>Длина × ширина × толщина, мм</span>
              <span>Площадь</span>
              <span>Ячейка</span>
            </div>
          )}
          {results.slice(current * per, (current + 1) * per).map((item) => (
            <div className="stockRow" key={item.id}>
              <button
                className="plain stockTable"
                disabled={!manage && item.reserved}
                title={
                  manage
                    ? 'Посмотреть остаток'
                    : item.reserved
                      ? 'Зарезервировано'
                      : 'Открыть этот остаток в редакторе'
                }
                onClick={() => (manage ? inspect(item) : pick(item))}
              >
                <span>{item.id}</span>
                <span>
                  {item.mat}
                  {(item.kind !== 'Лист' || item.reserved) && (
                    <small>
                      {item.kind}
                      {item.reserved && ' · резерв'}
                    </small>
                  )}
                </span>
                <StockShape item={item} />
                <strong>{formatStock(item, !manage)}</strong>
                <span>{square(area(outline(item)))}</span>
                <span>
                  <MapPin size={14} />
                  {item.slot || '—'}
                </span>
                <ChevronRight size={16} />
              </button>
              <div className="orderTools">
                {!item.reserved && (
                  <button
                    className="icon"
                    title="Изменить размеры, материал или ячейку"
                    aria-label={'Изменить остаток ' + item.id}
                    onClick={() => begin(item)}
                  >
                    <Pencil size={15} />
                  </button>
                )}
                {manage && (
                  <button
                    className="icon delete"
                    title={'Удалить остаток ' + item.id}
                    aria-label={'Удалить остаток ' + item.id}
                    onClick={() => {
                      setCreating(false)
                      setPending(item)
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}
          {!results.length && (
            <p className="noResults">
              {!s.inventory.length
                ? 'Склад пуст. Примите первый измеренный остаток.'
                : onlyOrder && !query && !material
                  ? 'На складе нет остатков этого заказа.'
                  : 'Нет подходящих остатков.'}
            </p>
          )}
        </div>
        <Pager page={current} per={per} total={results.length} go={go} />
        {!manage && (
          <footer>
            <button onClick={close}>Продолжить с текущей заготовкой</button>
          </footer>
        )}
      </div>
    </div>
  )
}

function formatStock(item: Stock, unit = true) {
  return (
    (item.kind === 'Кругляк'
      ? mm(item.w) + ' × Ø ' + mm(item.h)
      : (item.shape === 'Круг' ? 'Ø ' + mm(item.w) : mm(item.w) + ' × ' + mm(item.h)) +
        ' × ' +
        mm(item.t)) + (unit ? ' мм' : '')
  )
}
function StockShape({ item }: { item: Stock }) {
  const id = React.useId().replace(/:/g, '')
  const step = Math.max(item.w, item.h) * 0.1
  return (
    <svg
      className="stockIcon"
      aria-label={item.shape || 'Прямоугольник'}
      viewBox={[-2, -2, item.w + 4, item.h + 4].join(' ')}
    >
      <defs>
        <pattern id={id} width={step} height={step} patternUnits="userSpaceOnUse">
          <rect width={step} height={step} fill="#e1f1ea" />
          <path d={'M0 ' + step + 'L' + step + ' 0'} stroke="#a1cdb8" strokeWidth={step * 0.1} />
        </pattern>
      </defs>
      <path
        d={svgPath(outline(item))}
        fill={'url(#' + id + ')'}
        fillRule="evenodd"
        vectorEffect="non-scaling-stroke"
        stroke="#85b29c"
      />
    </svg>
  )
}
