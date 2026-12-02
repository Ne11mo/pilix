import type { Part, PlacedPart, Paths, Point } from './types'
import React from 'react'
import { outline, svgPath } from './contours'
// Clipping the centred stroke to the filled region also puts the band
// on the material side of interior openings.
export function Edging({ p, spec, id }: { p: PlacedPart; spec?: Part; id: string }) {
  if (!spec?.edgeMM && !spec?.edges) return null
  const paths: Paths = outline(p),
    d = svgPath(paths)
  const width = +(spec.edgeMM ?? 1)
  if (width <= 0) return null
  let line = d
  if (spec.edgeMM == null && spec.edges && !p.contour && !p.circle) {
    const ring = paths[0],
      turn = p.rotate ? 1 : 0
    const edges = spec.edges
    line = ring
      .map((pt: Point, i: number) =>
        edges & (1 << (i - turn + 4) % 4)
          ? 'M' + pt.join(' ') + 'L' + ring[(i + 1) % 4].join(' ')
          : '',
      )
      .join('')
  }
  return (
    <g pointerEvents="none">
      <defs>
        <clipPath id={id}>
          <path d={d} clipRule="evenodd" />
        </clipPath>
      </defs>
      <path
        data-edging="inside"
        clipPath={'url(#' + id + ')'}
        d={line}
        fill="none"
        stroke="#925321"
        strokeWidth={2 * width}
        strokeLinejoin="round"
      />
    </g>
  )
}
