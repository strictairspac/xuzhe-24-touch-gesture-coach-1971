import { readTrace } from '../src/domain/geometry'
import {
  composeTrace,
  findConflicts,
  conflictKey,
  effectiveTrace,
  geometrySignature,
  normalizeRange,
} from '../src/domain/segments'
import type { SegmentPatch } from '../src/core/types'

let failures = 0
function check(name: string, condition: boolean, extra?: unknown) {
  if (condition) {
    console.log('  ✓', name)
  } else {
    failures++
    console.error('  ✗', name, extra ?? '')
  }
}

const trace = readTrace('49,80;48,66;52,55;51,44;50,33;49,18')!
console.log('原轨迹点数', trace.length)

function patch(id: string, range: [number, number], coords: string, coach = id, createdAt?: string): SegmentPatch {
  const points = coords.split(';').map(token => {
    const [x, y] = token.split(',').map(Number)
    return { x, y }
  })
  return {
    id, itemId: 'G-25', coach, tabId: 'tab-' + id,
    createdAt: createdAt ?? ('2026-12-03T09:00:0' + (id === 'A' || id === 'A1' ? '0Z' : '1Z')),
    range: normalizeRange({ start: range[0], end: range[1] }), points,
  }
}

// 场景 1：两位教练圈了完全相同的路段，但画出两种不同走法
const SameA = patch('A1', [0.25, 0.75], '49,70;40,60;35,50;40,40;49,30', '教练甲', '2026-12-03T09:00:00Z')
const SameB = patch('B1', [0.25, 0.75], '50,72;60,60;65,48;60,36;50,24', '教练乙', '2026-12-03T09:00:01Z')
const sameConflicts = findConflicts([SameA, SameB])
check('相同路段产生 1 条冲突', sameConflicts.length === 1, sameConflicts)
const sameKey = sameConflicts[0].key
check('冲突区间即整段 [0.25,0.75]', Math.abs(sameConflicts[0].range.start - 0.25) < 1e-9 && Math.abs(sameConflicts[0].range.end - 0.75) < 1e-9)
const samePending = composeTrace(trace, [SameA, SameB], {})
check('相同路段未选定：1 个待选区', samePending.pending.length === 1)
check('相同路段未选定：整笔几何指纹与原轨迹一致（待选沿用原画法）', samePending.signature === geometrySignature(trace), {
  got: samePending.signature, want: geometrySignature(trace),
})
check('相同路段未选定：不含画法一特异点 35,50', !samePending.text.includes('35,50'))
check('相同路段未选定：不含画法二特异点 65,48', !samePending.text.includes('65,48'))
const sameChosenA = composeTrace(trace, [SameA, SameB], { [sameKey]: { patchId: 'A1', at: 't', by: 'reviewer' } })
check('选定画法一后无待选', sameChosenA.pending.length === 0)
check('选定后指纹改变', sameChosenA.signature !== geometrySignature(trace))
check('选定画法一：包含 35,50', sameChosenA.text.includes('35,50'), sameChosenA.text)
check('选定画法一：不含画法二重叠特异点 65,48', !sameChosenA.text.includes('65,48'))
const sameChosenB = composeTrace(trace, [SameA, SameB], { [sameKey]: { patchId: 'B1', at: 't2', by: 'reviewer' } })
check('改选画法二：包含 65,48', sameChosenB.text.includes('65,48'), sameChosenB.text)
check('改选画法二：不含画法一特异点 35,50', !sameChosenB.text.includes('35,50'))

// 场景 2：部分重叠 —— 交集待选，双方互不重叠的独有段立即保留
const A = patch('A', [0.2, 0.7], '49,70;40,60;35,50;40,40;49,30', '教练甲', '2026-12-03T09:00:00Z')
const B = patch('B', [0.3, 0.75], '50,72;60,60;65,48;60,36;50,24', '教练乙', '2026-12-03T09:00:01Z')
const conflicts = findConflicts([A, B])
check('部分重叠产生 1 条冲突', conflicts.length === 1, conflicts)
const c = conflicts[0]
check('冲突区间是交集 [0.3,0.7]', Math.abs(c.range.start - 0.3) < 1e-9 && Math.abs(c.range.end - 0.7) < 1e-9, c.range)
check('冲突 key 确定性且与顺序无关', c.key === conflictKey('G-25', 'B', 'A'), c.key)
const partialPending = composeTrace(trace, [A, B], {})
check('部分重叠未选定：登记待选冲突', partialPending.pending.length === 1)
const pendingZone = partialPending.zones.find(z => z.kind === 'pending')
check('交集区间被标记为 pending', Boolean(pendingZone) && Math.abs(pendingZone!.start - 0.3) < 1e-9 && Math.abs(pendingZone!.end - 0.7) < 1e-9, partialPending.zones)
check('交集内两种候选特异点都不生效（35,50 / 65,48）', !partialPending.text.includes('35,50') && !partialPending.text.includes('65,48'), partialPending.text)
check('A 的独有头段立即保留（起笔 49,70）', partialPending.text.includes('49,70'), partialPending.text)
check('B 的独有尾段立即保留（收笔 50,24）', partialPending.text.includes('50,24'), partialPending.text)

const chosenA = composeTrace(trace, [A, B], { [c.key]: { patchId: 'A', at: 't', by: 'reviewer' } })
check('选定 A 后无 pending', chosenA.pending.length === 0)
check('选定 A 后包含 A 重叠区特异点 35,50', chosenA.text.includes('35,50'), chosenA.text)
check('选定 A 后保留 B 独有尾段 50,24', chosenA.text.includes('50,24'), chosenA.text)
check('选定 A 后不含 B 重叠区特异点 65,48', !chosenA.text.includes('65,48'), chosenA.text)
const patchZonesA = chosenA.zones.filter(z => z.kind === 'patch')
check('选定 A 后 A 覆盖独有头段与交集', patchZonesA.some(z => z.patchId === 'A' && Math.abs(z.start - 0.2) < 1e-9 && Math.abs(z.end - 0.3) < 1e-9)
  && patchZonesA.some(z => z.patchId === 'A' && Math.abs(z.start - 0.3) < 1e-9 && Math.abs(z.end - 0.7) < 1e-9), chosenA.zones)
check('选定 A 后 B 独有尾段仍由 B 保留', patchZonesA.some(z => z.patchId === 'B' && Math.abs(z.start - 0.7) < 1e-9 && Math.abs(z.end - 0.75) < 1e-9), chosenA.zones)

const chosenB = composeTrace(trace, [A, B], { [c.key]: { patchId: 'B', at: 't2', by: 'reviewer' } })
check('改选 B 后包含 B 交集特异点 65,48', chosenB.text.includes('65,48'), chosenB.text)
check('改选 B 后保留 A 独有头段 49,70', chosenB.text.includes('49,70'), chosenB.text)
check('改选 B 后不含 A 交集特异点 35,50', !chosenB.text.includes('35,50'), chosenB.text)

// 场景 3：互不重叠的两段改动都保留，且不产生冲突
const C = patch('C', [0.05, 0.35], '49,78;30,70;25,60;48,58', '教练甲')
const D = patch('D', [0.6, 0.95], '50,30;70,26;75,20;49,20', '教练乙')
const disjoint = findConflicts([C, D])
check('不重叠路段无冲突', disjoint.length === 0, disjoint)
const mergedDisjoint = composeTrace(trace, [C, D], {})
check('不重叠合并同时包含 C 的特异点 25,60', mergedDisjoint.text.includes('25,60'), mergedDisjoint.text)
check('不重叠合并同时包含 D 的特异点 75,20', mergedDisjoint.text.includes('75,20'), mergedDisjoint.text)
check('不重叠合并无 pending', mergedDisjoint.pending.length === 0)
check('不重叠合并指纹变化', mergedDisjoint.signature !== geometrySignature(trace))

// 场景 4：effectiveTrace 入口与选择映射
const item = { id: 'G-25', values: { trace: '49,80;48,66;52,55;51,44;50,33;49,18' } }
const effPending = effectiveTrace(item, [SameA, SameB], {})
const effChosen = effectiveTrace(item, [SameA, SameB], { [sameKey]: { patchId: 'A1', at: 't', by: 'r' } })
check('effectiveTrace 相同路段未选定指纹=原轨迹', effPending?.signature === geometrySignature(trace))
check('effectiveTrace 选定后指纹改变', Boolean(effChosen) && effChosen.signature !== effPending?.signature)

// 场景 5：乱序提交冲突稳定
check('提交顺序不影响冲突数量与 key', findConflicts([B, A]).length === 1 && findConflicts([B, A])[0].key === c.key)

console.log(failures === 0 ? '\n全部领域断言通过 ✅' : `\n${failures} 条断言失败 ❌`)
process.exit(failures === 0 ? 0 : 1)
