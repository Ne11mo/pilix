import { expect, test, type Page } from '@playwright/test'
import { sample } from '../../src/model'
import type { ShopState } from '../../src/types'

const twoSheets = {
  ...sample,
  name: 'Шкаф на два листа',
  w: 400,
  h: 200,
  k: 0,
  m: 0,
  minRemnant: 100,
  parts: [{ ...sample.parts[0], w: 250, h: 200, q: 2, rotate: false }],
}
async function seed(page: Page, state: ShopState) {
  await page.goto('/')
  await page.locator('.orderRow').first().waitFor()
  await page.evaluate(
    (data) => localStorage.setItem('pilix-orders-v2', JSON.stringify(data)),
    state,
  )
  await page.reload()
}
const read = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('pilix-orders-v2')!) as ShopState)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('Один лист на весь экран, выбор на карте и в списке, приёмка и склад по заказу', async ({
  page,
}) => {
  const inventory: ShopState['inventory'] = [
    { id: 'О-01', slot: 'А-01', kind: 'Лист', mat: 'Фанера', w: 500, h: 300, t: 16 },
  ]
  await seed(page, { ...twoSheets, inventory, projects: [] })
  await page.locator('.orderRow').first().click()
  await expect(page.locator('.stage [data-piece]')).toHaveCount(1)
  await expect(page.locator('.sheetbar button')).toHaveCount(2)
  await expect(page.locator('.stage')).toContainText('01')
  await button(page, 'Сводка заказа').click()
  await expect(page.locator('.usageKey')).toContainText('2 детали')
  await page.locator('.sharehead button').last().click()
  await expect(page.locator('.usageKey')).toContainText('1 деталь')
  await button(page, 'Завершить заказ').click()
  await page.locator('.receipt [data-remnant="1"] path').click()
  const rows = page.locator('.receiptRow')
  await expect(rows).toHaveAttribute('aria-pressed', 'false')
  await page.locator('.receipt .sheetbar button').last().click()
  await expect(rows).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.receiptSide .seg button').last().click()
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'false')
  await rows.last().click()
  await expect(button(page, 'Завершить без остатков')).toBeEnabled()
  await rows.last().click()
  await expect(page.locator('.receiptFooter output')).toContainText('1 шт. из 2 · 0,03 м²')
  await button(page, 'Как работают инструменты').click()
  await expect(page.locator('.toolHelp .toolOption')).toHaveCount(4)
  await page.keyboard.press('Escape')
  await expect(page.locator('.receipt')).toBeVisible()
  await page.getByLabel('Ячейка для возврата').fill('Б-09')
  await button(page, 'Принять остатки и завершить').click()
  await expect(page.locator('.returnBox')).toContainText('1 остаток · 0,03 м²')
  const saved = await read(page)
  const receipt = saved.completed!
  expect(receipt.accepted).toMatchObject([
    { boardId: receipt.boards[1].id, slot: 'Б-09', w: 150, h: 200 },
  ])
  expect(receipt.returns).toEqual([receipt.accepted![0].id])
  await page.reload()
  await expect(page.locator('.usageKey')).toContainText('1 остаток')
  await page.locator('.sharehead button').last().click()
  await expect(page.locator('.usageKey')).toContainText('0 остатков')
  await page.locator('.summaryMap .sheetbar button').last().click()
  await expect(page.locator('.usageKey')).toContainText('1 остаток')
  await button(page, 'Принято на склад').click()
  await expect(page.locator('.reviewItem')).toContainText('Б-09')
  await button(page, 'Открыть склад').click()
  await expect(page.locator('.stockRow')).toHaveCount(1)
  await page.locator('.stockRow .delete').click()
  await button(page, 'Удалить').click()
  await expect(page.locator('.stockManager')).toContainText('На складе нет остатков этого заказа.')
  await page.keyboard.press('Escape')
  await page.reload()
  await button(page, 'Принято на склад').click()
  await expect(page.locator('.reviewItem')).toContainText('нет на складе')
  await expect(page.locator('.reviewItem')).toContainText('150 × 200')
  expect((await read(page)).inventory).toEqual(inventory)
})

test('Длинный каталог, смена вида, поиск и быстрый переход к остаткам', async ({ page }) => {
  const projects = Array.from({ length: 13 }, (_, i) => ({
    ...twoSheets,
    name: i === 12 ? 'Кухня у окна' : 'Секция №' + (i + 1),
  }))
  await seed(page, { ...twoSheets, projects, inventory: [] })
  await expect(page.locator('.orderRow')).toHaveCount(6)
  await button(page, 'Следующая страница').click()
  await expect(page.locator('.pager')).toContainText('7–12 из 14')
  await button(page, 'Список').click()
  await expect(page.locator('.orderRow')).toHaveCount(9)
  await page.getByLabel('Поиск по заказам').fill('х')
  await expect(page.locator('.orderRow')).toHaveCount(1)
  await expect(page.locator('.orderRow')).toContainText('Кухня у окна')
  await page.locator('.toRemnants').click()
  await expect(page.locator('.reviewItem')).toHaveCount(2)
  await page.locator('.panel').getByRole('button', { name: 'Проверить остатки' }).click()
  await page.locator('.receiptSide .seg button').last().click()
  await button(page, 'Снять весь выбор').click()
  await button(page, 'Завершить без остатков').click()
  await expect(page.locator('.returnBox')).toContainText('0 остатков')
  await expect(page.locator('.usageKey')).toContainText('Потери 37,5 %')
  await button(page, 'Все заказы').click()
  await page.locator('.orderTabs>button').last().click()
  await expect(page.locator('.orderRow')).toHaveCount(1)
  await page.locator('.orderRow').click()
  await expect(page.locator('.state')).toContainText('Заказ завершён')
  expect((await read(page)).completed?.accepted).toEqual([])
})

test('Узкий экран и старый архив с номерами без сохранённых контуров', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await seed(page, { ...twoSheets, inventory: [], projects: [] })
  await page.locator('.orderRow').first().click()
  await expect(page.locator('.stage [data-piece]')).toHaveCount(1)
  await expect(page.locator('.stage [data-piece]')).toContainText('250 × 200')
  await page.locator('.editorRail .sheetbar button').last().click()
  await button(page, 'Проверить остатки').click()
  await expect(page.locator('.receipt [data-remnant="2"]')).toBeVisible()
  await page.getByLabel('Ячейка для возврата').fill('Б-10')
  await button(page, 'Принять остатки и завершить').click()
  await expect(page.locator('.state')).toContainText('Заказ завершён')
  const old = await read(page)
  delete old.completed!.accepted
  old.inventory.pop()
  await page.evaluate((data) => localStorage.setItem('pilix-orders-v2', JSON.stringify(data)), old)
  await page.reload()
  await expect(page.locator('.summaryMap')).toContainText('автоподбор')
  await button(page, 'Принято на склад').click()
  await expect(page.locator('.reviewItem')).toHaveCount(2)
  await expect(page.locator('.reviewItem').last()).toContainText('Нет на складе')
  expect(
    await page.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(2)
})

test('Последняя заготовка остаётся в поле зрения при смене ширины экрана', async ({ page }) => {
  const parts = [{ ...twoSheets.parts[0], q: 18 }]
  await seed(page, { ...twoSheets, parts, inventory: [], projects: [] })
  await page.locator('.orderRow').click()
  await button(page, 'Выбрать заготовку').click()
  const sheets = page.locator('.gallery button')
  await expect(sheets).toHaveCount(18)
  await sheets.last().click()
  await expect(page.locator('.caption')).toContainText('Лист 18 из 18')
  await button(page, 'Проверить остатки').click()
  await page.setViewportSize({ width: 320, height: 680 })
  const chosen = page.locator('.receipt .sheetbar [aria-pressed=true]')
  await expect(chosen).toContainText('Лист 18')
  await expect(chosen).toBeInViewport({ ratio: 0.98 })
  await expect(page.locator('.receipt [data-remnant="18"]')).toBeVisible()
  expect(
    await page.locator('.rhead').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(2)
})
