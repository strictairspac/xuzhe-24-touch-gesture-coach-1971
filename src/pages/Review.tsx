import { Link } from 'react-router-dom'
import { meta } from '../core/workspace'
import SectionHead from '../components/SectionHead'
import SegmentReview from '../components/SegmentReview'

/** 独立的路段复核页面：与教练交接页顶部的复核面板同源，便于两位教练之外的复核员直接处理。 */
export default function Review() {
  return <main>
    <SectionHead title="路段复核" hint="汇总两位教练在同一笔原轨迹上的圈定补画：不重叠改动自动合并，重叠路段保留两种画法，选定后需重算涉及的待签演算。" />
    <SegmentReview />
    <p className="review-handoff-link">选定画法并完成“重算这笔”后，前往<Link className="app-link" to="/handoff">{meta.modules[3]}</Link>签发交接凭证。</p>
  </main>
}
