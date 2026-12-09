import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compactLeft } from '../src/compactContours'
import { box, combine, normalized } from '../src/contours'
import { readDXF } from '../src/dxfImport'
import { fits } from '../src/geometry'
import { turnPiece, layoutKey } from '../src/manualRotation'
import { calculate, sample, editorLayout } from '../src/model'
import type { Part } from '../src/types'
import { roundedPlateDXF } from './dxfFixture'

const star: Part = {
  id: 'star',
  name: 'star-100',
  shape: 'Контур',
  q: 4,
  ...normalized(readDXF(readFileSync('examples/star-100.dxf', 'utf8')).paths),
  instanceAngles: { 0: 127.03, 1: 7.83, 2: 7.83, 3: 82.17 },
}
const plate: Part = {
  id: 'plate',
  name: 'Plate',
  shape: 'Контур',
  q: 1,
  ...normalized(readDXF(roundedPlateDXF()).paths),
  rotate: false,
}

test('one DXF gear stays in the usable corner before and after the requested optimization', () => {
  for (const m of [0, 8]) {
    const s = {
      ...sample,
      inventory: [],
      w: 400,
      h: 400,
      m,
      parts: [{ ...star, q: 1, instanceAngles: {}, rotate: true }],
    }
    for (const optimizedKey of ['', layoutKey(s)]) {
      const [piece] = editorLayout({ ...s, optimizedKey })[0].parts
      assert.deepEqual([piece.x, piece.y], [m, m])
    }
  }
})

test('initial layout fills all sixteen 100 mm slots on a 400 mm sheet', () => {
  const s = {
    ...sample,
    w: 400,
    h: 400,
    k: 0,
    m: 0,
    inventory: [],
    parts: [{ ...star, instanceAngles: {}, q: 16, rotate: true }],
  }
  const boards = editorLayout(s)
  assert.equal(boards.length, 1)
  assert.equal(boards[0].parts.length, 16)
  assert.ok(boards[0].parts.every((p) => fits(s, p, boards[0].parts)))
})

test('slides a manually spaced row left until the actual teeth touch or reach kerf', () => {
  for (const k of [0, 3]) {
    const s = { ...sample, w: 800, h: 400, inventory: [], m: 5, k, parts: [star, plate] }
    const parts = [127.03, 7.83, 7.83, 82.17, 0].map((angle, i) => {
      const spec = i === 4 ? plate : star
      const p = turnPiece(
        {
          ...spec,
          angle: 0,
          x: 0,
          y: 0,
          w: +spec.w,
          h: +spec.h,
          label: spec.name,
          uid: spec.id + '/' + i,
        },
        angle,
      )
      return {
        ...p,
        x: s.m + [0, 112, 198, 283, 379][i] + i * 2 * k,
        y: s.m + [0, 0, 0, 15, 58][i],
      }
    })
    const packed = compactLeft(s, { ...s, parts })
    assert.ok(packed.at(-1)!.x < parts.at(-1)!.x - 15)
    for (const [i, p] of packed.entries()) {
      assert.deepEqual(
        [p.uid, p.y, p.angle, p.contour],
        [parts[i].uid, parts[i].y, parts[i].angle, parts[i].contour],
      )
      assert.ok(fits(s, p, packed))
      assert.ok(!fits(s, { ...p, x: p.x - 0.1 }, packed))
    }
  }
})

test('a sheet opening stops left travel and an inset can slide inside a frame', () => {
  const s = { ...sample, w: 300, h: 150, k: 3, m: 2, inventory: [] }
  const shape = normalized(combine(box(0, 0, 300, 150), box(50, 30, 40, 70), 'difference'))
  const inset = { id: 'inset', uid: 'inset/0', label: 'Inset', x: 135, y: 50, w: 10, h: 10 }
  const [onStock] = compactLeft(s, { ...shape, parts: [inset] })
  assert.equal(onStock.x, 92)
  const frame = {
    ...normalized(combine(box(0, 0, 200, 125), box(30, 20, 140, 80), 'difference')),
    id: 'frame',
    uid: 'frame/0',
    label: 'Frame',
    x: s.m,
    y: s.m,
  }
  const inside = compactLeft(s, { ...s, parts: [inset, frame] })
  assert.equal(inside[0].x, s.m + 30 + s.k)
  assert.ok(inside.every((p) => fits(s, p, inside)))
})

test('automatic nesting interlocks four angle-locked DXF stars beside a plate', () => {
  const s = { ...sample, w: 800, h: 400, k: 0, m: 0, inventory: [], parts: [star, plate] }
  const boards = calculate(s)
  assert.equal(boards.length, 1)
  const { parts } = boards[0]
  assert.equal(parts.length, 5)
  assert.ok(Math.max(...parts.map((p) => p.x + p.w)) < 485)
  assert.ok(Math.max(...parts.map((p) => p.y + p.h)) < 120)
  for (const p of parts) {
    assert.ok(fits(s, p, parts))
    assert.ok(!fits(s, { ...p, x: p.x - 0.1 }, parts))
  }
})

test('перед добавлением второй доски редактор повторно ищет места для всех пяти деталей', () => {
  const parts = [
    [50, 50],
    [60, 30],
    [30, 20],
    [30, 40],
    [40, 60],
  ].map(([w, h], i) => ({
    ...sample.parts[0],
    id: String(i),
    w,
    h,
    q: 1,
    rotate: false,
  }))
  const order = { ...sample, w: 100, h: 100, m: 0, k: 0, inventory: [], parts }
  assert.equal(calculate(order, 'initial').length, 2)
  const boards = editorLayout(order)
  assert.equal(boards.length, 1)
  assert.equal(boards[0].parts.length, 5)
  assert.ok(boards[0].parts.every((p) => fits(order, p, boards[0].parts)))
})
