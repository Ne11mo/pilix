import type { Order, ShopState } from './types'
import { errorMessage } from './types'
import React, { useState } from 'react'
import {
  Archive,
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
  Trash2,
  ArrowRight,
  ClipboardList,
  Layers3,
} from 'lucide-react'
import { Drawing } from './Map'
import { useCalculation } from './useCalculation'
import {
  WorkshopHeader,
  SearchBox,
  Pager,
  partCount,
  pieces,
  sheets,
  scraps,
  matches,
  type NavProps,
} from './Workshop'
import { checkedName, listOrders, nextOrderName } from './session'

export function ConfirmRemoval({
  title,
  children,
  confirm,
  cancel,
}: {
  title: string
  children: React.ReactNode
  confirm: () => Promise<void>
  cancel: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await confirm()
    } catch (reason) {
      setError(errorMessage(reason))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <h2>{title}</h2>
      {children}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" onClick={cancel}>
          Отмена
        </button>
        <button
          type="submit"
          autoFocus
          data-confirm-removal
          disabled={busy}
          title="Подтвердить удаление (Enter)"
        >
          Удалить
        </button>
      </footer>
    </form>
  )
}

export function NewOrderForm({
  session,
  create,
}: {
  session: ShopState
  create: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(() => nextOrderName(session))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await create(name)
    } catch (reason) {
      setError(errorMessage(reason))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <h2>Новый заказ</h2>
      <label>
        Название заказа
        <input
          name="name"
          autoFocus
          required
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setError('')
          }}
          aria-invalid={!!error}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button className="primary" disabled={busy}>
          Создать заказ
        </button>
      </footer>
    </form>
  )
}

export function OrderNameInput({
  session,
  rename,
  notify,
}: {
  session: ShopState
  rename: (name: string) => void
  notify: (msg: string) => void
}) {
  function validate(input: HTMLInputElement) {
    try {
      checkedName(session, input.value, session)
      input.setCustomValidity('')
    } catch (error) {
      input.setCustomValidity(errorMessage(error))
    }
  }
  function save(event: React.FocusEvent<HTMLInputElement>) {
    const input = event.currentTarget
    if (input.value === session.name) return
    try {
      const name = checkedName(session, input.value, session)
      rename(name)
      input.value = name
    } catch (error) {
      input.value = session.name
      notify(errorMessage(error))
    }
    input.setCustomValidity('')
  }
  return (
    <input
      className="project"
      aria-label="Название проекта"
      defaultValue={session.name}
      onBlur={save}
      onChange={(event) => {
        validate(event.currentTarget)
        if (event.currentTarget.validationMessage) notify(event.currentTarget.validationMessage)
        else notify('')
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.currentTarget.value = session.name
          event.currentTarget.setCustomValidity('')
          notify('')
          event.currentTarget.blur()
        }
        if (event.key === 'Enter' && event.currentTarget.reportValidity())
          event.currentTarget.blur()
      }}
    />
  )
}

type OrderActions = {
  open: (order: Order, target: 'map' | 'summary' | 'review') => void
  remove: (order: Order) => void
}

function OrderEntry({
  order,
  inventory,
  open,
  remove,
  grid,
}: OrderActions & { order: Order; inventory: ShopState['inventory']; grid: boolean }) {
  const count = partCount(order)
  const { calc, busy } = useCalculation({ ...order, inventory }, !!count, true)
  const boards = calc.boards.filter((b) => b.parts.length)
  const board = boards[0]
  const done = !!order.completed
  const material =
    order.material + ' · ' + (order.kind === 'Кругляк' ? 'Ø ' + order.h : order.t) + ' мм'
  const chart = board ? (
    <Drawing
      s={{ ...order, inventory }}
      b={board}
      mini
      tone="summary"
      returns={calc.returnsByBoard?.[board.id]}
    />
  ) : (
    <span className="pendingMap" title={calc.error}>
      <Layers3 size={24} />
      {busy ? 'Расчёт карты…' : calc.error ? 'Проверьте размеры' : 'Добавьте детали'}
    </span>
  )
  const countRem = order.completed?.returns.length ?? calc.actual?.count
  const returned = (
    <button
      className="plain toRemnants"
      onClick={() => open(order, 'review')}
      disabled={busy || !board}
      title="Посмотреть остатки заказа"
    >
      <i className="hatch" />
      {countRem == null ? (busy ? 'Расчёт…' : 'Нет остатков') : scraps(countRem)}
    </button>
  )
  const actions = (
    <div className="orderTools">
      {!done && (
        <button
          className="icon"
          aria-label={'Сводка заказа «' + order.name + '»'}
          title="Сводка заказа"
          onClick={() => open(order, 'summary')}
        >
          <ClipboardList size={16} />
        </button>
      )}
      <button
        className="icon delete"
        title={'Удалить заказ «' + order.name + '»'}
        aria-label={'Удалить заказ «' + order.name + '»'}
        onClick={() => remove(order)}
      >
        <Trash2 size={16} />
      </button>
    </div>
  )
  const start = () => open(order, done ? 'summary' : 'map')
  if (!grid)
    return (
      <article className="orderLine">
        <button className="plain orderRow" onClick={start}>
          <span className="tinyMap">{chart}</span>
          <strong>{order.name}</strong>
        </button>
        <span>{material}</span>
        <span>{count}</span>
        <span>{busy ? '…' : boards.length}</span>
        {returned}
        <button className="plain link continue" onClick={start}>
          {done ? 'Просмотреть' : 'Продолжить'}
          <ArrowRight size={16} />
        </button>
        {actions}
      </article>
    )
  return (
    <article className="orderCard">
      <button
        className="orderRow plain"
        onClick={start}
        title={done ? 'Просмотреть заказ' : 'Открыть редактор'}
      >
        <span className="cardMap">{chart}</span>
        <strong title={order.name}>{order.name}</strong>
        <small title={material}>{material}</small>
      </button>
      {actions}
      <div className="cardInfo">
        <span>{pieces(count)}</span>
        <i className="divider" />
        <span>{busy ? '…' : sheets(boards.length, order.kind)}</span>
        <div className="spacer" />
        {returned}
      </div>
    </article>
  )
}

export function Orders({
  s,
  open,
  create,
  stock,
  remove,
  dark,
  toggle,
}: OrderActions &
  Pick<NavProps, 's' | 'dark' | 'toggle'> & {
    create: () => void
    stock: () => void
  }) {
  const all = listOrders(s)
  const [archived, archive] = useState(false)
  const [query, search] = useState('')
  const [grid, setGrid] = useState(true)
  const [page, go] = useState(0)
  const found = all.filter((o) => matches(o.name + ' ' + o.material, query))
  const list = found.filter((o) => !!o.completed === archived)
  const per = grid ? 6 : 9
  const current = Math.min(page, Math.max(0, Math.ceil(list.length / per) - 1))
  function reset() {
    go(0)
    archive(false)
    search('')
  }
  return (
    <div className="home ordersPage">
      <WorkshopHeader s={s} stock={stock} orders={reset} dark={dark} toggle={toggle} />
      <main className="catalog wrap">
        <div className="mainhead">
          <h1>Все заказы</h1>
          <div className="spacer" />
          <SearchBox
            value={query}
            placeholder="Поиск по заказам"
            change={(v) => {
              go(0)
              search(v)
            }}
          />
          <button className="primary" onClick={create}>
            <Plus size={17} />
            Новый заказ
          </button>
        </div>
        <div className="orderTabs">
          <button
            className="plain"
            aria-pressed={!archived}
            onClick={() => {
              go(0)
              archive(false)
            }}
          >
            <FolderOpen size={17} />В работе{' '}
            <small>{found.filter((o) => !o.completed).length}</small>
          </button>
          <button
            className="plain"
            aria-pressed={archived}
            onClick={() => {
              go(0)
              archive(true)
            }}
          >
            <Archive size={17} />
            Архив заказов <small>{found.filter((o) => o.completed).length}</small>
          </button>
          <div className="spacer" />
          <div className="seg">
            <button
              className="icon"
              aria-label="Карточки"
              title="Карточки"
              aria-pressed={grid}
              onClick={() => {
                go(0)
                setGrid(true)
              }}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              className="icon"
              aria-label="Список"
              title="Список"
              aria-pressed={!grid}
              onClick={() => {
                go(0)
                setGrid(false)
              }}
            >
              <List size={18} />
            </button>
          </div>
        </div>
        {list.length ? (
          <section
            className={(archived ? 'archived' : 'working') + (grid ? ' orderCards' : ' orderLines')}
          >
            {!grid && (
              <div className="orderLine colHead">
                <span>Заказ</span>
                <span>Материал</span>
                <span>Деталей</span>
                <span>Заготовок</span>
                <span>Остатки</span>
              </div>
            )}
            {list.slice(current * per, (current + 1) * per).map((order) => (
              <OrderEntry
                key={order.name}
                order={order}
                inventory={s.inventory}
                open={open}
                remove={remove}
                grid={grid}
              />
            ))}
          </section>
        ) : (
          <div className="noResults">
            {query
              ? 'Нет подходящих заказов.'
              : archived
                ? 'Здесь появятся завершённые заказы.'
                : 'Открытых заказов нет.'}
            {query && (
              <button className="plain link" onClick={() => search('')}>
                Очистить поиск
              </button>
            )}
          </div>
        )}
        <Pager page={current} per={per} total={list.length} go={go} />
      </main>
    </div>
  )
}
