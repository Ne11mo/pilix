import type { Stock, Kind, NumericInput, ShopState } from './types'
import { errorMessage } from './types'
import { splitStockItem } from './editorGeometry'
import { chooseBlank, modeHint } from './stockModes'
import { Vector } from './Vector'
import { outline, svgPath } from './contours'
import { ShapeChoice } from './Receipt'
import { ConfirmRemoval } from './Orders'
import { listOrders } from './session'
import { sample } from './model'
import { Trash2 } from 'lucide-react'
import React, { useState } from 'react'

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
}
export function Source({ s, pick, save, close, manage, remove, initialItem }: SourceProps) {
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
  const [creating, setCreating] = useState(!!initialItem)
  const [original, setOriginal] = useState<Stock | null>(initialItem ?? null)
  const [pending, setPending] = useState<Stock | null>(null)
  const [v, V] = useState<StockDraft>(() => draftFor(initialItem))
  const [err, E] = useState('')
  const [drawing, Draw] = useState(!!initialItem)
  const [saving, setSaving] = useState(false)
  const shaped = v.kind === 'Лист' || v.kind === 'Доска'
  const circle = shaped && v.shape === 'Круг'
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
  return (
    <>
      <h2>{manage ? 'Склад остатков' : 'Выберите заготовку'}</h2>
      {!manage && (
        <button
          className="newBlank"
          onClick={() => pick(null)}
          title="Задать тип материала и размеры вручную"
        >
          Новая заготовка
        </button>
      )}
      <div className="sectionTitle">
        <h3>Остатки на складе</h3>
        <button onClick={() => (creating ? setCreating(false) : begin(null))}>
          {creating ? 'Скрыть форму' : '+ Принять остаток'}
        </button>
      </div>
      {!manage && !!s.inventory.length && (
        <p className="modeHint">
          Выберите первый остаток. Если места не хватит, Pilix проверит другие подходящие остатки
          перед закупкой.
        </p>
      )}
      {creating && (
        <form onSubmit={submit}>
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
      <div className="rackRows">
        {s.inventory.map((item) => (
          <div className="stockRow" key={item.id}>
            <button
              disabled={item.reserved}
              title={item.reserved ? 'Зарезервировано' : 'Открыть этот остаток в редакторе'}
              onClick={() => pick(item)}
            >
              <b>{item.mat}</b>
              <svg className="stockIcon" viewBox={[-2, -2, item.w + 4, item.h + 4].join(' ')}>
                <path d={svgPath(outline(item))} fill="#81adb1" fillRule="evenodd" />
              </svg>
              <span>
                {item.shape === 'Круг' ? 'Ø ' + item.w : item.w + ' × ' + item.h} × {item.t} мм
              </span>
              <small>
                {item.id} · {item.slot}
                {item.reserved ? ' · резерв' : ''}
              </small>
            </button>
            {!item.reserved && (
              <button title="Изменить размеры, материал или ячейку" onClick={() => begin(item)}>
                Изменить
              </button>
            )}
            {manage && (
              <button
                className="icon"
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
        ))}
        {!s.inventory.length && <p>Склад пуст. Примите первый измеренный остаток.</p>}
      </div>
      <footer>
        <button onClick={close}>{manage ? 'Закрыть' : 'Продолжить с текущей заготовкой'}</button>
      </footer>
    </>
  )
}
