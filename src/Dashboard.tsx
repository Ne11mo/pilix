import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  CircleCheck,
  LayoutGrid,
  List,
  Printer,
} from 'lucide-react'
import { Economy, type EconomyEdit } from './Economy'
import type { Calculation } from './types'
import { Drawing } from './Map'
import { BoardGallery, BoardRail, Distribution } from './Boards'
import {
  allSheets,
  BoardChooser,
  boardName,
  bySheet,
  partCount,
  percent,
  pieces,
  scraps,
  square,
  surface,
  WorkshopHeader,
  type NavProps,
} from './Workshop'

interface DashboardProps extends NavProps {
  calc: Calculation
  open: () => void
  finish: () => void
  edit: EconomyEdit
  page: number
  choose: (i: number) => void
  review: () => void
  enlarge: () => void
}

export function Dashboard({
  s,
  calc,
  open,
  finish,
  edit,
  page,
  choose,
  review,
  enlarge,
  ...nav
}: DashboardProps) {
  const { boards, actual, returnsByBoard: regions = {} } = calc
  const [whole, setWhole] = useState(true)
  const [gallery, setGallery] = useState(false)
  const count = boards.length
  const index = Math.max(0, Math.min(page, count - 1))
  const b = boards[index]
  const fromStock = boards.filter((b) => b.stock)
  const purchase = (s.source && s.purchase) || s
  const done = s.completed
  const legacy = done && !done.accepted
  const n = done?.returns.length ?? actual?.count ?? 0
  const totalArea = surface(Object.values(regions).flat())
  const usage = whole ? actual : b && calc.usageByBoard?.[b.id]
  const local = b ? (regions[b.id] ?? []) : []
  const stats = [
    ['Деталей', partCount(s)],
    [s.kind === 'Лист' ? 'Листов' : 'Заготовок', count],
    [legacy ? 'По расчёту' : 'С возвратом', actual && count ? percent(actual.eff) : '—'],
  ]
  const controls = { s, boards, index, choose, regions }
  return (
    <div className="home">
      <WorkshopHeader s={s} {...nav} />
      <main className="overview wrap">
        <div className="mainhead">
          <h1>{s.name}</h1>
          <span className="state">
            {done ? (
              <>
                <CircleCheck size={16} />
                Заказ завершён
              </>
            ) : (
              <>
                <i />В работе
              </>
            )}
          </span>
          <div className="spacer" />
          <button
            disabled={!count || !!calc.error}
            onClick={() => window.print()}
            title="Напечатать сводку и карты всех заготовок"
          >
            <Printer size={16} />
            Печать
          </button>
          {!done && (
            <button className="primary" disabled={!count || !!calc.error} onClick={finish}>
              Завершить заказ
            </button>
          )}
        </div>
        <div className="summaryBody">
          <div className="summaryFacts">
            <div className="totals">
              {stats.map(([name, value]) => (
                <div key={name}>
                  <small>{name}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <button
              className="returnBox plain"
              disabled={!count}
              onClick={done ? review : finish}
              aria-label={done ? 'Принято на склад' : 'Проверить остатки'}
            >
              <span>
                <strong>{done ? 'Принято на склад' : 'К возврату на склад'}</strong>
                <small>
                  {calc.error
                    ? 'Расчёт недоступен'
                    : actual || done
                      ? scraps(n) + (legacy ? '' : ' · ' + square(totalArea))
                      : 'Идёт расчёт…'}
                </small>
              </span>
              <span>
                {done ? 'Остатки' : 'Проверить'}
                <ArrowRight size={16} />
              </span>
            </button>
            <section className="purchase">
              <h2>{done ? 'Материал заказа' : 'Закупка материала'}</h2>
              <strong>{s.material}</strong>
              <small>
                {purchase.w} × {s.kind === 'Кругляк' ? 'Ø ' + purchase.h : purchase.h + ' × ' + s.t}{' '}
                мм
              </small>
              <dl>
                <dt title={fromStock.map((b) => b.id).join(', ')}>Со склада</dt>
                <dd>{fromStock.length} шт.</dd>
                <dt>{done ? 'Новый материал' : 'К закупке'}</dt>
                <dd>{count - fromStock.length} шт.</dd>
              </dl>
            </section>
            <Economy s={s} calc={calc} edit={edit} />
            <button className="factsLink plain" onClick={review} disabled={!count}>
              <List size={17} />
              Остатки {bySheet(s.kind)}
              <ChevronRight size={16} />
            </button>
          </div>
          <section className="summaryMap">
            <div className="sumtop">
              <h2>Карта раскроя</h2>
              <div className="spacer" />
              {count > 1 && (
                <>
                  <button className="plain" onClick={() => setGallery(true)}>
                    <LayoutGrid size={16} />
                    {allSheets(s.kind)}
                  </button>
                  <i className="divider" />
                </>
              )}
              <button className="plain link" onClick={open}>
                {done ? 'Просмотреть карты' : 'Открыть редактор'} <ArrowUpRight size={16} />
              </button>
            </div>
            {b ? (
              <>
                <button className="bigmap plain" aria-label="Увеличить карту" onClick={enlarge}>
                  <Drawing b={b} s={s} tone="summary" returns={local} labels />
                </button>
                <div className="below">
                  <BoardChooser
                    boards={boards}
                    kind={s.kind}
                    index={index}
                    choose={choose}
                    gallery={() => setGallery(true)}
                  />
                  <div className="spacer" />
                  <span>
                    {pieces(b.parts.length)} · {scraps(local.length)}
                  </span>
                  <span className="format">
                    {b.w} × {b.h} мм
                  </span>
                </div>
                {count > 1 && <BoardRail {...controls} />}
                {legacy && (
                  <p className="modeHint">
                    На карте и шкале показан автоподбор. Фактические номера сохранены в разделе
                    «Принято на склад».
                  </p>
                )}
                {usage && (
                  <section className="distribution">
                    <div className="sharehead">
                      <strong>Использование материала</strong>
                      <small>{square(usage.total, 2)}</small>
                      <div className="spacer" />
                      {count > 1 && (
                        <div className="seg">
                          <button aria-pressed={whole} onClick={() => setWhole(true)}>
                            Весь заказ
                          </button>
                          <button aria-pressed={!whole} onClick={() => setWhole(false)}>
                            {boardName(s.kind, b, index)}
                          </button>
                        </div>
                      )}
                    </div>
                    <Distribution
                      usage={usage}
                      count={whole ? partCount(s) : b.parts.length}
                      remnants={whole ? (actual?.count ?? 0) : local.length}
                    />
                  </section>
                )}
              </>
            ) : (
              <div className="noResults">
                {calc.error ? (
                  <p role="alert">{calc.error}</p>
                ) : s.parts.length ? (
                  'Расчёт карты…'
                ) : (
                  'Добавьте детали в редакторе'
                )}
              </div>
            )}
          </section>
        </div>
      </main>
      {gallery && <BoardGallery {...controls} close={() => setGallery(false)} />}
    </div>
  )
}
