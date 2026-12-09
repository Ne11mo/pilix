import { Economy } from './Economy'
import type { Calculation, ShopState } from './types'
import type { EconomyEdit } from './Economy'
import { Layers3, Printer, ArrowUpRight, Sun, Moon } from 'lucide-react'
import { Drawing } from './Map'
interface DashboardProps {
  s: ShopState
  calc: Calculation
  open: () => void
  dark: boolean
  toggle: () => void
  stock: () => void
  newOrder: () => void
  finish: () => void
  edit: EconomyEdit
  orders: () => void
  change?: (index: number) => void
}
export function Dashboard({
  s,
  calc,
  open,
  dark,
  toggle,
  stock,
  newOrder,
  finish,
  edit,
  orders,
}: DashboardProps) {
  const boards = calc.boards,
    count = boards.length,
    fromStock = boards.filter((b) => b.stock),
    purchase = (s.source && s.purchase) || s
  return (
    <div className="home">
      <header>
        <b className="brand">
          <Layers3 />
          Pilix
        </b>
        <button onClick={orders}>Все заказы</button>
        <div className="spacer" />
        <button onClick={newOrder}>Новый заказ</button>
        <button onClick={stock} title="Посмотреть размеры и ячейки остатков">
          Склад остатков
        </button>
        <button title="Сменить тему" aria-label="Сменить тему" onClick={toggle}>
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </header>
      <section className="overview">
        <div className="summaryHead">
          <div>
            <p>{s.completed ? 'Заказ завершён' : 'Заказ мастерской'}</p>
            <h1>{s.name}</h1>
          </div>
          <div className="orderActions">
            {!s.completed && (
              <button className="primary" disabled={!count || !!calc.error} onClick={finish}>
                Завершить заказ
              </button>
            )}
            <button
              disabled={!count || !!calc.error}
              onClick={() => window.print()}
              title="Напечатать сводку и карты всех заготовок"
            >
              <Printer size={16} />
              Печать
            </button>
          </div>
        </div>
        <div className="overviewGrid">
          <div>
            <div className="totals">
              {[
                ['Деталей', s.parts.reduce((n, p) => n + (+p.q || 0), 0)],
                ['Заготовок', count],
                ['С возвратом', count ? (100 * (calc.actual?.eff || 0)).toFixed(1) + '%' : '—'],
              ].map(([l, v]) => (
                <div key={l}>
                  <small>{l}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            <div className="returnStrip dashboardReturn">
              <div>
                <strong>{s.completed ? 'Принято на склад' : 'К возврату на склад'}</strong>
                <small>
                  {s.completed
                    ? s.completed.returns.length + ' шт.'
                    : calc.actual
                      ? calc.actual.count + ' шт. по раскладке'
                      : calc.error
                        ? 'Расчёт недоступен'
                        : 'Идёт расчёт…'}
                </small>
              </div>
              {!s.completed && (
                <button disabled={!count} onClick={finish}>
                  Проверить остатки
                </button>
              )}
            </div>
            <section className="purchase">
              <h2>Закупка материала</h2>
              {calc.error ? (
                <p role="alert">{calc.error}</p>
              ) : (
                <>
                  <p>
                    {s.material} · {purchase.w} × {purchase.h} × {s.kind === 'Кругляк' ? s.h : s.t}{' '}
                    мм
                  </p>
                  <dl>
                    <dt title={fromStock.map((b) => b.id).join(', ')}>Со склада</dt>
                    <dd>{fromStock.length} шт.</dd>
                    <dt>К закупке</dt>
                    <dd>{count - fromStock.length} шт.</dd>
                  </dl>
                </>
              )}
            </section>
          </div>
          <button
            className="entry"
            aria-label={
              s.completed ? 'Карта завершённого заказа' : 'Расчет оптимального расположения'
            }
            onClick={open}
            title="Выбрать заготовку, добавить детали или изменить карту"
          >
            {boards[0] && (
              <Drawing s={{ ...s, w: boards[0].w, h: boards[0].h }} b={boards[0]} mini />
            )}
            <span>
              {s.completed ? 'Просмотреть карты' : 'Расчет оптимального расположения'}{' '}
              <ArrowUpRight size={18} />
            </span>
          </button>
        </div>
        <Economy s={s} calc={calc} edit={edit} />
      </section>
    </div>
  )
}
