import { useEffect, useRef, useState } from 'react'
import type { Point } from '../domain/geometry'
import { conflictViews, patchRangeLabel } from '../domain/segments'
import { getCoachName, setCoachName } from '../core/identity'
import { rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import SegmentRangePad from './SegmentRangePad'
import SegmentDrawPad from './SegmentDrawPad'
import { EffectivePlot, PatchMiniPlot, readItemTrace } from './SegmentDiagrams'
import type { SegmentRange } from '../core/types'

type Props = { itemId: string; onClose: () => void }

const COACH_PRESETS = ['教练甲', '教练乙', '教练丙']

export default function SegmentStudio({ itemId, onClose }: Props) {
  const state = useWorkspace()
  const item = state.items.find(row => row.id === itemId)
  const dialog = useRef<HTMLDivElement>(null)
  const [coach, setCoach] = useState(() => getCoachName())
  const [range, setRange] = useState<SegmentRange>({ start: 0.2, end: 0.8 })
  const [draft, setDraft] = useState<Point[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLInputElement>('[data-testid="coach-name"]')?.focus()
    return () => previous?.focus()
  }, [])

  if (!item) {
    return <div className="edit-layer" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <section className="edit-sheet segment-sheet" role="dialog" aria-modal="true">
        <div className="editor-title"><h2>圈定路段补画</h2><Button onClick={onClose}>关闭</Button></div>
        <p className="empty">这笔记录已不存在。</p>
      </section>
    </div>
  }

  const original = readItemTrace(item)
  const itemPatches = state.patches.filter(patch => patch.itemId === item.id)
  const views = conflictViews(state).filter(view => view.conflict.itemId === item.id)
  const conflictByPatch = new Map<string, string>()
  for (const view of views) {
    for (const patch of view.patches) conflictByPatch.set(patch.id, view.conflict.key)
  }
  const reader = state.role === 'reader'
  const startPct = Math.round(range.start * 100)
  const endPct = Math.round(range.end * 100)

  function changeCoach(value: string) {
    setCoach(value)
    setCoachName(value)
  }

  async function submit() {
    setError('')
    setNotice('')
    if (!draft || draft.length < 2) {
      setError('请先在补画板上画出这段路的新走法。')
      return
    }
    setBusy(true)
    const message = await workspace.submitPatch({ itemId, coach, range, points: draft })
    setBusy(false)
    if (message) {
      setError(message)
      return
    }
    setDraft(null)
    setNotice('补画已提交。若与另一位教练的路段重叠，复核页面会保留两种画法等待选定。')
  }

  return <div className="edit-layer segment-layer" onKeyDown={event => { if (event.key === 'Escape') onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="edit-sheet segment-sheet" role="dialog" aria-modal="true" aria-labelledby="segment-heading" ref={dialog}>
      <div className="editor-title">
        <div><h2 id="segment-heading">圈定路段 · 补画</h2><p className="segment-subtitle">{item.name} <code>{item.id}</code> · {String(item.values.gesture ?? '')}</p></div>
        <Button onClick={onClose} aria-label="关闭路段补画工作台">关闭</Button>
      </div>

      {!original && <p className="feedback" role="alert">这笔原轨迹的触点格式无效，无法圈定路段，请先在记录编辑中修正触点。</p>}

      <div className="segment-step">
        <div className="segment-step-head"><h3>① 圈定路段</h3><span className="muted" data-testid="range-label">沿原轨迹弧长 {startPct}%–{endPct}%</span></div>
        {original
          ? <SegmentRangePad original={original} range={range} onChange={setRange} />
          : <div className="empty">缺少可用原轨迹。</div>}
        <div className="range-sliders">
          <label className="field"><span>起点（%）</span>
            <input type="range" min={0} max={100} step={1} value={startPct} data-testid="range-start"
              onChange={event => setRange(previous => ({ start: Math.min(Number(event.target.value) / 100, previous.end), end: previous.end }))} />
          </label>
          <label className="field"><span>终点（%）</span>
            <input type="range" min={0} max={100} step={1} value={endPct} data-testid="range-end"
              onChange={event => setRange(previous => ({ start: previous.start, end: Math.max(Number(event.target.value) / 100, previous.start) }))} />
          </label>
        </div>
      </div>

      <div className="segment-step">
        <div className="segment-step-head"><h3>② 教练署名与补画画法</h3></div>
        <label className="field coach-field"><span>本标签页教练</span>
          <input data-testid="coach-name" value={coach} maxLength={12} onChange={event => changeCoach(event.target.value)} placeholder="教练姓名" />
        </label>
        <div className="coach-chips">{COACH_PRESETS.map(name => <button key={name} type="button"
          className={'coach-chip' + (coach === name ? ' is-active' : '')} aria-pressed={coach === name}
          onClick={() => changeCoach(name)}>{name}</button>)}</div>
        {original && <SegmentDrawPad original={original} range={range} value={draft} onRecord={setDraft} />}
        <div className="actions segment-draw-actions">
          <small className="muted" data-testid="draft-status">{draft ? `已记录 ${draft.length} 个触点，可重新画覆盖` : '在上方画板拖出新走法，松开即记录'}</small>
          {draft && <Button className="small-button" onClick={() => setDraft(null)}>重画</Button>}
        </div>
      </div>

      <div className="segment-step">
        <div className="segment-step-head"><h3>本笔已提交的补画</h3><StatusPill tone={views.some(view => !view.chosen) ? 'warn' : 'neutral'}>{itemPatches.length} 条</StatusPill></div>
        {itemPatches.length === 0 ? <p className="muted">还没有补画提交。两位教练的提交会按路段合并：不重叠的改动都会保留。</p>
          : <ul className="patch-list" data-testid="patch-list">{[...itemPatches].reverse().map(patch => {
            const conflictKey = conflictByPatch.get(patch.id)
            const view = views.find(row => row.conflict.key === conflictKey)
            return <li key={patch.id} className="patch-row" data-testid="patch-row" data-patch-id={patch.id}>
              <PatchMiniPlot patch={patch} original={original} />
              <div className="patch-meta">
                <strong>{patch.coach}</strong>
                <small>{rowTime(patch.createdAt)} · 圈定 {patchRangeLabel(patch.range)}</small>
                {conflictKey
                  ? <StatusPill tone={view?.chosen ? 'good' : 'warn'}>{view?.chosen ? `重叠路段已选定 ${view.chosen.patchId === patch.id ? '本画法' : '另一画法'}` : '与另一画法重叠 · 待选'}</StatusPill>
                  : <StatusPill tone="good">路段不重叠 · 已保留</StatusPill>}
              </div>
            </li>
          })}</ul>}
      </div>

      <div className="segment-step">
        <div className="segment-step-head"><h3>合并预览</h3><small className="muted">待选路段暂按原画法</small></div>
        <EffectivePlot itemId={item.id} original={original} patches={state.patches} choices={state.choices} />
      </div>

      {error && <p className="feedback" role="alert" data-testid="studio-error">{error}</p>}
      {notice && <p className="notice-ok" role="status" data-testid="studio-notice">{notice}</p>}
      {reader && <p className="feedback">访客身份只能查看轨迹与补画，不能提交。请在页头切换到录入员或复核员。</p>}

      <div className="actions action-row segment-submit-row">
        <Button primary type="button" testId="submit-segment" disabled={reader || busy} onClick={submit}>
          {busy ? '提交中…' : '提交这段补画'}
        </Button>
        <Button onClick={onClose}>完成</Button>
      </div>
    </section>
  </div>
}
