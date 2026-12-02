import { sample, blank } from './model'
export const storageKey = 'pilix-orders-v2'
const stockDemo = [
  { id: 'О-001', mat: 'ЛДСП · Дуб', kind: 'Лист', w: 1250, h: 320, t: 18, slot: 'А-02' },
  { id: 'О-002', mat: 'МДФ · Белый', kind: 'Лист', w: 820, h: 440, t: 18, slot: 'Б-01' },
]
export function load() {
  const current = JSON.parse(localStorage.getItem(storageKey) || 'null')
  if (current) return current
  const old = JSON.parse(localStorage.getItem('stellazh-mvp-1') || 'null'),
    editor = JSON.parse(localStorage.getItem('pilix-workbench-v1') || 'null')
  const projects = []
  if (old?.parts?.length) {
    const groups = new Map()
    for (const p of old.parts) {
      const id = JSON.stringify([p.mat, p.t])
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push({ ...blank(), ...p, rotate: !p.grain })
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
export function listOrders(session) {
  return session.parts ? [session, ...session.projects] : session.projects
}

function cleanName(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/gu, ' ')
}

function nameKey(value) {
  return cleanName(value).toLocaleLowerCase('ru-RU')
}

export function checkedName(session, value, current = null) {
  const name = cleanName(value)
  if (!name) throw Error('Введите название заказа.')
  if (
    listOrders(session).some((order) => order !== current && nameKey(order.name) === nameKey(name))
  ) {
    throw Error('Заказ с таким названием уже есть. Введите другое название.')
  }
  return name
}

export function nextOrderName(session) {
  const taken = new Set(listOrders(session).map((order) => nameKey(order.name)))
  const base = 'Новый заказ'
  let name = base
  for (let number = 2; taken.has(nameKey(name)); number++) name = `${base} ${number}`
  return name
}

export function changeProject(s, index) {
  const { inventory, projects, ...current } = s
  return {
    ...projects[index],
    inventory,
    projects: [...projects.filter((_, i) => i !== index), current],
  }
}

export function fresh(prev, value) {
  const name = checkedName(prev, value)
  const { inventory, projects, ...old } = prev
  return {
    ...sample,
    name,
    parts: [],
    inventory,
    projects: prev.parts ? [old, ...projects] : projects,
  }
}

export function deleteOrder(session, order) {
  const { inventory, projects } = session
  if (order === session && session.parts) {
    const [next, ...rest] = projects
    return { ...next, inventory, projects: rest }
  }
  if (!projects.includes(order)) throw Error('Список заказов изменился. Откройте его снова.')
  return { ...session, projects: projects.filter((item) => item !== order) }
}

function releaseSource(order, ids) {
  if (order.completed || !ids.has(order.source)) return order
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

export function deleteRemnant(session, item) {
  if (!session.inventory.includes(item)) throw Error('Остаток изменился. Проверьте его на складе.')
  const ids = new Set([item.id])
  return {
    ...releaseSource(session, ids),
    inventory: session.inventory.filter((other) => other !== item),
    projects: session.projects.map((order) => releaseSource(order, ids)),
  }
}

export function finishOrder(s, boards, returns) {
  if (s.completed || !boards.length)
    throw Error('Для завершения нужен открытый заказ с рассчитанной картой.')
  const consumed = new Set(boards.filter((b) => b.stock).map((b) => b.id))
  return {
    ...s,
    completed: { at: new Date().toISOString(), boards: boards, returns: returns.map((r) => r.id) },
    inventory: [...s.inventory.filter((i) => !consumed.has(i.id)), ...returns],
    projects: s.projects.map((order) => releaseSource(order, consumed)),
  }
}
