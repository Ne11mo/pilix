import { edgeLength } from './edgeMeasure'
import { editorLayout } from './model'
import { metrics } from './contours'
import type { Calculation, CalculationInput } from './types'

self.onmessage = ({ data }: MessageEvent<CalculationInput>) => {
  let response: Calculation
  try {
    const boards = editorLayout(data)
    response = {
      boards,
      actual: {
        ...metrics(
          data,
          boards.filter((b) => b.parts.length),
        ),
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
