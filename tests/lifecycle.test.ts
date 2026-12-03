import assert from 'node:assert/strict'
import type { ShopState, Stock } from '../src/types'
import { sample, calculate } from '../src/model'
import { fresh, finishOrder } from '../src/session'
import { fits } from '../src/geometry'
const draft = { ...sample, projects: [], inventory: [] }
const first = calculate(draft)
const disc: Stock = {
  id: 'return-1',
  kind: 'Лист',
  shape: 'Круг',
  mat: draft.material,
  w: 180,
  h: 180,
  t: 18,
  slot: 'В-3',
}
assert.ok(fits(draft, { x: 200, y: 850, w: 180, h: 180, circle: true }, first[0].parts))
assert.ok(!fits(draft, { x: 30, y: 30, w: 180, h: 180, circle: true }, first[0].parts))
const archive = finishOrder(draft, first, [disc])
assert.equal(archive.inventory.length, 1)
assert.throws(() => finishOrder(archive, first, [disc]))
const next: ShopState = {
  ...fresh(archive, 'Следующий'),
  source: disc.id,
  w: 180,
  h: 180,
  purchase: { w: 2440, h: 1220 },
  parts: [{ ...draft.parts[0], w: 120, h: 120, q: 1, shape: 'Круг' }],
}
const boards = calculate(next)
assert.equal(boards.length, 1)
assert.ok(boards[0].stock && boards[0].disc)
const p = boards[0].parts[0],
  view = { ...next, disc: true }
assert.ok(!fits(view, { ...p, x: 0, y: 0 }, boards[0].parts))
const moved = calculate({
  ...next,
  positions: {
    [disc.id]: { signature: boards[0].signature, coords: { [p.uid]: { x: 30, y: 30 } } },
  },
})
assert.equal(moved[0].parts[0].y, 30)
const reset = calculate({ ...next, positions: {} })
assert.equal(reset[0].parts[0].y, p.y)
const end = finishOrder(next, boards, [])
assert.equal(end.inventory.length, 0)
assert.equal(end.projects.length, 1)
assert.equal(end.projects[0].completed?.returns[0], disc.id)
const rectangular = calculate({
  ...next,
  parts: [
    {
      ...next.parts[0],
      id: 'square',
      name: 'Квадрат',
      w: 150,
      h: 150,
      q: 1,
      shape: 'Прямоугольник',
    },
  ],
})
assert.ok(rectangular.every((b) => !b.stock))
console.log(
  'PASS: receipt geometry, closed-order guard, new order, circular stock, movement/reset, inventory consumption, archive, circular corner exclusion',
)
