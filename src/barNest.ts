import type { Board, CalculationInput, Rect } from './types'
import type { NestRow } from './sheetNest'
type Unit = { id: string; label: string; w: number; span: number }
type Blank = { w: number; stock: boolean; left: number }
type Bin = Blank & { units: Unit[] }
// Charge a kerf to each piece and add one kerf to the bar's usable length.
// The last piece can then end flush with the far margin.
const tolerance = 1e-8

function bestFit(units: Unit[], rack: Blank | null, purchase: Blank): Bin[] {
  const bins: Bin[] = rack ? [{ ...rack, units: [] }] : []
  for (const p of units) {
    let best: Bin | undefined
    for (const bin of bins) {
      if (p.span > bin.left + tolerance) continue
      if (!best || bin.left < best.left) best = bin
      if (bin.stock) break
    }
    if (!best) {
      if (p.span > purchase.left + tolerance) throw Error('Не помещается на заготовку: ' + p.label)
      best = { ...purchase, units: [] }
      bins.push(best)
    }
    best.units.push(p)
    best.left -= p.span
  }
  return bins.filter((b) => b.units.length)
}

// Fill each bar by trying quantities of each distinct length. Bounding the
// alternatives keeps large orders responsive, including highly repeated rows.
function fillByLength(units: Unit[], rack: Blank | null, purchase: Blank): Bin[] | null {
  const groups = new Map<number, Unit[]>()
  for (const p of units) {
    if (!groups.has(p.span)) groups.set(p.span, [])
    groups.get(p.span)!.push(p)
  }
  const bins: Bin[] = []
  let left = units.length,
    stock = rack
  while (left) {
    const bin: Bin = { ...(stock || purchase), units: [] }
    stock = null
    const fits = [...groups].filter(([span, items]) => items.length && span <= bin.left + tolerance)
    if (!fits.length) {
      if (bin.stock) continue
      return null
    }
    const picks: number[] = [],
      best: number[] = []
    let remaining = bin.left
    for (const [span, items] of fits) {
      const n = Math.min(items.length, Math.floor((remaining + tolerance) / span))
      best.push(n)
      remaining -= n * span
    }
    let slack = remaining,
      budget = 400
    function search(i: number, space: number) {
      if (space < slack - tolerance) {
        slack = space
        best.fill(0)
        for (let j = 0; j < i; j++) best[j] = picks[j]
      }
      if (i >= Math.min(32, fits.length) || slack <= tolerance || budget-- <= 0) return
      const [span, items] = fits[i]
      for (let n = Math.min(items.length, Math.floor((space + tolerance) / span)); n >= 0; n--) {
        picks[i] = n
        search(i + 1, space - n * span)
        if (budget <= 0 || slack <= tolerance) break
      }
    }
    search(0, bin.left)
    fits.forEach(([, items], i) => {
      if (best[i]) bin.units.push(...items.splice(items.length - best[i]))
    })
    bin.left = slack
    left -= bin.units.length
    bins.push(bin)
  }
  return bins
}

// For small mixed orders, try fitting all pieces into a fixed number of
// purchased bars. Bins with identical free length are interchangeable.
function fitCount(
  units: Unit[],
  rack: Blank | null,
  purchase: Blank,
  count: number,
  budget: { left: number },
): Bin[] | null {
  const bins: Bin[] = [...(rack ? [rack] : []), ...Array<Blank>(count).fill(purchase)].map((b) => ({
    ...b,
    units: [],
  }))
  function fit(i: number): boolean {
    if (i === units.length) return true
    if (--budget.left < 0) return false
    const seen = new Set(),
      p = units[i]
    for (const bin of bins) {
      if (p.span > bin.left + tolerance || seen.has(bin.left)) continue
      const previous = bin.left
      seen.add(previous)
      bin.left -= p.span
      bin.units.push(p)
      if (fit(i + 1)) return true
      bin.left = previous
      bin.units.pop()
      if (budget.left <= 0) break
    }
    return false
  }
  return fit(0) ? bins.filter((b) => b.units.length) : null
}

export function barNest(s: CalculationInput, rows: NestRow[]) {
  const m = +s.m,
    k = +s.k
  const blank = (w: number | string, stock: boolean): Blank => ({
    w: +w,
    stock,
    left: +w - 2 * m + k,
  })
  const rack = s.source ? blank(s.w, true) : null,
    purchase = blank(s.source && s.purchase ? s.purchase.w : s.w, false)
  const names = new Map(s.parts.map((p) => [p.id, p.name]))
  const units = rows
    .flatMap((row) =>
      Array.from({ length: row.q }, () => ({
        id: row.name,
        label: names.get(row.name)!,
        w: row.w,
        span: row.w + k,
      })),
    )
    .sort((a, b) => b.w - a.w)
  const buys = (bins: Bin[]) => bins.reduce((n, b) => n + Number(!b.stock), 0)
  let best = bestFit(units, rack, purchase)
  const needed = units.reduce((sum, p) => sum + p.span, 0) - (rack?.left || 0)
  const lowerBound = Math.max(0, Math.ceil((needed - tolerance) / purchase.left))
  if (buys(best) > lowerBound) {
    const alternative = fillByLength(units, rack, purchase)
    if (alternative && buys(alternative) < buys(best)) best = alternative
  }
  if (units.length <= 80) {
    const budget = { left: 60000 }
    while (buys(best) > lowerBound && budget.left > 0) {
      const trial = fitCount(units, rack, purchase, buys(best) - 1, budget)
      if (!trial) break
      best = trial
    }
  }
  let number = 0
  return best.map((bin) => {
    let x = m
    const h = +s.h,
      cuts: Board['cuts'] = [],
      free: Rect[] = []
    const parts = bin.units.map(({ id, label, w }) => {
      const part = { id, name: id, label, x, y: 0, w, h, circle: false, grain: true, rotate: false }
      x += w
      if (x < bin.w - m - tolerance) cuts.push([x, 0, x, h])
      x += k
      return part
    })
    if (x < bin.w - m - tolerance) free.push({ x, y: 0, w: bin.w - m - x, h })
    return {
      id: bin.stock ? s.source! : 'Лист ' + ++number,
      stock: bin.stock,
      w: bin.w,
      h,
      parts,
      cuts,
      free,
    }
  })
}
