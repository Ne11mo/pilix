import assert from 'node:assert/strict'
import { test } from 'node:test'
import { area, box, combine, normalized, outline } from '../src/contours'
import { parseExactAngle, sliderAngle, editReceiptSelection } from '../src/editorGeometry'
const rectangle = box(0, 0, 100, 100)
const shape = (paths, board = 0) => ({ ...normalized(paths), board, uid: crypto.randomUUID() })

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
  const triangle = [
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
  assert.equal(cut.contour.length, 2)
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
  assert.equal(result[1].contour.length, 2)
})
