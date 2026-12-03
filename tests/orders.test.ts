import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutKey } from '../src/manualRotation'
import type { Order, Stock } from '../src/types'
import { sample, calculate } from '../src/model'
import {
  checkedName,
  deleteOrder,
  deleteRemnant,
  fresh,
  listOrders,
  nextOrderName,
  readSession,
} from '../src/session'

const item: Stock = { id: 'О-1', mat: 'Фанера', w: 330, h: 240, t: 18, slot: 'А-1', kind: 'Лист' }
const linked: Order = {
  ...sample,
  name: 'Стол',
  source: item.id,
  purchase: { w: 2400, h: 1200 },
  material: item.mat,
  w: item.w,
  h: item.h,
  parts: [{ ...sample.parts[0], w: 120, h: 60, q: 1 }],
}
const input = { ...linked, inventory: [item] }
const boards = calculate(input)
const [board] = boards
const [part] = board.parts
const open: Order = {
  ...linked,
  positions: {
    [board.id]: { signature: board.signature, coords: { [part.uid]: { x: part.x, y: part.y } } },
  },
  manualBase: { key: layoutKey(input), boards },
}
const archive: Order = {
  ...open,
  name: 'Новый заказ',
  completed: { boards, at: '2026-01-01T00:00:00Z', returns: [item.id] },
}
const inventory = [item]
const session = { ...open, name: 'Дом', projects: [open, archive], inventory }

test('Название заказа проверяется по активным заказам и архиву при создании и переименовании', () => {
  assert.throws(() => fresh(session, '  НОВЫЙ\u00a0  ЗАКАЗ  '), /уже есть/)
  assert.throws(() => checkedName(session, 'СТОЛ', session), /уже есть/)
  assert.throws(() => fresh(session, ' \t '), /название/)
  assert.equal(checkedName(session, ' дОМ ', session), 'дОМ')
  assert.equal(fresh(session, ' Гостиная   А ').name, 'Гостиная А')
  assert.equal(nextOrderName(session), 'Новый заказ 2')
})

test('Удаление остатка пересчитывает каждый открытый заказ и сохраняет архивную карту', () => {
  const next = deleteRemnant(session, item)
  for (const order of [next, next.projects[0]]) {
    assert.equal(order.source, null)
    assert.equal(order.purchase, null)
    assert.equal(order.manualBase, null)
    assert.deepEqual(order.positions, {})
    assert.deepEqual([order.w, order.h], [2400, 1200])
  }
  assert.equal(next.inventory.length, 0)
  assert.equal(next.projects[1], archive)
  assert.equal(session.source, item.id)
  assert.throws(() => deleteRemnant(next, item), /изменился/)
})

test('Удаление последнего заказа сохраняет склад и позволяет создать заказ в пустом каталоге', () => {
  let next = deleteOrder(session, archive)
  assert.equal(next.inventory, inventory)
  assert.equal(next.projects[0], open)
  next = deleteOrder(next, next)
  assert.equal(next.name, open.name)
  next = deleteOrder(next, next)
  assert.deepEqual(listOrders(next), [])
  assert.equal(next.inventory, inventory)
  const saved = readSession(JSON.stringify(next))
  const created = fresh(saved, 'Новый заказ')
  assert.deepEqual(
    listOrders(created).map((order) => order.name),
    ['Новый заказ'],
  )
  assert.deepEqual(created.inventory, inventory)
  assert.throws(() => deleteOrder(created, archive), /изменился/)
})
