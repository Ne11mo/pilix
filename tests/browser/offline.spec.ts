import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test('Автономный HTML открывает карту без сервера и сети', async ({ page, context }) => {
  await context.setOffline(true)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(pathToFileURL(resolve('dist/workshop.html')).href)
  await page.locator('.working .orderRow').first().click()
  await expect(page.locator('.stage [data-piece]').first()).toBeVisible()
  expect(errors).toEqual([])
})
