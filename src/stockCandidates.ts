import type { CalculationInput, Stock } from './types'

// A new-blank order uses its configured format. In stock mode the selected
// item has first refusal on each part, followed by compatible free remnants.
export function stockCandidates(s: CalculationInput): Stock[] {
  if (!s.source) return []
  const long = s.kind === 'Кругляк' || s.kind === 'Профиль'
  const fits = s.inventory.filter(
    (item) =>
      !item.reserved &&
      item.kind === s.kind &&
      item.mat === s.material &&
      (s.kind === 'Кругляк' || item.t === +s.t) &&
      (!long || item.h === +s.h),
  )
  return fits.sort(
    (a, b) => Number(b.id === s.source) - Number(a.id === s.source) || a.w * a.h - b.w * b.h,
  )
}

// Imported rack IDs can also be named «Лист 1». Maps and order snapshots key
// by board ID, so a purchased blank must keep its own identity in that case.
export function purchasedIds(rack: { id: string }[]) {
  const used = new Set(rack.map((b) => b.id))
  let count = 0
  return () => {
    let id: string
    do id = 'Лист ' + ++count
    while (used.has(id))
    return id
  }
}
