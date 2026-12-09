import type { Point } from './types'

export function flattenCurve(points: Point[], ring: Point[], tolerance: number, depth = 0): void {
  const first = points[0],
    last = points[points.length - 1]
  const dx = last[0] - first[0],
    dy = last[1] - first[1],
    squaredLength = dx * dx + dy * dy
  const error = Math.max(
    ...points.slice(1, -1).map(([x, y]) => {
      const u = x - first[0],
        v = y - first[1]
      const t = squaredLength ? Math.min(1, Math.max(0, (u * dx + v * dy) / squaredLength)) : 0
      return Math.hypot(u - t * dx, v - t * dy)
    }),
  )
  if (error <= tolerance || depth >= 12) {
    ring.push(last)
    return
  }
  let row = points
  const left = [first],
    right = [last]
  while (row.length > 1) {
    row = row.slice(1).map((p, i) => [(p[0] + row[i][0]) / 2, (p[1] + row[i][1]) / 2])
    left.push(row[0])
    right.unshift(row[row.length - 1])
  }
  flattenCurve(left, ring, tolerance, depth + 1)
  flattenCurve(right, ring, tolerance, depth + 1)
}
