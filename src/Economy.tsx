import { Calculator, ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Calculation, CalculationInput } from './types'

export type EconomyEdit = (field: 'returnPercent' | 'price' | 'minRemnant', value: number) => void
const numericFields = [
  ['price', 'Цена, ₽/м²', 0],
  ['minRemnant', 'Минимум остатка, мм', 100],
] as const
export function Economy({
  s,
  calc,
  edit,
}: {
  s: CalculationInput
  calc: Calculation
  edit: EconomyEdit
}) {
  const q = calc.actual
  const [percent, Percent] = useState(String(s.returnPercent ?? 70)),
    [err, E] = useState('')
  useEffect(() => {
    Percent(String(s.returnPercent ?? 70))
    E('')
  }, [s.returnPercent])
  function applyReturn() {
    const text = percent.trim().replace(',', '.'),
      value = Number(text)
    if (!text || !Number.isFinite(value) || value < 0 || value > 100) {
      E('Введите процент от 0 до 100.')
      return
    }
    E('')
    edit('returnPercent', value)
  }
  if (!q)
    return (
      <details className="economy">
        <summary>
          <Calculator size={16} />
          Расчёт заказа
          <ChevronDown size={16} />
        </summary>
        <p>Ожидание расчёта карты…</p>
      </details>
    )
  const show = (v: number, n = 2) => Number(v).toLocaleString('ru-RU', { maximumFractionDigits: n })
  const rows = [
    [
      'Готовые детали',
      calc.boards.reduce((n, b) => n + b.parts.length, 0) + ' шт. · ' + show(q.used / 1e6) + ' м²',
    ],
    [
      'Материал к закупке',
      calc.boards.filter((b) => !b.stock).length + ' шт. · ' + show(q.buy / 1e6) + ' м²',
    ],
    ['Пригодные остатки', q.count + ' шт.'],
    ['Полезная площадь возврата', show(q.credit / 1e6) + ' м²'],
    ['Мелкие и узкие зоны', q.small + ' шт. · ' + show(q.scrap / 1e6, 3) + ' м²'],
    ['Выход деталей', show(q.total ? (100 * q.used) / q.total : 0) + '%'],
    ['Использование с возвратом', show(q.eff * 100) + '%'],
  ]
  if (q.edgeMeters > 0)
    rows.push(['Длина кромления, включая отверстия', show(q.edgeMeters, 3) + ' м'])
  if ((s.price ?? 0) > 0) rows.push(['Материальные затраты', show(q.cost) + ' ₽'])
  return (
    <details className="economy">
      <summary>
        <Calculator size={16} />
        Расчёт заказа
        <ChevronDown size={16} />
      </summary>
      <table>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="dimensions">
        {numericFields.map(([k, label, def]) => (
          <label key={k}>
            {label}
            <input
              type="number"
              step="any"
              min={k === 'minRemnant' ? 1 : 0}
              readOnly={!!s.completed}
              key={s[k] ?? def}
              defaultValue={s[k] ?? def}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              onBlur={(e) => {
                const input = e.currentTarget
                if (!input.value || !input.validity.valid) input.value = String(s[k] ?? def)
                else if (+input.value !== (s[k] ?? def)) edit(k, +input.value)
              }}
            />
          </label>
        ))}
      </div>
      <form
        className="receiptTools"
        onSubmit={(e) => {
          e.preventDefault()
          applyReturn()
        }}
      >
        <label>
          Оценка возврата, %
          <input
            inputMode="decimal"
            readOnly={!!s.completed}
            value={percent}
            onChange={(e) => {
              Percent(e.target.value)
              E('')
            }}
          />
        </label>
        {!s.completed && <button type="submit">Рассчитать возврат</button>}
      </form>
      {err && <p role="alert">{err}</p>}
      <p>
        Выход деталей — их площадь в процентах от всего материала. Показатель с возвратом учитывает
        также полезную площадь сохранившихся остатков. Затраты равны стоимости материала за вычетом
        оценочной стоимости возврата.
      </p>
    </details>
  )
}
