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

test('Пример панели в DXF открывается и скачивается без сети', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/workshop.html')).href)
  await page.locator('.working .orderRow').first().click()
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Импорт CAD' }).click()
  await dialog.getByRole('button', { name: 'Открыть пример панели' }).click()
  await expect(dialog.locator('figcaption')).toHaveText('320 × 180 мм · Отверстий: 4')
  const pending = page.waitForEvent('download')
  await dialog.getByRole('link', { name: 'Скачать пример DXF' }).click()
  const download = await pending
  const name = 'routed-panel-320x180.dxf'
  expect(download.suggestedFilename()).toBe(name)
  const path = await download.path()
  if (!path) throw Error(`Файл ${name} не скачался`)
  expect(await readFile(path)).toEqual(await readFile(resolve('examples', name)))
  await dialog.getByLabel('Файл контура').setInputFiles({
    name: 'Звёздочка.cdw',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('KF'),
  })
  await expect(dialog.getByRole('alert')).toContainText('В автономном HTML загрузите DXF')
  await expect(dialog.getByRole('button', { name: 'Добавить в спецификацию' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Открыть пример панели' }).click()
  await dialog.getByRole('button', { name: 'Добавить в спецификацию' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.parts input[value="routed-panel-320x180"]')).toBeVisible()
})
