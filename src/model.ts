import { stockCandidates, purchasedIds } from './stockCandidates'
import type { Board, CalculationInput, Format, Order, Part } from './types'
import type { LayoutBoard } from './geometry'
import type { NestOptions } from './contourNest'
import { estimate } from './sheetPacking'
import { remnants, fragmentation, minSize } from './contours'
import { triangleKey } from './trianglePairs'
import { layoutKey } from './manualRotation'
import { contourNest, cheaper, footprint } from './contourNest'
import { fillDisc } from './disc'
import { refine, applyPositions } from './geometry'
import { barNest } from './barNest'
import { compactSheets, clusterExtent } from './sheetNest'
export const sample: Order = {
  optimizedKey: '',
  name: 'Комплект полок',
  material: 'ЛДСП · Дуб',
  kind: 'Лист',
  w: 2440,
  h: 1220,
  t: 18,
  k: 3,
  m: 8,
  parts: (
    [
      ['Боковина', 920, 360, 2],
      ['Полка', 650, 280, 3],
      ['Перемычка', 420, 180, 2],
    ] as [string, number, number, number][]
  ).map(([name, w, h, q], i) => ({
    id: 'p' + i,
    name,
    w,
    h,
    q,
    shape: 'Прямоугольник',
    rotate: true,
    edges: 0,
  })),
}
export const bar = (s: Pick<CalculationInput, 'kind'>) => ['Кругляк', 'Профиль'].includes(s.kind)
export const dims = (s: Pick<CalculationInput, 'w' | 'h' | 't' | 'kind'>): Format => [
  s.w,
  s.h,
  s.kind === 'Кругляк' ? s.h : s.t,
]
export const blank = (): Part => ({
  id: crypto.randomUUID(),
  name: 'Деталь',
  w: 300,
  h: 150,
  q: 1,
  shape: 'Прямоугольник',
  rotate: true,
  edges: 0,
})
function attemptLayout(fn: () => Board[]) {
  try {
    return fn()
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Не помещается на заготовку:'))
      return null
    throw error
  }
}
function restoresPositions(s: CalculationInput, boards: Board[]) {
  const stored = Object.entries(s.positions || {})
  return (
    stored.length > 0 &&
    stored.every(([id, value]) =>
      boards.some((b) => b.id === id && b.signature === value.signature),
    )
  )
}
// The editor starts with one ordinary packing pass. An explicit optimization
// applies only to the specification and stock for which it was requested.
export function editorLayout(s: CalculationInput): Board[] {
  if (s.completed) return s.completed.boards
  const key = layoutKey(s)
  if (s.manualBase?.key === key || s.optimizedKey === key) return calculate(s)
  // A fast preview is sufficient on one blank. If it spills, try the full
  // nesting search before adding material to the order.
  const initial = attemptLayout(() => calculate(s, 'initial'))
  if (!initial) return calculate(s)
  if (initial.length > 1 && !restoresPositions(s, initial)) {
    const packed = attemptLayout(() => calculate(s))
    if (
      packed &&
      (cheaper(s, packed, initial) ||
        (packed.length < initial.length &&
          packed.filter((b) => !b.stock).length <= initial.filter((b) => !b.stock).length))
    )
      return packed
  }
  return initial.map((b) =>
    applyPositions({ ...s, w: b.w, h: b.h, boundary: b.contour, disc: b.disc }, b),
  )
}

export function calculate(s: CalculationInput, baseline: boolean | 'initial' = false): Board[] {
  if (!baseline && s.manualBase?.key === layoutKey(s))
    return s.manualBase.boards.map((b) =>
      applyPositions({ ...s, w: b.w, h: b.h, disc: b.disc, boundary: b.contour }, { ...b }),
    )

  const [W, H, T] = dims(s).map(Number),
    k = Number(s.k),
    m = Number(s.m)
  const rack = stockCandidates(s),
    purchase = (s.source && s.purchase) || s
  if (
    ![W, H, T].every((n) => n > 0 && n <= 100000) ||
    s.k === '' ||
    s.m === '' ||
    !Number.isFinite(k) ||
    !Number.isFinite(m) ||
    k < 0 ||
    m < 0 ||
    ![purchase, ...rack].some((b) => +b.w > 2 * m && (bar(s) || +b.h > 2 * m))
  )
    throw Error('Проверьте размеры заготовки, пропил и отступ.')
  s = { ...s, k, m }
  if (s.parts.reduce((n, p) => n + Number(p.q), 0) > 2000)
    throw Error('Допускается до 2000 экземпляров.')
  const parts = s.parts.map((p) => {
    const w = Number(p.w),
      h = bar(s) ? H : p.shape === 'Круг' ? w : Number(p.h),
      q = Number(p.q)
    if (
      !p.name.trim() ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      w <= 0 ||
      h <= 0 ||
      !Number.isInteger(q) ||
      q < 1
    )
      throw Error('Заполните название, положительные размеры и целое количество в каждой строке.')
    return {
      name: p.id,
      mat: s.material,
      t: T,
      w,
      h,
      q,
      grain: bar(s) || p.angle != null || !p.rotate,
    }
  })
  // Leading circular blanks use analytic tangencies. Mixed shapes later in the
  // queue need the contour solver so each part tries the rack in priority order.
  const firstFlat = rack.findIndex((b) => b.shape !== 'Круг' || b.contour)
  const leadingDiscs = bar(s) ? [] : rack.slice(0, firstFlat < 0 ? rack.length : firstFlat)
  const shaped =
    !bar(s) &&
    (s.parts.some(
      (p) =>
        p.shape === 'Контур' || Number(p.angle) % 360 || Object.keys(p.instanceAngles || {}).length,
    ) ||
      rack.slice(leadingDiscs.length).some((b) => b.contour || b.shape === 'Круг'))
  if (shaped) {
    if (baseline) return contourNest({ ...s, fillGaps: baseline === 'initial' }, false)
    let best: Board[] | null = null,
      bestRank: { purchase: number; count: number; shape: number } | null = null
    const seenTriangles = new Set<string>()
    const hasPairs = s.parts.some((p) => {
      const key = p.shape === 'Контур' && triangleKey(p)
      if (!key) return false
      if (+p.q >= 2 || seenTriangles.has(key)) return true
      seenTriangles.add(key)
      return false
    })
    const trials: (NestOptions & { order: number; economic?: boolean })[] =
      s.parts.length === 1 ? [{ order: 2 }] : [{ order: 1 }, { order: 2 }, { order: 0 }]
    if (hasPairs) trials.unshift({ order: 2, pairTriangles: true })
    trials.push({ order: 2, nominalOnly: true }, { order: 2, fragmentAware: true })
    const rectanglesOnly = s.parts.every((p) => p.shape === 'Прямоугольник')
    if (rectanglesOnly) trials.push({ order: 2, clustered: true })
    trials.push({ order: 0, economic: false, fillGaps: true, compactResult: true })
    for (const { order, economic = true, ...options } of trials) {
      const trial = attemptLayout(() => contourNest({ ...s, ...options }, economic, order))
      if (!trial) continue
      const purchase = trial.reduce((n, b) => n + (b.stock ? 0 : b.w * b.h), 0)
      const split = trial.reduce((n, b) => n + fragmentation(remnants(s, b), minSize(s)).penalty, 0)
      const extent = trial.reduce(
        (n, b) => n + footprint(b.parts) + (rectanglesOnly ? 0.15 * clusterExtent(b.parts, m) : 0),
        0,
      )
      const rank = { purchase, count: trial.length, shape: extent + 2 * split }
      const orderByStock = bestRank
        ? rank.purchase - bestRank.purchase || rank.count - bestRank.count
        : 0
      if (bestRank && orderByStock > 0) continue
      if (best && bestRank && orderByStock === 0) {
        if (rank.shape > bestRank.shape + 0.1) continue
        if (Math.abs(rank.shape - bestRank.shape) <= 0.1 && !cheaper(s, trial, best)) continue
      }
      best = trial
      bestRank = rank
    }
    if (!best) throw Error('Не помещается на заготовку: проверьте размеры и угол деталей.')
    return best.map((b) =>
      applyPositions({ ...s, disc: b.disc, boundary: b.contour, w: b.w, h: b.h }, b),
    )
  }
  const cfg = { w: +purchase.w - 2 * m, h: bar(s) ? +purchase.h : +purchase.h - 2 * m, k }
  const discs: LayoutBoard[] = []
  let remaining = parts
  for (const item of leadingDiscs) {
    if (!remaining.length) break
    const result = fillDisc({ ...s, source: item.id, w: item.w, h: item.h }, remaining)
    if (result.board.parts.length) discs.push(result.board)
    remaining = result.rest
  }
  const stock = rack.slice(leadingDiscs.length).map((b) => ({
    id: b.id,
    mat: s.material,
    t: T,
    w: b.w - 2 * m,
    h: bar(s) ? b.h : b.h - 2 * m,
  }))
  function layout(pattern: number): LayoutBoard[] {
    const boards = new Map<string, Omit<LayoutBoard, 'id' | 'free'> & { used: number }>()
    const result = estimate(
      remaining,
      stock,
      cfg,
      (b, p, r) => {
        if (!boards.has(b.id))
          boards.set(b.id, {
            parts: [],
            cuts: [],
            used: 0,
            stock: b.source === 'rack',
            w: b.w + 2 * m,
            h: b.h + (bar(s) ? 0 : 2 * m),
          })
        const row = s.parts.find((r) => r.id === p.name)!,
          circle = !bar(s) && row.shape === 'Круг',
          board = boards.get(b.id)!
        const x = p.x + m,
          y = p.y + (bar(s) ? 0 : m),
          vertical = pattern === 4
        const right: Board['cuts'][number] | null =
          p.w < r.w ? [x + p.w, y, x + p.w, y + (vertical ? r.h : p.h)] : null
        const bottom: Board['cuts'][number] | null =
          p.h < r.h ? [x, y + p.h, x + (vertical ? p.w : r.w), y + p.h] : null
        board.cuts.push(
          ...(vertical ? [right, bottom] : [bottom, right]).filter((cut) => cut !== null),
        )
        board.parts.push({
          ...p,
          id: row.id,
          label: row.name,
          x: p.x + m,
          y: p.y + (bar(s) ? 0 : m),
          circle,
          rotate: p.w !== Number(row.w),
        })
        board.used += p.w * p.h * (circle ? Math.PI / 4 : 1)
      },
      pattern,
      purchasedIds(rack),
    )
    if (result.missing.length)
      throw Error(
        'Не помещается на заготовку: ' + s.parts.find((p) => p.id === result.missing[0])!.name,
      )
    const resultBoards: LayoutBoard[] = [...boards].map(([id, b]) => ({
      ...b,
      id,
      fill: b.used / (b.w * b.h),
      free: result.remaining
        .filter((r) => r.boardId === id)
        .map((r) => ({ ...r, x: r.x + m, y: r.y + (bar(s) ? 0 : m) })),
    }))
    const byId = new Map(resultBoards.map((b) => [b.id, b]))
    return [
      ...structuredClone(discs),
      ...stock.flatMap((b) => byId.get(b.id) ?? []),
      ...resultBoards.filter((b) => !b.stock),
    ]
  }
  if (baseline) return refine(s, layout(0), false)
  if (bar(s)) {
    let best = refine(s, barNest(s, parts))
    if (Object.keys(s.positions || {}).length && !restoresPositions(s, best)) {
      for (const pattern of [0, 1, 2, 4]) {
        const previous = attemptLayout(() => refine(s, layout(pattern)))
        if (previous && restoresPositions(s, previous)) {
          best = previous
          break
        }
      }
    }
    return best.map((b) => applyPositions({ ...s, w: b.w, h: b.h }, b))
  }
  let best: Board[] | null = null
  const patterns = rack.length > 1 ? [0, 1, 2, 4, 3] : [0, 1, 2, 4]
  for (const pattern of patterns) {
    const trial = attemptLayout(() => refine(s, layout(pattern)))
    if (trial && (!best || cheaper(s, trial, best))) best = trial
  }
  if (
    !bar(s) &&
    s.parts.some((p) => p.shape === 'Круг') &&
    parts.reduce((n, p) => n + p.q, 0) <= 120
  ) {
    const trial = attemptLayout(() => contourNest(s, true))
    if (trial && (!best || cheaper(s, trial, best))) best = trial
  }
  const ordinary = attemptLayout(() => refine(s, layout(0), false))
  if (ordinary && (!best || cheaper(s, ordinary, best))) best = ordinary
  if (
    !leadingDiscs.length &&
    s.parts.every((p) => p.shape !== 'Круг') &&
    (!best || !restoresPositions(s, best))
  ) {
    const rank = (bs: Board[]) => [
      bs.filter((b) => !b.stock).length,
      bs.length,
      bs.reduce((n, b) => n + clusterExtent(b.parts, m), 0),
    ]
    let cost = best ? rank(best) : [Infinity, Infinity, Infinity]
    for (const [vertical, banded, overlapFree] of [
      [false, false],
      [true, false],
      [false, true],
      [false, false, true],
    ]) {
      const boards = compactSheets(s, parts, vertical, banded, overlapFree)
      if (!boards) continue
      const trial = refine(s, boards)
      if (restoresPositions(s, trial)) {
        best = trial
        break
      }
      const next = rank(trial),
        difference = next[0] - cost[0] || next[1] - cost[1] || next[2] - cost[2]
      if (
        difference < -0.01 ||
        (Math.abs(difference) <= 0.01 && (!best || cheaper(s, trial, best)))
      ) {
        best = trial
        cost = next
      }
    }
  }
  if (!best) throw Error('Не помещается на заготовку: проверьте размеры деталей.')
  return best.map((b) => applyPositions({ ...s, disc: b.disc, w: b.w, h: b.h }, b))
}
