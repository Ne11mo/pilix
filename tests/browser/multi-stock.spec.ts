import { expect, test } from '@playwright/test'
import { sample } from '../../src/model'
import { storageKey } from '../../src/session'
import type { ShopState, Stock } from '../../src/types'

test('Два складских профиля покрывают заказ и списываются по своим номерам', async ({ page }) => {
  const first: Stock = {
    id: 'П-101',
    kind: 'Профиль',
    mat: 'Сталь',
    w: 600,
    h: 40,
    t: 20,
    slot: 'А-1',
  }
  const second = { ...first, id: 'П-102', w: 650, slot: 'А-2' }
  const reserved = { ...first, id: 'П-103', w: 2500, reserved: true }
  const state: ShopState = {
    ...sample,
    name: 'Пара профилей',
    material: first.mat,
    kind: first.kind,
    w: first.w,
    h: first.h,
    t: first.t,
    m: 0,
    k: 3,
    source: first.id,
    purchase: { w: 6000, h: 40 },
    parts: [{ ...sample.parts[0], w: 500, h: 40, q: 2 }],
    projects: [],
    inventory: [first, reserved, second],
  }
  await page.goto('/')
  await page.evaluate(
    ([key, json]) => localStorage.setItem(key, json),
    [storageKey, JSON.stringify(state)],
  )
  await page.goto('/#editor')
  await page.reload()
  await page.locator('.sheetbar').getByRole('button', { name: /П-102/ }).click()
  await expect(page.locator('.caption')).toContainText('650 × 40 × 20')
  await expect(page.locator('.caption')).not.toContainText('П-101')
  await expect(page.getByLabel('Длина, мм', { exact: true }).first()).toHaveValue('650')
  await page.getByRole('button', { name: 'К сводке заказа' }).click()
  await expect(page.locator('.purchase dd')).toHaveText(['2 шт.', '0 шт.'])
  await page.getByRole('button', { name: 'Завершить заказ' }).click()
  await page.getByLabel('Ячейка для возврата').fill('А-3')
  await page.getByRole('button', { name: 'Принять остатки и завершить' }).click()
  await expect(page.getByText('Заказ завершён', { exact: true })).toBeVisible()
  await page.reload()
  const saved = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!) as ShopState,
    storageKey,
  )
  expect(saved.completed?.boards.map((board) => board.id)).toEqual([first.id, second.id])
  expect(saved.inventory.map((item) => item.id)).not.toContain(first.id)
  expect(saved.inventory.map((item) => item.id)).not.toContain(second.id)
  expect(saved.inventory.find((item) => item.id === reserved.id)).toEqual(reserved)
})
