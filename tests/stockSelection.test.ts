import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sample } from '../src/model'
import { selectStock, chooseBlank } from '../src/stockModes'
import { finishOrder, readSession } from '../src/session'
import { layoutKey } from '../src/manualRotation'
import { calculate } from '../src/model'
import type { ShopState, Stock } from '../src/types'

const remnant: Stock = {
  id: 'О-17',
  kind: 'Лист',
  shape: 'Круг',
  w: 320,
  h: 320,
  t: 12,
  mat: 'Фанера',
}
const order: ShopState = {
  ...sample,
  kind: 'Профиль',
  w: 6100,
  h: 70,
  t: 35,
  projects: [],
  inventory: [remnant],
}
test('При выборе диска после профиля используются фактические замеры диска и отдельный формат листа', () => {
  const next = selectStock(order, remnant)
  assert.deepEqual(
    [next.kind, next.w, next.h, next.t, next.source],
    ['Лист', 320, 320, 12, remnant.id],
  )
  assert.deepEqual(next.purchase, { w: 2440, h: 1220 })
  assert.deepEqual(next.blankFormats?.Профиль, [6100, 70, 35])
  assert.deepEqual(chooseBlank(next, 'Профиль').w, 6100)
})
test('Старый открытый заказ получает замеры выбранного остатка, архив сохраняет замеры на момент завершения', () => {
  const old = { ...order, source: remnant.id }
  const completed = { ...old, completed: { at: '2026-01-02', boards: [], returns: [] } }
  const next = readSession(JSON.stringify({ ...old, projects: [completed] }))
  assert.deepEqual([next.kind, next.w, next.h, next.t], ['Лист', 320, 320, 12])
  assert.deepEqual([next.projects[0].kind, next.projects[0].w], ['Профиль', 6100])
})

test('Ручная карта и списание учитывают доступность второго остатка', () => {
  const first: Stock = { ...remnant, shape: 'Прямоугольник', w: 200, h: 160 }
  const second = { ...first, id: 'О-18' }
  const draft = selectStock({ ...order, inventory: [first, second] }, first)
  draft.parts = [{ ...sample.parts[0], w: 150, h: 120, q: 2 }]
  const boards = calculate(draft)
  assert.deepEqual(
    boards.map((board) => board.id),
    [first.id, second.id],
  )
  const manual = { ...draft, manualBase: { key: layoutKey(draft), boards } }
  for (const inventory of [[first], [first, { ...second, reserved: true }]]) {
    const updated = { ...manual, inventory }
    assert.notEqual(layoutKey(updated), manual.manualBase.key)
    assert.equal(calculate(updated).filter((board) => board.stock).length, 1)
    assert.throws(() => finishOrder(updated, boards, []), /О-18 недоступен/)
  }
})
