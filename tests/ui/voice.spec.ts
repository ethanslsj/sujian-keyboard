import { test, expect, type Page } from '@playwright/test'

// Exercise the production IME page with a fake native transport. Android
// service behavior is verified separately with the test RecognitionService.
const session = { id:7, secret:false, numeric:false, numberKeys:'', privateField:false, latin:false, action:'搜索', voiceEligible:true, clipboardEligible:true }
async function switchEditor(page: Page, info: typeof session, enabled: boolean) {
  await page.evaluate(data => window.sujianSession?.(data), info)
  // Native capture can start only after the new editor has registered its
  // voice callback. The microphone may still belong to the previous editor.
  await page.waitForFunction(({ id, enabled }) => (window as any).sent.some(
    (msg: any) => msg.type === 'voiceConfig' && msg.id === id && msg.enabled === enabled
  ), { id: info.id, enabled })
}
async function show(page: Page, phase: string, text = '', id = session.id, candidates?: string[]) {
  await page.evaluate(msg => window.sujianVoice?.(msg), {phase, text, id, candidates})
}
const edits = (page: Page) => page.evaluate(() => (window as any).sent.filter((item: any) => ['text','edit'].includes(item.type)))
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({width: 360, height: 310})
  await page.addInitScript(() => {
    const host = window as any
    host.sent = []
    host.SujianHost = {post(raw: string) { if (raw.startsWith('{')) host.sent.push(JSON.parse(raw)) }}
    localStorage.setItem('sujian:extended', 'false')
  })
  await page.goto('/#ime')
  await page.waitForFunction(() => typeof window.sujianSession === 'function')
  await switchEditor(page, session, true)
  await expect(page.getByRole('button',{name:'语音听写'})).toBeVisible()
})

test('emoji suggestions respect the editor and send a single committed edit', async ({ page }) => {
  const group = page.getByRole('group', { name: '表情推荐' })
  const type = async () => {
    for (const key of 'nihao') await page.locator('[data-key="' + key + '"]').click()
  }
  await type()
  await group.getByText('👋').click()
  expect(await edits(page)).toEqual([expect.objectContaining({ type: 'edit', text: '👋', left: 0, right: 0 })])
  await switchEditor(page, { ...session, id: 21, privateField: true, voiceEligible: false }, false)
  await type()
  await expect(group).toHaveCount(0)
  const restricted = { ...session, id: 22, noSuggestions: true }
  await switchEditor(page, restricted, true)
  await type()
  await expect(group).toHaveCount(0)
  await switchEditor(page, { ...session, id: 23 }, true)
  await page.getByRole('button', { name: '本次不学习' }).click()
  await type()
  await expect(group).toHaveCount(0)
})

test('temporary mode suspends clipboard capture and English replacement until resumed', async ({ page }) => {
  const key = (value: string) => page.locator(`[data-key="${value}"]`).click()
  const clipConfig = () => page.evaluate(() => (window as any).sent.filter((m: any) => m.type === 'clipConfig').at(-1))
  await page.getByRole('button', { name: '本次不学习' }).click()
  expect(await clipConfig()).toMatchObject({ allowed: true, pauseCapture: true })
  await key('lang')
  for (const id of ['t', 'e', 'h', 'space']) await key(id)
  expect((await edits(page)).map((m: { text: string }) => m.text)).toEqual(['t', 'e', 'h', ' '])
  await page.getByRole('button', { name: '恢复个人词库' }).click()
  expect(await clipConfig()).toMatchObject({ allowed: true, pauseCapture: false })
  for (const id of ['t', 'e', 'h', 'space']) await key(id)
  expect((await edits(page)).at(-1)).toMatchObject({ type: 'edit', left: 2, text: 'he ' })
})

test('voice preview never commits before confirmation or after switching editors', async ({ page }) => {
  const mic = page.getByRole('button',{name:'语音听写'})
  await mic.click()
  await show(page, 'permission')
  await page.getByText('申请麦克风权限').click()
  expect(await page.evaluate(() => (window as any).sent.at(-1))).toMatchObject({type:'settings', microphone:true})
  await show(page, 'listening','今天')
  await expect(page.getByRole('status')).toHaveText('今天')
  await page.getByText('结束听写').click()
  await show(page, 'review','今天天气很好')
  await expect(page.getByRole('status')).toHaveText('今天天气很好')
  await page.getByText('取消').click()
  expect(await edits(page)).toEqual([])
  await mic.click()
  await show(page,'review','来自上一个输入框')
  await expect(page.getByRole('status')).toHaveText('来自上一个输入框')
  await switchEditor(page, {...session,id:8}, true)
  await expect(mic).toBeVisible()
  await show(page,'review','迟到的结果')
  await expect(page.getByText('确认输入')).toHaveCount(0)
  await mic.click()
  await show(page,'review','今天天气很好',8)
  await expect(page.getByRole('status')).toHaveText('今天天气很好')
  await show(page,'review','过期的识别结果',7)
  expect(await edits(page)).toEqual([])
  await page.getByText('确认输入').click()
  expect(await edits(page)).toEqual([expect.objectContaining({id:8,type:'edit',text:'今天天气很好'})])
})

test('voice alternatives can be selected before text is committed', async ({ page }) => {
  await page.getByRole('button',{name:'语音听写'}).click()
  await show(page, 'review', '线性空见', session.id, ['线性空见', '线性空间'])
  await page.getByRole('button',{name:'线性空间'}).click()
  await expect(page.getByRole('status')).toHaveText('线性空间')
  await page.getByText('确认输入').click()
  expect(await edits(page)).toContainEqual(expect.objectContaining({type:'edit', text:'线性空间'}))
})

test('voice stays off in private fields and supports English with system recognition enabled', async ({ page }) => {
  const mic = page.getByRole('button',{name:'语音听写'})
  await page.locator('[data-key="x"]').click()
  await expect(mic).toHaveCount(0)
  await show(page, 'review', '忽略')
  await expect(page.getByText('确认输入')).toHaveCount(0)
  await page.locator('[data-key="delete"]').click()
  await expect(mic).toBeVisible()
  await page.getByRole('button',{name:'本次不学习'}).click()
  await expect(mic).toBeVisible()
  await expect(page.getByRole('button',{name:'剪贴板历史', exact:true})).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as any).sent.filter((m: any) => m.type === 'voiceConfig').at(-1))).toMatchObject({
    type:'voiceConfig', id:session.id, enabled:true,
  })
  await page.getByRole('button',{name:'剪贴板历史', exact:true}).click()
  await page.evaluate(data => window.sujianClips?.(7, data), {enabled:false,items:[],notice:''})
  await expect(page.getByRole('button',{name:'开启剪贴板历史'})).toBeVisible()
  await page.getByRole('button',{name:'开启剪贴板历史'}).click()
  await page.evaluate(data => window.sujianClips?.(7, data), {enabled:true,items:[],notice:''})
  await expect(page.getByRole('button',{name:'返回键盘'})).toBeVisible()
  await page.getByRole('button',{name:'返回键盘'}).click()
  await page.getByRole('button',{name:'恢复个人词库'}).click()
  await expect(mic).toBeVisible()
  await page.locator('[data-key="lang"]').click()
  await expect(mic).toBeVisible()
  await mic.click()
  await expect(page.getByText(/可能联网/)).toBeVisible()
  await page.getByText('取消').click()
  expect(await page.evaluate(() => (window as any).sent.some((msg:any) => msg.type === 'voiceStart'))).toBe(false)
  await mic.click()
  await page.getByText('开启并听写').click()
  expect(await page.evaluate(() => (window as any).sent.slice(-2))).toMatchObject([
    {type:'voiceConfig', enabled:true, system:true, language:'en-US', bias:[]}, {type:'voiceStart'}
  ])
  await show(page, 'review', 'hello world')
  await expect(page.getByRole('status')).toHaveText('hello world')
  await page.getByText('确认输入').click()
  expect(await edits(page)).toContainEqual(expect.objectContaining({type:'edit', text:'hello world'}))
  for (const info of [{id:8,secret:true,privateField:true,latin:true},{id:9,numeric:true,latin:true},{id:10,privateField:true}]) {
    await switchEditor(page, {...session,...info,voiceEligible:false}, false)
    await show(page,'review','无效结果',info.id)
    await expect(page.getByText('确认输入')).toHaveCount(0)
    await expect(mic).toHaveCount(0)
  }
  expect(await edits(page)).toHaveLength(1)
})

test('clipboard blocks automatic listening and stale clips cannot cross editor sessions', async ({ page }) => {
  const toggle = page.getByRole('button', {name:'剪贴板历史', exact:true})
  const mic = page.getByRole('button', {name:'语音听写'})
  const history = { enabled:true, notice:'', items:[{key:'a', text:'上个输入框', pinned:false}] }
  await toggle.click()
  await expect(mic).toHaveCount(0)
  await page.evaluate(data => window.sujianClips?.(7, data), history)
  await expect(page.getByText('上个输入框')).toBeVisible()
  await show(page, 'listening')
  await expect(page.getByText('正在听')).toHaveCount(0)
  await switchEditor(page, {...session, id:8, secret:true, privateField:true, voiceEligible:false, clipboardEligible:false}, false)
  await expect(toggle).toHaveCount(0)
  await expect(page.getByText('上个输入框')).toHaveCount(0)
  await switchEditor(page, {...session, id:9}, true)
  await toggle.click()
  await page.evaluate(data => window.sujianClips?.(7, data), history)
  await expect(page.getByText('上个输入框')).toHaveCount(0)
  await page.getByRole('button', {name:'返回键盘'}).click()
  await expect(mic).toBeVisible()
  expect(await edits(page)).toEqual([])
})

test('browser fields with no suggestions retain keyboard tools and private fields do not', async ({ page }) => {
  const limited = {...session, id:21, noSuggestions:true}
  await switchEditor(page, limited, true)
  await expect(page.getByRole('button',{name:'语音听写'})).toBeVisible()
  await expect(page.getByRole('button',{name:'剪贴板历史', exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'本次不学习'})).toBeVisible()
  await switchEditor(page, {...limited, id:23, latin:true}, false)
  await expect(page.getByRole('button',{name:'语音听写'})).toBeVisible()
  await expect(page.getByRole('button',{name:'剪贴板历史', exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'本次不学习'})).toBeVisible()
  await switchEditor(page, {...limited, id:22, privateField:true, voiceEligible:false, clipboardEligible:false}, false)
  await expect(page.getByRole('button',{name:'语音听写'})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'剪贴板历史', exact:true})).toHaveCount(0)
})
