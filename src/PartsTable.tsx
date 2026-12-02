import type { Part } from './types'
type TableActions = {
  long: boolean
  A: (id: string | null) => void
  part: (id: string, k: keyof Part, v: string | number) => void
  remove: (id: string) => void
  M: (modal: string) => void
}
type RowProps = TableActions & { p: Part; i: number; selected: boolean }
import React, { memo } from 'react'
import { Trash2 } from 'lucide-react'
import { colors } from './Map'
const Row = memo(function Row({ p, i, long, selected, A, part, remove, M }: RowProps) {
  return (
    <section
      className={selected ? 'selected' : ''}
      onMouseEnter={() => A(p.id)}
      onMouseLeave={() => A(null)}
      onFocus={() => A(p.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.ctrlKey) {
          const all = [...document.querySelectorAll<HTMLInputElement>('.parts input')]
          all[all.indexOf(e.target) + 1]?.focus()
        }
      }}
    >
      <div className="partname">
        <i style={{ background: colors[i % colors.length] }} />
        <input
          aria-label="Название детали"
          value={p.name}
          onChange={(e) => part(p.id, 'name', e.target.value)}
        />
        <button
          className="icon"
          aria-label={'Удалить ' + p.name}
          title={'Удалить ' + p.name}
          onClick={() => remove(p.id)}
        >
          <Trash2 size={17} />
        </button>
      </div>
      <div className="dimensions">
        {[
          ['w', !long && p.shape === 'Круг' ? 'Ø, мм' : 'Длина, мм'],
          ...(!long && p.shape !== 'Круг' ? [['h', 'Ширина, мм']] : []),
          ['q', 'Кол-во'],
        ].map(([k, l]) => (
          <label key={k}>
            {l}
            <input
              type="number"
              value={p[k as 'w' | 'h' | 'q']}
              onChange={(e) => part(p.id, k as keyof Part, e.target.value)}
            />
          </label>
        ))}
      </div>
      {!long && (
        <div className="options">
          <select
            aria-label="Форма детали"
            title="Круг задаётся диаметром, прямоугольник — длиной и шириной"
            value={p.shape}
            onChange={(e) => part(p.id, 'shape', e.target.value)}
          >
            <option>Прямоугольник</option>
            <option>Круг</option>
            {p.contour && <option>Контур</option>}
          </select>
          <button title="Редактировать контур детали" onClick={() => M('vector:' + p.id)}>
            Контур…
          </button>
          {p.shape !== 'Круг' && (
            <button
              title="Настроить поворот отдельной копии"
              onClick={() => M('instance:' + p.id + '/0')}
            >
              Поворот экземпляра…
            </button>
          )}
          <label title="Полоса кромления на стороне материала вдоль внешнего контура и отверстий">
            Кромка внутрь, мм
            <input
              type="number"
              min="0"
              step="0.1"
              value={p.edgeMM ?? (p.edges ? 1 : 0)}
              onChange={(e) => part(p.id, 'edgeMM', Math.max(0, +e.target.value))}
            />
          </label>
        </div>
      )}
    </section>
  )
})
export const PartsTable = memo(function PartsTable({
  parts,
  active,
  ...props
}: TableActions & { parts: Part[]; active: string | null }) {
  return (
    <div className="parts">
      {parts.map((p, i) => (
        <Row key={p.id} selected={active === p.id} p={p} i={i} {...props} />
      ))}
    </div>
  )
})
