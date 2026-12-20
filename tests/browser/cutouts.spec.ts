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

test('Векторный режим приёмки вырезает из выбранного материала', async ({ page }) => {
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
