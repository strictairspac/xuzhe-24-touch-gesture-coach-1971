import type { TraceSnapshot } from '../core/types'
import { pointsAttr } from './SegmentDiagrams'

/** 已签凭证中冻结的签发时刻轨迹；后续补画与改选不影响这里。 */
export default function SignedTraces({ traces, testId = 'signed-traces' }: { traces?: Record<string, TraceSnapshot>; testId?: string }) {
  const entries = Object.entries(traces ?? {})
  if (!entries.length) return null
  return <section className="signed-traces" data-testid={testId} aria-label="签发时轨迹">
    <h3>签发时的轨迹</h3>
    <p className="muted signed-traces-hint">以下轨迹随凭证冻结，是签发当时参与演算的画法；之后的补画或改选不会改变本凭证。</p>
    <div className="signed-trace-grid">
      {entries.map(([id, snapshot]) => <figure className="signed-trace-card" key={id} data-testid="signed-trace-card" data-item-id={id}>
        <figcaption>{snapshot.name}</figcaption>
        <svg className="plot-diagram signed-trace-svg" viewBox="0 0 100 100"
          role="img" aria-label={snapshot.name + ' 签发时轨迹'}>
          <polyline className="seg-signed-trace" points={pointsAttr(snapshot.points)} />
        </svg>
      </figure>)}
    </div>
  </section>
}
