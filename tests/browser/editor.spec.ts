import { expect, test } from '@playwright/test'
import type { Locator } from '@playwright/test'
import type { ShopState } from '../../src/types'
import { sample } from '../../src/model'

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
