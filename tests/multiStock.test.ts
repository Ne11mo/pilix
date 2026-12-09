import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculate, sample } from '../src/model'
import { box, combine, normalized } from '../src/contours'
import { fits } from '../src/geometry'
import type { CalculationInput, Kind, Stock } from '../src/types'

function item(id: string, w: number, h: number, extra: Partial<Stock> = {}): Stock {
  return { id, kind: 'Лист', w, h, t: 18, mat: 'Бук', ...extra }
}
function order(selected: Stock, inventory: Stock[], q = 2): CalculationInput {
  return {
    ...sample,
    source: selected.id,
    material: selected.mat,
    kind: selected.kind,
    w: selected.w,
    h: selected.h,
    t: selected.t,
    inventory,
    m: 2,
    k: 3,
    purchase: { w: 200, h: selected.h },
    parts: [{ ...sample.parts[0], w: 94, h: 60, q, rotate: false }],
  }
}
for (const kind of ['Лист', 'Доска', 'Кругляк', 'Профиль'] satisfies Kind[]) {
  test(`${kind}: расходует выбранный остаток и совместимый запас перед закупкой`, () => {
    const long = kind === 'Кругляк' || kind === 'Профиль'
    const selected = item('Выбранный', 110, 75, { kind, t: kind === 'Кругляк' ? 75 : 18 })
    const second = { ...selected, id: 'Подходящий', w: 99, h: long ? 75 : 68 }
    const inventory = [
      { ...selected, id: 'Резерв', reserved: true },
      { ...selected, id: 'Другая порода', mat: 'Дуб' },
      { ...selected, id: 'Другая толщина', t: 17, ...(kind === 'Кругляк' ? { h: 17 } : {}) },
      { ...selected, id: 'Другая категория', kind: (kind === 'Лист' ? 'Доска' : 'Лист') as Kind },
      ...(long ? [{ ...selected, id: 'Другое сечение', h: 76 }] : []),
      second,
      selected,
    ]
    for (const baseline of [true, false]) {
      const s = order(selected, inventory, 3)
      const boards = calculate(s, baseline)
      assert.deepEqual(
        boards.map((b) => [b.id, b.w, b.h, !!b.stock]),
        [
          ['Выбранный', 110, 75, true],
          ['Подходящий', 99, second.h, true],
          ['Лист 1', 200, 75, false],
        ],
      )
      assert.equal(boards.flatMap((b) => b.parts).length, 3)
      assert.equal(
        calculate({ ...s, parts: [{ ...s.parts[0], q: 1 }] }, baseline)[0].id,
        selected.id,
      )
    }
  })
}

test('Размещает детали по реальным границам запасного диска и остатка с отверстием', () => {
  const selected = item('Старт', 96, 96)
  const frame = item('Рамка', 160, 160, {
    shape: 'Контур',
    contour: normalized(combine(box(0, 0, 160, 160), box(40, 40, 80, 80), 'difference')).contour,
  })
  const disc = item('Диск', 125, 125, { shape: 'Круг' })
  const s = order(selected, [selected, frame, disc])
  s.parts = [
    { ...s.parts[0], w: 90, h: 90, q: 1 },
    { ...s.parts[0], id: 'round', shape: 'Круг', w: 100, q: 1 },
    { ...s.parts[0], id: 'strip', w: 147, h: 25, q: 1 },
  ]
  for (const baseline of [true, false]) {
    const boards = calculate(s, baseline)
    assert.deepEqual(new Set(boards.map((b) => b.id)), new Set(['Старт', 'Рамка', 'Диск']))
    for (const b of boards) {
      assert.ok(b.stock)
      const stock = s.inventory.find((i) => i.id === b.id)!
      assert.deepEqual(
        [b.w, b.h, b.contour ?? null, !!b.disc],
        [stock.w, stock.h, stock.contour ?? null, stock.shape === 'Круг'],
      )
      assert.ok(
        b.parts.every((p) =>
          fits({ ...s, w: b.w, h: b.h, disc: b.disc, boundary: b.contour }, p, b.parts),
        ),
      )
    }
  }
})

test('Новая заготовка сохраняет выбранный режим при наличии совместимых остатков на складе', () => {
  const stock = item('Остаток', 150, 100)
  const s = { ...order(stock, [stock], 1), source: null }
  assert.ok(calculate(s).every((b) => !b.stock))
})

test('Складской режим пропускает зарезервированный и слишком узкий выбранный остаток', () => {
  const second = item('Второй', 150, 100)
  for (const selected of [item('Первый', 150, 100, { reserved: true }), item('Первый', 3, 100)]) {
    const s = order(selected, [selected, second], 1)
    assert.deepEqual(
      calculate(s).map((b) => b.id),
      ['Второй'],
    )
  }
})

test('Складская позиция с названием закупаемого листа сохраняет отдельную карту', () => {
  const stock = item('Лист 1', 100, 100)
  const boards = calculate(order(stock, [stock], 2))
  assert.equal(boards.length, 2)
  assert.equal(new Set(boards.map((b) => b.id)).size, 2)
  assert.deepEqual(
    boards.map((b) => [b.stock, b.w]),
    [
      [true, 100],
      [false, 200],
    ],
  )
})

for (const kind of ['Лист', 'Профиль'] as const) {
  test(`${kind}: меняет сочетание деталей на двух остатках, если закупаемый формат короче`, () => {
    const selected = item('Длинный', 100, 30, { kind })
    const second = { ...selected, id: 'Короткий', w: 80 }
    const s = order(selected, [selected, second])
    s.m = 0
    s.k = 0
    s.purchase = { w: 40, h: 30 }
    s.parts = [
      { ...s.parts[0], w: 80, h: 30, q: 1 },
      { ...s.parts[0], id: 'short', w: 50, h: 30, q: 2 },
    ]
    const boards = calculate(s)
    assert.deepEqual(
      boards.map((b) => [b.id, b.parts.map((p) => p.w)]),
      [
        ['Длинный', [50, 50]],
        ['Короткий', [80]],
      ],
    )
  })
}

test('Запасной диск принимает круглую деталь точно по диаметру с учётом отступа', () => {
  const selected = item('Узкий', 105, 50)
  const disc = item('Диск', 100, 100, { shape: 'Круг' })
  const s = order(selected, [selected, disc])
  s.parts = [{ ...s.parts[0], w: 96, q: 1, shape: 'Круг' }]
  assert.deepEqual(
    calculate(s).map((b) => b.id),
    [disc.id],
  )
})
