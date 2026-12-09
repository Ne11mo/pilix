import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'

test('Автономный HTML открывает карту без сервера и сети', async ({ page, context }) => {
  await context.setOffline(true)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(pathToFileURL(resolve('dist/workshop.html')).href)
  await page.locator('.working .orderRow').first().click()
  await expect(page.locator('.stage [data-piece]').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('Пример DXF открывается и скачивается в автономном HTML', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/workshop.html')).href)
  await page.locator('.working .orderRow').first().click()
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'КОМПАС / DXF' }).click()
  await dialog.getByRole('button', { name: 'Попробовать на звёздочке' }).click()
  await expect(dialog.locator('figcaption')).toHaveText('100 × 100 мм · Отверстий: 1')
  const pending = page.waitForEvent('download')
  await dialog.getByRole('link', { name: 'Скачать пример DXF' }).click()
  const download = await pending
  expect(download.suggestedFilename()).toBe('star-100.dxf')
  const path = await download.path()
  if (!path) throw Error('Файл DXF не скачался')
  expect(await readFile(path)).toEqual(await readFile(resolve('examples/star-100.dxf')))
  await dialog.getByLabel('Файл детали DXF').setInputFiles({
    name: 'Звёздочка.cdw',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('KF'),
  })
  await expect(dialog.getByRole('alert')).toContainText('Звёздочка.cdw')
  await expect(dialog.getByRole('button', { name: 'Добавить в спецификацию' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Попробовать на звёздочке' }).click()
  await dialog.getByRole('button', { name: 'Добавить в спецификацию' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.parts input[value="star-100"]')).toBeVisible()
})
