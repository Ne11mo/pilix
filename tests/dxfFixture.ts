export const entity = (type: string, ...fields: (number | string)[]) =>
  [0, type, ...fields].join('\n') + '\n'
export const line = (x1: number, y1: number, x2: number, y2: number) =>
  entity('LINE', 10, x1, 20, y1, 11, x2, 21, y2)
export const circle = (x: number, y: number, r: number) => entity('CIRCLE', 10, x, 20, y, 40, r)
export const polyline = (points: number[][]) =>
  entity('LWPOLYLINE', 90, points.length, 70, 1, ...points.flatMap(([x, y]) => [10, x, 20, y]))
export const drawing = (...entities: string[]) =>
  entity('SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4) +
  entity('ENDSEC') +
  entity('SECTION', 2, 'ENTITIES') +
  entities.join('') +
  entity('ENDSEC') +
  entity('EOF')

export function roundedPlateDXF() {
  const bulge = Math.tan(Math.PI / 8)
  const corners = [
    [8, 0, 0],
    [112, 0, bulge],
    [120, 8, 0],
    [120, 52, bulge],
    [112, 60, 0],
    [8, 60, bulge],
    [0, 52, 0],
    [0, 8, bulge],
  ]
  return drawing(
    entity('LWPOLYLINE', 90, 8, 70, 1, ...corners.flatMap(([x, y, b]) => [10, x, 20, y, 42, b])),
    circle(20, 30, 4),
    circle(100, 30, 4),
  )
}
