import SVGPath from 'svgpath'
import { combine, oval, svgPath, box } from './contours'

function flatten(path) {
  const parsed = SVGPath(path).abs().unshort().unarc()
  if (parsed.err) throw Error('Некорректный SVG-путь.')
  const rings = []
  let ring = [],
    x = 0,
    y = 0
  function end() {
    if (ring.length >= 3) rings.push(ring)
    ring = []
  }
  for (const [cmd, ...a] of parsed.segments) {
    if (cmd === 'M') {
      end()
      ;[x, y] = a
      ring = [[x, y]]
      continue
    }
    if (cmd === 'Z') {
      if (ring.length) [x, y] = ring[0]
      end()
      continue
    }
    if (cmd === 'C' || cmd === 'Q') {
      const points = [
        [x, y],
        ...Array.from({ length: a.length / 2 }, (_, i) => a.slice(i * 2, i * 2 + 2)),
      ]
      function curve(pts, depth) {
        const first = pts[0],
          last = pts.at(-1),
          dx = last[0] - first[0],
          dy = last[1] - first[1],
          l = Math.hypot(dx, dy)
        const error = Math.max(
          ...pts
            .slice(1, -1)
            .map(([u, v]) =>
              l
                ? Math.abs(dy * (u - first[0]) - dx * (v - first[1])) / l
                : Math.hypot(u - first[0], v - first[1]),
            ),
        )
        if (error <= 0.08 || depth >= 12) {
          ring.push(last)
          return
        }
        let row = pts
        const left = [first],
          right = [last]
        while (row.length > 1) {
          row = row.slice(1).map((p, i) => [(p[0] + row[i][0]) / 2, (p[1] + row[i][1]) / 2])
          left.push(row[0])
          right.unshift(row.at(-1))
        }
        curve(left, depth + 1)
        curve(right, depth + 1)
      }
      curve(points, 0)
      ;[x, y] = points.at(-1)
    } else {
      if (cmd === 'L') [x, y] = a
      else if (cmd === 'H') x = a[0]
      else if (cmd === 'V') y = a[0]
      else throw Error('Неподдерживаемая команда пути.')
      ring.push([x, y])
    }
  }
  end()
  return rings
}
export function readSVG(text) {
  if (text.length > 2000000) throw Error('Размер файла должен быть до 2 МБ.')
  const doc = new DOMParser().parseFromString(text, 'application/xml'),
    root = doc.documentElement
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw Error('Нужен корректный SVG-файл.')
  if (doc.querySelector('use,mask,clipPath,image,text,style'))
    throw Error('Преобразуйте текст, маски, стили и ссылки SVG в замкнутые пути.')
  let out = []
  for (const el of doc.querySelectorAll('path,polygon,rect,circle,ellipse')) {
    if (
      el.closest('defs,symbol') ||
      el.getAttribute('fill') === 'none' ||
      el.closest('[display="none"]')
    )
      continue
    const n = (k) => Number(el.getAttribute(k) || 0)
    let d = el.getAttribute('d')
    if (el.localName === 'rect') d = svgPath(box(n('x'), n('y'), n('width'), n('height')))
    if (el.localName === 'polygon') d = 'M' + el.getAttribute('points') + 'Z'
    if (['circle', 'ellipse'].includes(el.localName)) {
      const rx = n('r') || n('rx'),
        ry = n('r') || n('ry')
      d = svgPath(oval(n('cx') - rx, n('cy') - ry, 2 * rx, 2 * ry))
    }
    let p = SVGPath(d || '')
    for (let node = el; node?.getAttribute; node = node.parentElement) {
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
  function mm(attr) {
    const match = (root.getAttribute(attr) || '').match(/^([\d.]+)(mm|cm|in)$/)
    return match ? Number(match[1]) * { mm: 1, cm: 10, in: 25.4 }[match[2]] : null
  }
  const width = mm('width'),
    height = mm('height')
  if (view.length === 4 && view[2] > 0 && view[3] > 0 && (width || height)) {
    const sx = width ? width / view[2] : height / view[3],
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
