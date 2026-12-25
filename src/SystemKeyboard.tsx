import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Globe, LockKeyhole, Mic, Settings, ShieldCheck, ShieldOff } from 'lucide-react'
import { send, type Session, type VoiceState } from './android'
import { usePreferences } from './preferences'
import { loadExtension, useExtension } from './extension'
import { useKeyboard } from './useKeyboard'
import Keyboard, { Reselect } from './Keyboard'
import Preedit from './Preedit'
import { ClipboardButton, ClipboardSheet, useClipboard } from './Clipboard'
import { scienceTerms } from './ime'

function Board({ session }: { session: Session }) {
  const preferences = usePreferences()
  const extension = useExtension()
  const [temporary, setTemporary] = useState(false)
  const noLearning = session.privateField || temporary
  const settings = noLearning ? { ...preferences.settings, learning: false } : preferences.settings
  const prefs = { ...preferences, settings, words: noLearning ? [] : preferences.words, pairs: noLearning ? [] : preferences.pairs }
  const input = useKeyboard(prefs, temporary ? { ...session, noSuggestions: true } : session)
  const clips = useClipboard(input, temporary)
  const { doc, layout, language } = input
  const state = session.secret ? '密码 · 不学习' : noLearning ? '本次不学习' : layout === 'emoji' ? '表情' : layout === 'math' ? '数理' : layout === 'numbers' ? '数字' : layout === 'symbols' ? '符号' : language === 'zh' ? '拼音' : 'English'
  const loaded = extension.phase === 'ready'
  const [voice, setVoice] = useState<VoiceState | null>(null)
  const [voiceChoice, setVoiceChoice] = useState('')
  const showMic = session.voiceEligible && !clips.open && !doc.py && layout === 'letters'
  const voiceAllowed = showMic && (language === 'zh' || settings.systemSpeech)
  const [offerSystem, setOfferSystem] = useState(false)
  const startWhenEnabled = useRef(false)
  const speechBias = useMemo(() => {
    if (!voiceAllowed || !settings.systemSpeech || language !== 'zh') return []
    const context = doc.text.slice(Math.max(0, doc.start - 32), doc.start)
    const subject = /物理|力学|电磁|热学|量子|波动|能量|速度|电路/.test(context) ? '物理'
      : /代数|矩阵|线性|向量|空间|映射|特征/.test(context) ? '高等代数'
      : /数学|微积分|导数|积分|级数|极限/.test(context) ? '微积分' : session.context
    if (!subject) return []
    return [...new Set(scienceTerms.filter(term => term.subject === subject).slice(0, 48).map(term => term.text))]
  }, [doc.text, doc.start, language, settings.systemSpeech, session.context, voiceAllowed])
  useEffect(() => {
    document.documentElement.style.background = settings.dark ? '#1a1b1f' : '#e3e5ea'
    send('theme', undefined, { dark: settings.dark })
  }, [settings.dark])
  useLayoutEffect(() => {
    window.sujianVoice = state => {
      if (state.id === session.id) {
        setVoice(voiceAllowed && state.phase !== 'idle' ? state : null)
        if (state.phase !== 'review') setVoiceChoice('')
        else setVoiceChoice(state.candidates?.[0] || state.text)
      }
    }
    send('voiceConfig', session.id, { enabled: voiceAllowed, system: settings.systemSpeech, language: language === 'en' ? 'en-US' : 'zh-CN', bias: speechBias })
    if (startWhenEnabled.current) {
      startWhenEnabled.current = false
      if (voiceAllowed && settings.systemSpeech && language === 'en') send('voiceStart', session.id)
    }
    if (!showMic || voiceAllowed) setOfferSystem(false)
    if (!voiceAllowed) setVoice(null)
    return () => { delete window.sujianVoice }
  }, [session, showMic, voiceAllowed, settings.systemSpeech, language, speechBias])
  if (offerSystem && showMic && !voiceAllowed) {
    return <div className={`app sujian ime${settings.dark ? ' dark' : ''}`}>
      <div className="keyboard-tools">
        <button className="format-switch" onClick={() => setOfferSystem(false)}>取消</button>
        <span className="voice-title"><Mic size={16}/>英文听写</span>
        <button aria-label="隐藏键盘" onClick={() => send('hide', session.id)}><ChevronDown size={19}/></button>
      </div>
      <section className="voice-sheet">
        <div className="voice-text">英文听写需要系统语音服务。开启后，中英文都会优先使用系统识别，服务可能联网处理语音。</div>
        <div className="voice-actions"><button onClick={() => {
          startWhenEnabled.current = true
          preferences.setSettings(old => ({ ...old, systemSpeech: true }))
        }}>开启并听写</button></div>
      </section>
    </div>
  }
  if (voice && voiceAllowed) {
    const title = {idle: '', preparing: voice.engine === 'offline' ? '正在加载离线语音包…' : '正在准备系统语音…', listening: '正在听', finishing: '正在识别…', review: '确认听写', error: '听写未完成', permission: '开启语音听写'}[voice.phase]
    const cancel = () => { setVoice(null); setVoiceChoice(''); send('voiceCancel', session.id) }
    return <div className={`app sujian ime${settings.dark ? ' dark' : ''}`}>
      <div className="keyboard-tools">
        <button className="format-switch" onClick={cancel}>取消</button>
        <span className="voice-title"><Mic size={16}/>{title}</span>
        <button aria-label="隐藏键盘" onClick={() => send('hide', session.id)}><ChevronDown size={19}/></button>
      </div>
      <section className="voice-sheet">
        <div className="voice-text" role="status">{(voice.phase === 'review' && voiceChoice) || voice.text || (voice.phase === 'listening' ? `请说${language === 'zh' ? '普通话' : '英语'}，停顿后会自动结束` : voice.engine === 'system' ? '系统语音服务可能通过网络处理声音' : '语音只在本机处理')}</div>
        {voice.phase === 'review' && (voice.candidates?.length || 0) > 1 && <div className="voice-candidates" aria-label="听写候选">{voice.candidates!.map(candidate => <button key={candidate} aria-pressed={voiceChoice === candidate} onClick={() => setVoiceChoice(candidate)}>{candidate}</button>)}</div>}
        <div className="voice-actions">
          {voice.phase === 'permission' && <button onClick={() => send('settings', session.id, { microphone: true })}>申请麦克风权限</button>}
          {voice.phase === 'listening' && <button onClick={() => send('voiceStop', session.id)}>结束听写</button>}
          {(voice.phase === 'review' || voice.phase === 'error') && <button onClick={() => send('voiceStart', session.id)}>重新听写</button>}
          {voice.phase === 'review' && <button onClick={() => { const result = voiceChoice || voice.text; cancel(); input.insert(result) }}>确认输入</button>}
        </div>
      </section>
    </div>
  }
  return <div className={`app sujian ime${settings.dark ? ' dark' : ''}`}>
    <div className="keyboard-tools">
      <button aria-label="切换输入法" onClick={() => send('picker', session.id)}><Globe size={17}/></button>
      {session.secret && <LockKeyhole size={14}/>}
      {doc.py ? <Preedit input={input} /> : <span className="keyboard-state">{state}{!noLearning && loaded && language === 'zh' && layout === 'letters' ? '  ·  扩展' : ''}</span>}
      {!clips.open && <Reselect input={input} />}
      {showMic && <button aria-label="语音听写" onClick={() => voiceAllowed ? send('voiceStart', session.id) : setOfferSystem(true)}><Mic size={17}/></button>}
      {doc.text.includes('□') && <button className="format-switch" onClick={() => input.press('nextSlot')}>下一格</button>}
      {layout === 'math' && <button className="format-switch" aria-label="切换数学输出格式" onClick={() => { if (settings.latex) input.leaveMath(); preferences.setSettings(old => ({ ...old, latex: !old.latex })) }}>{settings.latex ? 'LaTeX' : '符号'} ⇄</button>}
      <ClipboardButton clips={clips} />
      {!session.privateField && !session.numeric && <button aria-pressed={temporary} aria-label={temporary ? '恢复个人词库' : '本次不学习'} title="暂停学习、个人词库、英文自动纠错和剪贴板记录" onClick={() => setTemporary(!temporary)}>{temporary ? <ShieldOff size={17} color="var(--accent)"/> : <ShieldCheck size={17}/>}</button>}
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
