import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { workspace } from './core/state'

const store = createStore(() => ({ state: workspace.state() }))
workspace.subscribe(() => store.setState({ state: workspace.state() }))

export function useWorkspace() {
  return useStore(store).state
}

export { workspace }

// 便于离线演示与自动化复核直接读取协作状态（页面交互仍是主路径）。
if (typeof window !== 'undefined') {
  ;(window as unknown as { __coachWorkspace?: typeof workspace }).__coachWorkspace = workspace
}
