import type { Paths, Point } from './types'
import { partPaths } from './dxfTopology'
import { flattenCurve } from './flattenCurve'

type Field = [number, string]
type RecordDXF = { type: string; fields: Field[] }
type Vertex = { p: Point; bulge: number }

export const dxfFileLimit = 2000000
export async function readDXFFile(file: File) {
  if (/\.m3d$/i.test(file.name))
    throw Error(
      'Вы выбрали 3D-модель .m3d. Создайте в КОМПАС плоский вид нужной грани и экспортируйте его в AutoCAD DXF.',
    )
  if (/\.dwg$/i.test(file.name))
    throw Error('Откройте DWG в CAD и сохраните контур детали как текстовый AutoCAD DXF.')
  if (/\.(cdw|frw)$/i.test(file.name))
    throw Error(
      '«' +
        file.name +
        '» — документ КОМПАС. Откройте его в КОМПАС, сохраните контур детали через «Файл → Сохранить как → AutoCAD DXF» и загрузите полученный .dxf.',
    )
  if (!/\.dxf$/i.test(file.name))
    throw Error(
      'Для этой детали нужен плоский DXF. В КОМПАС сохраните чертёж или фрагмент через «Файл → Сохранить как → AutoCAD DXF».',
    )
  if (file.size > dxfFileLimit) throw Error('Размер DXF должен быть до 2 МБ.')
  return readDXF(await file.text())
}
const maxVertices = 16000
const tooComplex = () => Error('Упростите контур DXF до 16 000 вершин.')
const badFile = () =>
  Error('Структура DXF повреждена. Сохраните файл заново в текстовом формате DXF.')
const flatOnly = () =>
  Error('Контуры должны лежать в одной плоскости XY. Экспортируйте плоский вид детали.')
const units = new Map<number, [number, string]>([
  [0, [1, 'мм (единицы не указаны в DXF)']],
  [4, [1, 'мм']],
  [1, [25.4, 'дюймы']],
  [2, [304.8, 'футы']],
  [5, [10, 'см']],
  [6, [1000, 'м']],
  [9, [0.0254, 'милы']],
  [10, [914.4, 'ярды']],
  [13, [0.001, 'мкм']],
  [14, [100, 'дм']],
])
function number(value: string) {
  const n = Number(value)
  if (!value || !Number.isFinite(n)) throw badFile()
  return n
}
function get(fields: Field[], code: number, fallback?: number) {
  const pair = fields.find(([key]) => key === code)
  if (pair) return number(pair[1])
  if (fallback !== undefined) return fallback
  throw badFile()
}

function parseFile(text: string) {
  if (text.startsWith('AutoCAD Binary DXF') || text.includes('\0'))
    throw Error('Выберите текстовый DXF (ASCII). Двоичный DXF требует пересохранения.')
  if (text.length > dxfFileLimit) throw Error('Размер DXF должен быть до 2 МБ.')
  const lines = text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r\n|\n|\r/)
  if (lines.length % 2) throw badFile()
  let section = '',
    ended = false,
    found = false,
    unitID = 0,
    current: RecordDXF | null = null
  const entities: RecordDXF[] = []
  for (let i = 0; i < lines.length; i += 2) {
    const codeText = lines[i].trim(),
      value = lines[i + 1].trim()
    if (!/^\d+$/.test(codeText)) throw badFile()
    const code = Number(codeText)
    if (code === 999) continue
    if (ended) throw badFile()
    if (code === 0) {
      current = null
      if (value === 'SECTION') {
        if (section || lines[i + 2]?.trim() !== '2') throw badFile()
        section = lines[i + 3]?.trim()
        if (!section) throw badFile()
        if (section === 'ENTITIES') found = true
        i += 2
      } else if (value === 'ENDSEC') {
        if (!section) throw badFile()
        section = ''
      } else if (value === 'EOF') {
        if (section) throw badFile()
        ended = true
      } else if (section === 'ENTITIES') {
        current = { type: value, fields: [] }
        entities.push(current)
      } else if (!section) throw badFile()
    } else if (section === 'HEADER' && code === 9 && value === '$INSUNITS') {
      if (lines[i + 2]?.trim() !== '70') throw badFile()
      unitID = number(lines[i + 3]?.trim() ?? '')
    } else if (current) current.fields.push([code, value])
  }
  if (!ended || !found) throw badFile()
  const unit = units.get(unitID)
  if (!unit)
    throw Error(
      'Единицы DXF с кодом ' + unitID + ' не поддерживаются. Экспортируйте деталь в миллиметрах.',
    )
  return { entities, scale: unit[0], unit: unit[1] }
}

const quarter = Math.PI / 2,
  turn = 4 * quarter
const curveTolerance = 0.05
function sampleArc(
  at: (t: number) => Point,
  radius: number,
  start: number,
  sweep: number,
  extrema = [0, quarter],
): Point[] {
  if (!(radius > 0) || !Number.isFinite(radius) || !Number.isFinite(sweep) || sweep === 0)
    throw Error('В DXF некорректная дуга или окружность.')
  const stop = start + sweep,
    sign = Math.sign(sweep)
  const cuts = [start, stop]
  // Sample extrema exactly to preserve the CAD bounding dimensions.
  for (const origin of extrema) {
    const min = Math.min(start, stop),
      max = Math.max(start, stop)
    for (let i = Math.floor((min - origin) / Math.PI) + 1; i < (max - origin) / Math.PI; i++)
      cuts.push(origin + i * Math.PI)
  }
  cuts.sort((a, b) => sign * (a - b))
  const maxAngle = Math.min(
    quarter / 2,
    4 * Math.asin(Math.sqrt(Math.min(1, curveTolerance / (2 * radius)))),
  )
  const path = [at(start)]
  for (let i = 1; i < cuts.length; i++) {
    const span = cuts[i] - cuts[i - 1],
      n = Math.ceil(Math.abs(span) / maxAngle)
    if (path.length + n > maxVertices) throw tooComplex()
    for (let j = 1; j <= n; j++) path.push(at(cuts[i - 1] + (span * j) / n))
  }
  return path
}

function arc(center: Point, radius: number, start: number, sweep: number) {
  return sampleArc(
    (t) => [center[0] + radius * Math.cos(t), center[1] + radius * Math.sin(t)],
    radius,
    start,
    sweep,
  )
}

function ellipse(fields: Field[], center: Point, [x, y]: Point) {
  const ratio = get(fields, 40),
    delta = get(fields, 42) - get(fields, 41),
    start = get(fields, 41) % turn
  if (!(ratio > 0 && ratio <= 1) || !(Math.abs(delta) <= turn + 1e-8)) throw badFile()
  const loop = Math.abs(Math.abs(delta) - turn) <= 1e-8
  const sweep = loop ? turn : (delta + turn) % turn
  const u = -y * ratio,
    v = x * ratio
  const path = sampleArc(
    (t) => [
      center[0] + x * Math.cos(t) + u * Math.sin(t),
      center[1] + y * Math.cos(t) + v * Math.sin(t),
    ],
    Math.hypot(x, y),
    start,
    sweep,
    [Math.atan2(u, x), Math.atan2(v, y)],
  )
  return { path, loop }
}

function spline(fields: Field[], scale: number, checkElevation: (z: number) => void) {
  const unsupported = () =>
    Error(
      'Поддерживаются плоские непериодические SPLINE 1–3 степени с контрольными точками и без весов. Для остальных экспортируйте полилинию.',
    )
  const values = (code: number) =>
    fields.filter(([key]) => key === code).map(([, value]) => number(value))
  const flags = get(fields, 70, 0),
    degree = get(fields, 71, 0),
    knots = values(40),
    xs = values(10),
    ys = values(20),
    zs = values(30)
  if (flags & 6 || ![1, 2, 3].includes(degree) || values(41).some((w) => w !== 1))
    throw unsupported()
  if (
    xs.length <= degree ||
    xs.length !== ys.length ||
    (zs.length && zs.length !== xs.length) ||
    get(fields, 73) !== xs.length ||
    get(fields, 72) !== knots.length ||
    knots.length !== xs.length + degree + 1 ||
    knots.some((k, i) => i > 0 && k < knots[i - 1])
  )
    throw badFile()
  const end = xs.length
  if (
    knots[0] !== knots[degree] ||
    knots[end] !== knots[knots.length - 1] ||
    knots[degree] === knots[end] ||
    knots.slice(degree + 1, end + 1).some((k, i) => k === knots[i + 1])
  )
    throw unsupported()
  for (let i = 0; i < end; i++) checkElevation(zs[i] ?? 0)
  const points: Point[] = xs.map((x, i) => [x * scale, ys[i] * scale])
  const path = [points[0]]
  for (let span = degree; span < end; span++) {
    const a = knots[span],
      b = knots[span + 1]
    if (a === b) continue
    // de Boor evaluation on this knot span, including its endpoint limit.
    const at = (t: number) => {
      const row = points.slice(span - degree, span + 1)
      for (let r = 1; r <= degree; r++) {
        for (let j = degree; j >= r; j--) {
          const i = span - degree + j
          const u = (t - knots[i]) / (knots[i + degree - r + 1] - knots[i])
          row[j] = row[j - 1].map((p, k) => p + (row[j][k] - p) * u) as Point
        }
      }
      return row[degree]
    }
    const first = path[path.length - 1],
      last = at(b)
    // Every span is a cubic (possibly lower degree). Recover its Bézier controls at thirds.
    const one = at(a + (b - a) / 3),
      two = at(a + (2 * (b - a)) / 3)
    const control = (swap: boolean): Point => {
      const [p, q, l, r] = swap ? [two, one, last, first] : [one, two, first, last]
      return [0, 1].map(
        (i) => l[i] + (6 * (p[i] - l[i]) - 3 * (q[i] - l[i]) + (2 * (r[i] - l[i])) / 3) / 2,
      ) as Point
    }
    flattenCurve([first, control(false), control(true), last], path, curveTolerance)
    if (path.length > maxVertices) throw tooComplex()
  }
  const loop = Boolean(flags & 1)
  const last = path[path.length - 1]
  if (loop && Math.hypot(last[0] - path[0][0], last[1] - path[0][1]) > 0.01) throw badFile()
  return { path, loop }
}

function polyPath(vertices: Vertex[], closed: boolean) {
  if (vertices.length < 2) throw badFile()
  const path = [vertices[0].p]
  const count = closed ? vertices.length : vertices.length - 1
  for (let i = 0; i < count; i++) {
    const { p: a, bulge } = vertices[i],
      b = vertices[(i + 1) % vertices.length].p
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy)
    if (bulge && length === 0) throw badFile()
    if ((Math.abs(bulge) * length) / 2 > curveTolerance) {
      const offset = (1 / bulge - bulge) / 4
      const center: Point = [a[0] + dx / 2 - dy * offset, a[1] + dy / 2 + dx * offset]
      const curve = arc(
        center,
        Math.hypot(a[0] - center[0], a[1] - center[1]),
        Math.atan2(a[1] - center[1], a[0] - center[0]),
        4 * Math.atan(bulge),
      )
      path.push(...curve.slice(1, -1))
    }
    path.push(b)
    if (path.length > maxVertices) throw tooComplex()
  }
  return path
}

function lwVertices(fields: Field[], scale: number) {
  const vertices: Vertex[] = []
  let x: number | undefined,
    y: number | undefined,
    bulge = 0
  function finish() {
    if (x === undefined || y === undefined) throw badFile()
    vertices.push({ p: [x * scale, y * scale], bulge })
  }
  for (const [code, v] of fields) {
    if (code === 10) {
      if (x !== undefined) finish()
      x = number(v)
      y = undefined
      bulge = 0
    } else if (code === 20) y = number(v)
    else if (code === 42) bulge = number(v)
  }
  finish()
  if (get(fields, 90) !== vertices.length) throw badFile()
  return vertices
}

export function readDXF(text: string): { paths: Paths; unit: string } {
  const { entities, scale, unit } = parseFile(text)
  const closed: Paths = [],
    open: Paths = []
  let zPlane: number | undefined,
    count = 0
  const checkElevation = (z: number) => {
    z *= scale
    if (zPlane === undefined) zPlane = z
    if (Math.abs(zPlane - z) > 0.001) throw flatOnly()
  }
  const point = (fields: Field[], code = 10): Point => [
    get(fields, code) * scale,
    get(fields, code + 10) * scale,
  ]
  for (let i = 0; i < entities.length; i++) {
    const { type, fields } = entities[i]
    const skipped = get(fields, 67, 0) === 1 || get(fields, 60, 0) === 1
    let children: RecordDXF[] = []
    if (type === 'POLYLINE') {
      const first = i + 1
      while (entities[i + 1]?.type === 'VERTEX') i++
      children = entities.slice(first, i + 1)
      if (entities[++i]?.type !== 'SEQEND') throw badFile()
    }
    if (skipped || ['TEXT', 'MTEXT', 'DIMENSION', 'POINT', 'LEADER', 'MULTILEADER'].includes(type))
      continue
    if (type === 'INSERT')
      throw Error(
        'В DXF есть вставка блока (INSERT). Откройте исходный фрагмент детали в КОМПАС и сохраните его отдельно в DXF.',
      )
    if (!['LINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'SPLINE', 'LWPOLYLINE', 'POLYLINE'].includes(type))
      throw Error(
        'Объект ' +
          type +
          ' не поддерживается. Для кривой экспортируйте аппроксимацию полилинией, оформление уберите из фрагмента.',
      )
    if (
      get(fields, 210, 0) !== 0 ||
      get(fields, 220, 0) !== 0 ||
      get(fields, 230, 1) !== 1 ||
      get(fields, 39, 0) !== 0
    )
      throw flatOnly()
    if (type !== 'SPLINE') checkElevation(get(fields, type === 'LWPOLYLINE' ? 38 : 30, 0))
    let path: Point[],
      loop = false
    if (type === 'LINE') {
      checkElevation(get(fields, 31, 0))
      path = [point(fields), point(fields, 11)]
    } else if (type === 'ARC' || type === 'CIRCLE') {
      loop = type === 'CIRCLE'
      const start = loop ? 0 : ((get(fields, 50) % 360) * Math.PI) / 180
      const end = loop ? turn : ((get(fields, 51) % 360) * Math.PI) / 180
      const sweep = loop ? turn : (((end - start) % turn) + turn) % turn
      path = arc(point(fields), get(fields, 40) * scale, start, sweep)
    } else if (type === 'ELLIPSE') {
      if (get(fields, 31, 0) !== 0) throw flatOnly()
      ;({ path, loop } = ellipse(fields, point(fields), point(fields, 11)))
    } else if (type === 'SPLINE') {
      ;({ path, loop } = spline(fields, scale, checkElevation))
    } else {
      const flags = get(fields, 70, 0)
      if (flags & ~129)
        throw Error('Экспортируйте обычную плоскую 2D-полилинию без сглаживания и сетки.')
      loop = Boolean(flags & 1)
      const vertices =
        type === 'LWPOLYLINE'
          ? lwVertices(fields, scale)
          : children.map(({ fields: f }) => {
              if (get(f, 70, 0) !== 0 || get(f, 30, 0) !== 0) throw flatOnly()
              return { p: point(f), bulge: get(f, 42, 0) }
            })
      path = polyPath(vertices, loop)
    }
    if (!path.every((p) => p.every(Number.isFinite))) throw badFile()
    count += path.length
    if (count > maxVertices) throw tooComplex()
    if (loop) closed.push(path)
    else open.push(path)
  }
  return { paths: partPaths(closed, open), unit }
}
