import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState, STORAGE_KEY } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import { getCoachName, getTabId } from './identity'
import {
  conflictViews,
  effectiveTrace,
  normalizeRange,
  parseOriginalTrace,
  pendingConflictsForRun,
  rangeWidth,
  staleItemsForRun,
  traceSnapshot,
  runItemIds,
  MIN_RANGE_WIDTH,
} from '../domain/segments'
import type {
  ChoiceMap,
  Handoff,
  Item,
  Parameters,
  Role,
  SegmentChoice,
  SegmentPatch,
  SegmentRange,
  Snapshot,
  State,
  TraceSnapshot,
} from './types'
import type { Point } from '../domain/geometry'
import { dedupePoints, round1 } from '../domain/segments'

const WRITE_LOCK = 'zhilu-workspace-write'

function initialState(): State {
  return readState() ?? {
    items: structuredClone(seedRecords),
    runs: [],
    handoffs: [],
    role: 'operator',
    patches: [],
    choices: {},
  }
}

function unionPatches(latest: SegmentPatch[], incoming: SegmentPatch[]): SegmentPatch[] {
  const map = new Map<string, SegmentPatch>()
  for (const patch of latest) map.set(patch.id, patch)
  for (const patch of incoming) if (!map.has(patch.id)) map.set(patch.id, patch)
  return [...map.values()]
}

function mergeChoices(latest: ChoiceMap, incoming: ChoiceMap): ChoiceMap {
  const merged: ChoiceMap = { ...latest }
  for (const [key, choice] of Object.entries(incoming)) {
    const existing = merged[key]
    if (!existing || choice.at >= existing.at) merged[key] = choice
  }
  return merged
}

export function createWorkspace() {
  let current: State = initialState()
  const observers = new Set<() => void>()

  function emit() {
    for (const refresh of observers) refresh()
  }

  function hydrate() {
    const data = readState()
    if (!data) return
    current = data
    emit()
  }

  // 同一站点的多个标签页共享 localStorage：别的标签写入后实时同步，
  // 保证两位教练的提交与复核选择在所有标签页里可见。
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
      if (event.key === STORAGE_KEY) hydrate()
    })
    window.addEventListener('focus', hydrate)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') hydrate()
    })
  }

  /** 常规整状态提交；写入前与最新存储合并协作集合，避免旧标签覆盖新补画。 */
  function commit(next: State) {
    const latest = readState()
    const merged: State = latest
      ? { ...next, patches: unionPatches(latest.patches, next.patches), choices: mergeChoices(latest.choices, next.choices) }
      : next
    const error = writeState(merged)
    if (!error) {
      current = merged
      emit()
    }
    return error
  }

  /** 协作类写入走跨标签 Web Lock，读—改—写串行化，保证同时提交也不丢改动。 */
  function lockedWrite(mutate: (latest: State) => State | string): Promise<string> {
    const apply = (): string => {
      const latest = readState() ?? current
      const result = mutate(latest)
      if (typeof result === 'string') return result
      const error = writeState(result)
      if (!error) {
        current = result
        emit()
      }
      return error
    }
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (locks?.request) {
      return new Promise<string>(resolve => {
        locks.request(WRITE_LOCK, () => resolve(apply()))
      })
    }
    return Promise.resolve(apply())
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const prepared = items.map(item => ({ item, composed: effectiveTrace(item, current.patches, current.choices) }))
        const result = evaluate(prepared.map(row => row.composed
          ? { ...row.item, values: { ...row.item.values, trace: row.composed.text } }
          : row.item), parameters)
        const traces: Record<string, TraceSnapshot> = {}
        const traceSigs: Record<string, string> = {}
        for (const { item, composed } of prepared) {
          if (composed) {
            traces[item.id] = traceSnapshot(item, composed)
            traceSigs[item.id] = composed.signature
          }
        }
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          itemIds: items.map(item => item.id),
          traceSigs,
          traces,
          result,
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const run = current.runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const pending = pendingConflictsForRun(run, current.patches, current.choices)
      if (pending.length) {
        const names = [...new Set(pending.map(conflict =>
          current.items.find(item => item.id === conflict.itemId)?.name ?? conflict.itemId))]
        return `「${names.join('、')}」有 ${pending.length} 处待选路段尚未选定两种画法，涉及这笔的交接暂停签发。请在上方“路段补画复核”选定后重算。`
      }
      const stale = staleItemsForRun(run, current.items, current.patches, current.choices)
      if (stale.length) {
        return `演算结果已过期：${stale.map(row => '「' + row.name + '」').join('、')} 的轨迹在演算后更新，请点击“重算这笔”后再签发。`
      }
      const handoff: Handoff = {
        runId,
        at: new Date().toISOString(),
        note: note.trim(),
        traces: run.traces ? structuredClone(run.traces) : undefined,
      }
      return commit({ ...current, handoffs: [handoff, ...current.handoffs] })
    },
    /** 教练提交一段圈定路段上的补画。 */
    async submitPatch(input: { itemId: string; coach?: string; range: SegmentRange; points: Point[] }): Promise<string> {
      if (current.role === 'reader') return '访客仅可查看轨迹，不能提交补画。'
      const item = current.items.find(row => row.id === input.itemId)
      if (!item) return '这笔记录不存在。'
      if (!parseOriginalTrace(item)) return '这笔原轨迹的触点格式无效，请先在记录中修正。'
      const range = normalizeRange(input.range)
      if (rangeWidth(range) < MIN_RANGE_WIDTH) return '请在原轨迹上圈定更长的路段（至少占弧长 2%）。'
      const points = dedupePoints(input.points.map(point => ({ x: round1(point.x), y: round1(point.y) })))
      if (points.length < 2) return '请在补画板上画出至少两个触点。'
      const patch: SegmentPatch = {
        id: crypto.randomUUID(),
        itemId: item.id,
        coach: input.coach?.trim() || getCoachName(),
        tabId: getTabId(),
        createdAt: new Date().toISOString(),
        range,
        points,
      }
      return lockedWrite(latest => ({ ...latest, patches: unionPatches(latest.patches, [patch]) }))
    },
    /** 复核员在两种画法中选定一种（可改选，选择持久化）。 */
    async chooseConflict(key: string, patchId: string, by?: string): Promise<string> {
      if (current.role === 'reader') return '访客仅可查看复核结论。'
      return lockedWrite(latest => {
        const view = conflictViews(latest).find(row => row.conflict.key === key)
        if (!view) return '这条待选路段已不存在。'
        if (!view.conflict.patchIds.includes(patchId)) return '请选择该路段对应的两种画法之一。'
        const choice: SegmentChoice = {
          patchId,
          at: new Date().toISOString(),
          by: by?.trim() || current.role,
        }
        return { ...latest, choices: { ...latest.choices, [key]: choice } }
      })
    },
    /** 选定后重算指定演算中受影响的这笔；同批其他记录按相同参数确定性重算，结论照旧。 */
    async recomputeRun(runId: string): Promise<string> {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      return lockedWrite(latest => {
        const run = latest.runs.find(row => row.id === runId)
        if (!run) return '这份演算记录已经不存在。'
        if (latest.handoffs.some(handoff => handoff.runId === runId)) return '已签发凭证的轨迹已冻结，不能重算。'
        const ids = runItemIds(run)
        const scoped = latest.items.filter(item => ids.includes(item.id))
        if (!scoped.length) return '这批输入记录已不存在，无法重算。'
        const prepared = scoped.map(item => ({
          item,
          composed: effectiveTrace(item, latest.patches, latest.choices),
        }))
        try {
          const result = evaluate(
            prepared.map(row => row.composed
              ? { ...row.item, values: { ...row.item.values, trace: row.composed.text } }
              : row.item),
            run.parameters,
          )
          const traces: Record<string, TraceSnapshot> = { ...(run.traces ?? {}) }
          const traceSigs: Record<string, string> = { ...(run.traceSigs ?? {}) }
          for (const { item, composed } of prepared) {
            if (composed) {
              traces[item.id] = traceSnapshot(item, composed)
              traceSigs[item.id] = composed.signature
            }
          }
          const updated: Snapshot = {
            ...run,
            result,
            itemIds: ids,
            traces,
            traceSigs,
            recomputedAt: new Date().toISOString(),
          }
          return { ...latest, runs: latest.runs.map(row => row.id === runId ? updated : row) }
        } catch {
          return '重算未完成，请检查当前输入和参数。'
        }
      })
    },
  }
}

export const workspace = createWorkspace()
