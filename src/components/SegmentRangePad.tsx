import { useRef } from 'react'
import type { PointerEvent } from 'react'
import type { Point } from '../domain/geometry'
import { pointAtArc, projectToTrace, sliceArc } from '../domain/segments'
import type { SegmentRange } from '../core/types'
import { pointsAttr } from './SegmentDiagrams'

type Props = {
  original: Point[]
  range: SegmentRange
  onChange: (range: SegmentRange) => void
}

/** 在原轨迹上按住拖选一段弧长区间；也可点击轨迹附近吸附最近点。 */
export default function SegmentRangePad({ original, range, onChange }: Props) {
  const drag = useRef<{ pointerId: number; anchorU: number } | null>(null)

  function toUnit(event: PointerEvent<SVGSVGElement>): number {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = Math.min(100, Math.max(0, 100 * (event.clientX - bounds.left) / bounds.width))
    const y = Math.min(100, Math.max(0, 100 * (event.clientY - bounds.top) / bounds.height))
    return projectToTrace(original, { x, y }).u
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (drag.current || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const anchorU = toUnit(event)
    drag.current = { pointerId: event.pointerId, anchorU }
    onChange({ start: anchorU, end: anchorU })
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current
    if (!active || active.pointerId !== event.pointerId) return
    const u = toUnit(event)
    onChange({ start: Math.min(active.anchorU, u), end: Math.max(active.anchorU, u) })
  }

  function finish(event: PointerEvent<SVGSVGElement>) {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
  }

  const selected = sliceArc(original, range.start, range.end)
  const startPoint = pointAtArc(original, range.start)
  const endPoint = pointAtArc(original, range.end)

  return <svg className="plot-diagram segment-range-pad" data-testid="range-svg" viewBox="0 0 100 100"
    preserveAspectRatio="none" role="img" aria-label="在原轨迹上圈定路段"
    onPointerDown={start} onPointerMove={move} onPointerUp={finish}
    onPointerCancel={finish} onLostPointerCapture={finish}>
    <polyline className="seg-range-base" points={pointsAttr(original)} />
    {original.map((point, index) => <circle key={index} className="seg-vertex" cx={point.x} cy={point.y} r={1.1} />)}
    {range.end - range.start > 1e-6 && <polyline className="seg-range-selected" points={pointsAttr(selected)} />}
    <circle className="seg-range-handle" data-handle="start" cx={startPoint.x} cy={startPoint.y} r={2.1} />
    <circle className="seg-range-handle" data-handle="end" cx={endPoint.x} cy={endPoint.y} r={2.1} />
  </svg>
}
