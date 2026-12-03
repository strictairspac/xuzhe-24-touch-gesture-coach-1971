import { useState } from 'react'
import { Link } from 'react-router-dom'
import { exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { pendingConflictsForRun, staleItemsForRun } from '../domain/segments'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import ResultPanel from '../components/ResultPanel'
import SectionHead from '../components/SectionHead'
import SegmentReview from '../components/SegmentReview'
import SignedTraces from '../components/SignedTraces'

export default function Handoff() {
  const { runs, role, handoffs, items, patches, choices } = useWorkspace()
  const [selected, setSelected] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [recomputeBusy, setRecomputeBusy] = useState(false)
  const [recomputeNotice, setRecomputeNotice] = useState('')
  const run = runs.find(row => row.id === selected) ?? runs[0]
  const signed = handoffs.find(handoff => handoff.runId === run?.id)
  const pendingConflicts = run ? pendingConflictsForRun(run, patches, choices) : []
  const staleItems = run ? staleItemsForRun(run, items, patches, choices) : []
  const blockedByChoice = pendingConflicts.length > 0
  const blockedNames = [...new Set(pendingConflicts.map(conflict =>
    items.find(item => item.id === conflict.itemId)?.name ?? conflict.itemId))]
  const statusTone = signed ? 'good' : blockedByChoice ? 'warn' : staleItems.length ? 'warn' : 'neutral'
  const statusText = signed ? '已签发' : blockedByChoice ? '暂停签发' : staleItems.length ? '待重算' : '待签发'

  async function recompute() {
    if (!run) return
    setError('')
    setRecomputeNotice('')
    setRecomputeBusy(true)
    const message = await workspace.recomputeRun(run.id)
    setRecomputeBusy(false)
    if (message) setError(message)
    else setRecomputeNotice('已按当前选定画法重算这笔，同批其他记录的结果照旧。')
  }

  return <main>
    <SectionHead title={meta.modules[3]} hint="复核两位教练的路段补画与两种画法，处理过期演算，检查输入快照和结论后签发并导出凭证。" />
    <SegmentReview />
    {run ? <div className="work-grid handoff-grid">
      <div className="result-stack">
        <section className="panel"><h2>演算历史</h2><div className="run-list">{runs.map(row => {
          const rowSigned = handoffs.some(handoff => handoff.runId === row.id)
          const rowPending = pendingConflictsForRun(row, patches, choices).length
          const rowStale = staleItemsForRun(row, items, patches, choices).length
          return <button key={row.id} className="run-choice" aria-pressed={run.id === row.id} onClick={() => { setSelected(row.id); setNote(''); setError(''); setRecomputeNotice('') }}>
            <strong>{row.scenario}</strong><small>{rowTime(row.at)} · {row.inputs.length} 条输入{row.recomputedAt ? ' · 已重算' : ''}</small>
            {!rowSigned && (rowPending > 0 || rowStale > 0) && <span className="run-flag-row">
              {rowPending > 0 && <StatusPill tone="warn">{rowPending} 处待选路段</StatusPill>}
              {rowStale > 0 && <StatusPill tone="warn">{rowStale} 笔结果过期</StatusPill>}
            </span>}
            {rowSigned && <StatusPill tone="good">已签发</StatusPill>}
          </button>
        })}</div></section>
        <section className="panel">
          <div className="actions"><h2>交接凭证</h2><StatusPill tone={statusTone} testId="handoff-status">{statusText}</StatusPill></div>
          {signed ? <p className="signed-note">{signed.note}<br /><small>{rowTime(signed.at)}</small></p>
            : <label className="field"><span>交接说明</span><textarea rows={3} disabled={role !== 'reviewer'} value={note} onChange={event => setNote(event.target.value)} /></label>}

          {!signed && blockedByChoice && <div className="gate-banner gate-blocked" data-testid="sign-block-banner" role="note">
            <strong>涉及这笔的交接暂停签发</strong>
            <p>「{blockedNames.join('、')}」有 {pendingConflicts.length} 处重叠路段仍有待选的两种画法，待选路段沿用原画法。请先在上方复核卡片中选定。</p>
            <a className="app-link" href="#segment-review">前往路段补画复核 →</a>
          </div>}
          {!signed && !blockedByChoice && staleItems.length > 0 && <div className="gate-banner gate-stale" data-testid="stale-banner" role="note">
            <strong>待签结果已过期，需要重算这笔</strong>
            <p>{staleItems.map(item => `「${item.name}」`).join('、')} 的轨迹在本次演算之后因补画选定而更新；同批其他结果不受影响。</p>
            <Button primary testId="recompute-run" disabled={recomputeBusy} onClick={recompute}>
              {recomputeBusy ? '重算中…' : `重算这笔（${staleItems.map(item => item.id).join('、')}）`}
            </Button>
          </div>}
          {recomputeNotice && <p className="notice-ok" role="status" data-testid="recompute-notice">{recomputeNotice}</p>}
          <div className="actions action-row">
            {!signed && <Button primary testId="sign-run" disabled={role !== 'reviewer'}
              onClick={() => setError(workspace.sign(run.id, note))}>{meta.handoff}</Button>}
            <Button onClick={() => exportHandoff(run, signed)} disabled={!signed || role === 'reader'}>导出凭证</Button>
          </div>
          {error && <p className="feedback" role="alert" data-testid="handoff-error">{error}</p>}
          {!signed && role !== 'reviewer' && <p>请切换到复核员签发；路段选定与重算可由录入员或复核员完成。</p>}
          {signed && <SignedTraces traces={signed.traces ?? run.traces} />}
        </section>
      </div>
      <ResultPanel result={run.result} />
    </div> : <section className="empty">暂无结果。<Link className="app-link" to="/workbench">前往{meta.modules[2]}</Link></section>}
  </main>
}
