import { expect, test } from '@playwright/test'

test('Открывает демонстрационный заказ и пересчитывает карту после изменения количества', async ({
  page,
}) => {
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  await page.locator('.working .orderRow').filter({ hasText: 'Комплект полок' }).click()

  const pieces = page.locator('.stage [data-piece]')
  await expect(pieces).toHaveCount(7)
  await page.getByLabel('Кол-во', { exact: true }).first().fill('1')
  await expect(pieces).toHaveCount(6)
})
