import type { Board, CalculationInput, Rect } from './types'
import type { LayoutBoard, UnnumberedPart } from './geometry'
import type { NestRow } from './sheetNest'
import { separated } from './geometry'
export const stockArea = (b: Pick<Board, 'w' | 'h' | 'disc'>) =>
  b.w * b.h * (b.disc ? Math.PI / 4 : 1)
export function insideDisc(d: number, p: Rect & { circle?: boolean }, margin: number) {
  const r = d / 2,
    dx = Math.abs(p.x + p.w / 2 - r),
    dy = Math.abs(p.y + p.h / 2 - r)
  return (
    (p.circle ? Math.hypot(dx, dy) + p.w / 2 : Math.hypot(dx + p.w / 2, dy + p.h / 2)) <=
    r - margin + 1e-7
  )
}
// Try tangencies to the circular boundary and to previously placed components.
export function fillDisc<T extends NestRow>(
  s: CalculationInput,
  parts: T[],
): { rest: T[]; board: LayoutBoard } {
  const d = +s.w,
    r = d / 2,
    m = +s.m,
    k = +s.k,
    placed: UnnumberedPart[] = [],
    rest: T[] = []
  for (const row of [...parts].sort((a, b) => b.w * b.h - a.w * a.h)) {
    const spec = s.parts.find((p) => p.id === row.name)!,
      circle = spec.shape === 'Круг'
    let q = row.q
    while (q > 0) {
      let found
      for (const [w, h] of [[row.w, row.h], ...(!row.grain && !circle ? [[row.h, row.w]] : [])]) {
        const ys = new Set([
          m,
          r - h / 2,
          d - m - h,
          ...placed.flatMap((p) => [p.y, p.y + p.h + k, p.y - h - k]),
        ])
        for (let i = 1; i < 16; i++) ys.add(m + ((d - 2 * m - h) * i) / 16)
        for (const y of ys) {
          const dy = Math.abs(y + h / 2 - r) + (circle ? 0 : h / 2),
            radius = r - m - (circle ? w / 2 : 0)
          if (dy > radius) continue
          const half = Math.sqrt(Math.max(0, radius ** 2 - dy ** 2)),
            left = r - half - (circle ? w / 2 : 0)
          const xs = [
            left,
            r - w / 2,
            d - left - w,
            ...placed.flatMap((p) => [p.x + p.w + k, p.x - w - k]),
          ]
          for (const x of xs) {
            const p = {
              x,
              y,
              w,
              h,
              circle,
              id: row.name,
              label: spec.name,
              rotate: w !== row.w,
              grain: row.grain,
            }
            if (insideDisc(d, p, m) && placed.every((other) => separated(p, other, k))) {
              found = p
              break
            }
          }
          if (found) break
        }
        if (found) break
      }
      if (!found) break
      placed.push(found)
      q--
    }
    if (q) rest.push({ ...row, q })
  }
  return {
    rest,
    board: {
      id: s.source!,
      stock: true,
      disc: true,
      w: d,
      h: d,
      parts: placed,
      free: [],
      cuts: [],
      used: 0,
    },
  }
}
