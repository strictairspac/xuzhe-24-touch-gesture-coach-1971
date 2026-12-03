import { meta } from './workspace'
import type { ChoiceMap, SegmentPatch, State } from './types'

const key = meta.slug + ':workspace:v1'

export const STORAGE_KEY = key

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function normalizePatches(value: unknown): SegmentPatch[] {
  if (!Array.isArray(value)) return []
  const patches: SegmentPatch[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const patch = raw as Partial<SegmentPatch>
    if (typeof patch.id !== 'string' || typeof patch.itemId !== 'string') continue
    if (!patch.range || !Number.isFinite(patch.range.start) || !Number.isFinite(patch.range.end)) continue
    if (!Array.isArray(patch.points) || patch.points.length < 2) continue
    const points = patch.points
      .filter(point => point && Number.isFinite(point.x) && Number.isFinite(point.y))
      .map(point => ({ x: Number(point.x), y: Number(point.y) }))
    if (points.length < 2) continue
    patches.push({
      id: patch.id,
      itemId: patch.itemId,
      coach: typeof patch.coach === 'string' && patch.coach.trim() ? patch.coach : '教练',
      tabId: typeof patch.tabId === 'string' ? patch.tabId : '',
      createdAt: typeof patch.createdAt === 'string' ? patch.createdAt : new Date(0).toISOString(),
      range: {
        start: Math.min(1, Math.max(0, Number(patch.range.start))),
        end: Math.min(1, Math.max(0, Number(patch.range.end))),
      },
      points,
    })
  }
  return patches
}

function normalizeChoices(value: unknown): ChoiceMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const choices: ChoiceMap = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue
    const choice = raw as Partial<ChoiceMap[string]>
    if (typeof choice.patchId !== 'string') continue
    choices[key] = {
      patchId: choice.patchId,
      at: typeof choice.at === 'string' ? choice.at : new Date(0).toISOString(),
      by: typeof choice.by === 'string' ? choice.by : '',
    }
  }
  return choices
}

/** 兼容 v1 快照：补齐协作字段，并尽量补全演算的输入 id。 */
export function normalizeState(data: Record<string, unknown>): State | undefined {
  if (!Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
  if (!['operator', 'reviewer', 'reader'].includes(String(data.role))) return
  const runs = (data.runs as State['runs']).map(run => {
    const itemIds = Array.isArray(run.itemIds) && run.itemIds.length
      ? run.itemIds.filter((id): id is string => typeof id === 'string')
      : asStringArray(run.inputs).map(input => input.split(' · ').at(-1) ?? '')
          .filter(id => id && !id.startsWith(' '))
    return { ...run, itemIds: itemIds.length ? itemIds : run.itemIds }
  })
  return {
    items: data.items as State['items'],
    runs,
    handoffs: data.handoffs as State['handoffs'],
    role: data.role as State['role'],
    patches: normalizePatches(data.patches),
    choices: normalizeChoices(data.choices),
  }
}

export function readState(): State | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return undefined
    return normalizeState(JSON.parse(raw) as Record<string, unknown>)
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
