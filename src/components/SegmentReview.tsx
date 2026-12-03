import { useState } from 'react'
import { Link } from 'react-router-dom'
import { conflictViews, patchRangeLabel, type ConflictView } from '../domain/segments'
import { rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { StatusPill } from '../library'
import { ConflictPlot, PatchMiniPlot, readItemTrace } from './SegmentDiagrams'

function ConflictCard({ view, role }: { view: ConflictView; role: string }) {
  const [error, setError] = useState('')
  const [busyPatch, setBusyPatch] = useState('')
  const chosen = view.chosen
  const [first, second] = view.patches
  const original = view.item ? readItemTrace(view.item) : null
  const reader = role === 'reader'

  async function choose(patchId: string) {
    setError('')
    setBusyPatch(patchId)
    const message = await workspace.chooseConflict(view.conflict.key, patchId, role)
    setBusyPatch('')
    if (message) setError(message)
  }

  return <article className={'conflict-card ' + (chosen ? 'is-resolved' : 'is-pending')}
    data-testid="conflict-card" data-status={chosen ? 'resolved' : 'pending'} data-conflict-key={view.conflict.key}>
    <header className="conflict-head">
      <div>
        <h3>{view.item?.name ?? view.conflict.itemId} <code>{view.conflict.itemId}</code></h3>
        <p>重叠待选路段：原轨迹弧长 {patchRangeLabel(view.conflict.range)}。两位教练各补画一种走法，待选期间该路段沿用原画法。</p>
      </div>
      <StatusPill tone={chosen ? 'good' : 'warn'}>{chosen ? '已选定画法' : '待选路段'}</StatusPill>
    </header>
    <ConflictPlot view={view} />
    <div className="candidate-grid">
      {[first, second].map((patch, index) => {
        const selected = chosen?.patchId === patch.id
        return <button key={patch.id} type="button"
          className={'candidate-choice candidate-' + (index === 0 ? 'a' : 'b') + (selected ? ' is-chosen' : '')}
          data-testid="choose-candidate" data-conflict-key={view.conflict.key} data-patch-id={patch.id}
          aria-pressed={selected} disabled={reader || Boolean(busyPatch)}
          onClick={() => choose(patch.id)}>
          <span className="candidate-head">
            <strong>{index === 0 ? '画法一' : '画法二'} · {patch.coach}</strong>
            <small>{rowTime(patch.createdAt)} · 圈定 {patchRangeLabel(patch.range)}</small>
          </span>
          <PatchMiniPlot patch={patch} original={original} />
          <span className="candidate-action">{busyPatch === patch.id ? '保存中…' : selected ? '✓ 已选定，点击可改选' : '采用此画法'}</span>
        </button>
      })}
    </div>
    {chosen && <p className="choice-note" data-testid="choice-note">
      已于 {rowTime(chosen.at)} 选定「{view.patches.find(patch => patch.id === chosen.patchId)?.coach ?? chosen.by}」的画法；
      涉及这笔的待签演算需“重算这笔”后才能签发。
    </p>}
    {error && <p className="feedback" role="alert">{error}</p>}
    <Link className="app-link conflict-studio-link" to={`/records?segment=${encodeURIComponent(view.conflict.itemId)}`}>打开该笔的圈定补画工作台</Link>
  </article>
}

export default function SegmentReview() {
  const state = useWorkspace()
  const views = conflictViews(state)
  const pending = views.filter(view => !view.chosen)
  const resolved = views.filter(view => view.chosen)
  const ordered = [...pending, ...resolved]

  return <section className="panel segment-review" id="segment-review" data-testid="segment-review" aria-labelledby="segment-review-title">
    <div className="actions segment-review-head">
      <div>
        <h2 id="segment-review-title">路段补画复核</h2>
        <p>两位教练在同一笔原轨迹上圈定路段补画：不重叠的改动自动合并保留；重叠路段在此标出两种画法，选定后生效，选择会持久保存。</p>
      </div>
      <StatusPill tone={pending.length ? 'warn' : 'good'} testId="pending-count">待选 {pending.length} · 已选 {resolved.length}</StatusPill>
    </div>
    {ordered.length === 0
      ? <div className="empty" data-testid="segment-review-empty">还没有路段补画提交。教练可在「实录画板/记录」页对某笔轨迹圈定路段并补画，两处重叠时会在这里出现待选卡片。</div>
      : <div className="conflict-list">{ordered.map(view => <ConflictCard key={view.conflict.key} view={view} role={state.role} />)}</div>}
  </section>
}
