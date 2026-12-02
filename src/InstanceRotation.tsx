import type { Part, Board } from './types'
import React, { useState } from 'react'

import { instanceAngle } from './instanceAngle'
import { millimeters } from './Measures'
export function InstanceRotation({
  row,
  initial,
  boards,
  save,
  close,
  onMap,
}: {
  row: Part
  initial: number
  boards: Board[]
  save: (id: string, index: number, angle: number | null) => void
  close: () => void
  onMap: (id: string) => void
}) {
  const [index, Index] = useState(initial),
    [value, Value] = useState(() => String(instanceAngle(row, initial) ?? '')),
    [err, E] = useState('')
  const placement = boards.flatMap((b) => b.parts).find((p) => p.uid === row.id + '/' + index)
  function select(i: number) {
    Index(i)
    Value(String(instanceAngle(row, i) ?? ''))
    E('')
  }
  function submit() {
    const n = value.trim() === '' ? null : Number(value)
    if (n !== null && !Number.isFinite(n)) return E('Введите угол в градусах.')
    save(row.id, index, n === null ? null : Math.round(n * 100) / 100)
    close()
  }
  return (
    <>
      <h2>Поворот экземпляра</h2>
      <label>
        Экземпляр детали
        <select value={index} onChange={(e) => select(+e.target.value)}>
          {Array.from({ length: Math.min(2000, Number(row.q) || 0) }, (_, i) => (
            <option key={i} value={i}>
              {row.name} №{i + 1}
            </option>
          ))}
        </select>
      </label>
      {placement && (
        <button type="button" onClick={() => onMap(placement.uid)}>
          Повернуть на карте
        </button>
      )}
      <label>
        Угол этого экземпляра, °
        <input
          type="number"
          step="0.01"
          value={value}
          placeholder="Автоматически"
          onChange={(e) => Value(e.target.value)}
        />
      </label>
      <p>
        {placement
          ? 'На карте: ' + millimeters(placement.angle ?? (placement.rotate ? 90 : 0)) + '°. '
          : ''}
        Оставьте поле пустым, чтобы оптимизатор подобрал ориентацию.
      </p>
      {err && <p role="alert">{err}</p>}
      <footer>
        <button onClick={() => Value('')}>Автоматически</button>
        <button className="primary" onClick={submit}>
          Применить к экземпляру
        </button>
      </footer>
    </>
  )
}
