import type { Paths, Point } from './types'
import type { OutlineShape } from './contours'
import { outline, bounds, normalized, signed } from './contours'

export interface NestShape {
  w: number
  h: number
  contour?: Paths | null
  angle: number | null
  canRotate?: boolean
  circle?: boolean
}

// A separately entered part may have the same corners in another vertex order.
export function triangleKey(piece: Pick<OutlineShape, 'contour' | 'w' | 'h'>) {
  if (piece.contour?.length !== 1 || piece.contour[0].length !== 3) return null
  return piece.contour[0]
    .map(([x, y]) => [x * +piece.w, y * +piece.h].join(','))
    .sort()
    .join('|')
}
const degrees = (a: number) => ((a % 360) + 360) % 360
export const complementary = (a: NestShape, b: NestShape) =>
  a.canRotate || b.canRotate || Math.abs(degrees(Number(a.angle) - Number(b.angle)) - 180) < 1e-8
function turn(points: Point[], angle: number): Point[] {
  const radians = (angle * Math.PI) / 180,
    c = Math.cos(radians),
    s = Math.sin(radians)
  return points.map(([x, y]) => [x * c - y * s, x * s + y * c])
}
function candidateAngles(shape: Point[], a: NestShape, b: NestShape) {
  if (!a.canRotate) return [Number(a.angle)]
  if (!b.canRotate) return [Number(b.angle) - 180]
  const angles = new Set([0, 90])
  for (let i = 0; i < 3; i++) {
    const [x, y] = shape[i],
      [u, v] = shape[(i + 1) % 3]
    const angle = (-Math.atan2(v - y, u - x) * 180) / Math.PI
    angles.add(degrees(angle))
    angles.add(degrees(angle + 90))
  }
  return angles
}

// A half turn around an edge midpoint pairs congruent triangles even when
// their bounding boxes overlap. Offset perpendicular to the shared edge.
export function pairOptions<T extends NestShape>(a: T, b: T, kerf: number) {
  const triangle = outline({ ...a, x: 0, y: 0 })[0],
    other = outline({ ...b, x: 0, y: 0 })[0]
  const options = [],
    gap = kerf > 0 ? kerf + 0.02 : 0
  for (const raw of candidateAngles(triangle, a, b)) {
    const angle = degrees(raw),
      first = turn(triangle, angle),
      secondBase = turn(other, angle)
    const sign = Math.sign(signed(first))
    for (let i = 0; i < 3; i++) {
      const [x, y] = first[i],
        [u, v] = first[(i + 1) % 3],
        length = Math.hypot(u - x, v - y)
      if (!length) continue
      const offsetX = ((sign * (v - y)) / length) * gap,
        offsetY = ((-sign * (u - x)) / length) * gap
      const second: Point[] = secondBase.map(([px, py]) => [
        x + u - px + offsetX,
        y + v - py + offsetY,
      ])
      const frame = bounds([first, second])
      const member = (piece: T, ring: Point[], angle: number) => ({
        ...piece,
        ...normalized([ring.map(([px, py]) => [px - frame.x, py - frame.y])]),
        angle: piece.canRotate ? angle : piece.angle,
        rotate: false,
        turned: false,
      })
      options.push({
        w: frame.w,
        h: frame.h,
        members: [member(a, first, angle), member(b, second, degrees(angle + 180))],
      })
    }
  }
  return options.sort((a, b) => a.w * a.h - b.w * b.h || a.h - b.h)
}
