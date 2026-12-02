import type { Point, Paths } from './types'
import React from 'react'
import { bounds } from './contours'
export const millimeters = (value: number | string) =>
  Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 2, useGrouping: false })
export function measureText(tool: string, a?: Point | null, b?: Point | null) {
  if (!a || !b) return ''
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    length = Math.hypot(dx, dy)
  if (tool === 'Окружность') return 'Ø ' + millimeters(2 * length) + ' мм'
  if (tool === 'Многоугольник')
    return (
      'Сторона ' +
      millimeters(length) +
      ' мм · ' +
      millimeters((Math.atan2(dy, dx) * 180) / Math.PI) +
      '°'
    )
  return millimeters(Math.abs(dx)) + ' × ' + millimeters(Math.abs(dy)) + ' мм'
}
export function SizeTag({
  point,
  text,
  extent,
}: {
  point: Point | null
  text: string
  extent: [number, number, number, number]
}) {
  if (!point || !text) return null
  const [x, y, w, h] = extent,
    fs = Math.min(w / 32, h / 12),
    tw = (text.length * 0.62 + 1) * fs
  const left = Math.max(x, Math.min(x + w - tw, point[0] + fs * 0.6)),
    top = Math.max(y, Math.min(y + h - fs * 1.6, point[1] - fs * 2))
  return (
    <g pointerEvents="none" data-live-size="">
      <rect x={left} y={top} width={tw} height={fs * 1.55} rx={fs * 0.2} fill="#163746" />
      <text
        x={left + fs * 0.45}
        y={top + fs * 1.12}
        fontSize={fs}
        fill="white"
        fontFamily="monospace"
      >
        {text}
      </text>
    </g>
  )
}
export function extentText(paths: Paths) {
  if (!paths.length) return ''
  const b = bounds(paths)
  return millimeters(b.w) + ' × ' + millimeters(b.h) + ' мм'
}
