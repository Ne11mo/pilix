import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { sample } from '../../src/model'
import { storageKey } from '../../src/session'
import type { ShopState } from '../../src/types'

test('Загружает DXF с отверстием и сохраняет обе копии на карте', async ({ page }) => {
  const order: ShopState = { ...sample, w: 360, h: 150, parts: [], projects: [], inventory: [] }
  await page.goto('/')
  await page.evaluate(
    ([key, json]) => localStorage.setItem(key, json),
    [storageKey, JSON.stringify(order)],
  )
  await page.goto('/#editor')
  await page.reload()
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'КОМПАС / DXF' }).click()
  const file = dialog.getByLabel('Файл детали DXF')
  const submit = dialog.getByRole('button', { name: 'Добавить в спецификацию' })
  await file.setInputFiles({
    name: 'деталь.m3d',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('native'),
  })
  await expect(dialog.getByRole('alert')).toContainText('AutoCAD DXF')
  await expect(submit).toBeDisabled()
  await file.setInputFiles(resolve('examples/plate-120x80.dxf'))
  await expect(dialog.locator('figcaption')).toHaveText('120 × 80 мм · Отверстий: 1')
  await dialog.getByLabel('Название детали').fill('Пластина с фаской')
  await dialog.getByLabel('Количество').fill('2')
  await submit.click()
  await expect(page.locator('.stage [data-piece]')).toHaveCount(2)
  await page.reload()
  await expect(page.locator('.stage [data-piece]')).toHaveCount(2)
  const rows = await page.evaluate(
    (key) => (JSON.parse(localStorage.getItem(key)!) as ShopState).parts,
    storageKey,
  )
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ name: 'Пластина с фаской', w: 120, h: 80, q: 2, shape: 'Контур' })
  expect(rows[0].contour).toHaveLength(2)
})
