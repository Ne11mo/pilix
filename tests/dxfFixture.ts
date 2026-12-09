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
