import { edgeLength } from './edgeMeasure'
import { editorLayout } from './model'
import { metrics, outline } from './contours'
import type { Calculation, CalculationInput, ReturnContours, Paths } from './types'

self.onmessage = ({ data }: MessageEvent<CalculationInput>) => {
  let response: Calculation
  try {
    const boards = editorLayout(data)
    const occupied = boards.filter((b) => b.parts.length)
    const returnsByBoard: ReturnContours = Object.create(null)
    const usageByBoard: NonNullable<Calculation['usageByBoard']> = Object.create(null)
    const receipt = data.completed?.accepted
    const accepted = new Map<string, Paths[]>()
    for (const piece of receipt ?? []) {
      const group = accepted.get(piece.boardId) ?? []
      group.push(outline(piece))
      accepted.set(piece.boardId, group)
    }
    const totals = metrics(
      data,
      occupied,
      (board, selected, { total, used, credit }) => {
        returnsByBoard[board.id] = selected
        usageByBoard[board.id] = { total, used, credit }
      },
      receipt ? (board) => accepted.get(board.id) ?? [] : undefined,
    )
    response = {
      boards,
      returnsByBoard,
      usageByBoard,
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
