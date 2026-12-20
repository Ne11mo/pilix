import { expect, test } from '@playwright/test'
import type { Stock } from '../../src/types'

const inventory: Stock[] = [
  { id: 'Бревно', kind: 'Кругляк', mat: 'Бук', slot: 'А', w: 1910, h: 140, t: 140 },
  {
    id: 'Фигурный остаток',
    kind: 'Лист',
    mat: 'Фанера',
    slot: 'Б',
    w: 500,
    h: 300,
    t: 12,
    shape: 'Контур',
    contour: [
      [
        [0, 0],
        [1, 0],
        [1, 0.5],
        [0.6, 1],
        [0, 1],
      ],
      [
        [0.1, 0.2],
        [0.1, 0.6],
        [0.3, 0.6],
        [0.3, 0.2],
      ],
    ],
  },
  { id: 'Диск', kind: 'Лист', shape: 'Круг', mat: 'МДФ', slot: 'В', w: 390, h: 390, t: 23 },
]

test('Приёмка листового остатка из заказа на кругляк использует размеры листа', async ({
  page,
}) => {
  await page.goto('/')
  await page.evaluate(
    (item) =>
      localStorage.setItem(
        'pilix-orders-v2',
        JSON.stringify({
          name: 'Пруток',
          kind: item.kind,
          source: item.id,
          material: item.mat,
          w: item.w,
          h: item.h,
          t: item.t,
          k: 3,
          m: 0,
          blankFormats: { Лист: [2800, 2070, 16] },
          parts: [],
          projects: [],
          inventory: [item],
        }),
      ),
    inventory[0],
  )
  await page.reload()
  await page.getByRole('button', { name: 'Склад остатков', exact: true }).click()
  await page.getByRole('button', { name: '+ Принять остаток' }).click()
  const form = page.locator('form')
  await expect(form.getByLabel('Длина, мм')).toHaveValue('2800')
  await expect(form.getByLabel('Ширина, мм')).toHaveValue('2070')
  const kind = form.getByRole('combobox', { name: 'Тип', exact: true })
  await kind.selectOption('Профиль')
  await expect(form.getByLabel('Длина, мм')).toHaveValue('6000')
  await kind.selectOption('Лист')
  await expect(form.getByLabel('Толщина, мм')).toHaveValue('16')
})

test('Выбранный остаток в 3D сохраняет сечение, контур с отверстием и физические размеры', async ({
  page,
}) => {
  await page.goto('/')
  await page.evaluate((s) => localStorage.setItem('pilix-orders-v2', JSON.stringify(s)), {
    name: 'Осмотр',
    kind: 'Лист',
    material: 'Дуб',
    w: 2400,
    h: 1200,
    t: 18,
    k: 3,
    m: 0,
    parts: [],
    inventory,
    projects: [],
  })
  await page.reload()
  await page.getByRole('button', { name: 'Новый заказ', exact: true }).click()
  await page.getByRole('button', { name: 'Создать заказ', exact: true }).click()
  const choose = (id: string) => page.locator('.rackRows button').filter({ hasText: id }).click()
  await choose('Бревно')
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const model = page.getByRole('img', { name: 'Объёмный вид заготовки' })
  const dimension = (key: string) => model.locator(`[data-dimension="${key}"]`)
  await expect(dimension('length')).toHaveText(/1910 мм/)
  await expect(dimension('diameter')).toHaveText(/Ø 140 мм/)
  await expect(model.locator('[data-face="end"]')).toHaveCount(2)
  await page.locator('.sourceButton').click()
  await choose('Фигурный остаток')
  await expect(page.getByLabel('Тип заготовки')).toBeDisabled()
  await expect(page.locator('.stock .presets button')).toHaveCount(0)
  await expect(page.locator('.stock .dimensions input').first()).not.toBeEditable()
  await expect(dimension('length')).toHaveText(/500 мм/)
  await expect(dimension('width')).toHaveText(/300 мм/)
  await expect(dimension('thickness')).toHaveText(/12 мм/)
  await expect(model.locator('[data-face="top"]')).toHaveAttribute('d', /Z.*M/)
  await expect(model.locator('[data-face="end"]')).toHaveCount(0)
  const edge = page.getByRole('combobox', { name: 'Измерить сторону' })
  const option = (key: string) => page.locator(`[data-edge-key="${key}"]`)
  const active = model.locator('[data-active-edge]')
  await edge.click()
  await option('0/2').hover()
  await expect(active).toHaveAttribute('data-active-edge', '0/2')
  await expect(active).toHaveAttribute('data-preview', 'true')
  await expect(dimension('edge')).toHaveText(/250 мм/)
  await option('0/2').click()
  await expect(active).toHaveAttribute('data-preview', 'false')
  await edge.click()
  await option('1/0').hover()
  await expect(active).toHaveAttribute('data-active-edge', '1/0')
  await expect(dimension('edge')).toHaveText(/120 мм/)
  const target = await active.locator('line').first().boundingBox()
  await edge.press('Escape')
  await expect(dimension('edge')).toHaveText(/250 мм/)
  await edge.press('ArrowDown')
  await expect(active).toHaveAttribute('data-active-edge', '0/3')
  await edge.press('Enter')
  await expect(active).toHaveAttribute('data-preview', 'false')
  if (!target) throw Error('Нет ребра выреза')
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2)
  await expect(active).toHaveAttribute('data-active-edge', '1/0')
  await page.mouse.down()
  await page.mouse.up()
  await page.mouse.move(1, 1)
  await expect(active).toHaveAttribute('data-preview', 'false')
  await expect(dimension('edge')).toHaveText(/120 мм/)
  await expect(dimension('edge').locator('[marker-start][marker-end]')).toHaveCount(1)
  const firstArrow = await dimension('edge').locator('[marker-start]').getAttribute('x1')
  const frame = await model.boundingBox()
  if (!frame) throw Error('3D-модель скрыта')
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2)
  await page.mouse.down()
  await page.mouse.move(frame.x + frame.width * 0.67, frame.y + frame.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(dimension('edge').locator('[marker-start]')).not.toHaveAttribute('x1', firstArrow!)
  await expect(dimension('edge')).toHaveText(/120 мм/)
  // The chosen edge can leave the frame when zooming toward the opposite corner.
  await page.mouse.move(frame.x + frame.width * 0.87, frame.y + frame.height * 0.82)
  await page.mouse.wheel(0, -180)
  await expect(page.locator('.toolbar .mono')).toHaveText('143%')
  await page.mouse.wheel(0, -180)
  const overview = page.getByRole('button', { name: 'Показать всю заготовку' })
  await expect(overview).toBeVisible()
  await expect(overview.locator('line')).toHaveCount(1)
  await overview.click()
  await expect(page.locator('.toolbar .mono')).toHaveText('100%')
  await expect(overview).toHaveCount(0)
  await expect(active).toHaveAttribute('data-active-edge', '1/0')
  await expect(dimension('edge')).toHaveText(/120 мм/)
  await page.setViewportSize({ width: 390, height: 844 })
  await edge.click()
  await option('0/2').hover()
  await expect(active).toHaveAttribute('data-active-edge', '0/2')
  const box = await model.boundingBox(),
    options = await page.getByRole('listbox', { name: 'Стороны заготовки' }).boundingBox()
  expect(options!.y).toBeGreaterThan(box!.y + box!.height)
  await edge.press('Escape')
  await page.setViewportSize({ width: 1500, height: 990 })
  await page.locator('.sourceButton').click()
  await choose('Диск')
  await expect(dimension('diameter')).toHaveText(/Ø 390 мм/)
  await expect(dimension('thickness')).toHaveText(/23 мм/)
  await expect(model.locator('[data-face="end"]')).toHaveCount(0)
  await expect(edge).toHaveCount(0)
})
