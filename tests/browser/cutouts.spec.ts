import { test, expect, type Locator, type Page } from '@playwright/test'
import { sample } from '../../src/model'
import type { ShopState } from '../../src/types'

const key = 'pilix-orders-v2'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function drawPolygon(page: Page, svg: Locator, points: number[][]) {
  await svg.scrollIntoViewIfNeeded()
  for (const [x, y] of points) {
    const client = await svg.evaluate(
      (node, coords) => {
        const matrix = (node as SVGSVGElement).getScreenCTM()!
        const point = new DOMPoint(coords[0], coords[1]).matrixTransform(matrix)
        return [point.x, point.y]
      },
      [x, y],
    )
    await page.mouse.click(client[0], client[1])
  }
}

async function openVector(page: Page) {
  await page.goto('/')
  const fixture = {
    ...sample,
    w: 1000,
    h: 700,
    inventory: [],
    projects: [],
    parts: [{ ...sample.parts[0], w: 120, h: 60, q: 1 }],
  }
  await page.evaluate(
    ([key, json]) => localStorage.setItem(key, json),
    [key, JSON.stringify(fixture)],
  )
  await page.reload()
  await page.locator('.orderRow').first().click()
  await button(page, 'К сводке заказа').click()
  await button(page, 'Завершить заказ').click()
  await button(page, 'Изменить форму остатка').click()
  await button(page, 'Векторный режим').click()
}

test('Векторный режим приёмки вырезает из выбранного материала', async ({ page }) => {
  await openVector(page)
  const cut = button(page, 'Нарисовать вырез на контуре')
  await expect(cut).toBeEnabled()
  await cut.click()
  await drawPolygon(page, page.locator('.vectorCanvas'), [
    [300, 300],
    [600, 300],
    [300, 500],
  ])
  await button(page, 'Вырезать выделенное').click()
  await button(page, 'Принять векторную область').click()
  await page.getByLabel('Ячейка для возврата').fill('В-1')
  await button(page, 'Принять остатки и завершить').click()
  await expect
    .poll(() =>
      page.evaluate(
        (k) =>
          (JSON.parse(localStorage.getItem(k)!) as ShopState).inventory.some(
            (p) => p.slot === 'В-1' && (p.contour?.length ?? 0) > 1,
          ),
        key,
      ),
    )
    .toBe(true)
})

test('Сквозной вырез на выбранном собственном остатке возвращает две складские позиции', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'Склад остатков').click()
  await button(page, '+ Принять остаток').click()
  await page.getByLabel('Ячейка', { exact: true }).fill('С-1')
  await page.getByLabel('Длина, мм', { exact: true }).fill('600')
  await page.getByLabel('Ширина, мм', { exact: true }).fill('400')
  await button(page, 'Принять на склад').click()
  await button(page, 'Закрыть').first().click()
  await button(page, 'Новый заказ').click()
  await button(page, 'Создать заказ').click()
  await page.locator('.stockRow button').filter({ hasText: 'С-1' }).first().click()
  await button(page, 'Вырезать из остатка').click()
  await drawPolygon(page, page.locator('.vectorCanvas'), [
    [180, -15],
    [210, -15],
    [210, 420],
    [180, 420],
  ])
  await button(page, 'Вырезать выделенное').click()
  await button(page, 'Сохранить вырез на складе').click()
  await expect
    .poll(() =>
      page.evaluate(
        (k) =>
          (JSON.parse(localStorage.getItem(k)!) as ShopState).inventory.filter(
            (p) => p.slot === 'С-1',
          ).length,
        key,
      ),
    )
    .toBe(2)
  await page.reload()
  const state = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!) as ShopState, key)
  const pieces = state.inventory.filter((p) => p.slot === 'С-1').sort((a, b) => b.w - a.w)
  expect(state.source).toBe(pieces[0].id)
  expect(pieces[0].w).toBeCloseTo(387, 0)
  expect(pieces[1].w).toBeCloseTo(177, 0)
  expect(pieces[0].h).toBe(400)
  expect(pieces[1].h).toBe(400)
})

test('Точки на рёбрах остатка и отверстия можно сразу тянуть, отменять и сохранять', async ({
  page,
}) => {
  await openVector(page)
  const svg = page.locator('.vectorCanvas')
  const nodes = svg.locator('[data-node]')
  await svg.scrollIntoViewIfNeeded()
  const at = (x: number, y: number) =>
    svg.evaluate(
      (el, [x, y]) => {
        const point = new DOMPoint(x, y).matrixTransform((el as SVGSVGElement).getScreenCTM()!)
        return { x: point.x, y: point.y }
      },
      [x, y],
    )
  const p = await at(440, 692)
  await page.mouse.move(p.x, p.y)
  await expect(svg.locator('[data-edge-preview]')).toBeVisible()
  await page.mouse.click(p.x, p.y)
  const node = svg.locator('[data-node][cy="692"]')
  await expect(node).toHaveCount(3)
  const n = await nodes.count()
  await page.mouse.click(p.x, p.y)
  await expect(nodes).toHaveCount(n)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  const q = await at(440, 580)
  await page.mouse.move(q.x, q.y, { steps: 5 })
  await page.mouse.up()
  await expect(svg.locator('[data-vector-edges]')).toHaveAttribute('d', /440 580/)
  await button(page, 'Отменить шаг').click()
  await expect(svg.locator('[data-vector-edges]')).toHaveAttribute('d', /440 692/)
  await button(page, 'Нарисовать вырез на контуре').click()
  await drawPolygon(page, svg, [
    [300, 300],
    [600, 300],
    [600, 500],
    [300, 500],
  ])
  await button(page, 'Вырезать выделенное').click()
  const outer = await at(450, 297)
  const inner = await at(450, 340)
  await page.mouse.move(outer.x, outer.y)
  await page.mouse.down()
  await page.mouse.move(inner.x, inner.y, { steps: 6 })
  await page.mouse.up()
  await expect(svg.locator('[data-vector-edges]')).toHaveAttribute('d', /450 340/)
  await button(page, 'Принять векторную область').click()
  await button(page, 'Изменить форму остатка').click()
  await button(page, 'Векторный режим').click()
  await expect(svg.locator('[data-vector-edges]')).toHaveAttribute('d', /450 340/)
  await expect(svg.locator('[data-vector-edges]')).toHaveAttribute('d', /440 692/)
})
