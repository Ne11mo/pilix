import { expect, test, type Locator, type Page } from '@playwright/test'
import { sample } from '../../src/model'

async function checkWheel(page: Page, surface: Locator, readout: Locator) {
  await surface.scrollIntoViewIfNeeded()
  await expect(readout).toHaveText(/100\s*%/)
  const frame = await surface.boundingBox()
  if (!frame) throw Error('Нет карты')
  const x = Math.round(frame.x + frame.width * 0.61)
  const y = Math.round(frame.y + frame.height * 0.55)
  const anchor = () =>
    surface.evaluate(
      (node, [x, y]) => {
        const ctm = (node as SVGSVGElement).getScreenCTM()!
        const point = new DOMPoint(x, y).matrixTransform(ctm.inverse())
        return { x: point.x, y: point.y, scale: ctm.a }
      },
      [x, y],
    )
  const before = await anchor()
  await page.mouse.move(x, y)
  await page.mouse.wheel(0, -100)
  await expect(readout).toHaveText(/122\s*%/)
  const after = await anchor()
  expect(after.scale).toBeGreaterThan(before.scale)
  expect(Math.hypot(after.x - before.x, after.y - before.y) * after.scale).toBeLessThan(0.7)
  await page.mouse.wheel(0, 100)
  await expect(readout).toHaveText(/100\s*%/)
  expect((await anchor()).scale).toBeCloseTo(before.scale, 3)
}

test('Колесо удерживает точку под курсором в 2D, при повороте, в 3D и на картах приёмки', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('.orderRow').first().click()
  const scale = page.locator('.toolbar .mono')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const map = page.locator('.stage > svg')
  await checkWheel(page, map, scale)
  await map.locator('[data-piece]').first().click()
  await expect(page.locator('.turnPanel')).toBeVisible()
  await checkWheel(page, map, scale)
  await click('Отмена')
  await click('3D')
  await checkWheel(page, page.locator('.orbitScene > svg'), scale)
  await click('К сводке заказа')
  await click('Увеличить карту')
  await checkWheel(page, page.locator('.previewCanvas svg'), page.locator('.previewScale span'))
  await page.keyboard.press('Escape')
  await click('Завершить заказ')
  await checkWheel(page, page.locator('.receiptMap > svg'), page.locator('.receiptZoom span'))
  await click('Изменить форму остатка')
  await click('Векторный режим')
  await checkWheel(page, page.locator('.vectorCanvas'), page.locator('.receiptTools span'))
})

test('Колесо работает на общем холсте, а «Вписать» сбрасывает смещение и масштаб', async ({
  page,
}) => {
  await page.goto('/')
  const data = {
    ...sample,
    w: 1000,
    h: 600,
    parts: [{ ...sample.parts[0], w: 900, h: 500, q: 3 }],
    projects: [],
    inventory: [],
  }
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), data)
  await page.reload()
  await page.locator('.orderRow').first().click()
  await page.getByRole('button', { name: 'Все листы', exact: true }).click()
  const map = page.getByRole('img', { name: 'Общая карта заготовок' })
  const readout = page.locator('.toolbar .mono')
  await expect(map.locator('[data-board]')).toHaveCount(3)
  await checkWheel(page, map, readout)
  await page.mouse.wheel(0, 200)
  await expect(readout).toHaveText('70%')
  await page.getByRole('button', { name: 'Вписать в экран', exact: true }).click()
  await expect(readout).toHaveText('100%')
  await expect(page.locator('.stage')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
})
