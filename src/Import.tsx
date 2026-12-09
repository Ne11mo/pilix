import type { Part, CalculationInput } from './types'
import { errorMessage } from './types'
import { workbook } from './workbook'
import { Vector } from './Vector'
import { CadPart } from './CadPart'
import React, { useState } from 'react'
import { blank, bar } from './model'
const fields = { name: 'Название', w: 'Длина / диаметр', h: 'Ширина', q: 'Количество' }
type Field = keyof typeof fields
const numericFields: Field[] = ['name', 'w', 'h', 'q']
const columnFields = { ...fields, shape: 'Форма' }
const cadMode = 'Импорт CAD'
function csv(text: string) {
  const sep = text.split(/\r?\n/)[0].includes('\t')
    ? '\t'
    : text.split(/\r?\n/)[0].includes(';')
      ? ';'
      : ','
  let rows: string[][] = [],
    row: string[] = [],
    v = '',
    quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        v += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (c === sep || c === '\n')) {
      row.push(v.trim())
      v = ''
      if (c === '\n') {
        rows.push(row)
        row = []
      }
    } else v += c
  }
  row.push(v.trim())
  rows.push(row)
  return rows.filter((r) => r.some(Boolean))
}
export function Add({
  s,
  apply,
  close,
}: {
  s: CalculationInput
  apply: (items: Part[]) => void
  close: () => void
}) {
  const [mode, M] = useState('Вручную'),
    [rows, R] = useState<string[][]>([]),
    [map, F] = useState<string[]>([]),
    [err, E] = useState(''),
    [defaultShape, Shape] = useState('Прямоугольник'),
    [manual, U] = useState<Part[]>([blank()])
  const showWidth = !bar(s) && manual.some((p) => p.shape !== 'Круг')
  function preview(data: string[][]) {
    const a = data.filter((r) => r.some((v) => String(v ?? '').trim()))
    if (a.length < 2) throw Error('Добавьте заголовки и хотя бы одну строку.')
    R(a)
    F(
      Array.from(a[0], (v) => {
        const h = String(v || '').toLowerCase()
        return /форма/.test(h)
          ? 'shape'
          : /название|деталь|наименование/.test(h)
            ? 'name'
            : /длина|диаметр/.test(h)
              ? 'w'
              : /ширина/.test(h)
                ? 'h'
                : /кол/.test(h)
                  ? 'q'
                  : ''
      }),
    )
    E('')
  }
  function submit() {
    try {
      let items = manual
      if (mode === 'Таблица Excel / CSV') {
        for (const key of [
          'name',
          'w',
          ...(bar(s) || defaultShape === 'Круг' || map.includes('shape') ? [] : ['h']),
        ])
          if (!map.includes(key)) throw Error('Выберите столбец «' + fields[key as Field] + '».')
        if (new Set(map.filter(Boolean)).size !== map.filter(Boolean).length)
          throw Error('Назначьте каждое поле только одному столбцу.')
        items = rows.slice(1).map((row, index) => {
          const read = (k: keyof typeof columnFields) => String(row[map.indexOf(k)] ?? '').trim()
          const shapeValue = map.includes('shape')
            ? read('shape').toLowerCase()
            : defaultShape.toLowerCase()
          const circle = ['круг', 'круглая', 'диск', 'circle'].includes(shapeValue)
          if (
            !bar(s) &&
            !circle &&
            !['прямоугольник', 'прямоугольная', 'rectangle'].includes(shapeValue)
          )
            throw Error('Строка ' + (index + 2) + ': укажите форму детали.')
          const num = (k: Field) => Number(read(k).replace(',', '.'))
          return {
            ...blank(),
            name: read('name'),
            shape: circle ? 'Круг' : 'Прямоугольник',
            w: num('w'),
            h: circle ? num('w') : num('h'),
            q: map.includes('q') ? num('q') : 1,
          }
        })
      }

      apply(items)
      close()
    } catch (e) {
      E(errorMessage(e))
    }
  }
  return (
    <>
      <h2>Добавить детали</h2>
      <div className="seg importModes">
        {(bar(s)
          ? ['Вручную', 'Таблица Excel / CSV']
          : ['Вручную', 'Таблица Excel / CSV', cadMode, 'Векторный контур']
        ).map((v) => (
          <button
            key={v}
            aria-pressed={mode === v}
            onClick={() => {
              M(v)
              E('')
            }}
          >
            {v}
          </button>
        ))}
      </div>
      {mode === cadMode ? (
        <CadPart add={apply} close={close} />
      ) : mode === 'Векторный контур' ? (
        <Vector
          apply={(shape) => {
            try {
              apply([{ ...blank(), ...shape }])
              close()
            } catch (ex) {
              E(errorMessage(ex))
            }
          }}
        />
      ) : mode === 'Вручную' ? (
        <>
          <div className="overflow-auto">
            <table>
              <thead>
                <tr>
                  {!bar(s) && <th>Форма</th>}
                  {Object.entries(fields)
                    .filter(([k]) => showWidth || k !== 'h')
                    .map(([k, v]) => (
                      <th key={k}>{k === 'w' && !showWidth && !bar(s) ? 'Диаметр, мм' : v}</th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {manual.map((p, i) => (
                  <tr key={p.id}>
                    {!bar(s) && (
                      <td>
                        <select
                          aria-label="Форма новой детали"
                          value={p.shape}
                          onChange={(e) =>
                            U(
                              manual.map((r, j) =>
                                j === i ? { ...r, shape: e.target.value as Part['shape'] } : r,
                              ),
                            )
                          }
                        >
                          <option>Прямоугольник</option>
                          <option>Круг</option>
                        </select>
                      </td>
                    )}
                    {numericFields
                      .filter((k) => showWidth || k !== 'h')
                      .map((k) => (
                        <td key={k}>
                          {!(p.shape === 'Круг' && k === 'h') && (
                            <input
                              aria-label={
                                k === 'w' && p.shape === 'Круг' ? 'Диаметр, мм' : fields[k]
                              }
                              type={k === 'name' ? 'text' : 'number'}
                              value={p[k]}
                              onChange={(e) =>
                                U(
                                  manual.map((r, j) =>
                                    j === i ? { ...r, [k]: e.target.value } : r,
                                  ),
                                )
                              }
                            />
                          )}
                        </td>
                      ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button onClick={() => U([...manual, blank()])}>+ Строка</button>
        </>
      ) : (
        <>
          {!bar(s) && (
            <label>
              Форма при отсутствии столбца «Форма»
              <select value={defaultShape} onChange={(e) => Shape(e.target.value)}>
                <option>Прямоугольник</option>
                <option>Круг</option>
              </select>
            </label>
          )}
          <label>
            Файл с заголовками
            <input
              type="file"
              accept=".csv,.xlsx,.tsv"
              onChange={async (e) => {
                try {
                  const f = e.target.files?.[0]
                  if (f) preview(/\.xlsx$/i.test(f.name) ? await workbook(f) : csv(await f.text()))
                } catch (ex) {
                  R([])
                  E(errorMessage(ex))
                }
              }}
            />
          </label>
          <label>
            Или вставьте ячейки из Excel
            <textarea
              onChange={(e) => {
                try {
                  preview(csv(e.target.value))
                } catch (ex) {
                  R([])
                  E(errorMessage(ex))
                }
              }}
            />
          </label>
          {rows.length > 0 && (
            <>
              <p>
                Назначьте поле над каждым столбцом. Показаны первые 8 строк из {rows.length - 1}.
              </p>
              <div className="overflow-auto">
                <table>
                  <thead>
                    <tr>
                      {Array.from(rows[0], (h, i) => (
                        <th key={i}>
                          <select
                            aria-label={'Поле для ' + h}
                            value={map[i]}
                            onChange={(e) => F(map.map((v, j) => (i === j ? e.target.value : v)))}
                          >
                            <option value="">Пропустить</option>
                            {Object.entries(columnFields).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                          <div>{h || 'Без заголовка'}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(1, 9).map((r, i) => (
                      <tr key={i}>
                        {Array.from(rows[0], (_, j) => (
                          <td key={j}>{r[j]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      {err && <p role="alert">{err}</p>}
      {mode !== cadMode && (
        <footer>
          <button onClick={close}>Отмена</button>
          {mode !== 'Векторный контур' && (
            <button className="primary" onClick={submit}>
              Добавить в спецификацию
            </button>
          )}
        </footer>
      )}
    </>
  )
}
