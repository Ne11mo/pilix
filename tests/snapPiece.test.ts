import { test } from 'node:test'
import assert from 'node:assert/strict'
import { box, combine, normalized } from '../src/contours'
import { fits } from '../src/geometry'
import { turnPiece } from '../src/manualRotation'
import { snapPiece } from '../src/snapPiece'
import type { PlacedPart } from '../src/types'

const sheet = { w: 600, h: 400, k: 3, m: 8, kind: 'Лист' as const }
const rect = (uid: string, x: number, y: number, w = 100, h = 50): PlacedPart => ({
  uid,
  id: uid,
  label: uid,
  x,
  y,
  w,
  h,
})
const close = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' ≠ ' + y)

test('При повороте две вершины одновременно привязываются к соседям с учётом пропила', () => {
  const part = turnPiece(rect('p', 120, 110), 26.57)
  const left = rect('left', 12, 80, 100, 200),
    top = rect('top', 115, 30, 260, 50)
  const snap = snapPiece(sheet, part, [left, top, part], 8)
  close(snap.piece.x, 115)
  close(snap.piece.y, 83)
  assert.equal(snap.piece.angle, 26.57)
  assert.equal(snap.guides.length, 2)
  assert.ok(fits(sheet, snap.piece, [left, top]))
})

test('Учитываются отступы от листа, обе границы в углу и масштаб', () => {
  const p = rect('p', 2, 15)
  const snap = snapPiece(sheet, p, [], 8)
  assert.equal(snap.guides.length, 2)
  assert.deepEqual([snap.piece.x, snap.piece.y], [8, 8])
  const far = snapPiece(sheet, p, [], 4)
  assert.equal(far.valid, false)
  assert.deepEqual(far.guides, [])
  assert.deepEqual(snapPiece(sheet, rect('p', 150, 150), [], 8).guides, [])
})

test('На одной линии подсвечиваются обе кромки, на погонаже меняется только длина', () => {
  const q = [rect('a', 100, 20), rect('b', 203, 20)]
  const snap = snapPiece(sheet, rect('p', 120, 76, 165), q, 8)
  close(snap.piece.y, 73)
  assert.equal(snap.guides.length, 2)
  for (const g of snap.guides) assert.equal(g.start[1], g.end[1])
  const bar = snapPiece(
    { ...sheet, kind: 'Профиль', h: 50 },
    rect('p', 115, 0),
    [rect('a', 8, 0)],
    8,
  )
  assert.equal(bar.piece.x, 111)
  assert.equal(bar.piece.y, 0)
  assert.equal(bar.guides.length, 1)
})

test('Деталь садится в отверстие с четырьмя зазорами, пересечения не получают направляющих', () => {
  const frame = {
    ...rect('frame', 0, 0),
    ...normalized(combine(box(30, 30, 420, 210), box(140, 90, 106, 56), 'difference')),
  }
  const snap = snapPiece(sheet, rect('p', 142, 94), [frame], 8)
  assert.equal(snap.guides.length, 4)
  close(snap.piece.x, 143)
  close(snap.piece.y, 93)
  const bad = snapPiece(sheet, rect('p', 61, 91), [frame], 8)
  assert.equal(bad.valid, false)
  assert.deepEqual(bad.guides, [])
})

test('Наклонные соседи сохраняют обе привязки и ширину пропила на сетке 0,01 мм', () => {
  const s = { ...sheet, w: 900, h: 900 }
  const corner = 353
  for (let angle = 1; angle < 90; angle++) {
    const cos = Math.cos((angle * Math.PI) / 180),
      sin = Math.sin((angle * Math.PI) / 180)
    // Rotate the whole arrangement around its common corner.
    const rotate = (p: PlacedPart) => {
      const x = p.x + p.w / 2 - corner,
        y = p.y + p.h / 2 - corner
      return turnPiece(p, angle, x * cos - y * sin - x, x * sin + y * cos - y)
    }
    const parts = [rotate(rect('left', 250, 352, 100, 200)), rotate(rect('top', 352, 300, 260, 50))]
    const exact = rotate(rect('item', corner, corner))
    const { piece, guides } = snapPiece(s, { ...exact, x: exact.x + 3, y: exact.y + 1 }, parts, 8)
    const dx = piece.x - exact.x,
      dy = piece.y - exact.y
    assert.equal(guides.length, 2, angle + '°')
    assert.ok(fits(s, piece, parts))
    assert.ok(Math.hypot(dx, dy) < 0.03)
    assert.ok(dx * cos + dy * sin >= -1e-6 && dy * cos - dx * sin >= -1e-6)
    assert.equal(piece.angle, angle)
  }
})
