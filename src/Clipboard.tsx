import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ClipboardList, Pin, PinOff, Trash2 } from 'lucide-react'
import { android, send, type ClipItem, type ClipState } from './android'
import type { KeyboardController } from './useKeyboard'

type Action = 'enable' | 'disable' | 'clear' | 'delete' | 'pin'
export const clipLimit = 50
const empty: ClipState = { enabled: false, items: [], notice: '' }

// The browser edition only sees explicit clipboard events in this note. No
// polling, clipboard-read permission or persistent browser storage is needed.
function newest(items: ClipItem[], entry: ClipItem) {
  return [entry, ...items.filter(item => item.key !== entry.key)]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, clipLimit)
}

export function useClipboard(input: KeyboardController, pauseCapture = false) {
  const current = useRef(input)
  current.current = input
  const session = input.session
  const id = session?.id ?? 0
  const allowed = !input.incognito && (!session || (session.clipboardEligible && !session.privateField && !session.secret && !session.numeric))
  const available = allowed && !input.doc.py
  const [requested, setRequested] = useState(false)
  const open = available && requested
  const [state, setState] = useState<ClipState | null>(android ? null : empty)
  const sequence = useRef(0)

  useLayoutEffect(() => {
    if (!available) setRequested(false)
  }, [available])
  useLayoutEffect(() => {
    if (!android) return
    if (open) window.sujianClips = (target, data) => { if (target === id) setState(data) }
    else setState(null)
    if (session) window.sujianClipCommit = target => { if (target === id) current.current.resetExternal() }
    else if (open) window.sujianNotePaste = text => { current.current.insert(text); current.current.setHideSuggestions(true); setRequested(false) }
    send('clipConfig', id, { allowed, open, pauseCapture })
    return () => { delete window.sujianClips; delete window.sujianClipCommit; delete window.sujianNotePaste }
  }, [allowed, open, id, !!session, pauseCapture])

  function record(text: string) {
    if (android || !allowed || pauseCapture || !state?.enabled || !text.trim()) return
    const key = String(++sequence.current)
    setState(old => {
      if (!old?.enabled) return old
      if (text.length > 4096) return { ...old, notice: '已跳过超过 4096 字符的内容' }
      const entry = old.items.find(item => item.text === text) ?? { key, text, pinned: false }
      return { ...old, items: newest(old.items, entry), notice: '' }
    })
  }

  function act(action: Action, key?: string) {
    if (!open) return
    if (android) { send('clipAction', id, { action, key }); return }
    setState(old => {
      if (action === 'disable') return empty
      if (action === 'enable' || action === 'clear') return { ...empty, enabled: true }
      const entry = old?.items.find(item => item.key === key)
      if (!old || !entry) return old
      if (action === 'delete') return { ...old, items: old.items.filter(item => item.key !== key), notice: '' }
      if (!entry.pinned && old.items.filter(item => item.pinned).length >= 5) return { ...old, notice: '最多固定 5 条' }
      return { ...old, items: newest(old.items, { ...entry, pinned: !entry.pinned }), notice: '' }
    })
  }

  function paste(item: ClipItem) {
    if (!open || !state?.items.includes(item)) return
    if (android && session) { send('clipPaste', id, { key: item.key }); setRequested(false) }
    else if (android) send('clipAction', id, { action: 'paste', key: item.key })
    else { input.insert(item.text); input.setHideSuggestions(true); setRequested(false) }
  }

  return { available, open, state, pauseCapture, record, act, paste, setOpen: setRequested }
}

type Props = { clips: ReturnType<typeof useClipboard>; web?: boolean }

export function ClipboardButton({ clips }: Props) {
  return clips.available ? <button className="clip-toggle" aria-label="剪贴板历史" title="剪贴板历史" aria-expanded={clips.open}
    onClick={() => clips.setOpen(!clips.open)}><ClipboardList size={17} /></button> : null
}

export function ClipboardSheet({ clips, web = false }: Props) {
  const [confirm, setConfirm] = useState<'disable' | 'clear' | null>(null)
  const { state, act } = clips
  return <section className={`keyboard clipboard-sheet${web ? ' web-clipboard' : ''}`} aria-label="剪贴板历史" onMouseDown={e => e.preventDefault()}>
    <div className="clip-header">
      <button className="clip-back" aria-label="返回键盘" onClick={() => clips.setOpen(false)}><ArrowLeft size={18} /></button>
      <strong>剪贴板</strong>
      {state?.enabled && <>
        <small>{state.items.length}/{clipLimit}</small>
        <button disabled={!state.items.length} aria-label="清空剪贴板历史" onClick={() => setConfirm('clear')}>清空</button>
        <button aria-label="关闭剪贴板历史" onClick={() => setConfirm('disable')}>关闭历史</button>
      </>}
    </div>
    {!state ? <div className="clip-message" role="status">读取中…</div>
      : !state.enabled ? <div className="clip-message">
        <p>{android ? `使用素键时，在本机保存当前和新复制的文本。最多 ${clipLimit} 条，未固定的保留 24 小时。` : `仅记录在本页复制、剪切或粘贴的文本，最多 ${clipLimit} 条。刷新或关闭页面后清空。`}</p>
        <button className="clip-primary" onClick={() => act('enable')}>开启剪贴板历史</button>
      </div>
      : confirm ? <div className="clip-message">
        <p>{confirm === 'disable' ? '关闭后停止记录，并删除全部历史，包括固定项。' : '清空全部历史，包括固定项。'}系统剪贴板不受影响。</p>
        <div className="clip-actions"><button onClick={() => setConfirm(null)}>取消</button>
          <button className="clip-danger" onClick={() => { act(confirm); setConfirm(null) }}>{confirm === 'disable' ? '确认关闭' : '确认清空'}</button></div>
      </div>
      : <>
        <div className="clip-hint" role="status">{state.notice || (clips.pauseCapture ? '已暂停记录 · 可粘贴已有内容' : android ? '轻点粘贴 · 未固定的保留 24 小时' : '轻点粘贴 · 仅限当前页面')}</div>
        {state.items.length ? <div className="clip-list">
          {state.items.map((item, i) => <div className={`clip-item${item.pinned ? ' pinned' : ''}`} key={item.key}>
            <button className="clip-paste" onClick={() => clips.paste(item)}><span dir="auto">{item.text}</span></button>
            <button className="clip-pin" aria-label={`${item.pinned ? '取消固定' : '固定'}第${i + 1}条`} aria-pressed={item.pinned} onClick={() => act('pin', item.key)}>
              {item.pinned ? <PinOff size={15}/> : <Pin size={15}/>}</button>
            <button className="clip-delete" aria-label={`删除第${i + 1}条`} onClick={() => act('delete', item.key)}><Trash2 size={15}/></button>
          </div>)}
        </div> : <div className="clip-message"><p>还没有记录<br/>{android ? '复制文字后，在这里粘贴' : '试试在笔记里复制一段文字'}</p></div>}
      </>}
  </section>
}
