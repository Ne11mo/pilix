import type { Board, CalculationInput, PlacedPart, Point } from './types'
type Gesture = React.PointerEvent<SVGElement>
type TurnProps = {
  s: CalculationInput
  b: Board
  p: PlacedPart
  labels: boolean
  nums: boolean
  zoom: number
  pan: Point
  close: () => void
  save: (p: PlacedPart) => void
}
import React, { useId, useMemo, useRef, useState } from 'react'
import { Drawing } from './Map'
import { snapPiece, snapRadius, type SnapGuide } from './snapPiece'
import { fits } from './geometry'
import { outline, svgPath } from './contours'
import { currentAngle, turnPiece } from './manualRotation'
import { parseExactAngle, sliderAngle } from './editorGeometry'
import './editorControls.css'

const angleText = (value: number) => String(Math.round(value * 100) / 100).replace('.', ',')

export function LiveRotation({ s, b, p, labels, nums, zoom, pan, close, save }: TurnProps) {
  const svg = useRef<SVGSVGElement>(null),
    drag = useRef<{ mode: 'turn' | 'move'; at: Point; offset: Point } | null>(null),
    errorId = useId()
  const [angle, A] = useState(() => currentAngle(p)),
    [offset, O] = useState<Point>([0, 0])
  const [text, setText] = useState(() => angleText(angle)),
    [showError, setShowError] = useState(false)
  const parsed = parseExactAngle(text)
  const [guide, setGuide] = useState<SnapGuide | null>(null)
  const piece = useMemo(() => turnPiece(p, angle, ...offset), [p, angle, offset])
  const valid = useMemo(() => fits(s, piece, b.parts), [s, piece, b])
  const cx = p.x + p.w / 2 + offset[0],
    cy = p.y + p.h / 2 + offset[1],
    fs = Math.max(b.w, b.h) * 0.016
  const radius = Math.min(Math.max(fs * 1.6, Math.min(p.w, p.h) * 0.38), Math.max(p.w, p.h) * 0.48)
  const rad = (angle * Math.PI) / 180,
    hx = cx + radius * Math.cos(rad),
    hy = cy + radius * Math.sin(rad)
  function setAngle(value: number) {
    A(value)
    setText(angleText(value))
    setShowError(false)
  }
  function editAngle(value: string) {
    setText(value)
    setShowError(false)
    const next = parseExactAngle(value)
    if (next !== null) A(next)
  }
  function finishEntry() {
    if (parsed === null) {
      setShowError(true)
      return
    }
    setAngle(parsed)
  }
  function xy(e: Gesture): Point {
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    )
    return [q.x, q.y]
  }
  function down(e: Gesture, mode: 'turn' | 'move') {
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { mode, at: xy(e), offset }
  }
  function move(e: Gesture) {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const [x, y] = xy(e)
    if (d.mode === 'turn')
      setAngle(Math.round((Math.atan2(y - cy, x - cx) * 18000) / Math.PI) / 100)
    else {
      const dx = d.offset[0] + x - d.at[0],
        dy = d.offset[1] + y - d.at[1]
      const raw = turnPiece(p, angle, dx, dy)
      const snap = snapPiece(s, raw, b.parts, snapRadius(svg.current))
      O([dx + (snap.piece.x - raw.x), dy + (snap.piece.y - raw.y)])
      setGuide(snap.guide)
    }
  }
  function up(e: Gesture) {
    e.stopPropagation()
    drag.current = null
    setGuide(null)
  }
  const overlay = (
    <g className="rotationOverlay" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <path
        d={svgPath(outline(piece))}
        strokeWidth={2 * Number(s.k)}
        stroke={valid ? '#19725c' : '#bd3621'}
        fill={valid ? '#4cba9438' : '#e6654f6b'}
        fillRule="evenodd"
        style={{ cursor: 'move' }}
        onPointerDown={(e) => down(e, 'move')}
      />
      <path
        d={'M' + cx + ' ' + cy + 'L' + hx + ' ' + hy}
        stroke="#174965"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      <circle cx={cx} cy={cy} r={fs * 0.14} fill="#174965" pointerEvents="none" />
      <circle
        data-turn-handle=""
        aria-label="Ручка поворота"
        cx={hx}
        cy={hy}
        r={fs * 0.48}
        fill="white"
        stroke="#174965"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        style={{ cursor: 'grab' }}
        onPointerDown={(e) => down(e, 'turn')}
      />
    </g>
  )
  return (
    <>
      <div
        className="stage"
        style={{ transform: 'translate(' + pan[0] + 'px,' + pan[1] + 'px) scale(' + zoom + ')' }}
      >
        <Drawing
          s={s}
          b={b}
          labels={labels}
          numbers={nums}
          svgRef={svg}
          ghost={{ ...piece, valid, guide }}
          interaction={overlay}
        />
      </div>
      <div className="turnPanel" onPointerDown={(e) => e.stopPropagation()}>
        <strong>
          {p.label} №{Number(p.uid.split('/').at(-1)) + 1}
        </strong>
        <label>
          Поворот{' '}
          <input
            aria-label="Интерактивный угол"
            type="range"
            min="-180"
            max="180"
            step=".01"
            value={sliderAngle(angle)}
            onChange={(e) => setAngle(+e.target.value)}
          />
          <output>{angle.toLocaleString('ru-RU')}°</output>
        </label>
        <label className="exactAngle">
          Точный угол, °
          <input
            type="text"
            inputMode="decimal"
            value={text}
            onChange={(e) => editAngle(e.target.value)}
            onBlur={finishEntry}
            aria-invalid={showError}
            aria-describedby={showError ? errorId : undefined}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.blur()
              } else if (e.key === 'Escape') {
                e.stopPropagation()
                setAngle(angle)
              }
            }}
          />
        </label>
        {showError && (
          <small role="alert" id={errorId}>
            Введите угол с точностью до 0,01°, например −12,75°.
          </small>
        )}
        <small role="status">
          {valid ? 'Положение допустимо' : 'Пересечение или недостаточный отступ'} · Потяните фигуру
          для перемещения
        </small>
        <footer>
          <button onClick={close}>Отмена</button>
          <button
            className="primary"
            disabled={!valid || parsed === null}
            onClick={() => save(piece)}
          >
            Применить положение
          </button>
        </footer>
      </div>
    </>
  )
}
