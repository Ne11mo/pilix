import { useEffect, useMemo, useState } from 'react'
import CuttingWorker from './calculate.worker.ts?worker&inline'
import type { Calculation, CalculationInput } from './types'

const empty: Calculation = { boards: [] }

// Do not run a full page of nesting jobs at once when browsing the catalog.
const previews = new Set<() => void>()
let running = 0
function nextPreview() {
  const job = previews.values().next().value
  if (job && running < 2) {
    previews.delete(job)
    job()
  }
}

export function useCalculation(s: CalculationInput, enabled: boolean, preview = false) {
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
      inventory: s.source && !s.completed ? s.inventory : [],
      purchase: s.purchase,
      manualBase: s.manualBase,
      optimizedKey: s.optimizedKey,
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
      s.inventory,
      s.purchase,
      s.manualBase,
      s.optimizedKey,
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
    let active = false
    const release = () => {
      worker?.terminate()
      if (preview && active) {
        running--
        nextPreview()
      }
      active = false
    }
    const finish = (value: Calculation) => {
      if (!active) return
      store({ input, value })
      release()
    }
    const run = () => {
      active = true
      if (preview) running++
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
    }
    const timer = setTimeout(() => {
      if (!preview) return run()
      previews.add(run)
      nextPreview()
    }, 90)
    return () => {
      clearTimeout(timer)
      previews.delete(run)
      release()
    }
  }, [input, enabled, preview])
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
