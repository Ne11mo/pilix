import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { sample } from '../../src/model'
import { area, bounds, outline } from '../../src/contours'
import { storageKey } from '../../src/session'
import { cdwEndpoint } from '../../src/kompasFiles'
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
  await dialog.getByRole('button', { name: 'Импорт CAD' }).click()
  const file = dialog.getByLabel('Файл контура')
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

for (const source of ['DXF', 'ответ конвертера CDW']) {
  test(`Сохраняет панель с четырьмя отверстиями через ${source}`, async ({ page }) => {
    const order: ShopState = { ...sample, w: 600, h: 400, parts: [], projects: [], inventory: [] }
    await page.goto('/')
    await page.evaluate(
      ([key, json]) => localStorage.setItem(key, json),
      [storageKey, JSON.stringify(order)],
    )
    await page.goto('/#editor')
    await page.reload()
    await page.getByRole('button', { name: 'Добавить', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Импорт CAD' }).click()
    const file = dialog.getByLabel('Файл контура')
    const submit = dialog.getByRole('button', { name: 'Добавить в спецификацию' })
    const example = resolve('examples/routed-panel-320x180.dxf')
    if (source === 'DXF') {
      await file.setInputFiles(example)
    } else {
      const cdw = Buffer.from([0x4b, 0x46, 0x00, 0x01])
      await page.route('**' + cdwEndpoint, async (route) => {
        expect(route.request().method()).toBe('POST')
        expect(route.request().postDataBuffer()).toEqual(cdw)
        await route.fulfill({ contentType: 'application/dxf', body: await readFile(example) })
      })
      await file.setInputFiles({
        name: 'routed-panel-320x180.cdw',
        mimeType: 'application/octet-stream',
        buffer: cdw,
      })
    }
    await expect(dialog.locator('figcaption')).toHaveText('320 × 180 мм · Отверстий: 4')
    await submit.click()
    await expect(page.locator('.stage [data-piece]')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('.stage [data-piece]')).toHaveCount(1)
    const part = await page.evaluate(
      (key) => (JSON.parse(localStorage.getItem(key)!) as ShopState).parts[0],
      storageKey,
    )
    expect(part).toMatchObject({
      name: 'routed-panel-320x180',
      w: 320,
      h: 180,
      q: 1,
      shape: 'Контур',
    })
    const paths = outline(part)
    expect(paths).toHaveLength(5)
    expect(area(paths)).toBeGreaterThan(48645)
    expect(area(paths)).toBeLessThan(48675)
    const holes = paths.slice(1).map((ring) => bounds([ring]))
    expect(holes.some((hole) => hole.x === 43 && hole.y === 51 && hole.w === 18)).toBe(true)
    const ellipse = holes.find((hole) => hole.w > 90)!
    expect(ellipse.x + ellipse.w / 2).toBeCloseTo(158, 1)
    expect(ellipse.y + ellipse.h / 2).toBeCloseTo(102, 1)
  })
}
