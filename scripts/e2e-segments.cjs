/* 双标签页协作补画 —— 端到端验证（由 Claude Code 编写，使用全局 Playwright + 系统 Chromium） */
const assert = require('node:assert')
const fs = require('node:fs')
const { chromium } = require('/usr/local/lib/node_modules/@playwright/test/node_modules/playwright')

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:18824'
const KEY = 'xuzhe-24-touch-gesture-coach:workspace:v1'
const G25 = 'G-25'
const G12 = 'G-12'

const G25_TRACE = [{ x: 49, y: 80 }, { x: 48, y: 66 }, { x: 52, y: 55 }, { x: 51, y: 44 }, { x: 50, y: 33 }, { x: 49, y: 18 }]
const G12_TRACE = [{ x: 18, y: 50 }, { x: 24, y: 51 }, { x: 40, y: 49 }, { x: 51, y: 51 }, { x: 68, y: 50 }, { x: 82, y: 50 }]

function arcPoint(points, u) {
  const cum = [0]
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  const total = cum[cum.length - 1]
  const target = Math.min(1, Math.max(0, u)) * total
  let edge = 1
  while (edge < cum.length - 1 && cum[edge] < target) edge++
  const r = (target - cum[edge - 1]) / (cum[edge] - cum[edge - 1] || 1)
  const a = points[edge - 1], b = points[edge]
  return { x: a.x + r * (b.x - a.x), y: a.y + r * (b.y - a.y) }
}

async function dragPath(page, selector, waypoints) {
  const locator = page.locator(selector).first()
  await locator.waitFor({ state: 'visible' })
  await locator.scrollIntoViewIfNeeded()
  await page.waitForTimeout(80)
  const box = await locator.boundingBox()
  assert.ok(box && box.width > 100, `svg box too small for ${selector}: ${JSON.stringify(box)}`)
  assert.ok(box.y + box.height > 0 && box.y < 950, `svg off-viewport for ${selector}: ${JSON.stringify(box)}`)
  const toClient = p => ({ x: box.x + (p.x / 100) * box.width, y: box.y + (p.y / 100) * box.height })
  const first = toClient(waypoints[0])
  await page.mouse.move(first.x, first.y)
  await page.mouse.down()
  for (let i = 1; i < waypoints.length; i++) {
    const a = waypoints[i - 1], b = waypoints[i]
    for (let s = 1; s <= 10; s++) {
      const t = s / 10
      const c = toClient({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      await page.mouse.move(c.x, c.y)
    }
  }
  await page.mouse.up()
  await page.waitForTimeout(120)
}

async function dragRangeExpect(page, trace, u0, u1, expectedLabel) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await dragPath(page, '[data-testid="range-svg"]', rangeWaypoints(trace, u0, u1))
    const label = await page.locator('[data-testid="range-label"]').textContent()
    if (label.includes(expectedLabel[0]) && label.includes(expectedLabel[1])) return label
    await page.waitForTimeout(150)
  }
  throw new Error(`range drag failed to reach ${expectedLabel}, last label: ${await page.locator('[data-testid="range-label"]').textContent()}`)
}

function rangeWaypoints(trace, u0, u1, steps = 16) {
  return Array.from({ length: steps + 1 }, (_, i) => arcPoint(trace, u0 + (u1 - u0) * i / steps))
}

const results = []
function check(name, cond, extra) {
  results.push({ name, ok: Boolean(cond) })
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + JSON.stringify(extra ?? '')))
  if (!cond) process.exitCode = 1
}

async function readState(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY)
}

async function main() {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true })
  const pageErrors = []
  context.on('page', p => p.on('pageerror', err => pageErrors.push(String(err))))
  const pageA = await context.newPage()
  const pageB = await context.newPage()

  // ---------- 0. 先有一笔包含 G-25 的待签演算（同批 8 条记录） ----------
  await pageA.goto(BASE + '/workbench', { waitUntil: 'networkidle' })
  await pageA.getByRole('button', { name: '比对手势' }).click()
  await pageA.locator('[data-testid="result"]').waitFor({ timeout: 10000 })
  let state = await readState(pageA)
  check('演算已写入 localStorage（1 份 run，覆盖 G-25）', state.runs.length === 1 && state.runs[0].itemIds.includes(G25), state.runs?.map(r => r.itemIds))
  const runId = state.runs[0].id
  const beforeFindings = state.runs[0].result.findings.map(f => ({ id: f.id, value: f.value, detail: f.detail }))
  check('演算快照记录了每笔轨迹指纹', Boolean(state.runs[0].traceSigs?.[G25]) && Boolean(state.runs[0].traces?.[G25]))

  // ---------- 1. 教练甲（标签页 A）圈定 G-25 同一路段并补画左凸画法 ----------
  await pageA.goto(`${BASE}/records?segment=${G25}`, { waitUntil: 'networkidle' })
  await pageA.locator('[data-testid="coach-name"]').waitFor({ state: 'visible' })
  await pageA.locator('[data-testid="coach-name"]').fill('教练甲')
  const rangeLabelA = await dragRangeExpect(pageA, G25_TRACE, 0.25, 0.75, ['25%', '75%'])
  check('甲：拖选圈定路段显示 25%–75%', rangeLabelA.includes('25%') && rangeLabelA.includes('75%'), rangeLabelA)
  const drawA = [{ x: 49, y: 72 }, { x: 42, y: 62 }, { x: 34, y: 52 }, { x: 38, y: 42 }, { x: 48, y: 30 }]
  await dragPath(pageA, '[data-testid="draw-svg"]', drawA)
  await pageA.locator('[data-testid="draft-status"]').waitFor(/已记录/)
  await pageA.getByRole('button', { name: '提交这段补画' }).click()
  await pageA.locator('[data-testid="patch-list"] [data-testid="patch-row"]').first().waitFor({ timeout: 10000 })
  await pageA.locator('[data-testid="studio-notice"]').waitFor({ timeout: 5000 })
  state = await readState(pageA)
  check('甲：补画已持久化', state.patches.some(p => p.itemId === G25 && p.coach === '教练甲' && p.points.length >= 2), state.patches)
  const patchAId = state.patches.find(p => p.itemId === G25 && p.coach === '教练甲').id

  // ---------- 2. 教练乙（标签页 B）在同一笔上圈定同一路段，补画右凸画法 ----------
  await pageB.goto(`${BASE}/records?segment=${G25}`, { waitUntil: 'networkidle' })
  await pageB.locator('[data-testid="coach-name"]').waitFor({ state: 'visible' })
  await pageB.locator('[data-testid="coach-name"]').fill('教练乙')
  const rangeLabelB = await dragRangeExpect(pageB, G25_TRACE, 0.25, 0.75, ['25%', '75%'])
  check('乙：拖选圈定路段显示 25%–75%', rangeLabelB.includes('25%') && rangeLabelB.includes('75%'), rangeLabelB)
  const drawB = [{ x: 50, y: 72 }, { x: 58, y: 62 }, { x: 66, y: 50 }, { x: 62, y: 38 }, { x: 50, y: 26 }]
  await dragPath(pageB, '[data-testid="draw-svg"]', drawB)
  await pageB.locator('[data-testid="draft-status"]').waitFor(/已记录/)
  await pageB.getByRole('button', { name: '提交这段补画' }).click()
  await pageB.locator('[data-testid="patch-list"] [data-testid="patch-row"]').nth(1).waitFor({ timeout: 10000 })
  state = await readState(pageB)
  const g25patches = state.patches.filter(p => p.itemId === G25)
  check('乙：两边提交后两条 G-25 补画都留下（跨标签合并）', g25patches.length === 2 && new Set(g25patches.map(p => p.id)).size === 2, g25patches.map(p => ({ id: p.id, coach: p.coach })))
  const patchBId = g25patches.find(p => p.coach === '教练乙').id
  check('乙：B 标签页能看到甲的提交（storage 同步）', await pageB.locator('[data-testid="patch-row"]').count() >= 2)

  // ---------- 3. （G-12 并发提交放到签发与冻结校验之后，避免污染同批对比） ----------

  // ---------- 4. 复核页面标出待选路段与两种画法 ----------
  await pageA.goto(BASE + '/handoff', { waitUntil: 'networkidle' })
  await pageA.locator('[data-testid="segment-review"]').waitFor()
  const pendingCards = pageA.locator('[data-testid="conflict-card"][data-status="pending"]')
  await pendingCards.first().waitFor({ timeout: 10000 })
  check('复核页出现 1 张待选卡片（G-25 重叠）', await pendingCards.count() === 1, await pageA.locator('[data-testid="conflict-card"]').count())
  const card = pendingCards.first()
  const cardText = await card.innerText()
  check('待选卡片标出记录 G-25 与重叠路段', cardText.includes(G25) && cardText.includes('25%–75%'), cardText.slice(0, 200))
  check('待选卡片提供两个画法选择按钮', await card.locator('[data-testid="choose-candidate"]').count() === 2)
  check('主图同时画出两种候选（candidate-a / candidate-b）',
    await card.locator('polyline.seg-candidate-a').count() === 1 && await card.locator('polyline.seg-candidate-b').count() === 1)
  check('计数徽章显示 待选 1 · 已选 0', (await pageA.locator('[data-testid="pending-count"]').textContent()).includes('待选 1'), await pageA.locator('[data-testid="pending-count"]').textContent())
  check('复核页只有 G-25 这一张冲突卡片', await pageA.locator('[data-testid="conflict-card"]').count() === 1)

  // ---------- 5. 关掉再打开：刷新后仍可接着选 ----------
  await pageA.reload({ waitUntil: 'networkidle' })
  await pageA.locator('[data-testid="segment-review"]').waitFor()
  const pendingAfterReload = pageA.locator('[data-testid="conflict-card"][data-status="pending"]')
  check('刷新后待选路段仍在（持久化）', await pendingAfterReload.count() === 1)
  check('刷新后两种画法仍可选择', await pendingAfterReload.first().locator('[data-testid="choose-candidate"]').count() === 2)
  const pageC = await context.newPage()
  await pageC.goto(BASE + '/handoff', { waitUntil: 'networkidle' })
  await pageC.locator('[data-testid="conflict-card"][data-status="pending"]').waitFor({ timeout: 10000 })
  check('全新标签页打开复核页仍能看到待选', await pageC.locator('[data-testid="conflict-card"][data-status="pending"]').count() === 1)
  await pageC.close()

  // ---------- 6. 待选期间：涉及 G-25 的交接暂停签发 ----------
  await pageA.locator('.switch-role select').selectOption('reviewer')
  await pageA.waitForTimeout(300)
  check('状态徽章为“暂停签发”', (await pageA.locator('[data-testid="handoff-status"]').textContent()).includes('暂停签发'),
    await pageA.locator('[data-testid="handoff-status"]').textContent())
  await pageA.locator('textarea').first().fill('复核演示：G-25 路段待两种画法选定。')
  await pageA.getByRole('button', { name: '发出重练建议' }).click()
  const gateError = pageA.locator('[data-testid="handoff-error"]')
  await gateError.waitFor({ timeout: 5000 })
  const gateText = await gateError.innerText()
  check('未选定前签发被拦截并提示暂停', gateText.includes('暂停签发') && gateText.includes('二号台·上推提示条'), gateText)
  check('页面展示暂停签发横幅', await pageA.locator('[data-testid="sign-block-banner"]').isVisible())

  // ---------- 7. 选定教练甲画法（持久化 + 刷新保持） ----------
  await pageA.locator(`[data-testid="choose-candidate"][data-patch-id="${patchAId}"]`).click()
  await pageA.locator('[data-testid="conflict-card"][data-status="resolved"]').first().waitFor({ timeout: 5000 })
  check('选定后卡片转为已选定', await pageA.locator('[data-testid="choice-note"]').isVisible())
  check('被选按钮 aria-pressed=true', (await pageA.locator(`[data-testid="choose-candidate"][data-patch-id="${patchAId}"]`).getAttribute('aria-pressed')) === 'true')
  await pageA.reload({ waitUntil: 'networkidle' })
  await pageA.locator('[data-testid="segment-review"]').waitFor()
  await pageA.locator(`[data-testid="choose-candidate"][data-patch-id="${patchAId}"]`).waitFor()
  check('刷新后选择仍保留（可接着选/可改选）',
    (await pageA.locator(`[data-testid="choose-candidate"][data-patch-id="${patchAId}"]`).getAttribute('aria-pressed')) === 'true')

  // ---------- 8. 过期待签结果必须重算这笔 ----------
  await pageA.locator('.switch-role select').selectOption('reviewer')
  const staleBanner = pageA.locator('[data-testid="stale-banner"]')
  await staleBanner.waitFor({ timeout: 5000 })
  const staleText = await staleBanner.innerText()
  check('选定后出现“结果过期/重算这笔”横幅并点名 G-25', staleText.includes('过期') && staleText.includes(G25), staleText)
  check('暂停横幅已消失', await pageA.locator('[data-testid="sign-block-banner"]').count() === 0)
  await pageA.locator('textarea').first().fill('复核演示：选定教练甲画法后重算 G-25。')
  await pageA.getByRole('button', { name: '发出重练建议' }).click()
  await pageA.locator('[data-testid="handoff-error"]').waitFor()
  const staleSignError = await pageA.locator('[data-testid="handoff-error"]').innerText()
  check('未重算直接签发被拦截，提示重算', staleSignError.includes('过期') && staleSignError.includes('重算'), staleSignError)

  // 记录重算前同批其他结果
  state = await readState(pageA)
  const beforeMap = new Map(beforeFindings.map(f => [f.id, f]))
  await pageA.getByRole('button', { name: /重算这笔/ }).click()
  await pageA.locator('[data-testid="recompute-notice"]').waitFor({ timeout: 10000 })
  await pageA.locator('[data-testid="stale-banner"]').waitFor({ state: 'detached', timeout: 10000 })
  state = await readState(pageA)
  const runAfter = state.runs.find(r => r.id === runId)
  const afterMap = new Map(runAfter.result.findings.map(f => [f.id, f]))
  const othersChanged = beforeFindings.filter(f => f.id !== G25).some(f => {
    const after = afterMap.get(f.id)
    return !after || after.value !== f.value || after.detail !== f.detail
  })
  check('重算后 G-25 轨迹快照采用选定的甲画法（含甲特征点 34,52，不含乙特征点 66,50）',
    runAfter.traces?.[G25]?.trace.includes('34,52') && !runAfter.traces[G25].trace.includes('66,50'),
    runAfter.traces?.[G25]?.trace)
  check('同批其他 7 条结果数值与详情照旧', !othersChanged, beforeFindings.map(f => ({ id: f.id, before: f.value, after: afterMap.get(f.id)?.value })))
  check('重算更新了指纹基线', runAfter.traceSigs?.[G25] && runAfter.recomputedAt)

  // ---------- 9. 签发成功，凭证可见签发时轨迹 ----------
  await pageA.locator('textarea').first().fill('复核通过：G-25 采用教练甲左凸补画，安排下一轮针对性练习。')
  await pageA.getByRole('button', { name: '发出重练建议' }).click()
  await pageA.locator('[data-testid="handoff-status"]').filter({ hasText: '已签发' }).waitFor({ timeout: 8000 })
  check('签发成功，徽章为已签发', (await pageA.locator('[data-testid="handoff-status"]').textContent()).includes('已签发'))
  await pageA.locator('[data-testid="signed-traces"]').waitFor({ timeout: 5000 })
  const signedCard = pageA.locator(`[data-testid="signed-trace-card"][data-item-id="${G25}"]`)
  await signedCard.waitFor()
  const signedPolyPoints = await signedCard.locator('polyline').getAttribute('points')
  check('已签凭证页面能看到签发时 G-25 轨迹（甲画法坐标）', signedPolyPoints.includes('34,52') && !signedPolyPoints.includes('66,50'), signedPolyPoints?.slice(0, 200))
  state = await readState(pageA)
  const handoff = state.handoffs.find(h => h.runId === runId)
  check('凭证对象冻结了签发时轨迹', Boolean(handoff?.traces?.[G25]?.trace.includes('34,52') && !handoff.traces[G25].trace.includes('66,50')))

  // ---------- 10. 导出凭证 JSON ----------
  const downloadPromise = pageA.waitForEvent('download', { timeout: 10000 })
  await pageA.getByRole('button', { name: '导出凭证' }).click()
  const download = await downloadPromise
  const exportPath = '/tmp/handoff-export.json'
  await download.saveAs(exportPath)
  const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'))
  check('导出 JSON 含 run 与 handoff，且签发轨迹为甲画法',
    exported.handoff?.runId === runId && exported.handoff.traces?.[G25]?.trace.includes('34,52') &&
    exported.run.traces?.[G25]?.trace.includes('34,52'))

  // ---------- 11. 已签凭证不可重算；改选乙不影响冻结凭证 ----------
  const recomputeSigned = await pageA.evaluate(id => window.__coachWorkspace.recomputeRun(id), runId)
  check('已签发 run 的重算被拒绝（轨迹冻结）', typeof recomputeSigned === 'string' && recomputeSigned.includes('已签发'), recomputeSigned)
  await pageA.locator(`[data-testid="choose-candidate"][data-patch-id="${patchBId}"]`).click()
  await pageA.waitForTimeout(500)
  state = await readState(pageA)
  const handoffAfterChange = state.handoffs.find(h => h.runId === runId)
  check('事后改选乙：凭证冻结轨迹仍是甲画法',
    handoffAfterChange?.traces?.[G25]?.trace.includes('34,52') && !handoffAfterChange.traces[G25].trace.includes('66,50'))
  const signedPolyAfter = await pageA.locator(`[data-testid="signed-trace-card"][data-item-id="${G25}"]`).locator('polyline').getAttribute('points')
  check('页面已签凭证轨迹视图不随改选变化', signedPolyAfter.includes('34,52') && !signedPolyAfter.includes('66,50'))

  // ---------- 12. 教练乙标签页同步看到最终状态与凭证 ----------
  await pageB.goto(BASE + '/handoff', { waitUntil: 'networkidle' })
  await pageB.locator('[data-testid="segment-review"]').waitFor()
  check('标签页 B 复核页看到 G-25 卡片已选定（乙为最新改选）',
    await pageB.locator('[data-testid="conflict-card"][data-status="resolved"]').count() >= 1 &&
    (await pageB.locator(`[data-testid="choose-candidate"][data-patch-id="${patchBId}"]`).getAttribute('aria-pressed')) === 'true')
  check('标签页 B 看到已签发凭证与冻结轨迹',
    (await pageB.locator('[data-testid="handoff-status"]').textContent()).includes('已签发') &&
    await pageB.locator(`[data-testid="signed-trace-card"][data-item-id="${G25}"]`).count() === 1)

  // ---------- 13. 真·同时提交：两个标签页对 G-12 互不重叠路段并发提交（放在签发流程之后） ----------
  const [mergeA, mergeB] = await Promise.all([
    pageA.evaluate(() => window.__coachWorkspace.submitPatch({
      itemId: 'G-12', coach: '教练甲', range: { start: 0.05, end: 0.4 },
      points: [{ x: 20, y: 50 }, { x: 30, y: 45 }, { x: 45, y: 48 }],
    })),
    pageB.evaluate(() => window.__coachWorkspace.submitPatch({
      itemId: 'G-12', coach: '教练乙', range: { start: 0.6, end: 0.95 },
      points: [{ x: 60, y: 50 }, { x: 70, y: 55 }, { x: 80, y: 48 }],
    })),
  ])
  check('并发提交均无错误返回', mergeA === '' && mergeB === '', { mergeA, mergeB })
  state = await readState(pageA)
  const g12 = state.patches.filter(p => p.itemId === G12)
  check('同时提交：不重叠的两条改动都保留（Web Lock 合并无丢失更新）', g12.length === 2 && g12.every(p => p.points.length >= 2), g12.map(p => p.id))

  // ---------- 14. 无浏览器运行时错误 ----------
  check('全程无未捕获页面错误', pageErrors.length === 0, pageErrors.slice(0, 5))

  await browser.close()
  const passed = results.filter(r => r.ok).length
  console.log(`\nE2E 结果：${passed}/${results.length} 通过`)
  if (process.exitCode) console.error('存在失败断言')
}

main().catch(err => { console.error('E2E 脚本异常:', err); process.exit(2) })
