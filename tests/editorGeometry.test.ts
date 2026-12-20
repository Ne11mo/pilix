import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Paths } from '../src/types'
import { area, box, combine, normalized, outline } from '../src/contours'
import {
  nearestEdge,
  parseExactAngle,
  sliderAngle,
  editReceiptSelection,
  splitStockItem,
} from '../src/editorGeometry'
const rectangle = box(0, 0, 100, 100)
const shape = (paths: Paths, board = 0) => ({
  ...normalized(paths),
  board,
  uid: crypto.randomUUID(),
})

test('decimal degree input supports signs, decimal comma and intermediate typing', () => {
  assert.equal(parseExactAngle('-22,75'), -22.75)
  assert.equal(parseExactAngle('.25'), 0.25)
  assert.equal(parseExactAngle('0'), 0)
  for (const draft of ['', '-', 'abc', '1e12', '10..2']) assert.equal(parseExactAngle(draft), null)
  assert.equal(sliderAngle(270.25), -89.75)
  assert.equal(sliderAngle(-180), -180)
  assert.equal(sliderAngle(180), 180)
})

test('cutting a triangular internal hole preserves stock and other boards', () => {
  const other = shape(rectangle, 1)
  const triangle: Paths = [
    [
      [20, 20],
      [60, 20],
      [20, 60],
    ],
  ]
  const result = editReceiptSelection(
    [rectangle],
    [shape(rectangle), other],
    0,
    triangle,
    'remove',
    0,
  )
  assert.equal(result.length, 2)
  assert.equal(
    result.find((p) => p.board === 1),
    other,
  )
  const cut = result.find((p) => p.board === 0)
  assert.ok(cut)
  assert.equal(cut.contour?.length, 2)
  assert.equal(area(outline(cut)), 9200)
})

test('edge cut and kerf split one return into two independent contours', () => {
  const split = editReceiptSelection(
    [rectangle],
    [shape(rectangle)],
    0,
    box(45, -10, 10, 120),
    'remove',
    2,
  )
  assert.equal(split.length, 2)
  for (const p of split) assert.equal(area(outline(p)), 4300)
})

test('kept region clips to usable material, a prior cut and neighboring return clearance', () => {
  const usable = combine(box(5, 5, 90, 90), box(25, 25, 10, 10), 'difference')
  const other = shape(box(51, 5, 40, 90))
  const result = editReceiptSelection([usable], [other], 0, box(-5, -5, 55, 110), 'keep', 3)
  assert.equal(result.length, 2)
  assert.equal(result[0], other)
  assert.equal(result[1].x, 5)
  assert.equal(result[1].w, 43)
  assert.equal(area(outline(result[1])), 3770)
  assert.equal(result[1].contour?.length, 2)
})

test('warehouse through-cut keeps the original ID on the largest piece, with its hole', () => {
  const shape = combine(
    box(0, 0, 500, 300),
    [...box(100, -10, 20, 320), ...box(200, 100, 30, 30)],
    'difference',
  )
  const item = {
    id: 'custom',
    kind: 'Лист' as const,
    mat: 'Дуб',
    t: 18,
    slot: 'А',
    shape: 'Контур' as const,
    ...normalized(shape),
  }
  const pieces = splitStockItem(item)
  assert.equal(pieces.length, 2)
  assert.equal(pieces[0].id, 'custom')
  assert.notEqual(pieces[1].id, pieces[0].id)
  assert.equal(pieces[0].w, 380)
  assert.equal(pieces[1].w, 100)
  assert.equal(pieces[0].contour?.length, 2)
  assert.equal(area(outline(pieces[0])), 380 * 300 - 900)
  assert.equal(pieces[1].slot, 'А')
})

test('vector editing replaces every old selection on this board and clips to available material', () => {
  const other = shape(rectangle, 1)
  const selected = [shape(box(0, 0, 20, 20)), shape(box(60, 0, 20, 20)), other]
  const available = [combine(rectangle, box(10, 10, 5, 5), 'difference')]
  const next = editReceiptSelection(available, selected, 0, box(-10, -10, 40, 40), 'replace', 2)
  assert.deepEqual(
    next.filter((p) => p.board === 1),
    [other],
  )
  assert.equal(next.filter((p) => p.board === 0).length, 1)
  assert.equal(area(outline(next.find((p) => p.board === 0)!)), 875)
})

test('Точка попадает на замыкающее ребро, наклонную сторону и границу отверстия', () => {
  const shape: Paths = [
    [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ],
    [
      [20, 20],
      [20, 80],
      [80, 80],
    ],
  ]
  assert.deepEqual(nearestEdge(shape, [-2, 40], 4), { ring: 0, index: 3, point: [0, 40] })
  assert.deepEqual(nearestEdge(shape, [43, 47], 4), { ring: 1, index: 2, point: [45, 45] })
  assert.deepEqual(nearestEdge(shape, [22, 40], 4), { ring: 1, index: 0, point: [20, 40] })
  assert.equal(nearestEdge(shape, [15, 55], 4), null)
})

test('Приёмка сохраняет добавленную вершину на прямой стороне', () => {
  const drawing: Paths = [
    [
      [0, 0],
      [50, 0],
      [100, 0],
      [100, 50],
      [100, 100],
      [50, 100],
      [0, 100],
      [0, 50],
    ],
  ]
  const [piece] = editReceiptSelection([rectangle], [], 0, drawing, 'replace', 3)
  assert.equal(outline(piece)[0].length, 8)
  assert.equal(area(outline(piece)), 10000)
})
