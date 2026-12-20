import { useEffect, useLayoutEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Ruler } from 'lucide-react'
import type { Paths } from './types'
import { signed } from './contours'
import { millimeters } from './Measures'

export function edgeOptions(rim: Paths) {
  const orientation = signed(rim[0])
  return rim.flatMap((ring, i) => {
    const name = (signed(ring) * orientation < 0 ? 'Вырез ' : 'Контур ') + (i + 1)
    return ring.map(([x, y], j) => {
      const [u, v] = ring[(j + 1) % ring.length]
      const length = Math.hypot(u - x, v - y)
      return {
        key: i + '/' + j,
        title: name + ' · сторона ' + (j + 1),
        size: millimeters(length) + ' мм',
        length,
        loop: i,
        index: j,
      }
    })
  })
}

type Props = {
  edges: ReturnType<typeof edgeOptions>
  value: string
  shown: string
  preview: (key: string | null) => void
  pick: (key: string) => void
}

export function EdgePicker({ edges, value, shown, preview, pick }: Props) {
  const uid = useId()
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const button = ref.current?.querySelector('button')
    const list = menu.current
    if (!open || !button || !list) return
    // Put the menu below the model, over the bottom tools, so even the
    // closest corner and small cutouts stay visible during preview.
    const place = () => {
      const rect = button.getBoundingClientRect()
      const top = Math.min(rect.bottom + 4, innerHeight - 122)
      list.style.top = top + 'px'
      list.style.left = rect.left + 'px'
      list.style.width = rect.width + 'px'
      list.style.maxHeight = Math.min(262, innerHeight - top - 6) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(ref.current!)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !ref.current?.contains(e.target)) {
        setOpen(false)
        preview(null)
      }
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open, preview])
  const current = edges.findIndex((edge) => edge.key === shown)
  const active = current + 1
  const optionId = (i: number) => uid + '-option-' + i
  const keyAt = (i: number) => edges[i - 1]?.key ?? ''
  function close() {
    setOpen(false)
    preview(null)
  }
  function choose(key: string) {
    pick(key)
    close()
  }
  function scrollTo(i: number) {
    requestAnimationFrame(() =>
      document.getElementById(optionId(i))?.scrollIntoView({ block: 'nearest' }),
    )
  }
  function show(i: number) {
    setOpen(true)
    preview(keyAt(i))
    scrollTo(i)
  }
  function onKey(e: KeyboardEvent<HTMLButtonElement>) {
    switch (e.key) {
      case 'ArrowDown':
        show(Math.min(edges.length, active + 1))
        break
      case 'ArrowUp':
        show(Math.max(0, active - 1))
        break
      case 'Home':
        show(0)
        break
      case 'End':
        show(edges.length)
        break
      case 'Enter':
      case ' ':
        if (open) choose(shown)
        else show(active)
        break
      case 'Escape':
        if (!open) return
        close()
        break
      default:
        return
    }
    e.stopPropagation()
    e.preventDefault()
  }
  return (
    <div
      ref={ref}
      className="orbitEdgeSelect"
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close()
      }}
    >
      <button
        aria-label="Измерить сторону"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? uid : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={(e) => {
          e.currentTarget.focus()
          if (open) close()
          else show(active)
        }}
        onKeyDown={onKey}
      >
        <Ruler size={16} />
        <span>{current >= 0 ? edges[current].title : 'Измерить сторону'}</span>
        {current >= 0 && <strong>{edges[current].size}</strong>}
        <ChevronDown size={15} />
      </button>
      {open && (
        <div
          ref={menu}
          id={uid}
          role="listbox"
          aria-label="Стороны заготовки"
          className="edgeMenu"
          onMouseDown={(e) => e.preventDefault()}
        >
          {[{ key: '', title: 'Габариты', size: '' }, ...edges].map(({ key, title, size }, i) => (
            <div
              key={key}
              role="option"
              aria-selected={value === key}
              data-edge-key={key}
              id={optionId(i)}
              className={i === active ? 'edgeActive' : undefined}
              onPointerMove={(e) => {
                if (e.pointerType !== 'touch' && i !== active) preview(key)
              }}
              onClick={() => choose(key)}
            >
              {value === key ? <Check size={15} /> : <span />}
              <span>{title}</span> <strong>{size}</strong>
            </div>
          ))}
        </div>
      )}
      <span className="edgeHint">
        {open
          ? 'Наведите на строку для подсветки. Нажмите, чтобы закрепить размер.'
          : 'Нажмите на ребро модели, чтобы закрепить размер'}
      </span>
    </div>
  )
}
