import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { Point } from '../domain/geometry'
import { sliceArc } from '../domain/segments'
import type { SegmentRange } from '../core/types'
import { pointsAttr } from './SegmentDiagrams'

type Props = {
  original: Point[]
  range: SegmentRange
  value: Point[] | null
  onRecord: (points: Point[]) => void
}

const serialize = (route: Point[]) => route.map(point => `${Math.round(point.x * 10) / 10},${Math.round(point.y * 10) / 10}`).join(';')

/** 教练为圈定路段补画的新走法画板；坐标仍是 0–100。 */
export default function SegmentDrawPad({ original, range, value, onRecord }: Props) {
  const [drawing, setDrawing] = useState<Point[] | null>(null)
  const active = useRef<{ pointer: number; route: Point[] } | null>(null)
  const trail = drawing ?? value ?? []
  const guide = sliceArc(original, range.start, range.end)

  function position(event: PointerEvent<SVGSVGElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect()
    const scale = (offset: number, length: number) => Math.round(Math.min(100, Math.max(0, 100 * offset / length)) * 10) / 10
    return { x: scale(event.clientX - bounds.left, bounds.width), y: scale(event.clientY - bounds.top, bounds.height) }
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (active.current || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const route = [position(event)]
    active.current = { pointer: event.pointerId, route }
    setDrawing(route.slice())
  }

  function append(event: PointerEvent<SVGSVGElement>) {
    const stroke = active.current
    if (!stroke || stroke.pointer !== event.pointerId) return
    const point = position(event)
    const last = stroke.route.at(-1)
    if (stroke.route.length < 2000 && (last?.x !== point.x || last.y !== point.y)) stroke.route.push(point)
    return stroke
  }

  function finish(event: PointerEvent<SVGSVGElement>, keep: boolean) {
    if (active.current?.pointer !== event.pointerId) return
    const stroke = keep ? append(event) : undefined
    active.current = null
    setDrawing(null)
    if (stroke && stroke.route.length > 1) {
      onRecord(stroke.route.map(point => ({ x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10 })))
    }
  }

  return <svg className="plot-diagram segment-draw-pad trace-pad" data-testid="draw-svg"
    aria-label="补画画板：沿圈定路段画出新走法" role="img"
    viewBox="0 0 100 100" preserveAspectRatio="none"
    onPointerDown={start} onPointerMove={event => {
      const stroke = append(event)
      if (stroke) setDrawing(stroke.route.slice())
    }} onPointerUp={event => finish(event, true)} onPointerCancel={event => finish(event, false)}
    onLostPointerCapture={event => finish(event, false)}>
    <polyline className="seg-draw-base" points={pointsAttr(original)} />
    <polyline className="seg-draw-guide" points={pointsAttr(guide)} />
    {trail.length > 0 && <polyline className="seg-draw-trail" points={pointsAttr(trail)} />}
  </svg>
}

export function traceToRecordValue(points: Point[]) {
  return serialize(points)
}
