import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, BookOpen, Check, ChevronRight, CircleHelp, Copy, Download, LockKeyhole, Mic, Plus, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import { calculate, simplify, toLatex, typeset } from './assistant'
import { feedback } from './Key'
import { codeFor, memoryBackup, mergeMemory, pairLimit, remember, rememberPair, wordLimit, type Preferences, type usePreferences } from './preferences'
import { copyText } from './text'
import type { KeyboardController } from './useKeyboard'
import './panels.css'
import { extensionMeta, loadExtension, removeExtension, useExtension } from './extension'
import { getCoreWordCount, scienceTerms } from './ime'
import { android, send } from './android'
import { clipLimit } from './Clipboard'

const titles = { settings: '键盘设置', privacy: '本地模式', dictionary: '个人词库', guide: '使用技巧', assistant: '输入助手' }
type Screen = keyof typeof titles
export type Panel = Screen | null
type Prefs = ReturnType<typeof usePreferences>
interface PanelProps {
  panel: Screen
  setPanel: (value: Panel) => void
  preferences: Prefs
  input: KeyboardController
  notify: (text: string) => void
  onClipboard?: (text: string) => void
}

function Toggle({ title, hint, name, prefs }: { title: string; hint?: string; name: keyof Preferences; prefs: Prefs }) {
  const { settings, setSettings } = prefs
  return (
    <button role="switch" className="setting-row" aria-label={title} aria-checked={settings[name]}
      onClick={() => {
        const next = { ...settings, [name]: !settings[name] }
        setSettings(next)
        if (next[name] && (name === 'haptics' || name === 'sound')) feedback(next)
      }}>
      <span>{title}{hint && <small>{hint}</small>}</span><span className="switch" />
    </button>
  )
}

function BreathInput() {
  const [status, setStatus] = useState({ granted: false, sensor: false, automatic: false })
  useEffect(() => {
    window.sujianVoiceOptions = setStatus
    send('voiceStatus')
    return () => { delete window.sujianVoiceOptions }
  }, [])
  return <>
    <h3>语音听写</h3>
    <button role="switch" className="setting-row" aria-label="气息输入" aria-checked={status.automatic} disabled={!status.sensor}
      onClick={() => status.automatic ? send('voiceDisable') : send('voicePermission', undefined, { automatic: true })}>
      <span>气息输入<small>{status.sensor ? '靠近听筒开始听写，移开后检查文字并确认。' : '此设备没有接近传感器，可点麦克风手动听写。'}</small></span><span className="switch" />
    </button>
    <button className="setting-row" onClick={() => send(status.granted ? 'voiceSystem' : 'voicePermission')}>
      <span>{status.granted ? '管理麦克风权限' : '允许手动听写'}<small>中文使用本机识别；启用系统识别后可听写中英文。确认后才上屏。</small></span><Mic />
    </button>
    {!status.granted && <button className="panel-note" onClick={() => send('voiceSystem')}>没有出现授权提示？去系统设置开启</button>}
  </>
}

function WordBook({ prefs }: { prefs: Prefs }) {
  const extension = useExtension()
  const { words, pairs, setWords, setPairs } = prefs
  const latest = useRef(prefs)
  latest.current = prefs
  const [associations, setAssociations] = useState(false)
  const [trigger, setTrigger] = useState('')
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  const [clear, setClear] = useState(false)
  const [filter, setFilter] = useState('')
  const [limit, setLimit] = useState(60)
  const term = filter.trim().toLowerCase()
  const entries = useMemo(() => associations ? [...pairs].reverse().sort((a, b) => Number(!!b.manual) - Number(!!a.manual)) : words, [associations, pairs, words])
  const found = term ? entries.filter(entry => entry.text.toLowerCase().includes(term) || ('key' in entry ? entry.key : entry.code).includes(term)) : entries
  const file = useRef<HTMLInputElement>(null)
  const firstInput = useRef<HTMLInputElement>(null)

  function resetForm() {
    setClear(false)
    setFilter('')
    setLimit(60)
    setTrigger('')
    setText('')
    setStatus('')
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = text.trim()
    if (associations) {
      const key = trigger.trim()
      if (!/^\p{Script=Han}{1,8}$/u.test(key) || !value) { setStatus('请填写 1 至 8 个汉字的前文和联想内容'); return }
      const updated = rememberPair(pairs, key, value, undefined, true)
      if (updated === pairs) { setStatus('自定义联想已满，请先删除一条'); return }
      setPairs(updated)
    } else {
      const code = codeFor(trigger.trim())
      if (!/^[a-z]{1,64}$/.test(code) || !value) { setStatus('请填写词条和对应的拼音字母'); return }
      const updated = remember(words, code, value, true)
      if (updated === words) { setStatus('自定义词条已满，请先删除一条'); return }
      setWords(updated)
    }
    resetForm()
    setStatus(associations ? '已添加联想' : '已添加到词库')
    firstInput.current?.focus()
  }

  function download() {
    const data = memoryBackup(words, pairs)
    if (android) { send('export', undefined, { data }); return }
    const blob = new Blob([data], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.download = 'sujian-words.json'
    anchor.href = url
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 3000)
  }

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const data = e.target.files?.[0]
    if (!data) return
    e.target.value = ''
    try {
      if (data.size > 6_000_000) throw new Error()
      const backup = JSON.parse(await data.text())
      const current = latest.current
      const merged = mergeMemory(backup, current.words, current.pairs)
      setWords(merged.words)
      setPairs(merged.pairs)
      resetForm()
      if (merged.pairs.length && !merged.words.length) setAssociations(true)
      const count = merged.pairs.length ? '，' + merged.pairs.length + ' 条联想' : ''
      setStatus('合并完成，现有 ' + merged.words.length + ' 个词条' + count)
    } catch { setStatus('无法导入，请使用素键或轻键导出的 JSON 词库文件') }
  }

  return (
    <>
      <div className="dictionary-pack">
        <strong>基础词库 · {(getCoreWordCount() / 10000).toFixed(1)} 万条</strong>
        <p>含微积分、高等代数和物理共 {scienceTerms.length} 条专业词。试试 xxkjian（线性空间）、echjfen（二重积分）。</p>
        <strong>扩展词库 · +{(extensionMeta.count / 10000).toFixed(1)} 万条</strong>
        <p>补充日常用语、专业词汇和生僻字。{android ? '随安装包提供，系统键盘与笔记共用。' : `约 ${(extensionMeta.bytes / 1048576).toFixed(1)} MiB，按需下载并保存在本机。只下载词库文件，不上传输入内容。`}</p>
        <div className="pack-actions">
          {extension.phase === 'ready' ? <button className="secondary" onClick={() => void removeExtension()}>{android ? '仅用基础词库' : '移除扩展包'}</button> : <button className="primary" disabled={extension.phase === 'loading'} onClick={() => void loadExtension()}>{extension.phase === 'loading' ? '正在加载…' : android ? '启用扩展词库' : extension.phase === 'error' ? '重新下载' : '下载并启用'}</button>}
          <a href="https://github.com/iDvel/rime-ice" target="_blank" rel="noreferrer" onClick={event => { if (android) { event.preventDefault(); send('source') } }}>来源与许可</a>
        </div>
        {extension.message && <p role="status">{extension.message}</p>}
      </div>
      <div role="group" aria-label="个人词库分类" className="tool-tabs flex mt-4">
        <button aria-pressed={!associations} onClick={() => { resetForm(); setAssociations(false) }}>词条与短语 · {words.length}</button>
        <button aria-pressed={associations} onClick={() => { resetForm(); setAssociations(true) }}>上下文联想 · {pairs.length}</button>
      </div>
      <p className="panel-note">{associations ? '输入前文后优先推荐对应内容，例如“周五下午 → 团建”。最多保留 ' + pairLimit + ' 条。' : '自定义词条优先显示，最多保留 ' + wordLimit + ' 条。'}导入和导出包含词条、短语与联想。</p>
      <form className="add-word" onSubmit={add}>
        {associations ? <>
          <input ref={firstInput} aria-label="联想前文" required placeholder="前文，如周五下午" maxLength={16} value={trigger} onChange={event => setTrigger(event.target.value)} />
          <input aria-label="联想内容" required placeholder="如团建" maxLength={32} value={text} onChange={event => setText(event.target.value)} />
        </> : <>
          <input ref={firstInput} aria-label="词条" required placeholder="词条或短语" maxLength={60} value={text} onChange={event => setText(event.target.value)} />
          <input aria-label="拼音" required placeholder="拼音或简写" maxLength={64} autoCapitalize="off" autoCorrect="off" value={trigger} onChange={event => setTrigger(event.target.value)} />
        </>}
        <button type="submit" aria-label={associations ? '添加联想' : '添加词条'} className="primary"><Plus size={21} /></button>
      </form>
      <div className="word-controls flex items-center gap-3">
        <input type="file" accept="application/json,.json" hidden ref={file} onChange={upload} />
        <button onClick={() => file.current?.click()}><Upload />导入</button>
        <button onClick={download} disabled={!words.length && !pairs.length}><Download />导出</button>
        <button className="ms-auto" disabled={!words.length && !prefs.pairs.length} onClick={() => setClear(!clear)}>清空词库</button>
      </div>
      {clear && <div className="confirmation flex items-center gap-3">确认删除全部词条和联想习惯？
        <button className="ms-auto" onClick={() => setClear(false)}>取消</button>
        <button className="danger" onClick={() => { setWords([]); setPairs([]); setClear(false); setStatus('词库和联想习惯已清空') }}>删除</button>
      </div>}
      {status && <p role="status" className="panel-note">{status}</p>}
      {(entries.length > 12 || filter) && <label className="word-search">
        <input type="search" aria-label="搜索个人词库" value={filter} onChange={event => { setFilter(event.target.value); setLimit(60) }} placeholder={associations ? '按前文或联想内容搜索' : '按词条或拼音搜索'}/>
        <small>{found.length} / {entries.length}</small>
      </label>}
      <div className="wordlist">
        {!found.length && <p className="panel-note py-7 text-center">{entries.length ? '没有匹配的' : '还没有'}{associations ? '联想' : '词条'}</p>}
        {found.slice(0, limit).map(entry => {
          const pair = 'key' in entry
          const name = pair ? entry.key + ' → ' + entry.text : entry.text
          const id = pair ? entry.key : entry.code
          const remove = () => {
            if (pair) setPairs(old => old.filter(item => item !== entry))
            else setWords(old => old.filter(item => item !== entry))
          }
          return <div key={id + ':' + entry.text} className="word-row flex items-center justify-between gap-4">
            <span className="min-w-0 flex-1 break-all">{name}{!pair && <small>{entry.code}</small>}</span>
            <small>{entry.manual ? '自定义' : entry.uses + ' 次'}</small>
            <button aria-label={'删除' + name} className="tool clear" onClick={remove}><Trash2 /></button>
          </div>
        })}
        {found.length > limit && <button className="secondary w-full" onClick={() => setLimit(limit + 60)}>显示更多</button>}
      </div>
    </>
  )
}

const tools = {
  排版: { apply: typeset, info: '调整标点与间距，将 x^2、sqrt()、pi 等写法转成数学符号。' },
  精简: { apply: simplify, info: '精简常见的重复、冗长表达，尽量保留原意。' },
  LaTeX: { apply: toLatex, info: '将常用运算符、上下标、希腊字母等转成 LaTeX 代码。' },
  计算: { apply: calculate, info: '计算选中的表达式或最后一行，支持四则运算、乘方、根号和常用函数。默认使用弧度。' },
}

function Assistant({ input, close, notify, onClipboard }: { input: KeyboardController; close: () => void; notify: (text: string) => void; onClipboard?: (text: string) => void }) {
  const [tab, setTab] = useState<keyof typeof tools>('排版')
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(copyTimer.current), [])
  const { text, start, end } = input.doc
  const calculation = tab === '计算'
  const original = text.slice(start, end) || (calculation ? text.trim().split('\n').pop() || '' : text)
  const output = original ? tools[tab].apply(original) : ''
  const same = !!original && original === output
  return (
    <>
      <div className="tool-tabs flex items-center">
        {(Object.keys(tools) as (keyof typeof tools)[]).map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => { window.clearTimeout(copyTimer.current); setTab(name); setCopied(false) }}>{name}</button>
        ))}
      </div>
      <p className="panel-note">{tools[tab].info}</p>
      <div className="result" aria-live="polite">
        {output || <span>{!original ? '请先输入文字或公式' : calculation ? '请输入有效的数值表达式，如 √(9) + 2²' : '没有可替换的内容'}</span>}
      </div>
      <p className="panel-note flex items-center gap-1.5"><LockKeyhole size={14} />{same ? '无需修改' : '仅在本地处理'} · {start !== end ? '选中内容' : calculation ? '最后一行' : '全部内容'}</p>
      <div className="dialog-buttons flex justify-end gap-3">
        <button className="secondary" disabled={!output} onClick={async () => {
          if (await copyText(output)) {
            onClipboard?.(output)
            window.clearTimeout(copyTimer.current)
            setCopied(true)
            copyTimer.current = window.setTimeout(() => setCopied(false), 2000)
          }
          else { close(); notify('复制失败，请检查剪贴板权限') }
        }}>{copied ? <Check size={17} /> : <Copy size={17} />}{copied ? '已复制' : '复制'}</button>
        <button className="primary" disabled={!output || same} onClick={() => {
          if (calculation && start === end) input.replace(text.trimEnd() + (/=$/.test(text.trimEnd()) ? ' ' : ' = ') + output)
          else input.replace(output)
          close()
        }}>{calculation && start === end ? '追加结果' : '替换原文'}</button>
      </div>
    </>
  )
}

const tips = [
  ['混合拼音', '每个音节都可以只打前几个字母。例如 xxkj、xxkjian 和 xianxkjian 都能找到“线性空间”。'],
  ...(android ? [['气息输入', '在设置中开启后，允许麦克风权限，打开字母键盘，将手机上方听筒靠近嘴边。出现听写面板后再说话，移开后检查文字并确认。也可单独手动听写。']] : []),
  ['拼音选词', '输入全拼或首字母简拼，空格选首词。长按逗号分隔音节，回车保留原文。实体键盘也可以按数字选词。'],
  ['表情推荐', '输入 nihao 时点 👋 可直接输入表情。先选“你好”再点 👋 则保留文字，英文也可在输入后追加表情。'],
  ['移动光标', '在空格键上左右滑动，也可以在文字中直接点按或拖选。'],
  ['数字与长按', '长按、上滑或下滑第一排字母输入角标数字。长按其他字母或常用符号，滑动选择更多字符。'],
  ['快速删除', '在退格键上向左滑动删除整词，按住连续删除。自动纠错后立即退格可恢复原文。'],
  ['大小写与语言', '双击或按住上箭头锁定大写。轻按“中/英”切换语言，实体键盘可轻按 Shift 或按 Ctrl+空格。'],
  ['数理输入', '所有数理分类顶部都有 + − × ÷ = ( )。长按括号可选方括号、花括号等。选中文本后按左括号可包裹选区。'],
  ['上下标', '点顶部 xₙ 后连续输入 i + 1，得到 xᵢ₊₁ 的下标。xⁿ 输入上标。再点一次或按空格结束。符号模式遇到缺少对应字符的字母，会保留为 _{iB} 等形式。'],
  ['字母变量', '数理键盘点“变量”直接输入 26 个字母，点 ⇧ 大写一次，双击锁定。第一行字母上下滑输入数字，横滑空格移动光标。'],
  ['拼音找符号', '中文模式下，试试输入 pai、genhao、qiuhe 或 alpha，直接在候选栏里选取对应符号。'],
  ['输入助手', '选择文字后轻点星光图标，在本地排版、精简、转换 LaTeX 或计算数值。'],
  ['公式模板', '输入 fenshi、juzhen 或 qiugen，点候选栏的模板或公式。也可以在数理键盘的“公式”页按拼音搜索。点“下一格”或按 Tab 填空，工具栏可切换符号与 LaTeX。反斜杠加命令也能补全。'],
  ['剪贴板历史', `点键盘上方的剪贴板图标开启。轻点粘贴，图钉可固定常用内容。最多 ${clipLimit} 条，可固定 5 条。` + (android ? '未固定内容保留 24 小时。密码框、无痕输入和系统标记为敏感的内容不会记录。' : '只记住在本页复制、剪切或粘贴的文字，刷新即清空。')],
  ['无痕输入', '笔记中轻点“本地输入”进入独立的临时输入区，停用词库学习和草稿保存。退出后恢复笔记并清空临时内容。'],
  android ? ['系统键盘', '在首页启用并选择素键。地球图标切换输入法，盾牌可在当前输入框暂停学习并停用个人词库，齿轮打开设置。密码框只直接输入，不学习词条。'] : ['放到主屏幕', '通过 HTTPS 打开后，在支持安装的手机浏览器中选择“添加到主屏幕”。网页剪贴板仅保存在当前页面，刷新后清空。'],
] as const

export default function Panels({ panel, setPanel, preferences, input, notify, onClipboard }: PanelProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [stack, setStack] = useState<Screen[]>([])
  const close = () => setPanel(null)
  const navigate = (next: Screen) => { setStack([...stack, panel]); setPanel(next) }
  const back = () => { setPanel(stack[stack.length - 1]); setStack(stack.slice(0, -1)) }
  const link = (next: Screen, icon: ReactNode) => (
    <button className="setting-row" onClick={() => navigate(next)}><span className="flex items-center gap-3">{icon}{titles[next]}</span><ChevronRight /></button>
  )
  const toggle = (key: keyof Preferences, label: string, hint?: string) => <Toggle name={key} title={label} hint={hint} prefs={preferences} />

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.focus({ preventScroll: true })
    return () => el.close()
  }, [])

  return (
    <dialog ref={dialog} className="panel" aria-labelledby="panel-title" onCancel={(e) => { e.preventDefault(); if (stack.length) back(); else close() }}
      onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="panel-inner">
        <div className="panel-heading flex items-center gap-2">
          {!!stack.length && <button className="tool back" aria-label="返回" onClick={back}><ArrowLeft /></button>}
          <h2 id="panel-title">{titles[panel]}</h2>
          <button className="tool close ms-auto" aria-label="关闭" onClick={close}><X /></button>
        </div>
        <div className="panel-body" key={panel}>
          {preferences.temporary && <p className="panel-note">本地存储不可用，设置和词库仅在本次页面内有效。</p>}
          {panel === 'settings' && <>
            {android && <BreathInput />}
            {android && toggle('systemSpeech', '优先使用系统语音识别', '支持中英文与语境提示；系统服务可能通过网络处理语音')}
            <h3>外观与反馈</h3>
            {toggle('dark', '深色外观', '同步应用于笔记本与系统键盘')}
            {toggle('haptics', '触感反馈', '在支持振动的设备上生效')}
            {toggle('sound', '按键音')}
            {toggle('preview', '按键放大')}
            <h3>输入偏好</h3>
            {toggle('correct', '智能纠错', '提示邻键候选，自动修正常见英文拼写')}
            {toggle('emojiSuggestions', '表情推荐', '根据拼音首选词和刚输入的中英文，在本机匹配表情')}
            {toggle('fuzzy', '模糊拼音', '补充平翘舌、n / l、in / ing 和 en / eng 的近音词')}
            {toggle('doubleSpace', '双击空格输入句号')}
            {toggle('latex', '默认输出 LaTeX', '关闭时使用可直接复制的数学符号')}
            {link('dictionary', <BookOpen />)}
            {link('privacy', <ShieldCheck />)}
            {link('guide', <CircleHelp />)}
          </>}
          {panel === 'privacy' && <>
            <p className="panel-note privacy-note">拼音候选、纠错、输入助手和剪贴板历史都在当前设备运行。{android ? '主页面可联网检查和下载更新，自动检查默认关闭。打字不触发更新检查。系统键盘不保存正文草稿。剪贴板历史首次手动开启，密码框和无痕输入期间暂停记录，并跳过系统标记为敏感的剪贴板。开启系统语音识别后，声音由 Android 语音服务处理，服务可能联网。' : '联网仅下载你选择的扩展词库，不发送输入内容；词库和草稿只保存在此浏览器中。网页剪贴板历史需手动开启，保存在当前页面内存。'}</p>
            {toggle('learning', '学习选词习惯', '记住选中的短词、确认保留的拼写和常用的上下文搭配，越近常用越靠前。关闭后停止新增，旧词条仍可在词库中管理。')}
            {toggle('keepDraft', '保留本地草稿', '再次打开时恢复输入内容。关闭后删除已保存的草稿。')}
            {link('dictionary', <BookOpen />)}
          </>}
          {panel === 'dictionary' && <WordBook prefs={preferences} />}
          {panel === 'guide' && tips.map(([name, description]) => <div key={name} className="tip"><strong>{name}</strong><p className="panel-note">{description}</p></div>)}
          {panel === 'assistant' && <Assistant input={input} close={close} notify={notify} onClipboard={onClipboard} />}
        </div>
      </div>
    </dialog>
  )
}
