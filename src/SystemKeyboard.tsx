import { useEffect, useState } from 'react'
import { ChevronDown, Globe, LockKeyhole, Settings, ShieldCheck, ShieldOff } from 'lucide-react'
import { send, type Session } from './android'
import { usePreferences } from './preferences'
import { loadExtension, useExtension } from './extension'
import { useKeyboard } from './useKeyboard'
import Keyboard from './Keyboard'

function Board({ session }: { session: Session }) {
  const preferences = usePreferences()
  const extension = useExtension()
  const [temporary, setTemporary] = useState(false)
  const privateMode = session.privateField || temporary
  const settings = privateMode ? { ...preferences.settings, learning: false, preview: false, correct: false, sound: false } : preferences.settings
  const prefs = { ...preferences, settings, words: privateMode ? [] : preferences.words }
  const input = useKeyboard(prefs, { ...session, privateField: privateMode })
  const { doc, layout, language } = input
  const state = session.secret ? '密码 · 不学习' : privateMode ? '本次不学习' : layout === 'emoji' ? '表情' : layout === 'math' ? '数理' : layout === 'numbers' ? '数字' : layout === 'symbols' ? '符号' : language === 'zh' ? '拼音' : 'English'
  const loaded = extension.phase === 'ready'
  return <div className={`app sujian ime${settings.dark ? ' dark' : ''}`}>
    <div className="keyboard-tools">
      <button aria-label="切换输入法" onClick={() => send('picker', session.id)}><Globe size={17}/></button>
      {session.secret && <LockKeyhole size={14}/>}
      <span className={`keyboard-state${doc.py ? ' typing' : ''}`}>{doc.py || state}{!doc.py && !privateMode && loaded && language === 'zh' && layout === 'letters' ? '  ·  扩展' : ''}</span>
      {doc.text.includes('□') && <button className="format-switch" onClick={() => input.press('nextSlot')}>下一格</button>}
      {layout === 'math' && <button className="format-switch" aria-label="切换数学输出格式" onClick={() => preferences.setSettings(old => ({ ...old, latex: !old.latex }))}>{settings.latex ? 'LaTeX' : '符号'} ⇄</button>}
      {!session.privateField && !session.numeric && <button aria-pressed={temporary} aria-label={temporary ? '恢复个人词库' : '本次不学习'} onClick={() => setTemporary(!temporary)}>{temporary ? <ShieldOff size={17} color="var(--accent)"/> : <ShieldCheck size={17}/>}</button>}
      {!session.secret && <button aria-label="键盘设置" onClick={() => send('settings', session.id)}><Settings size={16}/></button>}
      <button aria-label="隐藏键盘" onClick={() => send('hide', session.id)}><ChevronDown size={19}/></button>
    </div>
    <Keyboard input={input} settings={settings}/>
  </div>
}

export default function SystemKeyboard() {
  const [session, setSession] = useState<Session | null>(null)
  useEffect(() => {
    window.sujianSession = setSession
    window.SujianHost?.post('ready')
    void loadExtension(true)
    return () => { delete window.sujianSession }
  }, [])
  return session ? <Board key={session.id} session={session} /> : null
}
