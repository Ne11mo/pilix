import type { Paths, Point } from './types'
import SVGPath from 'svgpath'
import { combine, oval, svgPath, box } from './contours'

function flattenCurve(points: Point[], ring: Point[], depth = 0): void {
  const first = points[0],
    last = points[points.length - 1]
  const dx = last[0] - first[0],
    dy = last[1] - first[1],
    length = Math.hypot(dx, dy)
  const error = Math.max(
    ...points
      .slice(1, -1)
      .map(([x, y]) =>
        length
          ? Math.abs(dy * (x - first[0]) - dx * (y - first[1])) / length
          : Math.hypot(x - first[0], y - first[1]),
      ),
  )
  if (error <= 0.08 || depth >= 12) {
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
  flattenCurve(left, ring, depth + 1)
  flattenCurve(right, ring, depth + 1)
}

function flatten(path: string): Paths {
  const parsed = SVGPath(path).abs().unshort().unarc()
  if ('err' in parsed && parsed.err) throw Error('Некорректный SVG-путь.')
  const rings: Paths = []
  let ring: Point[] = []
  function end() {
    if (ring.length >= 3) rings.push(ring)
    ring = []
  }
  parsed.iterate((seg, _index, x, y) => {
    switch (seg[0]) {
      case 'M':
        end()
        ring = [[seg[1], seg[2]]]
        break
      case 'Z':
      case 'z':
        end()
        break
      case 'L':
        ring.push([seg[1], seg[2]])
        break
      case 'H':
        ring.push([seg[1], y])
        break
      case 'V':
        ring.push([x, seg[1]])
        break
      case 'Q':
        flattenCurve(
          [
            [x, y],
            [seg[1], seg[2]],
            [seg[3], seg[4]],
          ],
          ring,
        )
        break
      case 'C':
        flattenCurve(
          [
            [x, y],
            [seg[1], seg[2]],
            [seg[3], seg[4]],
            [seg[5], seg[6]],
          ],
          ring,
        )
        break
      default:
        throw Error('Неподдерживаемая команда пути.')
    }
  })
  end()
  return rings
}
export function readSVG(text: string): Paths {
  if (text.length > 2000000) throw Error('Размер файла должен быть до 2 МБ.')
  const doc = new DOMParser().parseFromString(text, 'application/xml'),
    root = doc.documentElement
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw Error('Нужен корректный SVG-файл.')
  if (doc.querySelector('use,mask,clipPath,image,text,style'))
    throw Error('Преобразуйте текст, маски, стили и ссылки SVG в замкнутые пути.')
  let out: Paths = []
  for (const el of doc.querySelectorAll('path,polygon,rect,circle,ellipse')) {
    if (
      el.closest('defs,symbol') ||
      el.getAttribute('fill') === 'none' ||
      el.closest('[display="none"]')
    )
      continue
    const n = (k: string) => Number(el.getAttribute(k) || 0)
    let d = el.getAttribute('d')
    if (el.localName === 'rect') d = svgPath(box(n('x'), n('y'), n('width'), n('height')))
    if (el.localName === 'polygon') d = 'M' + el.getAttribute('points') + 'Z'
    if (['circle', 'ellipse'].includes(el.localName)) {
      const rx = n('r') || n('rx'),
        ry = n('r') || n('ry')
      d = svgPath(oval(n('cx') - rx, n('cy') - ry, 2 * rx, 2 * ry))
    }
    let p = SVGPath(d || '')
    for (let node: Element | null = el; node; node = node.parentElement) {
      const tr = node.getAttribute('transform')
      if (tr) p = p.transform(tr)
    }
    const rings = flatten(p.toString())
    out = combine(
      out,
      combine(
        rings,
        [],
        'union',
        el.closest('[fill-rule]')?.getAttribute('fill-rule') === 'evenodd',
      ),
    )
    if (out.reduce((n, r) => n + r.length, 0) > 16000)
      throw Error('Упростите контур до 16 000 вершин.')
  }
  if (!out.length) throw Error('В SVG не найдены замкнутые заполненные контуры.')
  const view = (root.getAttribute('viewBox') || '').trim().split(/[ ,]+/).map(Number)
  function mm(attr: string) {
    const match = (root.getAttribute(attr) || '').match(/^([\d.]+)(mm|cm|in)$/)
    return match ? Number(match[1]) * (match[2] === 'in' ? 25.4 : match[2] === 'cm' ? 10 : 1) : null
  }
  const width = mm('width'),
    height = mm('height')
  if (view.length === 4 && view[2] > 0 && view[3] > 0 && (width || height)) {
    const sx = width ? width / view[2] : (height ?? 0) / view[3],
      sy = height ? height / view[3] : sx
    const uniform = (root.getAttribute('preserveAspectRatio') || '').includes('slice')
      ? Math.max(sx, sy)
      : Math.min(sx, sy)
    const stretch = root.getAttribute('preserveAspectRatio') === 'none'
    out = out.map((r) =>
      r.map(([x, y]) => [
        (x - view[0]) * (stretch ? sx : uniform),
        (y - view[1]) * (stretch ? sy : uniform),
      ]),
    )
  }
  return out
}
