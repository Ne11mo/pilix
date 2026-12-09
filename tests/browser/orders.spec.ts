import assert from 'node:assert/strict'
import type { ShopState } from '../../src/types'
import { test } from '@playwright/test'
test('Заказы, уникальные названия и удаление остатков', async ({ page: p }) => {
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  const key = 'pilix-orders-v2'
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  p.setDefaultTimeout(4500)
  await p.goto('/')
  await btn('Новый заказ').click()
  await p.getByLabel('Название заказа').fill('  КоМПлекТ   Полок ')
  await btn('Создать заказ').click()
  await p
    .getByRole('alert')
    .filter({ hasText: /уже есть/ })
    .waitFor()
  await p.getByLabel('Название заказа').fill('  Кухня   Б ')
  await btn('Создать заказ').click()
  await btn('Новая заготовка').click()
  assert.equal(await p.getByLabel('Название проекта').inputValue(), 'Кухня Б')
  const title = p.getByLabel('Название проекта')
  await title.fill('КОМПЛЕКТ ПОЛОК')
  await title.press('Tab')
  assert.equal(await title.inputValue(), 'Кухня Б')
  await title.fill(' Зал  ')
  await title.press('Enter')
  assert.equal(await title.inputValue(), 'Зал')
  await btn('Все заказы и архив').click()
  await btn('Удалить заказ «Зал»').click()
  await btn('Отмена').click()
  await btn('Удалить заказ «Зал»').click()
  await p.keyboard.press('Enter')
  await btn('Удалить заказ «Комплект полок»').click()
  await p.keyboard.press('Enter')
  await p.getByText('Открытых заказов нет.').waitFor()
  await p.reload()
  await p.getByText('Открытых заказов нет.').waitFor()
  await btn('Склад остатков').click()
  await btn('Удалить остаток О-001').click()
  await btn('Отмена').click()
  await btn('Удалить остаток О-001').click()
  await p.keyboard.press('Enter')
  await p.getByRole('heading', { name: 'Склад остатков' }).waitFor()
  await btn('Удалить остаток О-001').waitFor({ state: 'detached' })
  assert.equal(
    await p.evaluate(
      (k) => (JSON.parse(localStorage.getItem(k)!) as ShopState).inventory.length,
      key,
    ),
    1,
  )
  await btn('+ Принять остаток').click()
  await btn('Редактировать контур и вырезы').click()
  assert.ok(await btn('Принять на склад').isDisabled())
  await btn('Закрыть контур').click()
  assert.ok(await btn('Принять на склад').isEnabled())
  await btn('Закрыть').first().click()
  await btn('Новый заказ').click()
  await btn('Создать заказ').click()
  await btn('Новая заготовка').click()
  assert.equal(await title.inputValue(), 'Новый заказ')
  assert.deepEqual(errors, [])
})
