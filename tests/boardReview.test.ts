import { test } from 'node:test'
import assert from 'node:assert/strict'
import { area, box, combine, metrics, scoreBoard } from '../src/contours'
import { labelFrame } from '../src/labelFrame'
import { sample } from '../src/model'

test('Подпись фигурного остатка помещается на материале, в обход выреза', () => {
  const panel = box(0, 0, 480, 240)
  assert.deepEqual(labelFrame(panel), { x: 0, y: 0, w: 480, h: 240 })
  for (const cut of [box(60, 40, 360, 160), box(120, 0, 360, 160)]) {
    const paths = combine(panel, cut, 'difference')
    const { x, y, w, h } = labelFrame(paths)
    assert.ok(w >= 100 && h >= 40)
    assert.equal(area(combine(box(x, y, w, h), paths, 'difference')), 0)
  }
})

test('Приёмка учитывает только выбранную площадь и сохраняет расчёт мелких обрезков', () => {
  const settings = { ...sample, k: 0, m: 0, minRemnant: 100, price: 1000, returnPercent: 100 }
  const board = {
    w: 600,
    h: 300,
    cuts: [],
    parts: [{ id: 'p', uid: 'p/0', label: 'Полка', x: 50, y: 0, w: 250, h: 300 }],
  }
  const auto = scoreBoard(settings, board)
  assert.equal(auto.credit, 90000)
  assert.equal(auto.small, 1)
  assert.equal(auto.scrap, 15000)
  const accepted = [box(300, 0, 150, 200)]
  const partial = metrics(settings, [board], undefined, () => accepted)
  assert.equal(partial.count, 1)
  assert.equal(partial.credit, 30000)
  assert.equal(partial.cost, 150)
  assert.equal(partial.small, auto.small)
  assert.equal(partial.scrap, auto.scrap)
  const empty = metrics(settings, [board], undefined, () => [])
  assert.equal(empty.credit, 0)
  assert.equal(empty.count, 0)
  assert.equal(empty.cost, 180)
  assert.equal(empty.scrap, auto.scrap)
})
