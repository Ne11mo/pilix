import { useEffect, useMemo, useState } from 'react'
import CuttingWorker from './calculate.worker.ts?worker&inline'
import type { Calculation, CalculationInput } from './types'

const empty: Calculation = { boards: [] }

export function useCalculation(s: CalculationInput, enabled: boolean) {
  const stock = s.inventory.find((item) => item.id === s.source)
  const input = useMemo<CalculationInput>(
    () => ({
      kind: s.kind,
      w: s.w,
      h: s.h,
      t: s.t,
      k: s.k,
      m: s.m,
      parts: s.parts,
      material: s.material,
      source: s.source,
      inventory: stock ? [stock] : [],
      purchase: s.purchase,
      manualBase: s.manualBase,
      positions: s.positions,
      completed: s.completed,
      returnPercent: s.returnPercent,
      minRemnant: s.minRemnant,
    }),
    [
      s.kind,
      s.w,
      s.h,
      s.t,
      s.k,
      s.m,
      s.parts,
      s.material,
      s.source,
      stock,
      s.purchase,
      s.manualBase,
      s.positions,
      s.completed,
      s.returnPercent,
      s.minRemnant,
    ],
  )
  const [result, store] = useState<{ input: CalculationInput; value: Calculation }>()
  useEffect(() => {
    if (!enabled) return
    let worker: Worker | undefined
    const finish = (value: Calculation) => {
      store({ input, value })
      worker?.terminate()
    }
    const timer = setTimeout(() => {
      try {
        worker = new CuttingWorker()
        worker.onmessage = (e: MessageEvent<Calculation>) => finish(e.data)
        worker.onerror = () =>
          finish({ boards: [], error: 'Не удалось запустить расчёт. Обновите страницу.' })
        worker.postMessage(input)
      } catch (error) {
        finish({
          boards: [],
          error: error instanceof Error ? error.message : 'Ошибка запуска расчёта.',
        })
      }
    }, 90)
    return () => {
      clearTimeout(timer)
      worker?.terminate()
    }
  }, [input, enabled])
  const value = input === result?.input ? result.value : empty
  const actual = value.actual
  const calc = actual
    ? {
        ...value,
        actual: {
          ...actual,
          cost:
            ((actual.total - (actual.credit * (s.returnPercent ?? 70)) / 100) / 1e6) *
            (s.price || 0),
        },
      }
    : value
  return { busy: enabled && value === empty, calc }
}
