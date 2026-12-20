import type { AcceptedPiece, Board, Order, Part, ShopState, Stock } from './types'
type LegacyRow = Partial<Part> & { mat: string; t: number; grain?: boolean }
interface LegacySession {
  parts?: LegacyRow[]
  cfg?: Partial<Pick<Order, 'w' | 'h' | 'k' | 'm'>>
  name: string
  stock?: Stock[]
  status?: string
  snapshot?: { used: string[] }
}
import { sample, blank } from './model'
import { layoutKey } from './manualRotation'
import { syncStock } from './stockModes'
export const storageKey = 'pilix-orders-v2'
const stockDemo: Stock[] = [
  { id: 'О-001', mat: 'ЛДСП · Дуб', kind: 'Лист', w: 1250, h: 320, t: 18, slot: 'А-02' },
  { id: 'О-002', mat: 'МДФ · Белый', kind: 'Лист', w: 820, h: 440, t: 18, slot: 'Б-01' },
]
// The previous catalog represented an empty order list with only inventory/projects.
export function readSession(json: string): ShopState {
  const data: ShopState = JSON.parse(json)
  const current: ShopState = Array.isArray(data.parts)
    ? data
    : { ...sample, ...data, parts: [], emptyCatalog: true }
  const items = new Map(current.inventory.map((item) => [item.id, item]))
  const sync = <T extends Order>(order: T) => {
    const synced = syncStock(order, order.source ? items.get(order.source) : undefined)
    if (synced.optimizedKey !== undefined) return synced
    // Drag coordinates from earlier versions refer to the optimized map.
    const optimizedKey = Object.keys(synced.positions || {}).length
      ? layoutKey({ ...synced, inventory: current.inventory })
      : ''
    return { ...synced, optimizedKey }
  }
  return { ...sync(current), projects: current.projects.map(sync) }
}
export function load(): ShopState {
  const current = localStorage.getItem(storageKey)
  if (current && current !== 'null') return readSession(current)
  const old: LegacySession | null = JSON.parse(localStorage.getItem('stellazh-mvp-1') || 'null'),
    editor: Order | null = JSON.parse(localStorage.getItem('pilix-workbench-v1') || 'null')
  const projects: Order[] = []
  if (old?.parts?.length) {
    const groups = new Map<string, (Part & { mat: string; t: number })[]>()
    for (const p of old.parts) {
      const id = JSON.stringify([p.mat, p.t])
      if (!groups.has(id)) groups.set(id, [])
      groups
        .get(id)!
        .push({ ...blank(), ...p, shape: p.shape ?? 'Прямоугольник', rotate: !p.grain })
    }
    for (const group of groups.values())
      projects.push({
        ...sample,
        name: old.name,
        kind: 'Лист',
        material: group[0].mat,
        t: group[0].t,
        ...old.cfg,
        m: 0,
        parts: group,
      })
  }
  const project = editor || projects.shift() || sample
  const inventory = (old?.stock || stockDemo).map((item) => ({
    ...item,
    kind: item.kind || 'Лист',
    reserved: old?.status === 'reserved' && old?.snapshot?.used?.includes(item.id),
  }))
  return { ...project, inventory, projects }
}
export function listOrders(session: ShopState): Order[] {
  return !session.emptyCatalog ? [session, ...session.projects] : session.projects
}

function cleanName(value: string) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/gu, ' ')
}

function nameKey(value: string) {
  return cleanName(value).toLocaleLowerCase('ru-RU')
}

export function checkedName(session: ShopState, value: string, current: Order | null = null) {
  const name = cleanName(value)
  if (!name) throw Error('Введите название заказа.')
  if (
    listOrders(session).some((order) => order !== current && nameKey(order.name) === nameKey(name))
  ) {
    throw Error('Заказ с таким названием уже есть. Введите другое название.')
  }
  return name
}

export function nextOrderName(session: ShopState) {
  const taken = new Set(listOrders(session).map((order) => nameKey(order.name)))
  const base = 'Новый заказ'
  let name = base
  for (let number = 2; taken.has(nameKey(name)); number++) name = `${base} ${number}`
  return name
}

export function changeProject(s: ShopState, index: number): ShopState {
  const { inventory, projects, ...current } = s
  return {
    ...projects[index],
    inventory,
    projects: [...projects.filter((_, i) => i !== index), current],
  }
}

export function fresh(prev: ShopState, value: string): ShopState {
  const name = checkedName(prev, value)
  const { inventory, projects, ...old } = prev
  return {
    ...sample,
    name,
    parts: [],
    inventory,
    projects: !prev.emptyCatalog ? [old, ...projects] : projects,
  }
}

export function deleteOrder(session: ShopState, order: Order): ShopState {
  const { inventory, projects } = session
  if (order === session && !session.emptyCatalog) {
    const [next, ...rest] = projects
    return next
      ? { ...next, inventory, projects: rest }
      : { ...sample, parts: [], inventory, projects: [], emptyCatalog: true }
  }
  if (!projects.includes(order)) throw Error('Список заказов изменился. Откройте его снова.')
  return { ...session, projects: projects.filter((item) => item !== order) }
}

function releaseSource<T extends Order>(order: T, ids: Set<string>): T {
  if (order.completed || !order.source || !ids.has(order.source)) return order
  const format = order.blankFormats?.[order.kind]
  return {
    ...order,
    source: null,
    purchase: null,
    positions: {},
    manualBase: null,
    w: order.purchase?.w ?? format?.[0] ?? order.w,
    h: order.purchase?.h ?? format?.[1] ?? order.h,
  }
}

export function deleteRemnant(session: ShopState, item: Stock): ShopState {
  if (!session.inventory.includes(item)) throw Error('Остаток изменился. Проверьте его на складе.')
  const ids = new Set([item.id])
  return {
    ...releaseSource(session, ids),
    inventory: session.inventory.filter((other) => other !== item),
    projects: session.projects.map((order) => releaseSource(order, ids)),
  }
}

export function finishOrder(
  s: ShopState,
  boards: Board[],
  returns: Stock[],
  accepted?: AcceptedPiece[],
): ShopState {
  if (s.emptyCatalog || s.completed || !boards.length)
    throw Error('Для завершения нужен открытый заказ с рассчитанной картой.')
  const consumed = new Set(boards.filter((b) => b.stock).map((b) => b.id))
  const available = new Set(s.inventory.filter((item) => !item.reserved).map((item) => item.id))
  for (const id of consumed) {
    if (!available.has(id)) throw Error('Остаток ' + id + ' недоступен. Пересчитайте заказ.')
  }
  return {
    ...s,
    completed: {
      at: new Date().toISOString(),
      boards,
      returns: returns.map((r) => r.id),
      accepted,
    },
    inventory: [...s.inventory.filter((i) => !consumed.has(i.id)), ...returns],
    projects: s.projects.map((order) => releaseSource(order, consumed)),
  }
}
