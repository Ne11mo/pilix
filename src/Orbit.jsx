import { Edging } from './Edging'
import { useId } from 'react'
import { outline, svgPath, usableBoundary } from './contours'
import React from 'react'
import { colors } from './Map'
export function Orbit({ s, b, angle, tilt, labels, active, select }) {
  const uid = useId().replace(/:/g, '')
  const a = (angle * Math.PI) / 180,
    e = (tilt * Math.PI) / 180,
    w = +s.w,
    h = +s.h,
    round = s.kind === 'Кругляк',
    t = round ? h : +s.t
  const point = ([x, y, z]) => [
    Math.cos(a) * x - Math.sin(a) * y,
    (Math.sin(a) * x + Math.cos(a) * y) * Math.sin(e) - z * Math.cos(e),
  ]
  const depth = ([x, y, z]) => (Math.sin(a) * x + Math.cos(a) * y) * Math.cos(e) + z * Math.sin(e)
  const faces = [],
    text = [],
    corners = []
  for (const x of [0, w])
    for (const y of [0, h]) for (const z of [0, t]) corners.push(point([x, y, z]))
  function face(vertices, color, p) {
    faces.push({
      vertices,
      color,
      p,
      d: vertices.reduce((v, x) => v + depth(x), 0) / vertices.length,
    })
  }
  const color = (p) => colors[s.parts.findIndex((row) => row.id === p.id) % colors.length]
  if (round) {
    const stations = [0, ...new Set(b.parts.flatMap((p) => [p.x, p.x + p.w])), w].sort(
      (a, b) => a - b,
    )
    const ring = (x, i) => [
      x,
      (h / 2) * (1 + Math.cos((i * Math.PI) / 16)),
      (h / 2) * (1 + Math.sin((i * Math.PI) / 16)),
    ]
    for (let j = 1; j < stations.length; j++) {
      const l = stations[j - 1],
        r = stations[j]
      if (l === r) continue
      const p = b.parts.find((p) => p.x < r && p.x + p.w > l)
      for (let i = 0; i < 32; i++)
        face([ring(l, i), ring(r, i), ring(r, i + 1), ring(l, i + 1)], p ? color(p) : '#c4d4ac', p)
    }
    for (const x of [0, w])
      face(
        Array.from({ length: 32 }, (_, i) => ring(x, i)),
        '#cfb69a',
      )
  } else {
    for (const top of outline(b))
      for (let i = 0; i < top.length; i++) {
        const u = top[i],
          v = top[(i + 1) % top.length]
        face(
          [
            [...u, 0],
            [...v, 0],
            [...v, t],
            [...u, t],
          ],
          i % 2 ? '#ad9d88' : '#ccbaa0',
        )
      }
  }
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]),
    x = Math.min(...xs),
    y = Math.min(...ys),
    W = Math.max(...xs) - x,
    H = Math.max(...ys) - y,
    pad = Math.max(W, H) * 0.08
  const matrix =
    'matrix(' +
    [
      Math.cos(a),
      Math.sin(a) * Math.sin(e),
      -Math.sin(a),
      Math.cos(a) * Math.sin(e),
      0,
      -t * Math.cos(e),
    ].join(' ') +
    ')'
  return (
    <svg
      className="drawing"
      aria-label="Объёмный вид заготовки"
      role="img"
      viewBox={[x - pad, y - pad, W + 2 * pad, H + 2 * pad].join(' ')}
    >
      {faces
        .sort((a, b) => a.d - b.d)
        .map((f, i) => (
          <polygon
            key={i}
            points={f.vertices.map((v) => point(v).join(',')).join(' ')}
            fill={f.color}
            stroke={round ? f.color : '#736d64'}
            strokeWidth="1"
            onMouseEnter={() => select(f.p?.id)}
          />
        ))}
      {!round && (
        <g transform={matrix}>
          <path d={svgPath(outline(b))} fill="#bfac8d" fillRule="evenodd" />
          <path d={svgPath(usableBoundary(s, b))} fill="#d3dfbd" fillRule="evenodd" />
          {b.parts.map((p) => {
            const props = {
              fill: color(p),
              stroke: active === p.id ? '#0069bc' : '#5a6d75',
              vectorEffect: 'non-scaling-stroke',
              onMouseEnter: () => select(p.id),
              onMouseLeave: () => select(null),
            }
            return (
              <g key={p.uid}>
                <path d={svgPath(outline(p))} fill="none" stroke="#ad9374" strokeWidth={2 * s.k} />
                <path d={svgPath(outline(p))} fillRule="evenodd" {...props} />
                <Edging
                  p={p}
                  spec={s.parts.find((r) => r.id === p.id)}
                  id={uid + p.uid.replace(/[^a-z0-9]/gi, '')}
                />
              </g>
            )
          })}
        </g>
      )}
      {labels &&
        b.parts.map((p) => {
          const [px, py] = point([p.x + p.w / 2, p.y + p.h / 2, t])
          return (
            <text
              key={p.uid}
              x={px}
              y={py}
              textAnchor="middle"
              fill="#203341"
              fontSize={Math.min(p.w / 8, p.h / 5, W * 0.018)}
            >
              {p.label}
            </text>
          )
        })}
      <text x={x} y={y + H + pad * 0.7} fill="var(--ink)" fontSize={pad * 0.3}>
        {round ? 'Диаметр' : 'Толщина'} {t} мм
      </text>
    </svg>
  )
}
