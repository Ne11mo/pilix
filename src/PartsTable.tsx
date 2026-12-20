import type { Part } from './types'
import { memo, useState } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import { matches, pos, SearchBox } from './Workshop'

type TableActions = {
  long: boolean
  A: (id: string | null) => void
  focusPart: (id: string) => void
  part: (id: string, k: keyof Part, v: string | number) => void
  remove: (id: string) => void
  M: (modal: string) => void
}
type RowProps = TableActions & { p: Part; i: number; selected: boolean }
const Row = memo(function Row({ p, i, long, selected, A, part, remove, M, focusPart }: RowProps) {
  const [expanded, expand] = useState(false)
  const circle = !long && p.shape === 'Круг'
  const field = (k: 'q' | 'w' | 'h', label: string) => (
    <input
      type="number"
      aria-label={label}
      title={label}
      step={k === 'q' ? 1 : 'any'}
      min={k === 'q' ? 1 : 0}
      style={{ width: Math.max(k === 'q' ? 1.5 : 2.5, String(p[k]).length + 0.5) + 'ch' }}
      value={p[k]}
      onChange={(e) => part(p.id, k, e.target.value)}
    />
  )
  return (
    <section
      className={'specRow' + (selected ? ' selected' : '')}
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
      <div className="specLine" onClick={() => focusPart(p.id)}>
        <button
          className="seq"
          title="Показать деталь на карте"
          aria-label={'Показать на карте ' + p.name + ', позиция ' + pos(i)}
        >
          {pos(i)}
        </button>
        <div className="specValues">
          <input
            aria-label="Название детали"
            className="partname"
            title={p.name}
            value={p.name}
            onChange={(e) => part(p.id, 'name', e.target.value)}
          />
          <div className="partDims">
            {circle ? 'Ø ' : ''}
            {field('w', circle ? 'Ø, мм' : 'Длина, мм')}
            {!circle && !long && <> × {field('h', 'Ширина, мм')}</>} мм
          </div>
        </div>
        <span className="partQty">{field('q', 'Кол-во')} шт.</span>
        <button
          className="icon expandPart"
          title="Форма, поворот и удаление"
          aria-label={'Параметры детали ' + p.name}
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <ChevronDown size={14} />
        </button>
      </div>
      {expanded && (
        <div className="options">
          {!long && (
            <>
              <select
                aria-label="Форма детали"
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
              {!circle && (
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
            </>
          )}
          <button
            className="plain delete"
            aria-label={'Удалить ' + p.name}
            onClick={() => remove(p.id)}
          >
            <Trash2 size={15} />
            Удалить деталь
          </button>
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
  const [query, search] = useState('')
  const rows = parts
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) => matches(pos(i) + ' ' + p.name + ' ' + p.w + ' × ' + p.h, query))
  return (
    <>
      <SearchBox placeholder="Номер или название" value={query} change={search} />
      <div className="parts">
        {rows.map(({ p, i }) => (
          <Row key={p.id} selected={active === p.id} p={p} i={i} {...props} />
        ))}
        {!rows.length && (
          <p className="noParts">
            {query ? 'Нет таких деталей' : 'Добавьте детали вручную или из файла'}
          </p>
        )}
      </div>
    </>
  )
})
