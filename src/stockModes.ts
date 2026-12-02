import type { Kind, CalculationInput, NumericInput } from './types'
type Format = [NumericInput, NumericInput, NumericInput]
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
  return { ...s, kind, w, h, t, source: null, purchase: null, positions: {}, blankFormats: formats }
}
