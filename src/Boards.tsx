import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Warehouse } from 'lucide-react'
import type { Board, Calculation, Metrics, Paths, ReturnContours, ShopState } from './types'
import { area, bounds, outline } from './contours'
import { Drawing, type MapStyle } from './Map'
import { millimeters as mm } from './Measures'
import {
  Panel,
  allSheets,
  boardName,
  bySheet,
  percent,
  pieces,
  scraps,
  sheets,
  square,
  surface,
} from './Workshop'

type BoardProps = {
  s: ShopState
  boards: Board[]
  index: number
  choose: (i: number) => void
  regions?: ReturnContours
}

// Mount complex SVGs only when their tiles approach the visible part of the strip.
function Thumbnail({
  s,
  b,
  regions,
  tone,
  active,
  lazy,
}: {
  s: ShopState
  b: Board
  regions?: Paths[]
  tone: MapStyle
  active?: string | null
  lazy: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [visible, show] = useState(!lazy)
  useEffect(() => {
    if (!lazy) return
    const observer = new IntersectionObserver(([entry]) => show(entry.isIntersecting), {
      rootMargin: '160px',
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [lazy])
  return (
    <span ref={ref} className="thumb">
      {(visible || !lazy) && (
        <Drawing s={s} b={b} returns={regions} tone={tone} mini active={active} />
      )}
    </span>
  )
}

export function BoardRail({
  s,
  boards,
  index,
  choose,
  regions,
  tone = 'summary',
  active,
  disabled,
  counts,
}: BoardProps & {
  tone?: MapStyle
  active?: string | null
  disabled?: boolean
  counts?: number[]
}) {
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rail.current
    const tile = el?.children[index] as HTMLElement | undefined
    if (!el || !tile) return
    const reveal = () => {
      if (tile.offsetLeft < el.scrollLeft) el.scrollLeft = tile.offsetLeft
      else if (tile.offsetLeft + tile.offsetWidth > el.scrollLeft + el.clientWidth)
        el.scrollLeft = tile.offsetLeft + tile.offsetWidth - el.clientWidth
    }
    reveal()
    const resize = new ResizeObserver(reveal)
    resize.observe(el)
    resize.observe(tile)
    return () => resize.disconnect()
  }, [index, boards.length])
  return (
    <div ref={rail} className={'sheetbar rail-' + tone} aria-label="Заготовки заказа">
      {boards.map((b, i) => (
        <button
          type="button"
          aria-pressed={i === index}
          disabled={disabled}
          key={b.id}
          onClick={() => choose(i)}
        >
          <Thumbnail
            s={s}
            b={b}
            regions={regions?.[b.id]}
            tone={tone}
            active={active}
            lazy={boards.length > 12}
          />
          <span>
            <strong>{boardName(s.kind, b, i)}</strong>
            <small>
              {counts
                ? 'Выбрано ' + (regions?.[b.id]?.length ?? 0) + ' из ' + counts[i]
                : pieces(b.parts.length)}
            </small>
          </span>
        </button>
      ))}
    </div>
  )
}

export function BoardGallery({
  s,
  boards,
  index,
  choose,
  regions,
  close,
}: BoardProps & { close: () => void }) {
  return (
    <Panel title={allSheets(s.kind)} close={close} wide>
      <div className="gallery">
        {boards.map((b, i) => (
          <button
            key={b.id}
            aria-pressed={index === i}
            onClick={() => {
              choose(i)
              close()
            }}
          >
            <Thumbnail
              s={s}
              b={b}
              regions={regions?.[b.id]}
              tone="summary"
              lazy={boards.length > 9}
            />
            <strong>{boardName(s.kind, b, i)}</strong>
            <small>
              {pieces(b.parts.length)} · {scraps(regions?.[b.id]?.length ?? 0)}
            </small>
          </button>
        ))}
      </div>
    </Panel>
  )
}

export function Distribution({
  usage,
  count,
  remnants,
}: {
  usage: Pick<Metrics, 'total' | 'used' | 'credit'>
  count: number
  remnants: number
}) {
  const { used, total, credit } = usage
  const p = total ? Math.min(1, used / total) : 0,
    r = total ? Math.max(0, Math.min(1 - p, credit / total)) : 0
  return (
    <>
      <div className="bar" aria-hidden="true">
        <i style={{ width: p * 100 + '%' }} />
        <i className="hatch" style={{ width: r * 100 + '%' }} />
      </div>
      <div className="usageKey">
        <span>
          <i />
          {pieces(count)} <b>{percent(p)}</b>
        </span>
        <span title="Доля полезной площади возврата">
          <i className="hatch" />
          {scraps(remnants)} <b>{percent(r)}</b>
        </span>
        <span>
          <i />
          Потери <b>{percent(Math.max(0, 1 - p - r))}</b>
        </span>
      </div>
    </>
  )
}

export function ReturnReview({
  s,
  calc,
  close,
  action,
  choose,
}: {
  s: ShopState
  calc: Calculation
  close: () => void
  action: () => void
  choose: (i: number) => void
}) {
  const { boards, returnsByBoard = {} } = calc
  const done = s.completed,
    archived = done?.accepted
  const stock = new Map(s.inventory.map((item) => [item.id, item]))
  const total = done?.returns.length ?? calc.actual?.count ?? 0
  const regions = boards.map((b) => returnsByBoard[b.id] ?? [])
  const title = done ? 'Принято на склад' : 'Остатки ' + bySheet(s.kind)
  if (!boards.length)
    return (
      <Panel title={title} close={close}>
        {calc.error ? <p role="alert">{calc.error}</p> : <p role="status">Расчёт остатков…</p>}
      </Panel>
    )
  return (
    <Panel title={title} close={close}>
      <div className="reviewHead">
        <strong>{s.name}</strong>
        <small>
          {sheets(boards.length, s.kind)} · {scraps(total)}
          {(!done || archived) && ' · ' + square(surface(regions.flat()))}
        </small>
      </div>
      {done && !archived ? (
        <>
          <p>
            В этом заказе сохранились только номера остатков. Размеры и ячейки показаны по текущим
            данным склада.
          </p>
          {done.returns.map((id) => {
            const item = stock.get(id)
            return (
              <div key={id} className="reviewItem">
                <b>{id}</b>
                <span>
                  {item ? mm(item.w) + ' × ' + mm(item.h) + ' мм · ' + item.slot : 'Нет на складе'}
                </span>
                {item && square(area(outline(item)))}
              </div>
            )
          })}
        </>
      ) : (
        boards.map((b, i) => {
          const saved = archived?.filter((piece) => piece.boardId === b.id)
          return (
            <section className="reviewBlock" key={b.id}>
              <button
                className="plain"
                onClick={() => {
                  choose(i)
                  close()
                }}
              >
                <strong>{boardName(s.kind, b, i)}</strong>
                <small>{scraps(regions[i].length)}</small>
                <ArrowRight size={16} />
              </button>
              {regions[i].map((r, n) => {
                const { w, h } = bounds(r),
                  item = saved?.[n]
                return (
                  <div className="reviewItem" key={n}>
                    <i className="hatch" />
                    <span>
                      {mm(w)} × {mm(h)} мм
                      {item && (
                        <small>
                          {item.id} · при приёмке {item.slot} ·{' '}
                          {stock.has(item.id) ? 'на складе' : 'нет на складе'}
                        </small>
                      )}
                    </span>
                    <b>{square(area(r))}</b>
                  </div>
                )
              })}
            </section>
          )
        })
      )}
      <footer>
        <button onClick={close}>Закрыть</button>
        <button className="primary" onClick={action}>
          {done ? (
            <>
              <Warehouse size={16} />
              Открыть склад
            </>
          ) : (
            <>
              Проверить остатки <ArrowRight size={16} />
            </>
          )}
        </button>
      </footer>
    </Panel>
  )
}
