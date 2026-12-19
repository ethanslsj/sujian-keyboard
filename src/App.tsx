import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, Copy, Eye, EyeOff, Keyboard as KeyboardIcon, LockKeyhole, Moon, Redo2, Settings, ShieldCheck, Sparkles, Sun, Trash2, Undo2 } from 'lucide-react'
import Editor from './Editor'
import Keyboard, { Reselect } from './Keyboard'
import Preedit from './Preedit'
import Panels, { type Panel } from './Panels'
import { RichMathText } from './MathRenderer'
import { usePreferences } from './preferences'
import { copyText, frame } from './text'
import { useKeyboard } from './useKeyboard'
import { extensionMeta, loadExtension, useExtension } from './extension'
import { getCoreWordCount } from './ime'
import { android, send } from './android'
import { ClipboardButton, ClipboardSheet, useClipboard } from './Clipboard'

export default function App() {
  const preferences = usePreferences()
  const { settings, setSettings } = preferences
  const input = useKeyboard(preferences)
  const clips = useClipboard(input)
  const extension = useExtension()
  const { doc, history } = input
  const field = useRef<HTMLDivElement>(null)
  const [panel, setPanel] = useState<Panel>(android && location.hash === '#settings' ? 'settings' : null)
  const [notice, setNotice] = useState('')
  const [copiedText, setCopiedText] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const selected = doc.text.slice(doc.start, doc.end)
  const copied = copiedText !== null && copiedText === doc.text
  const countSource = selected || doc.text
  const count = useMemo(() => {
    let total = 0
    for (const ch of countSource) if (!/\s/.test(ch)) total++
    return total
  }, [countSource])
  const slots = useMemo(() => {
    let total = 0
    for (let i = doc.text.indexOf('□'); i !== -1; i = doc.text.indexOf('□', i + 1)) total++
    return total
  }, [doc.text])

  useEffect(() => { void loadExtension(true) }, [])
  useEffect(() => {
    document.documentElement.style.background = settings.dark ? '#121316' : '#efefe9'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.dark ? '#121316' : '#ffffff')
    if (android) send('theme', undefined, { dark: settings.dark })
  }, [settings.dark])
  useEffect(() => () => clearTimeout(timeout.current), [])

  function notify(message: string) {
    clearTimeout(timeout.current)
    setNotice(message)
    timeout.current = setTimeout(() => { setNotice(''); setCopiedText(null) }, 2500)
  }
  async function copy() {
    const value = selected || doc.text
    if (await copyText(value)) { clips.record(value); setCopiedText(doc.text); notify('已复制') }
    else notify('无法访问剪贴板，请长按文字复制')
  }

  return <div className={`app sujian${settings.dark ? ' dark' : ''}`}>
    <div className="device">
      <header className="app-header flex items-center justify-between" onMouseDown={e => e.preventDefault()}>
        <div className="wordmark" aria-label="素键 Sujian"><span className="brand-glyph"><KeyboardIcon size={19} /></span><span className="brand-name">素键</span><span className="brand-subtitle">让输入回归简单</span></div>
        <div className="header-actions flex items-center">
          <button className="tool" aria-label={settings.dark ? '浅色模式' : '深色模式'} onClick={() => setSettings({ ...settings, dark: !settings.dark })}>{settings.dark ? <Sun /> : <Moon />}</button>
          <button className="tool" aria-label="键盘设置" onClick={() => setPanel('settings')}><Settings /></button>
        </div>
      </header>
      <div className="document-nav" onMouseDown={e => e.preventDefault()}>
        <div className="view-tabs" aria-label="编辑视图">
          <button aria-pressed={!preview} onClick={() => setPreview(false)}>笔记</button>
          <button aria-pressed={preview} onClick={() => setPreview(true)}>排版预览</button>
        </div>
        <button className={`privacy-badge${input.incognito ? ' private' : ''}`} onClick={() => { setPreview(false); input.toggleIncognito() }} aria-label={input.incognito ? '退出无痕输入' : '开启无痕输入'} title="无痕输入使用独立临时编辑区，不学习、不存草稿">
          {input.incognito ? <LockKeyhole size={13} /> : <ShieldCheck size={13} />}{input.incognito ? '无痕中' : '本地输入'}
        </button>
      </div>
      <main className="main">
        <div className={`workspace${input.hidden ? ' wide' : ''}`}>
          <section className="paper" aria-label="编辑区">
            <div className="note-heading"><span>{input.incognito ? '临时输入' : '随手记'}</span><span>{input.incognito ? '离开后清空' : '文字与数理，自然切换'}</span></div>
            <div className={preview ? 'editor-container visually-hidden-editor' : 'editor-container'}>
              <Editor input={input} fieldRef={field} active={!panel && !preview} onClipboard={clips.record} />
            </div>
            {preview && <div className="formatted-note" aria-label="排版预览" onCopy={() => {
              const value = window.getSelection()?.toString() || ''
              if (value) clips.record(value)
            }}><RichMathText text={doc.text || '还没有内容，回到笔记开始输入。'} /></div>}
            <div className="editing-tools flex items-center justify-between" onMouseDown={e => e.preventDefault()}>
              <div className="flex items-center">
                <button className="tool" aria-label="撤销" disabled={!input.canUndo} onClick={() => history()}><Undo2 /></button>
                <button className="tool" aria-label="重做" disabled={!input.canRedo} onClick={() => history(true)}><Redo2 /></button>
                <button className="tool" aria-label="输入助手" disabled={input.incognito} onClick={() => setPanel('assistant')}><Sparkles /></button>
                {slots > 0 && <button className="slot-button" onClick={() => { setPreview(false); input.press('nextSlot') }}>下一格 <span>{slots}</span></button>}
              </div>
              <div className="flex items-center">
                <span className="edit-count">{selected && '选中 '}{count} 字</span>
                <button className="tool clear" aria-label="清空" disabled={!doc.text} onClick={() => input.apply(frame(''))}><Trash2 /></button>
                <button className={`tool copy${copied ? ' copied' : ''}`} aria-label={selected ? '复制选中内容' : '复制'} disabled={!doc.text} onClick={copy}>{copied ? <Check /> : <Copy />}</button>
              </div>
            </div>
          </section>
          <div className="keyboard-tools" onMouseDown={e => e.preventDefault()}>
            <div className="flex items-center flex-1 min-w-0">
              <button aria-label="词库管理" onClick={() => setPanel('dictionary')}><BookOpen size={17} /></button>
              {doc.py ? <Preedit input={input} /> : <span className="keyboard-state">{input.incognito ? '无痕 · 不学习' : input.layout === 'math' ? '数理输入' : input.language === 'zh' ? '全拼 / 简拼' : 'English'}</span>}
            </div>
            <div className="flex items-center shrink-0">
              <Reselect input={input} />
              <ClipboardButton clips={clips} />
              {input.layout === 'math' && <button className="format-switch" aria-label="切换数学输出格式" onClick={() => { if (settings.latex) input.leaveMath(); setSettings({ ...settings, latex: !settings.latex }) }}>{settings.latex ? 'LaTeX' : '符号'}<span>⇄</span></button>}
              <button aria-label="切换排版预览" onClick={() => setPreview(!preview)}>{preview ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </div>
          </div>
          <Keyboard input={input} settings={settings} />
          {clips.open && <ClipboardSheet clips={clips} web />}
          <div className="phone-home" aria-hidden="true"><span /></div>
        </div>
        {notice && <div role="status" className="toast">{notice}</div>}
      </main>
    </div>
    <aside className="companion">
      <div className="companion-mark"><KeyboardIcon size={24} /></div>
      <h1>素键</h1><p className="companion-lead">文字、公式，<br />都顺着思路写。</p>
      <div className="companion-rule" />
      <p>全拼、简拼与中英混输。<br />空格选词，滑动移动光标。</p>
      <p>分式、积分与矩阵模板。<br />点下一格，接着写。</p>
      <button className="dictionary-link" onClick={() => setPanel('dictionary')}><BookOpen size={16} /><span>{((getCoreWordCount() + (extension.phase === 'ready' ? extensionMeta.count : 0)) / 10000).toFixed(1)} 万词条<span className="small">{extension.phase === 'ready' ? '扩展词库已启用' : '可添加扩展词库'}</span></span></button>
      <div className="companion-note"><ShieldCheck size={14} />输入内容留在你的设备</div>
    </aside>
    {panel && <Panels panel={panel} setPanel={setPanel} preferences={preferences} input={input} notify={notify} onClipboard={clips.record} />}
  </div>
}
