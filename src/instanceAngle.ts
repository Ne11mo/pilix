import type { Part } from './types'
export function instanceAngle(row: Part, index: number): number | null {
  const keys = row.instanceAngles || {}
  if (Object.hasOwn(keys, index)) return keys[index]
  return row.angle === '' || row.angle == null
    ? row.rotate === false
      ? 0
      : null
    : Number(row.angle)
}
