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
import React, { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Drawing } from './Map'
import { quantity } from './Workshop'
import { svgPoint } from './useWheelZoom'
import { snapPiece, snapRadius } from './snapPiece'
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
  const [reach, setReach] = useState(0)
  const raw = useMemo(() => turnPiece(p, angle, ...offset), [p, angle, offset])
  const { piece, valid, guides } = useMemo(
    () =>
      reach
        ? snapPiece(s, raw, b.parts, reach)
        : { piece: raw, guides: [], valid: fits(s, raw, b.parts) },
    [s, raw, b.parts, reach],
  )
  // Keep the pivot of each gesture stable. The displayed handle and the
  // saved contour both follow the correction, without accumulating it.
  const shift: Point = [offset[0] + piece.x - raw.x, offset[1] + piece.y - raw.y]
  const cx = p.x + p.w / 2 + shift[0],
    cy = p.y + p.h / 2 + shift[1],
    fs = Math.max(b.w, b.h) * 0.016
  const radius = Math.min(Math.max(fs * 1.6, Math.min(p.w, p.h) * 0.38), Math.max(p.w, p.h) * 0.48)
  const rad = (angle * Math.PI) / 180,
    hx = cx + radius * Math.cos(rad),
    hy = cy + radius * Math.sin(rad)
  function setAngle(value: number) {
    if (value !== angle) setReach(snapRadius(svg.current))
    A(value)
    setText(angleText(value))
    setShowError(false)
  }
  function editAngle(value: string) {
    setText(value)
    setShowError(false)
    const next = parseExactAngle(value)
    if (next !== null && next !== angle) {
      setReach(snapRadius(svg.current))
      A(next)
    }
  }
  function finishEntry() {
    if (parsed === null) {
      setShowError(true)
      return
    }
    setAngle(parsed)
  }
  function down(e: Gesture, mode: 'turn' | 'move') {
    if (!e.isPrimary || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { mode, at: svgPoint(svg.current!, e), offset: shift }
  }
  function move(e: Gesture) {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const [x, y] = svgPoint(svg.current!, e)
    if (d.mode === 'turn') {
      O(d.offset)
      const dx = x - (p.x + p.w / 2 + d.offset[0])
      const dy = y - (p.y + p.h / 2 + d.offset[1])
      setAngle(Math.round((Math.atan2(dy, dx) * 18000) / Math.PI) / 100)
    } else {
      setReach(snapRadius(svg.current))
      O([d.offset[0] + x - d.at[0], d.offset[1] + y - d.at[1]])
    }
  }
  function up(e: Gesture) {
    e.stopPropagation()
    drag.current = null
  }
  const panel = useRef<HTMLDivElement>(null)
  const figure = useRef<SVGGElement>(null)
  const handle = useRef<SVGCircleElement>(null)
  // Keep the controls stationary until they cover the moving part. Choose
  // the corner farthest from the handle even if the zoomed part spans the view.
  const avoidPart = useCallback(() => {
    const controls = panel.current
    if (!controls || !figure.current || !handle.current || controls.matches(':active')) return
    const box = controls.getBoundingClientRect()
    const part = figure.current.getBoundingClientRect()
    if (
      part.right + 12 < box.left ||
      part.bottom + 12 < box.top ||
      part.left - 12 > box.right ||
      part.top - 12 > box.bottom
    )
      return
    const view = controls.parentElement!.getBoundingClientRect()
    const grip = handle.current.getBoundingClientRect()
    controls.toggleAttribute('data-below', grip.top + grip.bottom < view.top + view.bottom)
    controls.toggleAttribute('data-left', grip.left + grip.right > view.left + view.right)
  }, [])
  useLayoutEffect(avoidPart, [avoidPart, piece, zoom, pan])
  useLayoutEffect(() => {
    const observer = new ResizeObserver(avoidPart)
    observer.observe(panel.current!)
    observer.observe(panel.current!.parentElement!)
    return () => observer.disconnect()
  }, [avoidPart])
  const overlay = (
    <g
      ref={figure}
      className="rotationOverlay"
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <path
        d={svgPath(outline(piece))}
        strokeWidth="2.5"
        vectorEffect="non-scaling-stroke"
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
      <circle cx={cx} cy={cy} r={(fs * 0.14) / zoom} fill="#174965" pointerEvents="none" />
      <circle
        ref={handle}
        data-turn-handle=""
        aria-label="Ручка поворота"
        cx={hx}
        cy={hy}
        r={(fs * 0.48) / zoom}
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
          ghost={{ ...piece, valid, guides }}
          interaction={overlay}
        />
      </div>
      <div ref={panel} className="turnPanel" onPointerDown={(e) => e.stopPropagation()}>
        <strong>
          {p.label} №{Number(p.uid.split('/').at(-1)) + 1}
        </strong>
        <label>
          Поворот{' '}
          <input
            aria-label="Интерактивный угол"
            onPointerUp={avoidPart}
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
          {!valid
            ? 'Пересечение или недостаточный отступ'
            : guides.length
              ? 'Привязка к ' + quantity(guides.length, ['кромке', 'кромкам', 'кромкам'])
              : 'Положение допустимо'}{' '}
          · Потяните фигуру для перемещения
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
