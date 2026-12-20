import { area, combine, components, grow, normalized, outline } from './contours'

import type { Paths, Stock } from './types'

export type ReceiptPiece = {
  board: number
  uid: string
  x: number
  y: number
  w: number
  h: number
  contour?: Paths
  circle?: boolean
}

export function parseExactAngle(text: string): number | null {
  const value = text.trim().replace('−', '-').replace(',', '.')
  if (!/^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null
  const angle = Number(value)
  return Number.isFinite(angle) && Math.abs(angle) <= Number.MAX_SAFE_INTEGER / 100 ? angle : null
}

export function sliderAngle(angle: number): number {
  const remainder = angle % 360
  const signed = remainder > 180 ? remainder - 360 : remainder < -180 ? remainder + 360 : remainder
  return Math.round(signed * 100) / 100 || 0
}

export function editReceiptSelection(
  available: Paths[],
  selected: ReceiptPiece[],
  board: number,
  drawing: Paths,
  operation: 'keep' | 'remove' | 'replace',
  kerf: number,
): ReceiptPiece[] {
  const region = combine(available.flat(), drawing, 'intersection')
  if (area(region) <= 0.01) throw new Error('В выделении нет свободного материала.')

  const intersects = (a: Paths, b: Paths) => area(combine(a, b, 'intersection')) > 0.01
  const onBoard = selected.filter((piece) => piece.board === board)
  const touched = onBoard.filter((piece) => intersects(outline(piece), region))
  const asPieces = (paths: Paths): ReceiptPiece[] =>
    components(paths)
      .filter((rings: Paths) => area(rings) > 0.01)
      .map((rings: Paths) => ({ ...normalized(rings), board, uid: crypto.randomUUID() }))

  if (operation === 'replace') {
    return [...selected.filter((piece) => piece.board !== board), ...asPieces(region)]
  }
  if (operation === 'remove') {
    if (!touched.length) throw new Error('Нарисуйте вырез на выбранном остатке.')
    const removed = grow(region, kerf)
    return selected.flatMap((piece) => {
      if (piece.board !== board || !intersects(outline(piece), removed)) return [piece]
      return asPieces(combine(outline(piece), removed, 'difference'))
    })
  }

  const kept = selected.filter((piece) => !touched.includes(piece))
  const protectedStock = onBoard
    .filter((piece) => !touched.includes(piece))
    .flatMap((piece) => grow(outline(piece), kerf))
  const added = asPieces(combine(region, protectedStock, 'difference'))
  if (!added.length) throw new Error('Для этой области недостаточно места с учётом пропила.')
  return [...kept, ...added]
}

export function splitStockItem(item: Stock): Stock[] {
  if (!item.contour?.length) return [item]
  const pieces = components(outline(item)).sort((a, b) => area(b) - area(a))
  if (!pieces.length) throw Error('В остатке нет материала.')
  if (pieces.length === 1) return [item]
  return pieces.map((piece, index) => {
    const { w, h, contour } = normalized(piece)
    return {
      ...item,
      id: index === 0 ? item.id : 'О-' + crypto.randomUUID().slice(0, 8),
      w,
      h,
      contour,
    }
  })
}
