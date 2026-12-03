import assert from 'node:assert/strict'
import type { Board, CalculationInput, Part, Rect, Stock } from '../src/types'
import { calculate, sample } from '../src/model'
import { box, combine, normalized, metrics, remnants, area, fragmentation } from '../src/contours'
import { contourNest, cheaper } from '../src/contourNest'
import { fits } from '../src/geometry'
import { turnPiece, layoutKey } from '../src/manualRotation'
import { chooseBlank } from '../src/stockModes'
// In 99 mm of usable length, 59+19+19 and 49+29+19 both fit with two 1 mm kerfs.
const barOrder = {
  ...sample,
  inventory: [],
  kind: 'Профиль',
  w: 103,
  h: 30,
  m: 2,
  k: 1,
  parts: [59, 49, 29, 19, 19, 19].map((w, i) => ({
    name: 'Брусок ' + i,
    id: 'b' + i,
    w,
    h: 30,
    q: 1,
    shape: 'Прямоугольник' as const,
  })),
} satisfies CalculationInput
for (const kind of ['Профиль', 'Кругляк'] as const) {
  const order = { ...barOrder, kind }
  assert.equal(calculate(order, true).length, 3)
  const bars = calculate(order)
  assert.equal(bars.length, 2)
  assert.equal(new Set(bars.flatMap((b) => b.parts.map((p) => p.uid))).size, 6)
  for (const b of bars) {
    let end = order.m
    for (const p of b.parts) {
      assert.equal(p.x, end)
      assert.equal(p.y, 0)
      end += p.w + order.k
    }
    assert.equal(end - order.k, b.w - order.m)
  }
}
const rackBar: Stock = {
  id: 'О-брус',
  w: 103,
  h: 30,
  t: 18,
  mat: barOrder.material,
  kind: 'Профиль',
}
const fromRack = calculate({
  ...barOrder,
  source: rackBar.id,
  inventory: [rackBar],
  purchase: { w: 103, h: 30 },
})
assert.equal(fromRack.filter((b) => !b.stock).length, 1)
assert.equal(fromRack.filter((b) => b.stock).length, 1)

const strips: CalculationInput = {
  ...sample,
  inventory: [],
  w: 2000,
  h: 1200,
  m: 8,
  k: 3,
  parts: [{ name: 'Брусок', id: 's', w: 50, h: 40, q: 9, rotate: false, shape: 'Прямоугольник' }],
}
const stripBoard = calculate(strips)[0]
const extent = (parts: Rect[], margin: number) =>
  Math.max(...parts.map((p) => p.x + p.w)) + Math.max(...parts.map((p) => p.y + p.h)) - 2 * margin
// Three adjacent rows of three occupy just 156 × 126 mm, including kerf.
assert.ok(extent(stripBoard.parts, 8) <= 300, 'nine short blocks should form a compact group')
assert.equal(stripBoard.parts.length, 9)
for (const p of stripBoard.parts) assert.ok(fits(strips, p, stripBoard.parts))
const offsetPiece = stripBoard.parts[0]
const dragged = calculate({
  ...strips,
  positions: {
    [stripBoard.id]: {
      signature: stripBoard.signature,
      coords: { [offsetPiece.uid]: { x: 1000, y: 500 } },
    },
  },
})
assert.equal(dragged[0].parts.find((p) => p.uid === offsetPiece.uid)?.x, 1000)
const lockedStrips = {
  ...strips,
  parts: [{ ...strips.parts[0], w: 300, q: 3, instanceAngles: { 0: 0 } }],
}
const lockedGroup = calculate(lockedStrips)[0].parts
assert.ok(
  extent(lockedGroup, 8) <= 450,
  'a locked angle should still allow three parallel strips to nest side by side',
)
assert.ok(lockedGroup.every((p) => p.angle === 0))
const frame = {
  ...normalized(combine(box(0, 0, 500, 500), box(100, 100, 300, 300), 'difference')),
  shape: 'Контур',
  name: 'Рамка',
  id: 'frame',
  q: 1,
} satisfies Part
const chip: Part = { name: 'Вставка', id: 'chip', w: 200, h: 200, q: 1, shape: 'Прямоугольник' }
const s = {
  ...sample,
  m: 5,
  k: 3,
  w: 520,
  h: 520,
  inventory: [],
  parts: [frame, chip],
  price: 1000,
}
const a = calculate(s),
  b = calculate(s, true)
assert.equal(a.length, 1)
assert.equal(b.length, 2)
const p = a[0].parts.find((p) => p.id === 'chip')
assert.ok(p && p.x >= 103 && p.y >= 103)
const v = metrics(s, a),
  u = metrics(s, b)
assert.ok(v.cost <= u.cost)
console.log('Frame with inset:', {
  optimized: a.length,
  ordinary: b.length,
  cost: v.cost,
  baseline: u.cost,
})
const stock = { ...frame, id: 'rack', mat: s.material, t: 18, kind: 'Лист' } satisfies Stock
const ss = {
  ...s,
  w: 500,
  h: 500,
  source: 'rack',
  inventory: [stock],
  purchase: { w: 520, h: 520 },
  parts: [chip],
}
const next = calculate(ss)
assert.ok(next.every((b) => !b.stock))
assert.equal(fits({ ...ss, boundary: frame.contour }, { x: 160, y: 160, w: 20, h: 20 }, []), false)
assert.ok(remnants(s, a[0]).flat().length >= 2)
const manual = calculate({
  ...s,
  positions: {
    [a[0].id]: { signature: a[0].signature, coords: { [p.uid]: { x: 155, y: 155 } } },
  },
})
assert.equal(manual[0].parts.find((q) => q.id === 'chip')?.x, 155)
assert.ok(Math.abs(metrics(s, manual).credit - v.credit) > 1)
assert.ok(Math.abs(metrics(s, manual).used - v.used) < 0.01)
console.log('PASS: moving the inset changes remnant value while preserving finished-part area')
const stepped = normalized(
  combine(combine(box(0, 0, 390, 180), box(385, 65, 223, 65)), box(130, 150, 80, 120)),
)
const photo: CalculationInput = {
  ...sample,
  w: 2800,
  h: 2070,
  m: 8,
  k: 3,
  inventory: [],
  parts: [
    { ...chip, id: 'strip', w: 1300, h: 300, q: 2 },
    { ...chip, id: 'stepped', ...stepped, shape: 'Контур' },
    { ...chip, w: 300, h: 150 },
    { ...chip, id: 'round', w: 300, h: 300, shape: 'Круг' },
  ],
}
const compact = calculate(photo)[0]
console.log(
  'Photo reconstruction',
  compact.parts.map((p) => [p.id, p.x, p.y]),
)
const recess = compact.parts.find((p) => p.id === 'stepped'),
  insert = compact.parts.find((p) => p.id === 'chip')
assert.ok(insert && recess)
assert.ok(insert.x < recess.x + recess.w && insert.y < recess.y + recess.h)
const round = compact.parts.find((p) => p.id === 'round')
assert.ok(round && round.x < 800)
const rotated = calculate({ ...photo, parts: [{ ...chip, w: 250, h: 90, angle: 12.34 }] })[0]
  .parts[0]
assert.ok(
  Math.abs(
    rotated.w - (250 * Math.cos((12.34 * Math.PI) / 180) + 90 * Math.sin((12.34 * Math.PI) / 180)),
  ) < 0.02,
)
const copies = {
  ...sample,
  m: 0,
  k: 2,
  w: 110,
  h: 60,
  inventory: [],
  parts: [
    { ...chip, id: 'copies', w: 50, h: 95, q: 2, rotate: true, instanceAngles: { 0: 90, 1: null } },
  ],
}
const perCopy = calculate(copies).flatMap((b) => b.parts)
assert.equal(perCopy.length, 2)
assert.ok(perCopy.every((p) => p.angle === 90))
const independent = calculate({
  ...copies,
  w: 400,
  h: 300,
  parts: [{ ...copies.parts[0], instanceAngles: { 0: 12.34, 1: 0 } }],
}).flatMap((b) => b.parts)
assert.equal(independent.find((p) => p.uid === 'copies/0')?.angle, 12.34)
assert.equal(independent.find((p) => p.uid === 'copies/1')?.angle, 0)
console.log('PASS: automatic quarter turn to fit stock; independent fixed angles including zero')
const rotatedInPlace = turnPiece(independent[0], 42.75, 18, -3)
assert.equal(rotatedInPlace.angle, 42.75)
assert.ok(
  Math.abs(area(rotatedInPlace.contour) * rotatedInPlace.w * rotatedInPlace.h - 50 * 95) < 0.01,
)
const sheet = { ...sample, inventory: [], w: 2150, h: 1170, t: 16 }
const restoredSheet = chooseBlank(chooseBlank(sheet, 'Кругляк'), 'Лист')
assert.deepEqual([restoredSheet.w, restoredSheet.h, restoredSheet.t], [2150, 1170, 16])
assert.notEqual(layoutKey(sheet), layoutKey({ ...sheet, k: 10 }))
const wedge = {
  ...chip,
  ...normalized([
    [
      [0, 0],
      [150, -115],
      [238, 0],
    ],
  ]),
  id: 'wedge',
  shape: 'Контур',
  q: 8,
  rotate: true,
} satisfies Part
const wedges = { ...s, w: 1500, h: 700, m: 5, k: 3, parts: [wedge] }
const row = contourNest({ ...wedges, nominalOnly: true }, true, 1)
const packed = calculate(wedges)
const score = (bs: Board[]) =>
  bs
    .map((b) =>
      remnants(wedges, b)
        .map(area)
        .filter((v) => v >= 0.1),
    )
    .flat()
const oldFree = score(row),
  newFree = score(packed)
console.log(
  'Triangle row:',
  oldFree.length,
  'free components; optimized:',
  newFree.length,
  'angles:',
  packed.flatMap((b) => b.parts.map((p) => p.angle)),
)
assert.ok(newFree.length < oldFree.length)
assert.ok(Math.max(...newFree) > Math.max(...oldFree))
const pieces = packed.flatMap((b) => b.parts)
assert.equal(new Set(pieces.map((p) => p.uid)).size, 8)
assert.ok(
  pieces.some((p) =>
    pieces.some(
      (q) =>
        p.angle != null && q.angle != null && Math.abs(Math.abs(p.angle - q.angle) - 180) < 0.01,
    ),
  ),
)
for (const b of packed)
  for (const p of b.parts)
    assert.ok(fits({ ...wedges, w: b.w, h: b.h }, p, b.parts), p.uid + ' needs kerf clearance')
const locked = calculate({
  ...wedges,
  parts: [{ ...wedge, q: 3, instanceAngles: { 0: 7.5, 1: 7.5, 2: 7.5 } }],
})
assert.ok(locked.flatMap((b) => b.parts).every((p) => p.angle === 7.5))
const twins = {
  ...wedges,
  parts: [
    { ...wedge, id: 'left', q: 1, angle: -45 },
    { ...wedge, id: 'right', q: 1, angle: 135, contour: [wedge.contour[0].slice().reverse()] },
  ],
}
const twinPieces = contourNest({ ...twins, pairTriangles: true }, true)[0].parts
assert.deepEqual(
  Array.from(twinPieces, (p) => p.angle),
  [-45, 135],
)
assert.ok(twinPieces.every((p) => fits(twins, p, twinPieces)))

// Moving a full-height strip to mid-sheet leaves the same finished area but
// splits the remainder in two. At zero return credit, connectivity breaks the tie.
const panel = {
  ...wedges,
  w: 800,
  h: 400,
  m: 0,
  returnPercent: 0,
  parts: [{ ...chip, w: 60, h: 400, q: 1, instanceAngles: { 0: 0 } }],
}
const whole = calculate(panel),
  split = [{ ...whole[0], parts: whole[0].parts.map((p) => ({ ...p, x: 370 })) }]
assert.equal(fragmentation(remnants(panel, whole[0]), 100).fragments, 1)
assert.equal(fragmentation(remnants(panel, split[0]), 100).fragments, 2)
assert.ok(cheaper(panel, whole, split))
console.log('PASS: independent angle locks, kerf clearance and full-height cuts that detach stock')
