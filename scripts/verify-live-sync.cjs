/* 验证两个已打开标签页之间通过 storage 事件实时同步：提交补画、出现冲突、选定结果。 */
const assert = require('node:assert')
const { chromium } = require('/usr/local/lib/node_modules/@playwright/test/node_modules/playwright')

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:18825'
const KEY = 'xuzhe-24-touch-gesture-coach:workspace:v1'
let failures = 0
function check(name, cond, extra) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + JSON.stringify(extra ?? '')))
  if (!cond) failures++
}

async function stateOf(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY)
}

;(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  const pageA = await context.newPage()
  const pageB = await context.newPage()
  const pageC = await context.newPage()

  await pageA.goto(BASE + '/records?segment=G-30', { waitUntil: 'networkidle' })
  await pageA.locator('[data-testid="coach-name"]').waitFor()
  await pageB.goto(BASE + '/records?segment=G-30', { waitUntil: 'networkidle' })
  await pageB.locator('[data-testid="coach-name"]').waitFor()
  check('两个教练标签页都打开了 G-30 工作台', await pageB.locator('[data-testid="patch-row"]').count() === 0)

  const err1 = await pageA.evaluate(() => window.__coachWorkspace.submitPatch({
    itemId: 'G-30', coach: '教练甲', range: { start: 0.2, end: 0.6 },
    points: [{ x: 22, y: 79 }, { x: 21, y: 60 }, { x: 23, y: 40 }],
  }))
  check('A 提交第一条补画无错误', err1 === '', err1)
  await pageB.locator('[data-testid="patch-row"]').first().waitFor({ timeout: 8000 })
  check('B 已打开的工作台无需刷新即实时出现 A 的补画', await pageB.locator('[data-testid="patch-row"]').count() === 1)

  await pageC.goto(BASE + '/handoff', { waitUntil: 'networkidle' })
  await pageC.locator('[data-testid="segment-review"]').waitFor()
  check('复核页初始无冲突卡片', await pageC.locator('[data-testid="conflict-card"]').count() === 0)

  const err2 = await pageA.evaluate(() => window.__coachWorkspace.submitPatch({
    itemId: 'G-30', coach: '教练乙', range: { start: 0.3, end: 0.7 },
    points: [{ x: 23, y: 78 }, { x: 25, y: 55 }, { x: 30, y: 30 }],
  }))
  check('A 标签页代乙提交第二条重叠补画无错误', err2 === '', err2)
  await pageC.locator('[data-testid="conflict-card"][data-status="pending"]').first().waitFor({ timeout: 8000 })
  check('已打开的复核页实时标出待选路段与两种画法',
    await pageC.locator('[data-testid="conflict-card"][data-status="pending"]').count() === 1 &&
    await pageC.locator('[data-testid="choose-candidate"]').count() === 2)
  await pageB.locator('[data-testid="patch-row"]').nth(1).waitFor({ timeout: 8000 })
  check('B 工作台实时出现第二条补画并显示待选标记',
    await pageB.locator('[data-testid="patch-row"]').count() === 2 &&
    (await pageB.locator('[data-testid="patch-list"]').innerText()).includes('待选'))

  const state = await stateOf(pageA)
  const [p1, p2] = state.patches.filter(p => p.itemId === 'G-30').sort((a, b) => a.id.localeCompare(b.id))
  const key = `G-30::${[p1.id, p2.id].sort().join('__')}`
  const chooseErr = await pageA.evaluate(({ k, pid }) => window.__coachWorkspace.chooseConflict(k, pid, 'reviewer'), { k: key, pid: p1.id })
  check('选定画法无错误', chooseErr === '', chooseErr)
  await pageC.locator('[data-testid="conflict-card"][data-status="resolved"]').first().waitFor({ timeout: 8000 })
  check('复核页无需刷新实时变为已选定', await pageC.locator('[data-testid="conflict-card"][data-status="resolved"]').count() === 1)
  check('选择已持久化到 localStorage', (await stateOf(pageC)).choices[key]?.patchId === p1.id)

  await browser.close()
  console.log(failures === 0 ? '\n实时同步验证全部通过 ✅' : `\n${failures} 项失败 ❌`)
  process.exit(failures === 0 ? 0 : 1)
})().catch(err => { console.error(err); process.exit(2) })
