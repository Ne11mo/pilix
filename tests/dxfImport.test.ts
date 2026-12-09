import { test } from 'node:test'
import assert from 'node:assert/strict'
import { area, bounds, metrics, normalized, signed } from '../src/contours'
import { readDXF } from '../src/dxfImport'
import { calculate, sample } from '../src/model'
import type { Part } from '../src/types'
import { drawing, entity, line, polyline, circle, roundedPlateDXF } from './dxfFixture'

test('joins shuffled/reversed lines and a counterclockwise arc, keeps an offset hole and CAD orientation', () => {
  const shape = readDXF(
    drawing(
      line(0, 0, 0, 40),
      line(80, 40, 0, 40),
      entity('ARC', 10, 80, 20, 20, 40, 20, 50, 270, 51, 90),
      circle(15, 30, 5),
      line(80, 0, 0, 0),
    ),
  )
  assert.deepEqual(bounds(shape.paths), { x: 0, y: 0, w: 100, h: 40 })
  assert.equal(shape.paths.length, 2)
  const hole = shape.paths.find((r) => signed(r) < 0)!
  assert.deepEqual(bounds([hole]), { x: 10, y: 5, w: 10, h: 10 })
  assert.ok(Math.abs(area(shape.paths) - (3200 + 175 * Math.PI)) < 3)
})

test('keeps a rounded DXF plate at the usable corner when the sheet shrinks', () => {
  const { paths } = readDXF(roundedPlateDXF())
  const { w, h, contour } = normalized(paths)
  const part = { ...sample.parts[0], w, h, contour, q: 1, shape: 'Контур' } satisfies Part
  for (const m of [0, 8]) {
    const order = { ...sample, k: 3, m, parts: [part], inventory: [] }
    assert.deepEqual(
      calculate(order)[0].parts.map(({ x, y }) => [x, y]),
      [[m, m]],
    )

    const resized = { ...order, w: 244, h: 122 }
    const [board] = calculate(resized)
    const [piece] = board.parts
    assert.deepEqual([piece.x, piece.y, piece.w, piece.h], [m, m, 120, 60])
    assert.ok(
      metrics(resized, [board]).credit >
        metrics(resized, [{ ...board, parts: [{ ...piece, x: m + 15.5 }] }]).credit,
    )
  }
})

test('applies drawing units and bulges to a closed lightweight polyline including its final edge', () => {
  const e = entity('LWPOLYLINE', 90, 2, 70, 1, 10, -1, 20, 0, 42, -1, 10, 1, 20, 0, 42, -1)
  const dxf = drawing(e).replace('$INSUNITS\n70\n4', '$INSUNITS\n70\n1')
  const { paths, unit } = readDXF(dxf)
  assert.equal(unit, 'дюймы')
  assert.deepEqual(bounds(paths), { x: 0, y: 0, w: 50.8, h: 50.8 })
  assert.ok(Math.abs(area(paths) - Math.PI * 25.4 ** 2) < 7)
})

test('imports legacy 2D POLYLINE, assumes mm for unitless DXF and skips sheet-space geometry', () => {
  const legacy =
    entity('POLYLINE', 70, 1) +
    [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ]
      .map(([x, y]) => entity('VERTEX', 10, x, 20, y))
      .join('') +
    entity('SEQEND')
  const { paths, unit } = readDXF(
    drawing(legacy, entity('INSERT', 67, 1)).replace('$INSUNITS\n70\n4', '$INSUNITS\n70\n0'),
  )
  assert.match(unit, /мм.*не указаны/)
  assert.equal(area(paths), 200)
})

test('joins both knot spans of a quadratic SPLINE to the rest of the outline', () => {
  const arch = entity(
    'SPLINE',
    70,
    8,
    71,
    2,
    72,
    8,
    73,
    5,
    ...[0, 0, 0, 1, 1, 3, 3, 3].flatMap((knot) => [40, knot]),
    ...[
      [0, 0],
      [20, 20],
      [40, 20],
      [60, 20],
      [80, 0],
    ].flatMap(([x, y]) => [10, x, 20, y, 30, 0]),
  )
  const { paths } = readDXF(drawing(arch, line(80, 0, 0, 0)))
  assert.deepEqual(bounds(paths), { x: 0, y: 0, w: 80, h: 20 })
  assert.ok(Math.abs(area(paths) - 3200 / 3) < 3)
})

test('refuses partial, ambiguous and non-planar drawings without silently dropping geometry', () => {
  const rect = polyline([
    [0, 0],
    [100, 0],
    [100, 40],
    [0, 40],
  ])
  for (const [bad, message] of [
    [drawing(rect, entity('SPLINE')), /SPLINE/],
    [drawing(rect, entity('INSERT', 2, 'block')), /фрагмент/i],
    [drawing(rect, circle(200, 200, 2)), /одн.*детал/i],
    [drawing(rect, circle(100, 35, 10)), /пересек|каса/],
    [drawing(line(0, 0, 10, 10)), /разомкнут/],
    [
      drawing(
        polyline([
          [0, 0],
          [40, 30],
          [0, 30],
          [40, 0],
        ]),
      ),
      /пересек|каса/,
    ],
    [drawing(rect, entity('CIRCLE', 10, 5, 20, 5, 30, 5, 40, 1)), /плоскост/],
    [drawing(rect, entity('CIRCLE', 10, 5, 20, 5, 40, 1, 210, 0, 220, 1, 230, 0)), /плоскост/],
    [drawing(rect).replace('0\nEOF\n', ''), /поврежд|заверш/],
    ['AutoCAD Binary DXF\r\n', /текстов/i],
  ] as const)
    assert.throws(() => readDXF(bad), message)
})
