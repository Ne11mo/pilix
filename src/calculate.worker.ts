import { edgeLength } from './edgeMeasure'
import { editorLayout } from './model'
import { metrics } from './contours'
import type { Calculation, CalculationInput, ReturnContours } from './types'

self.onmessage = ({ data }: MessageEvent<CalculationInput>) => {
  let response: Calculation
  try {
    const boards = editorLayout(data)
    const occupied = boards.filter((b) => b.parts.length)
    const returnsByBoard: ReturnContours = Object.create(null)
    const totals = metrics(data, occupied, (board, selected) => {
      returnsByBoard[board.id] = selected
    })
    response = {
      boards,
      returnsByBoard,
      actual: {
        ...totals,
        edgeMeters: edgeLength(boards, data.parts) / 1000,
      },
    }
  } catch (error) {
    response = {
      boards: [],
      error: error instanceof Error ? error.message : 'Ошибка расчёта раскроя.',
    }
  }
  self.postMessage(response)
}
