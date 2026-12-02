import type { Rect } from './types'
interface Blank {
  id: string
  mat: string
  t: number
  w: number
  h: number
  slot?: string
}
interface Bin extends Blank {
  source: 'rack' | 'sheet'
  free: Rect[]
}
interface InputPart {
  name: string
  mat: string
  t: number
  w: number
  h: number
  q: number
  grain: boolean
}

// Sweep across the board. Coalesce matching free spans so each returned rectangle
// represents contiguous usable material, including clearance for the saw blade.
export function layoutRegions(
  board: { w: number; h: number; pieces?: Rect[] },
  kerf: number,
  transpose = false,
) {
  const swap = (r: Rect) => ({ x: r.y, y: r.x, w: r.h, h: r.w })
  const width = transpose ? board.h : board.w,
    height = transpose ? board.w : board.h
  const events = new Map<number, { interval: [number, number]; start: boolean }[]>([
    [0, []],
    [width, []],
  ])
  function event(x: number, interval: [number, number], start: boolean) {
    if (!events.has(x)) events.set(x, [])
    events.get(x)!.push({ interval, start })
  }
  for (const piece of board.pieces || []) {
    const p = transpose ? swap(piece) : piece
    const interval: [number, number] = [Math.max(0, p.y - kerf), Math.min(height, p.y + p.h + kerf)]
    event(Math.max(0, p.x - kerf), interval, true)
    event(Math.min(width, p.x + p.w + kerf), interval, false)
  }
  const xs = [...events.keys()].sort((a, b) => a - b)
  let previous = new Map<string, Rect>()
  const result: Rect[] = [],
    active = new Set<[number, number]>()
  for (let i = 0; i + 1 < xs.length; i++) {
    const x = xs[i],
      dx = xs[i + 1] - x
    for (const e of events.get(x)!) {
      if (e.start) active.add(e.interval)
      else active.delete(e.interval)
    }
    const next = new Map<string, Rect>()
    function gap(top: number, bottom: number) {
      if (bottom <= top) return
      const key = top + ':' + bottom
      let rect = previous.get(key)
      if (rect) rect.w += dx
      else {
        rect = { x, y: top, w: dx, h: bottom - top }
        result.push(rect)
      }
      next.set(key, rect)
    }
    let cursor = 0
    for (const [start, end] of [...active].sort((a, b) => a[0] - b[0])) {
      gap(cursor, start)
      cursor = Math.max(cursor, end)
    }
    gap(cursor, height)
    previous = next
  }
  return transpose ? result.map(swap) : result
}

export function estimate(
  parts: InputPart[],
  stock: Blank[],
  cfg: { w: number; h: number; k: number },
  onPlace: (b: Bin, p: Rect & { name: string; grain: boolean }, r: Rect) => void,
  pattern = 0,
) {
  const bins: Bin[] = [],
    used = new Set<string>(),
    missing: string[] = [],
    assign: { name: string; source: string }[] = [],
    groups = new Map<string, number>()
  function bin(item: Blank, source: Bin['source']): Bin {
    return { ...item, source, free: [{ x: 0, y: 0, w: item.w, h: item.h }] }
  }
  for (const item of stock) bins.push(bin(item, 'rack'))
  const weight = (p: InputPart) =>
    pattern === 1 ? p.w : pattern === 2 ? p.h : pattern === 3 ? -p.w * p.h : p.w * p.h
  const units = parts
    .flatMap((p) => Array<InputPart>(p.q).fill(p))
    .sort((a, b) => weight(b) - weight(a))
  for (const p of units) {
    function fit(b: Bin) {
      if (b.mat !== p.mat || b.t !== p.t) return null
      let best: { b: Bin; i: number; w: number; h: number; score: number } | null = null
      for (const [i, r] of b.free.entries())
        for (const [w, h] of orientations(p)) {
          const score = r.w * r.h - w * h
          if (w <= r.w && h <= r.h && (!best || score < best.score)) best = { b, i, w, h, score }
        }
      return best
    }
    let f: ReturnType<typeof fit> = null
    for (const b of bins) {
      const candidate = fit(b)
      if (
        candidate &&
        (!f ||
          (candidate.b.source === 'rack' && f.b.source === 'sheet') ||
          (candidate.b.source === f.b.source && candidate.score < f.score))
      )
        f = candidate
    }
    if (!f) {
      const b = bin(
        {
          id: 'Лист ' + (1 + bins.filter((x) => x.source === 'sheet').length),
          mat: p.mat,
          t: p.t,
          w: cfg.w,
          h: cfg.h,
        },
        'sheet',
      )
      f = fit(b)
      if (!f) {
        missing.push(p.name)
        continue
      }
      bins.push(b)
      const key = p.mat + ' · ' + p.t + ' мм'
      groups.set(key, (groups.get(key) || 0) + 1)
    }
    const { b, i, w, h } = f,
      r = b.free.splice(i, 1)[0]
    const right = { x: r.x + w + cfg.k, y: r.y, w: r.w - w - cfg.k, h: pattern === 4 ? r.h : h }
    const bottom = { x: r.x, y: r.y + h + cfg.k, w: pattern === 4 ? w : r.w, h: r.h - h - cfg.k }
    if (onPlace) onPlace(b, { name: p.name, grain: p.grain, x: r.x, y: r.y, w, h }, r)
    b.free.push(...[right, bottom].filter((s) => s.w > 0 && s.h > 0))
    if (b.source === 'rack') used.add(b.id)
    assign.push({ name: p.name, source: b.id })
  }
  const remaining = bins
    .filter((b) => b.source === 'sheet' || used.has(b.id))
    .flatMap((b) => b.free.map((rect) => remainingRectangle(b, b.source, rect)))
  return {
    sheets: bins.filter((b) => b.source === 'sheet').length,
    used: [...used],
    missing,
    assign,
    groups: [...groups],
    remaining,
  }
}

function remainingRectangle(board: Bin, source: Bin['source'], rect: Rect) {
  return { boardId: board.id, source, slot: board.slot, mat: board.mat, t: board.t, ...rect }
}

function orientations(part: InputPart): number[][] {
  return part.grain
    ? [[part.w, part.h]]
    : [
        [part.w, part.h],
        [part.h, part.w],
      ]
}
