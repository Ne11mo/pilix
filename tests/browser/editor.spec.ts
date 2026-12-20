import { expect, test } from '@playwright/test'
import type { Locator } from '@playwright/test'
import type { ShopState } from '../../src/types'
import { sample } from '../../src/model'
import { area, outline, box, combine, normalized } from '../../src/contours'

const fixture = {
  ...sample,
  inventory: [],
  projects: [],
  w: 1000,
  h: 700,
  parts: [{ ...sample.parts[0], w: 120, h: 60, q: 1 }],
}
async function point(svg: Locator, x: number, y: number) {
  return svg.evaluate(
    (el, [x, y]) => {
      const p = new DOMPoint(x, y).matrixTransform((el as SVGSVGElement).getScreenCTM()!)
      return { x: p.x, y: p.y }
    },
    [x, y],
  )
}
test('Начальное размещение проверяет отверстие рамки перед покупкой новой заготовки', async ({
  page,
}) => {
  const frame = normalized(combine(box(0, 0, 500, 500), box(100, 100, 300, 300), 'difference'))
  const order = {
    ...fixture,
    w: 520,
    h: 520,
    parts: [
      { ...fixture.parts[0], ...frame, shape: 'Контур', id: 'frame' },
      { ...fixture.parts[0], w: 200, h: 200, id: 'chip' },
    ],
  }
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), order)
  await page.reload()
  await page.locator('.orderRow').first().click()
  const pieces = page.locator('.stage [data-piece]')
  await expect(pieces).toHaveCount(2)
  await page.getByRole('button', { name: 'Оптимизировать', exact: true }).click()
  await expect(page.locator('.stage [data-board]')).toHaveCount(0)
  await expect(pieces).toHaveCount(2)
  await page.reload()
  await expect(pieces).toHaveCount(2)
})

test('Перенос между досками сохраняется и меняет остатки в приёмке', async ({ page }) => {
  const order = {
    ...fixture,
    w: 400,
    h: 400,
    m: 0,
    k: 0,
    parts: [
      { ...fixture.parts[0], id: 'large', w: 300, h: 300, q: 2, rotate: false },
      { ...fixture.parts[0], id: 'chip', w: 55, h: 55, q: 1, rotate: false },
    ],
  }
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), order)
  await page.reload()
  await page.locator('.orderRow').first().click()
  await page.getByRole('button', { name: 'Все листы', exact: true }).click()
  const boards = page.locator('.stage [data-board]')
  await expect(boards).toHaveCount(2)
  const chip = page.locator('.stage [data-piece="chip/0"]')
  const source = await chip.evaluate((el) => el.closest('[data-board]')!.getAttribute('data-board'))
  const target = boards.filter({ hasNot: page.locator('[data-piece="chip/0"]') })
  const targetId = await target.getAttribute('data-board')
  const destination = await point(target.locator('svg.drawing'), 340, 340)
  const box = (await chip.boundingBox())!
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(destination.x, destination.y, { steps: 5 })
  await page.mouse.up()
  const transferred = page
    .locator('.stage [data-board]')
    .filter({ has: page.locator('[data-piece="chip/0"]') })
  await expect(transferred).toHaveAttribute('data-board', targetId!)
  await page.reload()
  await expect(transferred).toHaveAttribute('data-board', targetId!)
  await page.getByRole('button', { name: 'К сводке заказа' }).click()
  await page.getByRole('button', { name: 'Завершить заказ' }).click()
  const choose = page.getByLabel('Заготовка', { exact: true })
  await choose.selectOption({ label: targetId + ' · 400 × 400 мм' })
  await expect(page.locator('.receiptMap [data-piece="chip/0"]')).toHaveCount(1)
  await choose.selectOption({ label: source + ' · 400 × 400 мм' })
  await expect(page.locator('.receiptMap [data-piece="chip/0"]')).toHaveCount(0)
  await page.getByLabel('Ячейка для возврата').fill('С-1')
  await page.getByRole('button', { name: 'Принять остатки и завершить' }).click()
  await expect(page.getByText('Заказ завершён', { exact: true })).toBeVisible()
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('pilix-orders-v2')!) as ShopState,
  )
  const returned = saved.inventory.filter((item) => saved.completed!.returns.includes(item.id))
  expect(returned.map((item) => area(outline(item))).sort((a, b) => a - b)).toEqual([
    400 ** 2 - 300 ** 2 - 55 ** 2,
    400 ** 2 - 300 ** 2,
  ])
})

test('Привязка подсвечивает кромку и сохраняет зазор на пропил', async ({ page }) => {
  const order = { ...fixture, parts: [{ ...fixture.parts[0], q: 2, rotate: false }] }
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), order)
  await page.reload()
  await page.locator('.orderRow').first().click()
  const svg = page.locator('.stage svg')
  const paths = svg.locator('[data-piece] > path:first-of-type')
  await expect(paths).toHaveCount(2)
  const boxes = await paths.evaluateAll((nodes) =>
    nodes.map((n) => {
      const { x, y, width, height } = (n as SVGGraphicsElement).getBBox()
      return { x, y, width, height }
    }),
  )
  const [target, moving] = boxes
  const from = await point(svg, moving.x + moving.width / 2, moving.y + moving.height / 2)
  const expected = target.x + target.width + Number(order.k)
  const near = await point(svg, expected + moving.width / 2 + 2, target.y + moving.height / 2 + 12)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(near.x, near.y, { steps: 5 })
  const guide = svg.locator('[data-snap-guide]')
  await expect(guide).toHaveAttribute('x1', String(target.x + target.width))
  await expect(guide).toHaveAttribute('x2', String(target.x + target.width))
  await page.mouse.up()
  await expect(guide).toHaveCount(0)
  await page.reload()
  await expect(paths).toHaveCount(2)
  expect(await paths.nth(1).evaluate((n) => (n as SVGGraphicsElement).getBBox().x)).toBe(expected)
})

test('Точный поворот, векторный вырез, приёмка и повторное использование', async ({ page }) => {
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), fixture)
  await page.reload()
  await page.locator('.orderRow').first().click()
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  const piece = page.locator('.stage [data-piece]').first()
  await piece.click()
  const svg = page.locator('.stage svg')
  const center = await svg
    .locator('.rotationOverlay circle')
    .first()
    .evaluate((c) => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))])
  const a = await point(svg, center[0], center[1]),
    b = await point(svg, 240, 240)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 6 })
  await page.mouse.up()
  const input = page.getByLabel('Точный угол, °')
  await input.fill('-')
  await expect(btn('Применить положение')).toBeDisabled()
  await input.fill('-12,75')
  await expect(page.getByRole('slider')).toHaveValue('-12.75')
  await btn('Применить положение').click()
  await expect(piece).toContainText('-12,75°')
  await btn('К сводке заказа').click()
  await btn('Завершить заказ').click()
  await btn('Изменить форму остатка').click()
  await btn('Нарисовать вырез в остатке').click()
  const map = page.locator('.receiptMap svg')
  for (const [x, y] of [
    [420, 290],
    [550, 290],
    [500, 380],
  ]) {
    const pos = await point(map, x, y)
    await page.mouse.click(pos.x, pos.y)
  }
  await btn('Применить вырез').click()
  await page.getByLabel('Ячейка для возврата').fill('Т-7')
  await btn('Принять остатки и завершить').click()
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (JSON.parse(localStorage.getItem('pilix-orders-v2')!) as ShopState).completed?.returns
            .length,
      ),
    )
    .toBeGreaterThan(0)
  const stock = await page.evaluate(() =>
    (JSON.parse(localStorage.getItem('pilix-orders-v2')!) as ShopState).inventory.find(
      (s) => s.slot === 'Т-7',
    ),
  )
  expect(stock).toBeDefined()
  expect(stock?.contour?.length).toBeGreaterThanOrEqual(2)
  await btn('Все заказы').click()
  await btn('Новый заказ').click()
  await btn('Создать заказ').click()
  await page.locator('.rackRows button').filter({ hasText: stock!.id }).first().click()
  await expect(page.locator('.stage clipPath path').first()).toHaveAttribute('d', /Z.*M/)
})

test('Остатки пересчитываются на карте и доступны до завершения заказа', async ({ page }) => {
  const part = { ...fixture.parts[0], w: 200, h: 200, q: 1, rotate: false }
  const order = { ...fixture, w: 400, h: 200, k: 0, m: 0, minRemnant: 100, parts: [part] }
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), order)
  await page.goto('/#editor')
  await page.reload()
  const regions = page.locator('.stage [data-return-region]')
  await expect(regions).toHaveCount(1)
  await page.getByRole('button', { name: 'Проверить остатки' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('output')).toContainText('0,04 м²')
  await dialog.getByRole('button', { name: 'Снять весь выбор' }).click()
  await expect(dialog.locator('output')).toContainText('0 шт.')
  await dialog.getByRole('button', { name: 'Восстановить автоподбор' }).click()
  await expect(dialog.locator('output')).toContainText('1 шт.')
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await page.locator('.parts input[value="200"]').first().fill('350')
  await expect(page.locator('.returnStrip')).toContainText('0 шт.')
  await expect(regions).toHaveCount(0)
})

test('Поворот ручкой и ввод точного угла привязывают сразу две стороны и сохраняют положение', async ({
  page,
}) => {
  const order = { ...fixture, parts: [{ ...fixture.parts[0], rotate: false }] }
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), order)
  await page.reload()
  await page.locator('.orderRow').first().click()
  const svg = page.locator('.stage svg')
  const piece = svg.locator('[data-piece]').first()
  await piece.click()
  const handle = svg.locator('[data-turn-handle]')
  const guides = svg.locator('[data-snap-guide]')
  const move = await point(svg, 108, 41)
  await handle.hover()
  await page.mouse.down()
  await page.mouse.move(move.x, move.y, { steps: 4 })
  await expect(guides).toHaveCount(2)
  await page.mouse.up()
  const input = page.getByLabel('Точный угол, °')
  await input.fill('17')
  await expect(guides).toHaveCount(0)
  const save = page.getByRole('button', { name: 'Применить положение' })
  await expect(save).toBeDisabled()
  await input.fill('4,25')
  await expect(guides).toHaveCount(2)
  await expect(svg.locator('[data-snap-guide][x1="8"][x2="8"]')).toHaveCount(1)
  await expect(svg.locator('[data-snap-guide][y1="8"][y2="8"]')).toHaveCount(1)
  await expect(svg.locator('[data-snap-contacts]')).toHaveAttribute('d', /M.+M/)
  await expect(page.locator('.turnPanel')).toContainText('Привязка к 2 кромкам')
  const drawing = await svg.locator('.rotationOverlay path').first().getAttribute('d')
  await save.click()
  await expect(piece).toContainText('4,25°')
  await page.reload()
  await expect(piece.locator('path').first()).toHaveAttribute('d', drawing!)
  await expect(guides).toHaveCount(0)
})

test('Панель угла оставляет ручку поворота доступной у правого верхнего края', async ({ page }) => {
  const order = { ...fixture, h: 430, parts: [{ ...fixture.parts[0], rotate: false }] }
  await page.setViewportSize({ width: 1320, height: 754 })
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), order)
  await page.reload()
  await page.locator('.orderRow').first().click()
  const svg = page.locator('.stage svg')
  const piece = svg.locator('[data-piece]').first()
  await piece.hover()
  await page.mouse.down()
  const corner = await point(svg, 932, 38)
  await page.mouse.move(corner.x, corner.y, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('.resetLayout')).toBeVisible()
  await piece.click()
  const handle = svg.locator('[data-turn-handle]')
  await handle.hover({ trial: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await handle.hover({ trial: true })
  await page.getByLabel('Точный угол, °').fill('4,25')
  await expect(svg.locator('[data-snap-guide]')).toHaveCount(2)
  await handle.hover({ trial: true })
  await page.getByRole('button', { name: 'Применить положение' }).click()
  await expect(page.locator('.turnPanel')).toHaveCount(0)
})
