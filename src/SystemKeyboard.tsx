import { useEffect, useLayoutEffect, useState } from 'react'
import { ChevronDown, Globe, LockKeyhole, Mic, Settings, ShieldCheck, ShieldOff } from 'lucide-react'
import { send, type Session, type VoiceState } from './android'
import { usePreferences } from './preferences'
import { loadExtension, useExtension } from './extension'
import { useKeyboard } from './useKeyboard'
import Keyboard from './Keyboard'
import { ClipboardButton, ClipboardSheet, useClipboard } from './Clipboard'

function Board({ session }: { session: Session }) {
  const preferences = usePreferences()
  const extension = useExtension()
  const [temporary, setTemporary] = useState(false)
  const privateMode = session.privateField || temporary
  const settings = privateMode ? { ...preferences.settings, learning: false, preview: false, correct: false, sound: false } : preferences.settings
  const prefs = { ...preferences, settings, words: privateMode ? [] : preferences.words }
  const input = useKeyboard(prefs, { ...session, privateField: privateMode })
  const clips = useClipboard(input)
  const { doc, layout, language } = input
  const state = session.secret ? '密码 · 不学习' : privateMode ? '本次不学习' : layout === 'emoji' ? '表情' : layout === 'math' ? '数理' : layout === 'numbers' ? '数字' : layout === 'symbols' ? '符号' : language === 'zh' ? '拼音' : 'English'
  const loaded = extension.phase === 'ready'
  const [voice, setVoice] = useState<VoiceState | null>(null)
  const voiceAllowed = session.voiceEligible && !privateMode && !clips.open && !doc.py && layout === 'letters' && language === 'zh'
  useLayoutEffect(() => {
    window.sujianVoice = state => {
      if (state.id === session.id) setVoice(voiceAllowed && state.phase !== 'idle' ? state : null)
    }
    send('voiceConfig', session.id, { enabled: voiceAllowed })
    if (!voiceAllowed) setVoice(null)
    return () => { delete window.sujianVoice }
  }, [session, voiceAllowed])
  if (voice && voiceAllowed) {
    const title = {idle: '', preparing: '正在加载离线语音包…', listening: '正在听', finishing: '正在识别…', review: '确认听写', error: '听写未完成', permission: '开启离线听写'}[voice.phase]
    const cancel = () => { setVoice(null); send('voiceCancel', session.id) }
    return <div className={`app sujian ime${settings.dark ? ' dark' : ''}`}>
      <div className="keyboard-tools">
        <button className="format-switch" onClick={cancel}>取消</button>
        <span className="voice-title"><Mic size={16}/>{title}</span>
        <button aria-label="隐藏键盘" onClick={() => send('hide', session.id)}><ChevronDown size={19}/></button>
      </div>
      <section className="voice-sheet">
        <div className="voice-text" role="status">{voice.text || (voice.phase === 'listening' ? '请说普通话，停顿后会自动结束' : '语音只在本机处理')}</div>
        <div className="voice-actions">
          {voice.phase === 'permission' && <button onClick={() => send('settings', session.id, { microphone: true })}>申请麦克风权限</button>}
          {voice.phase === 'listening' && <button onClick={() => send('voiceStop', session.id)}>结束听写</button>}
          {(voice.phase === 'review' || voice.phase === 'error') && <button onClick={() => send('voiceStart', session.id)}>重新听写</button>}
          {voice.phase === 'review' && <button onClick={() => { cancel(); input.insert(voice.text) }}>确认输入</button>}
        </div>
      </section>
    </div>
  }
  return <div className={`app sujian ime${settings.dark ? ' dark' : ''}`}>
    <div className="keyboard-tools">
      <button aria-label="切换输入法" onClick={() => send('picker', session.id)}><Globe size={17}/></button>
      {session.secret && <LockKeyhole size={14}/>}
      <span className={`keyboard-state${doc.py ? ' typing' : ''}`}>{doc.py || state}{!doc.py && !privateMode && loaded && language === 'zh' && layout === 'letters' ? '  ·  扩展' : ''}</span>
      {voiceAllowed && <button aria-label="离线听写" onClick={() => send('voiceStart', session.id)}><Mic size={17}/></button>}
      {doc.text.includes('□') && <button className="format-switch" onClick={() => input.press('nextSlot')}>下一格</button>}
      {layout === 'math' && <button className="format-switch" aria-label="切换数学输出格式" onClick={() => preferences.setSettings(old => ({ ...old, latex: !old.latex }))}>{settings.latex ? 'LaTeX' : '符号'} ⇄</button>}
      <ClipboardButton clips={clips} />
      {!session.privateField && !session.numeric && <button aria-pressed={temporary} aria-label={temporary ? '恢复个人词库' : '本次不学习'} onClick={() => setTemporary(!temporary)}>{temporary ? <ShieldOff size={17} color="var(--accent)"/> : <ShieldCheck size={17}/>}</button>}
      {!session.secret && <button aria-label="键盘设置" onClick={() => send('settings', session.id)}><Settings size={16}/></button>}
      <button aria-label="隐藏键盘" onClick={() => send('hide', session.id)}><ChevronDown size={19}/></button>
    </div>
    {clips.open ? <ClipboardSheet clips={clips} /> : <Keyboard input={input} settings={settings}/>}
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
