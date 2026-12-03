import { meta } from './workspace'

const TAB_KEY = meta.slug + ':tab-id'
const COACH_KEY = meta.slug + ':coach-name'

/** 每个标签页独立的实例 id（sessionStorage 不跨标签共享）。 */
export function getTabId(): string {
  try {
    let id = sessionStorage.getItem(TAB_KEY)
    if (!id) {
      id = crypto.randomUUID()
      sessionStorage.setItem(TAB_KEY, id)
    }
    return id
  } catch {
    return 'tab-' + Math.random().toString(36).slice(2, 10)
  }
}

export function getCoachName(): string {
  try {
    return sessionStorage.getItem(COACH_KEY)?.trim() || '教练甲'
  } catch {
    return '教练甲'
  }
}

export function setCoachName(name: string) {
  try {
    sessionStorage.setItem(COACH_KEY, name)
  } catch {
    // 隐私模式等场景下忽略，署名仍随提交记录保存。
  }
}
