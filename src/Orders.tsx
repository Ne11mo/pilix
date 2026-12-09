import type { Order, ShopState } from './types'
import { errorMessage } from './types'
import React, { useState } from 'react'
import { Archive, FolderOpen, Layers3, Plus, Trash2 } from 'lucide-react'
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
        <button type="submit" autoFocus data-confirm-removal disabled={busy} title="Подтвердить удаление (Enter)">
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

export function Orders({
  s,
  open,
  create,
  stock,
  remove,
}: {
  s: ShopState
  open: (i: number) => void
  create: () => void
  stock: () => void
  remove: (order: Order) => void
}) {
  const all = listOrders(s)
  return (
    <div className="home ordersPage">
      <header>
        <b className="brand">
          <Layers3 />
          Pilix
        </b>
        <span>Заказы мастерской</span>
        <div className="spacer" />
        <button onClick={stock}>Склад остатков</button>
      </header>
      <main className="overview">
        <div className="summaryHead">
          <h1>Заказы</h1>
          <button className="primary" onClick={create}>
            <Plus size={16} />
            Новый заказ
          </button>
        </div>
        {[false, true].map((done) => (
          <section className={'orderGroup ' + (done ? 'archived' : 'working')} key={Number(done)}>
            <h2>
              {done ? <Archive size={18} /> : <FolderOpen size={18} />}{' '}
              {done ? 'Архив заказов' : 'В работе'}
            </h2>
            {all.map(
              (order, index) =>
                !!order.completed === done && (
                  <div className="stockRow" key={index}>
                    <button onClick={() => open(index - 1)} className="orderRow">
                      <span>
                        <strong>{order.name}</strong>
                        <small>
                          {order.material} · {order.t} мм ·{' '}
                          {order.parts.reduce((n, r) => n + Number(r.q || 0), 0)} дет.
                        </small>
                      </span>
                      <span>{done ? 'Просмотреть' : 'Продолжить'}</span>
                    </button>
                    <button
                      className="icon"
                      title={'Удалить заказ «' + order.name + '»'}
                      aria-label={'Удалить заказ «' + order.name + '»'}
                      onClick={() => remove(order)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ),
            )}
            {!all.some((order) => !!order.completed === done) && (
              <p>{done ? 'Здесь появятся завершённые заказы.' : 'Открытых заказов нет.'}</p>
            )}
          </section>
        ))}
      </main>
    </div>
  )
}
