import { useMemo } from 'react'
import { readTrace, type Point } from '../domain/geometry'
import {
  composeTrace,
  pointAtArc,
  sliceArc,
  type ConflictView,
} from '../domain/segments'
import { round1 } from '../domain/segments'
import type { ChoiceMap, SegmentPatch } from '../core/types'

export function pointsAttr(points: Array<Point | { x: number; y: number } | [number, number]>) {
  return points.map(point => {
    const x = Array.isArray(point) ? point[0] : point.x
    const y = Array.isArray(point) ? point[1] : point.y
    return `${round1(x)},${round1(y)}`
  }).join(' ')
}

export function readItemTrace(item: { values: Record<string, unknown> }): Point[] | null {
  return readTrace(String(item.values.trace ?? ''))
}

function OriginalPath({ original, className = 'seg-original' }: { original: Point[]; className?: string }) {
  if (!original.length) return null
  return <polyline className={className} points={pointsAttr(original)} />
}

/** 待选路段复核主图：原轨迹 + 重叠区间高亮 + 两种补画画法。 */
export function ConflictPlot({ view }: { view: ConflictView }) {
  const originalPoints = useMemo(() => (view.item ? readItemTrace(view.item) : null), [view.item])
  const [first, second] = view.patches
  const overlap = view.conflict.range
  return <svg className="plot-diagram conflict-plot" viewBox="0 0 100 100"
    role="img" aria-label={'待选路段与两种画法：' + (view.item?.name ?? view.conflict.itemId)} data-testid="conflict-plot">
    {originalPoints && <OriginalPath original={originalPoints} />}
    {originalPoints && <polyline className="seg-pending-zone" points={pointsAttr(sliceArc(originalPoints, overlap.start, overlap.end))} />}
    <polyline className="seg-candidate-a" points={pointsAttr(first.points)} data-patch={first.id} />
    <polyline className="seg-candidate-b" points={pointsAttr(second.points)} data-patch={second.id} />
    {originalPoints && [overlap.start, overlap.end].map((u, index) => {
      const point = pointAtArc(originalPoints, u)
      return <circle key={index} className="seg-pending-handle" cx={point.x} cy={point.y} r={1.8} />
    })}
  </svg>
}

/** 单个候选画法的小预览：原轨迹虚线 + 该教练圈定区间与补画。 */
export function PatchMiniPlot({ patch, original }: { patch: SegmentPatch; original: Point[] | null }) {
  return <svg className="plot-diagram patch-mini" viewBox="0 0 100 100" role="img" aria-label="候选画法小图">
    {original && <OriginalPath original={original} className="seg-original-mini" />}
    {original && <polyline className="seg-mini-range" points={pointsAttr(sliceArc(original, patch.range.start, patch.range.end))} />}
    <polyline className="seg-mini-patch" points={pointsAttr(patch.points)} />
  </svg>
}

/** 某笔合并全部补画与选择后的当前生效轨迹；待选区间用警告色覆盖。 */
export function EffectivePlot({ itemId, original, patches, choices }: {
  itemId: string
  original: Point[] | null
  patches: SegmentPatch[]
  choices: ChoiceMap
}) {
  const composed = useMemo(
    () => (original ? composeTrace(original, patches.filter(patch => patch.itemId === itemId), choices) : null),
    [original, patches, choices, itemId],
  )
  if (!original || !composed) return <p className="muted">原轨迹触点无效，无法预览合并结果。</p>
  return <svg className="plot-diagram effective-plot" viewBox="0 0 100 100"
    role="img" aria-label="当前生效轨迹预览" data-testid="effective-plot">
    <OriginalPath original={original} className="seg-original" />
    <polyline className="seg-effective" points={pointsAttr(composed.points)} />
    {composed.zones.filter(zone => zone.kind === 'pending').map((zone, index) => (
      <polyline key={index} className="seg-pending-zone"
        points={pointsAttr(sliceArc(original, zone.start, zone.end))} />
    ))}
  </svg>
}
