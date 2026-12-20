import { useLayoutEffect, useRef, useState, type RefObject, type PointerEvent } from 'react'
import type { Point } from './types'

export const minZoom = 0.3
export function clampZoom(value: number, max = 16) {
  return Math.max(minZoom, Math.min(max, value))
}

// React delegates wheel events passively. Only cancel scrolling on an active
// drawing surface, keeping form controls and the side panels scrollable.
export function useWheelZoom(
  ref: RefObject<Element>,
  change: (event: WheelEvent, factor: number) => void,
  enabled = true,
) {
  const latest = useRef(change)
  useLayoutEffect(() => {
    latest.current = change
  })
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || !enabled) return
    const wheel = (event: Event) => {
      if (!(event instanceof WheelEvent) || !event.deltaY || event.defaultPrevented) return
      if (
        event.target instanceof Element &&
        event.target.closest(
          'button, input, select, textarea, .toolbar, .turnPanel, .boardChooser, .orbitEdgeSelect',
        )
      )
        return
      event.preventDefault()
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientHeight : 1
      const pixels = Math.max(-180, Math.min(180, event.deltaY * unit))
      latest.current(event, Math.exp(-pixels * 0.002))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [ref, enabled])
}

export function svgPoint(svg: SVGSVGElement, event: { clientX: number; clientY: number }): Point {
  const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(
    svg.getScreenCTM()!.inverse(),
  )
  return [pt.x, pt.y]
}

function zoomCenter(mid: Point, point: Point, zoom: number, next: number): Point {
  return [
    point[0] + ((mid[0] - point[0]) * zoom) / next,
    point[1] + ((mid[1] - point[1]) * zoom) / next,
  ]
}

// A viewBox camera for drawings expressed in millimetres. A pan or zoom
// never changes the paths that will be saved to the order.
export function useDrawingZoom(w: number, h: number, padding: Point, enabled = true) {
  const svg = useRef<SVGSVGElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Point>([0, 0])
  const drag = useRef<{ x: number; y: number; pan: Point; scale: number; id: number } | null>(null)
  const vw = (w + 2 * padding[0]) / zoom,
    vh = (h + 2 * padding[1]) / zoom
  const camera: [number, number, number, number] = [
    (w - vw) / 2 + pan[0],
    (h - vh) / 2 + pan[1],
    vw,
    vh,
  ]
  function reset() {
    setZoom(1)
    setPan([0, 0])
    drag.current = null
  }
  function changeZoom(next: number, point?: Point) {
    const value = clampZoom(next)
    if (value === zoom) return
    if (point) {
      const center: Point = [w / 2 + pan[0], h / 2 + pan[1]]
      const [x, y] = zoomCenter(center, point, zoom, value)
      setPan([x - w / 2, y - h / 2])
    }
    setZoom(value)
  }
  useWheelZoom(
    svg,
    (e, factor) => {
      if (!drag.current && !e.buttons) changeZoom(zoom * factor, svgPoint(svg.current!, e))
    },
    enabled,
  )
  function release(e: PointerEvent<Element>) {
    if (drag.current?.id === e.pointerId) {
      e.stopPropagation()
      drag.current = null
    }
  }
  const panEvents = {
    onPointerDownCapture(e: PointerEvent<Element>) {
      e.stopPropagation()
      if (!e.isPrimary || e.button !== 0) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        pan,
        scale: svg.current!.getScreenCTM()!.a,
      }
    },
    onPointerMoveCapture(e: PointerEvent<Element>) {
      e.stopPropagation()
      const d = drag.current
      if (d && e.pointerId === d.id)
        setPan([d.pan[0] - (e.clientX - d.x) / d.scale, d.pan[1] - (e.clientY - d.y) / d.scale])
    },
    onPointerUpCapture: release,
    onPointerCancelCapture: release,
  }
  return { svg, zoom, camera, panEvents, reset, changeZoom }
}
