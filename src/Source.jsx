import { modeHint } from './stockModes'
import { Vector } from './Vector'
import { outline, svgPath } from './contours'
import { ShapeChoice } from './Receipt'
import { ConfirmRemoval } from './Orders'
import { listOrders } from './session'
import { sample } from './model'
import { Trash2 } from 'lucide-react'
import React, { useState } from 'react'

export function Source({ s, pick, save, close, manage, remove }) {
  const [creating, setCreating] = useState(false)
  const [original, setOriginal] = useState(null)
  const [pending, setPending] = useState(null)
  const [v, V] = useState(null)
  const [err, E] = useState('')
  const [drawing, Draw] = useState(false)
  const [saving, setSaving] = useState(false)
  const shaped = ['Лист', 'Доска'].includes(v?.kind)
  const circle = shaped && v?.shape === 'Круг'
  function begin(item) {
    const defaults = s.parts ? s : sample
    setOriginal(item)
    setCreating(true)
    Draw(false)
    E('')
    V(
      item || {
        kind: 'Лист',
        mat: defaults.material,
        w: defaults.w,
        h: defaults.h,
        t: defaults.t,
        slot: '',
      },
    )
  }
  async function submit(event) {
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
      await save(
        {
          ...v,
          shape: shaped && v.contour ? 'Контур' : circle ? 'Круг' : 'Прямоугольник',
          contour: shaped ? v.contour : null,
          t: v.kind === 'Кругляк' ? +v.h : +v.t,
          w: +v.w,
          h: circle ? +v.w : +v.h,
          id: v.id || 'О-' + crypto.randomUUID().slice(0, 8),
        },
        original,
      )
      setCreating(false)
      E('')
    } catch (reason) {
      E(reason.message)
    } finally {
      setSaving(false)
    }
  }
  const input = (k, label, type = 'text') => (
    <label>
      {label}
      <input type={type} value={v[k]} onChange={(event) => V({ ...v, [k]: event.target.value })} />
    </label>
  )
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
      {creating && (
        <form onSubmit={submit}>
          <label>
            Тип
            <select
              value={v.kind}
              onChange={(e) => {
                V({ ...v, kind: e.target.value })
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
              initial={v}
              apply={(shape) => {
                V({ ...v, ...shape })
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
            {manage && !item.reserved && (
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
