import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Board, CalculationInput, PlacedPart, ReturnContours } from './types'
import { Drawing } from './Map'
import { area, outline, svgPath } from './contours'
import { snapPiece, snapRadius } from './snapPiece'
import { bar } from './model'

function arrange(boards: Board[], aspect: number) {
  const gap = Math.max(...boards.map((b) => Math.max(b.w, b.h))) * 0.1
  const maxWidth = Math.max(...boards.map((b) => b.w)) + gap
  const maxHeight = Math.max(...boards.map((b) => b.h)) + gap
  let columns = 1,
    scaleCost = Infinity
  for (let count = 1; count <= boards.length; count++) {
    const cost = Math.max(
      (count * maxWidth + gap) / aspect,
      Math.ceil(boards.length / count) * maxHeight + gap,
    )
    if (cost < scaleCost) {
      columns = count
      scaleCost = cost
    }
  }
  let x = gap,
    y = gap,
    rowHeight = 0,
    width = 0
  const tiles = boards.map((board, index) => {
    if (index && index % columns === 0) {
      x = gap
      y += rowHeight + gap
      rowHeight = 0
    }
    const tile = { board, x, y }
    x += board.w + gap
    width = Math.max(width, x)
    rowHeight = Math.max(rowHeight, board.h)
    return tile
  })
  return { tiles, width, height: y + rowHeight + gap, gap }
}

export function movedBoards(boards: Board[], source: Board, target: Board, piece: PlacedPart) {
  return boards.map((b) => {
    if (b.id !== source.id && b.id !== target.id) return b
    const parts = b.parts.filter((p) => p.uid !== piece.uid)
    if (b.id === target.id) parts.push(piece)
    const used = parts.reduce((sum, p) => sum + area(outline(p)), 0)
    return {
      ...b,
      parts,
      used,
      fill: used / area(outline(b)),
      cuts: [],
      free: [],
      changed: true,
      signature: JSON.stringify([b.id, parts.map((p) => [p.uid, p.x, p.y, p.angle])]),
    }
  })
}

type Props = {
  active?: string | null
  select?: (id: string | null) => void
  returnsByBoard?: ReturnContours
  s: CalculationInput
  boards: Board[]
  labels: boolean
  numbers: boolean
  canDrag: () => boolean
  turn: (uid: string) => void
  save: (boards: Board[], id: string) => void
  notice: (message: string) => void
}
type Gesture = React.PointerEvent<SVGElement>
export function BoardCanvas({
  active,
  select,
  s,
  boards,
  returnsByBoard,
  labels,
  numbers,
  canDrag,
  turn,
  save,
  notice,
}: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [aspect, setAspect] = useState(1.5)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setAspect(width / height)
    })
    observer.observe(svg.current!)
    return () => observer.disconnect()
  }, [])
  const layout = useMemo(() => arrange(boards, aspect), [boards, aspect])
  const drag = useRef<{
    source: Board
    piece: PlacedPart
    dx: number
    dy: number
    sx: number
    sy: number
    pointer: number
  } | null>(null)
  function point(e: Gesture) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    )
  }
  function position(e: Gesture) {
    const d = drag.current!
    const at = point(e)
    const tile = layout.tiles.find(
      ({ x, y, board }) => at.x >= x && at.x <= x + board.w && at.y >= y && at.y <= y + board.h,
    )
    const x = at.x - d.dx,
      y = at.y - d.dy
    if (!tile) return { tile, world: { ...d.piece, x, y }, snap: null }
    const b = tile.board
    const raw = { ...d.piece, x: Math.round(x - tile.x), y: bar(s) ? 0 : Math.round(y - tile.y) }
    const snap = snapPiece(
      { ...s, w: b.w, h: b.h, disc: b.disc, boundary: b.contour },
      raw,
      b.parts,
      snapRadius(svg.current),
    )
    return {
      tile,
      snap,
      world: { ...snap.piece, x: tile.x + snap.piece.x, y: tile.y + snap.piece.y },
    }
  }
  const [preview, setPreview] = useState<ReturnType<typeof position> | null>(null)
  function finish(e: Gesture) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const result = position(e)
    drag.current = null
    setPreview(null)
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) {
      if (!bar(s) && !d.piece.circle) turn(d.piece.uid)
    } else if (result.tile && result.snap?.valid) {
      save(
        movedBoards(boards, d.source, result.tile.board, result.snap.piece),
        result.tile.board.id,
      )
    } else notice('Поместите деталь на свободное место внутри заготовки с учётом пропила.')
  }
  return (
    <svg
      ref={svg}
      className="drawing"
      aria-label="Общая карта заготовок"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      onPointerMove={(e) => {
        if (drag.current?.pointer === e.pointerId) setPreview(position(e))
      }}
      onPointerUp={finish}
      onPointerCancel={() => {
        drag.current = null
        setPreview(null)
      }}
    >
      {layout.tiles.map(({ board, x, y }) => (
        <g key={board.id} transform={`translate(${x} ${y})`} data-board={board.id}>
          <text y={-layout.gap * 0.2} fontSize={layout.gap * 0.35} fill="currentColor">
            {board.id} · {board.w} × {board.h} мм
          </text>
          <svg width={board.w} height={board.h}>
            <Drawing
              s={s}
              active={active}
              select={select}
              returns={returnsByBoard?.[board.id]}
              b={
                preview && drag.current?.source.id === board.id
                  ? {
                      ...board,
                      parts: board.parts.filter((p) => p.uid !== drag.current?.piece.uid),
                    }
                  : board
              }
              labels={labels}
              numbers={numbers}
              windowBox={[0, 0, board.w, board.h]}
              onPiece={(e, p) => {
                if (!canDrag() || e.button !== 0 || drag.current) return
                e.stopPropagation()
                e.preventDefault()
                const at = point(e)
                drag.current = {
                  source: board,
                  piece: p,
                  dx: at.x - x - p.x,
                  dy: at.y - y - p.y,
                  sx: e.clientX,
                  sy: e.clientY,
                  pointer: e.pointerId,
                }
                svg.current!.setPointerCapture(e.pointerId)
              }}
            />
          </svg>
        </g>
      ))}
      {preview && (
        <path
          d={svgPath(outline(preview.world))}
          pointerEvents="none"
          fillRule="evenodd"
          fill={preview.snap?.valid ? '#97c8cf' : '#f3bbb0'}
          stroke="#4c6368"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {preview?.tile && preview.snap?.guide && (
        <line
          transform={`translate(${preview.tile.x} ${preview.tile.y})`}
          x1={preview.snap.guide.start[0]}
          y1={preview.snap.guide.start[1]}
          x2={preview.snap.guide.end[0]}
          y2={preview.snap.guide.end[1]}
          data-snap-guide=""
          pointerEvents="none"
          stroke="#cc2880"
          strokeWidth="3"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  )
}
