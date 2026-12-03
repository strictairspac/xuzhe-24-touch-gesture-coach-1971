export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }

export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'

/** 沿原轨迹等弧长比例圈定的路段（0–1，原点左上的 0–100 坐标体系）。 */
export type SegmentRange = { start: number; end: number }

/** 一位教练在某笔原轨迹上圈定路段后提交的补画画法。 */
export type SegmentPatch = {
  id: string
  itemId: string
  coach: string
  tabId: string
  createdAt: string
  range: SegmentRange
  /** 补画折线，0–100 坐标。 */
  points: { x: number; y: number }[]
}

/** 两个补画在同一笔上的重叠路段，即一条待选路段。 */
export type SegmentConflict = {
  key: string
  itemId: string
  range: SegmentRange
  patchIds: [string, string]
  createdAt: string
}

/** 复核员对某条待选路段选定的画法。 */
export type SegmentChoice = { patchId: string; at: string; by: string }
export type ChoiceMap = Record<string, SegmentChoice>

/** 演算/凭证冻结的某一笔轨迹。 */
export type TraceSnapshot = { name: string; trace: string; points: [number, number][] }

export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  inputs: string[]
  result: Result
  /** 演算覆盖的记录 id（旧数据可由 inputs 末尾的 id 解析）。 */
  itemIds?: string[]
  /** 演算时每笔生效轨迹的几何指纹，用于判断结果是否过期。 */
  traceSigs?: Record<string, string>
  /** 演算时每笔的生效轨迹快照。 */
  traces?: Record<string, TraceSnapshot>
  /** 最近一次“重算这笔”的时间。 */
  recomputedAt?: string
}
export type Handoff = {
  runId: string
  at: string
  note: string
  /** 签发时刻冻结的轨迹，后续补画与改选不影响已签凭证。 */
  traces?: Record<string, TraceSnapshot>
}
export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  /** 全部教练补画提交（跨标签页按 id 合并，只增不改）。 */
  patches: SegmentPatch[]
  /** 待选路段的选定结果，key 为 SegmentConflict.key。 */
  choices: ChoiceMap
}
