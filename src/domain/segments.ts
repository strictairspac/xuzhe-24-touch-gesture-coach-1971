import { readTrace } from './geometry'
import type { Point } from './geometry'
import type { ChoiceMap, Item, SegmentConflict, SegmentPatch, SegmentRange, Snapshot, State } from '../core/types'

export const RANGE_EPS = 1e-6
export const MIN_RANGE_WIDTH = 0.02
const SIGNATURE_POINTS = 48

export const clampUnit = (value: number) => Math.min(1, Math.max(0, value))

export function round1(value: number) {
  return Math.round(value * 10) / 10
}

export function round2(value: number) {
  return Math.round(value * 100) / 100
}

/** 沿折线的累计弧长。 */
export function arcLengths(points: Point[]) {
  const cumulative = [0]
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  }
  return cumulative
}

export function totalLength(points: Point[]) {
  const cumulative = arcLengths(points)
  return cumulative[cumulative.length - 1] ?? 0
}

/** 弧长比例 u（0–1）处的坐标。 */
export function pointAtArc(points: Point[], u: number): Point {
  if (points.length === 1) return { ...points[0] }
  const cumulative = arcLengths(points)
  const total = cumulative[cumulative.length - 1] || 1
  const target = clampUnit(u) * total
  let edge = 1
  while (edge < cumulative.length - 1 && cumulative[edge] < target) edge++
  const span = cumulative[edge] - cumulative[edge - 1]
  const ratio = span > 1e-9 ? (target - cumulative[edge - 1]) / span : 0
  const a = points[edge - 1]
  const b = points[edge]
  return { x: a.x + ratio * (b.x - a.x), y: a.y + ratio * (b.y - a.y) }
}

/** 取原折线弧长比例 [start, end] 之间的子折线（含插值端点与内部顶点）。 */
export function sliceArc(points: Point[], start: number, end: number): Point[] {
  const a = clampUnit(Math.min(start, end))
  const b = clampUnit(Math.max(start, end))
  if (b - a <= RANGE_EPS) return [pointAtArc(points, a)]
  const cumulative = arcLengths(points)
  const total = cumulative[cumulative.length - 1] || 1
  const lo = a * total
  const hi = b * total
  const result: Point[] = [pointAtArc(points, a)]
  for (let i = 1; i < points.length - 1; i++) {
    if (cumulative[i] > lo + 1e-9 && cumulative[i] < hi - 1e-9) result.push({ ...points[i] })
  }
  result.push(pointAtArc(points, b))
  return dedupePoints(result)
}

/** 把指针坐标（0–100 空间）投影到折线，返回最近点对应的弧长比例与距离。 */
export function projectToTrace(points: Point[], target: Point): { u: number; point: Point; distance: number } {
  const cumulative = arcLengths(points)
  const total = cumulative[cumulative.length - 1] || 1
  let best = { u: 0, point: points[0], distance: Infinity }
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lengthSq = dx * dx + dy * dy
    const ratio = lengthSq > 1e-9 ? Math.min(1, Math.max(0, ((target.x - a.x) * dx + (target.y - a.y) * dy) / lengthSq)) : 0
    const projected = { x: a.x + ratio * dx, y: a.y + ratio * dy }
    const distance = Math.hypot(target.x - projected.x, target.y - projected.y)
    if (distance < best.distance) {
      best = { u: (cumulative[i] + ratio * Math.sqrt(lengthSq)) / total, point: projected, distance }
    }
  }
  return best
}

export function normalizeRange(range: SegmentRange): SegmentRange {
  const start = clampUnit(Number(range.start) || 0)
  const end = clampUnit(Number(range.end) || 0)
  return { start: Math.min(start, end), end: Math.max(start, end) }
}

export function rangeWidth(range: SegmentRange) {
  return Math.max(0, range.end - range.start)
}

export function rangesOverlap(a: SegmentRange, b: SegmentRange): SegmentRange | null {
  const start = Math.max(a.start, b.start)
  const end = Math.min(a.end, b.end)
  return end - start > RANGE_EPS ? { start, end } : null
}

export function conflictKey(itemId: string, patchIdA: string, patchIdB: string) {
  const [a, b] = [patchIdA, patchIdB].sort()
  return `${itemId}::${a}__${b}`
}

/** 同一笔上两两比较补画路段，重叠的对生成待选冲突（确定性 key）。 */
export function findConflicts(patches: SegmentPatch[]): SegmentConflict[] {
  const byItem = new Map<string, SegmentPatch[]>()
  for (const patch of patches) {
    const list = byItem.get(patch.itemId) ?? []
    list.push(patch)
    byItem.set(patch.itemId, list)
  }
  const conflicts: SegmentConflict[] = []
  for (const [itemId, list] of byItem) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]
        const b = list[j]
        const overlap = rangesOverlap(a.range, b.range)
        if (!overlap) continue
        conflicts.push({
          key: conflictKey(itemId, a.id, b.id),
          itemId,
          range: overlap,
          patchIds: [a.id, b.id].sort() as [string, string],
          createdAt: a.createdAt <= b.createdAt ? a.createdAt : b.createdAt,
        })
      }
    }
  }
  return conflicts.sort((a, b) => a.key.localeCompare(b.key))
}

/** 等弧长重采样，用于与顶点插入无关的几何指纹。 */
export function resampleArc(points: Point[], count: number): Point[] {
  if (points.length < 2) return points.map(point => ({ ...point }))
  const cumulative = arcLengths(points)
  const total = cumulative[cumulative.length - 1]
  if (total <= 1e-9) return [points[0], points[points.length - 1]]
  let edge = 1
  return Array.from({ length: count }, (_, index) => {
    const target = total * index / (count - 1)
    while (edge < cumulative.length - 1 && cumulative[edge] < target) edge++
    const span = cumulative[edge] - cumulative[edge - 1]
    const ratio = span > 1e-9 ? (target - cumulative[edge - 1]) / span : 0
    const a = points[edge - 1]
    const b = points[edge]
    return { x: a.x + ratio * (b.x - a.x), y: a.y + ratio * (b.y - a.y) }
  })
}

export function dedupePoints(points: Point[], epsilon = 1e-6): Point[] {
  const result: Point[] = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (!last || Math.hypot(last.x - point.x, last.y - point.y) > epsilon) result.push(point)
  }
  return result
}

/** 移除相邻共线的冗余点（路段切分插值会产生这类点，不改变几何形状）。 */
export function simplifyCollinear(points: Point[]): Point[] {
  const input = dedupePoints(points)
  if (input.length < 3) return input
  const result: Point[] = [input[0]]
  for (let i = 1; i < input.length - 1; i++) {
    const a = input[i - 1]
    const b = input[i]
    const c = input[i + 1]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    const scale = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y)
    if (Math.abs(cross) > 1e-6 * Math.max(1, scale)) result.push(b)
  }
  result.push(input[input.length - 1])
  return dedupePoints(result)
}

export function traceToText(points: Point[], precision: 0 | 1 | 2 = 1) {
  const round = precision === 2 ? round2 : round1
  return dedupePoints(points)
    .map(point => `${round(point.x)},${round(point.y)}`)
    .join(';')
}

export function geometrySignature(points: Point[]) {
  const sampled = resampleArc(simplifyCollinear(points), SIGNATURE_POINTS)
  let hash = 0x811c9dc5
  for (const point of sampled) {
    const token = `${round2(point.x)},${round2(point.y)}`
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i)
      hash = Math.imul(hash, 0x01000193)
    }
    hash ^= 44
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export type ZoneKind = 'original' | 'patch' | 'pending'
export type ComposedZone = {
  start: number
  end: number
  kind: ZoneKind
  patchId?: string
  conflictKey?: string
}

export type ComposedTrace = {
  points: Point[]
  text: string
  signature: string
  zones: ComposedZone[]
  pending: SegmentConflict[]
}

function patchSlice(patch: SegmentPatch, u0: number, u1: number): Point[] {
  const width = patch.range.end - patch.range.start
  const v0 = width > RANGE_EPS ? clampUnit((u0 - patch.range.start) / width) : 0
  const v1 = width > RANGE_EPS ? clampUnit((u1 - patch.range.start) / width) : 1
  const ordered = v1 >= v0
  const slice = sliceArc(patch.points, Math.min(v0, v1), Math.max(v0, v1))
  return ordered ? slice : slice.reverse()
}

/**
 * 把某一笔的原轨迹与全部补画合并成当前生效轨迹：
 * - 单教练覆盖的路段直接采用该补画；
 * - 两人重叠且尚未选定的路段沿用原画法，并登记为待选；
 * - 选定后重叠区间采用被选中的画法；
 * - 互不重叠的改动各自保留。
 */
export function composeTrace(original: Point[], patches: SegmentPatch[], choices: ChoiceMap): ComposedTrace {
  const itemPatches = patches
  const conflicts = findConflicts(itemPatches)
  const conflictByPair = new Map(conflicts.map(conflict => [conflict.key, conflict]))

  const cuts = new Set<number>([0, 1])
  for (const patch of itemPatches) {
    cuts.add(clampUnit(patch.range.start))
    cuts.add(clampUnit(patch.range.end))
  }
  for (const conflict of conflicts) {
    cuts.add(clampUnit(conflict.range.start))
    cuts.add(clampUnit(conflict.range.end))
  }
  const sortedCuts = [...cuts].sort((a, b) => a - b)
  const boundaries: number[] = []
  for (const cut of sortedCuts) {
    if (!boundaries.length || cut - boundaries[boundaries.length - 1] > 1e-8) boundaries.push(cut)
  }

  const output: Point[] = []
  const zones: ComposedZone[] = []
  const pending: SegmentConflict[] = []

  const append = (points: Point[]) => {
    for (const point of points) {
      const last = output[output.length - 1]
      if (!last || Math.hypot(last.x - point.x, last.y - point.y) > 1e-6) output.push(point)
    }
  }

  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i]
    const end = boundaries[i + 1]
    if (end - start <= RANGE_EPS) continue
    const mid = (start + end) / 2
    const covering = itemPatches.filter(patch => patch.range.start - RANGE_EPS <= mid && patch.range.end + RANGE_EPS >= mid)

    if (covering.length === 0) {
      append(sliceArc(original, start, end))
      zones.push({ start, end, kind: 'original' })
      continue
    }

    if (covering.length === 1) {
      const patch = covering[0]
      append(patchSlice(patch, start, end))
      zones.push({ start, end, kind: 'patch', patchId: patch.id })
      continue
    }

    // 多块覆盖：落在某个重叠冲突区间内。
    const involved = conflicts.filter(conflict =>
      conflict.range.start - RANGE_EPS <= mid && conflict.range.end + RANGE_EPS >= mid &&
      conflict.patchIds.every(id => covering.some(patch => patch.id === id)),
    )
    let chosenPatchId: string | undefined
    let unresolvedKey: string | undefined
    for (const conflict of involved) {
      const choice = choices[conflict.key]
      if (choice && conflict.patchIds.includes(choice.patchId)) {
        if (!chosenPatchId) chosenPatchId = choice.patchId
        else if (chosenPatchId !== choice.patchId) unresolvedKey ??= conflict.key
      } else {
        unresolvedKey ??= conflict.key
        if (!pending.some(item => item.key === conflict.key)) pending.push(conflict)
      }
    }

    if (chosenPatchId && !unresolvedKey) {
      const patch = itemPatches.find(candidate => candidate.id === chosenPatchId)!
      append(patchSlice(patch, start, end))
      zones.push({ start, end, kind: 'patch', patchId: patch.id, conflictKey: involved[0]?.key })
    } else {
      append(sliceArc(original, start, end))
      const key = unresolvedKey ?? involved[0]?.key
      zones.push({ start, end, kind: 'pending', conflictKey: key })
      if (key && !pending.some(item => item.key === key)) {
        const conflict = conflictByPair.get(key)
        if (conflict) pending.push(conflict)
      }
    }
  }

  const points = dedupePoints(output)
  const text = traceToText(points)
  return { points, text, signature: geometrySignature(points), zones, pending }
}

export function parseOriginalTrace(item: { values: Record<string, unknown> }) {
  return readTrace(String(item.values.trace ?? ''))
}

/** 某笔当前生效轨迹（含补画与选定结果）；没有可用原轨迹时返回 null。 */
export function effectiveTrace(
  item: { id: string; values: Record<string, unknown> },
  patches: SegmentPatch[],
  choices: ChoiceMap,
): ComposedTrace | null {
  const original = parseOriginalTrace(item)
  if (!original) return null
  return composeTrace(original, patches.filter(patch => patch.itemId === item.id), choices)
}

export function formatPercent(unit: number) {
  return `${Math.round(unit * 100)}%`
}

export function patchRangeLabel(range: SegmentRange) {
  return `${formatPercent(range.start)}–${formatPercent(range.end)}`
}

/** 解析一份演算实际覆盖的记录 id（兼容旧快照的 `名称 · id` 输入串）。 */
export function runItemIds(run: Snapshot): string[] {
  if (run.itemIds?.length) return run.itemIds.filter(Boolean)
  return run.inputs
    .map(input => input.split(' · ').pop()?.trim() ?? '')
    .filter(Boolean)
}

export type StaleItem = { id: string; name: string }

/** 演算后生效轨迹几何发生变化的记录；旧快照缺少指纹时不判定过期。 */
export function staleItemsForRun(run: Snapshot, items: Item[], patches: SegmentPatch[], choices: ChoiceMap): StaleItem[] {
  const stale: StaleItem[] = []
  for (const id of runItemIds(run)) {
    const item = items.find(candidate => candidate.id === id)
    if (!item) continue
    const composed = effectiveTrace(item, patches, choices)
    const baseline = run.traceSigs?.[id]
    if (!composed || baseline === undefined) continue
    if (baseline !== composed.signature) stale.push({ id, name: item.name })
  }
  return stale
}

/** 这份演算涉及、且尚未选定画法的待选路段（涉及这笔的交接因此暂停签发）。 */
export function pendingConflictsForRun(run: Snapshot, patches: SegmentPatch[], choices: ChoiceMap): SegmentConflict[] {
  const ids = new Set(runItemIds(run))
  return findConflicts(patches.filter(patch => ids.has(patch.itemId)))
    .filter(conflict => !choices[conflict.key])
}

export type ConflictView = {
  conflict: SegmentConflict
  item?: Item
  chosen?: SegmentChoiceLike
  patches: [SegmentPatch, SegmentPatch]
}
type SegmentChoiceLike = { patchId: string; at: string; by: string }

/** 复核页面的全部冲突视图（待选在前，已选定在后由页面排序）。 */
export function conflictViews(state: Pick<State, 'items' | 'patches' | 'choices'>): ConflictView[] {
  return findConflicts(state.patches).map(conflict => {
    const pair = conflict.patchIds
      .map(id => state.patches.find(patch => patch.id === id))
      .filter((patch): patch is SegmentPatch => Boolean(patch))
    return {
      conflict,
      item: state.items.find(item => item.id === conflict.itemId),
      chosen: state.choices[conflict.key],
      patches: pair.length === 2 ? [pair[0], pair[1]] : ([pair[0] as SegmentPatch, pair[1] as SegmentPatch] as [SegmentPatch, SegmentPatch]),
    }
  })
}

/** 导出/凭证用的轨迹快照。 */
export function traceSnapshot(item: Item, composed: ComposedTrace) {
  return {
    name: item.name,
    trace: composed.text,
    points: composed.points.map(point => [round1(point.x), round1(point.y)] as [number, number]),
  }
}
