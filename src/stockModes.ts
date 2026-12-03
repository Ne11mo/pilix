import type { Kind, CalculationInput, Format, Order, ShopState, Stock } from './types'
export const presets: Record<Kind, Format> = {
  Лист: [2440, 1220, 18],
  Доска: [3000, 180, 40],
  Кругляк: [3000, 180, 180],
  Профиль: [6000, 50, 30],
}
export const modeHint = {
  Лист: 'ЛДСП, фанера и металл. Детали размещаются по длине и ширине листа.',
  Доска: 'Прямоугольная доска. Детали размещаются по пласти с учётом её ширины и толщины.',
  Кругляк:
    'Бревно или пруток круглого сечения. Поперечные резы делят длину на отрезки заданного размера.',
  Профиль:
    'Погонаж с постоянным сечением. Задайте длины отрезков — ширина и высота сечения остаются общими.',
}
export function chooseBlank<
  T extends CalculationInput & { blankFormats?: Partial<Record<Kind, Format>> },
>(s: T, kind: Kind = 'Лист', dimensions?: Format) {
  const formats = { ...s.blankFormats }
  if (!s.source) formats[s.kind] = [s.w, s.h, s.t]
  const [w, h, t] =
    dimensions ||
    formats[kind] ||
    (s.source && s.purchase && s.kind === 'Лист' && kind === 'Лист'
      ? [s.purchase.w, s.purchase.h, s.t]
      : presets[kind])
  return {
    ...s,
    kind,
    w,
    h,
    t,
    source: null,
    purchase: null,
    positions: {},
    manualBase: null,
    blankFormats: formats,
  }
}

// A linked remnant owns its dimensions. Purchase stock has a separate format,
// including when the preceding order used another material category.
export function selectStock(order: ShopState, item: Stock): ShopState {
  const formats = { ...order.blankFormats }
  if (!order.source) formats[order.kind] = [order.w, order.h, order.t]
  const format =
    formats[item.kind] ??
    (order.source && order.kind === item.kind && order.purchase
      ? [order.purchase.w, order.purchase.h, item.t]
      : presets[item.kind])
  return {
    ...order,
    source: item.id,
    kind: item.kind,
    material: item.mat,
    t: item.t,
    w: item.w,
    h: item.h,
    blankFormats: formats,
    positions: {},
    manualBase: null,
    purchase: {
      w: Number(format[0]),
      h: item.kind === 'Кругляк' || item.kind === 'Профиль' ? item.h : Number(format[1]),
    },
  }
}

// Older orders can carry a blank's dimensions alongside an inventory ID.
// Reconcile from the inventory item before calculating or resuming an open order.
export function syncStock<T extends Order>(order: T, item?: Stock): T {
  if (order.completed || !item || order.source !== item.id) return order
  if (
    order.kind === item.kind &&
    Number(order.w) === item.w &&
    Number(order.h) === item.h &&
    Number(order.t) === item.t &&
    order.material === item.mat
  )
    return order
  return {
    ...order,
    kind: item.kind,
    w: item.w,
    h: item.h,
    t: item.t,
    material: item.mat,
    manualBase: null,
    positions: {},
  }
}
