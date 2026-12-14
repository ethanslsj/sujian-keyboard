import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { flushSync } from 'react-dom'
import type { Preferences } from './preferences'
import type { KeyboardController } from './useKeyboard'
import { touchEvidence } from './spatial'
import { android } from './android'

let audio: AudioContext | undefined
export function feedback(settings: Preferences, special = false) {
  if (settings.haptics) {
    if (android) window.SujianHost?.post('tap')
    else navigator.vibrate?.(special ? 12 : 8)
  }
  if (!settings.sound || !window.AudioContext) return
  try {
    const ctx = audio ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const tone = ctx.createOscillator()
    const volume = ctx.createGain()
    const t = ctx.currentTime
    tone.frequency.setValueAtTime(special ? 590 : 820, t)
    tone.frequency.exponentialRampToValueAtTime(130, t + 0.024)
    tone.type = 'triangle'
    volume.gain.setValueAtTime(0.12, t)
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.035)
    tone.connect(volume).connect(ctx.destination)
    tone.start(t)
    tone.stop(t + 0.04)
  } catch { /* Sound is optional on devices without audio permission. */ }
}

interface KeyProps {
  id: string
  label?: string
  unit?: number
  kind?: 'modifier' | 'return' | 'plain' | 'preedit-arrow'
  children?: ReactNode
  hint?: string
  input: KeyboardController
  settings: Preferences
  selected?: boolean
  options?: string[]
  popup?: string
  className?: string
}

export function Key({ id, label, input, settings, popup, hint, children, className, selected, options = [], unit = 1, kind }: KeyProps) {
  if (input.session?.secret) options = []
  const [pressed, setPressed] = useState(false)
  const [alternate, setAlternate] = useState(-1)
  const [menuX, setMenuX] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  const gesture = useRef({ x: 0, y: 0, pointer: -1, handled: false, preedit: false, count: 0, index: -1, optionWidth: 42, origin: 0 })
  const controller = useRef(input)
  const lastPointerUp = useRef(-Infinity)
  controller.current = input
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function stop() {
    window.clearTimeout(timer.current)
    setAlternate(-1)
    setPressed(false)
    gesture.current.pointer = -1
  }

  function repeatKey() {
    const g = gesture.current
    g.handled = true
    if (g.preedit && !controller.current.doc.py) return
    g.count++
    const byWord = id === 'delete' && g.count > 9 && !g.preedit
    controller.current.press(byWord ? 'deleteWord' : id)
    timer.current = window.setTimeout(repeatKey, byWord ? 145 : 78)
  }

  function down(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || gesture.current.pointer !== -1) return
    e.preventDefault()
    const button = e.currentTarget
    button.setPointerCapture(e.pointerId)
    setPressed(true)
    const g = gesture.current
    Object.assign(g, { x: e.clientX, y: e.clientY, pointer: e.pointerId, handled: false, preedit: !!input.doc.py, count: 0, index: -1 })
    feedback(settings, !!kind)
    if (id === 'delete' || id === 'left' || id === 'right') timer.current = window.setTimeout(repeatKey, 355)
    else if (id === 'shift') {
      timer.current = window.setTimeout(() => {
        g.handled = true
        controller.current.press('caps')
      }, 470)
    } else if (options.length) {
      timer.current = window.setTimeout(() => {
        const rect = button.getBoundingClientRect()
        const center = rect.left + rect.width / 2
        g.optionWidth = Math.min(43, Math.floor((window.innerWidth - 26) / options.length))
        const width = g.optionWidth * options.length
        g.origin = Math.min(window.innerWidth - width - 12, Math.max(12, center - g.optionWidth / 2))
        setMenuX(g.origin - center)
        g.index = 0
        setAlternate(0)
        feedback(settings)
      }, 375)
    }
  }

  function drag(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current
    if (g.pointer !== e.pointerId) return
    const dx = e.clientX - g.x
    if (id === 'space') {
      const step = window.innerWidth < 600 ? 9 : 14
      const movement = Math.trunc(dx / step)
      if (movement) {
        g.handled = true
        // Keep the DOM selection in sync before a following hardware key can read it.
        flushSync(() => controller.current.move(movement))
        g.x += movement * step
      }
    } else if (id === 'delete' && dx < -32 && !g.handled) {
      g.handled = true
      window.clearTimeout(timer.current)
      controller.current.press('deleteWord')
    } else if (g.index !== -1 && Math.abs(dx) > 8) {
      g.index = Math.min(options.length - 1, Math.max(0, Math.floor((e.clientX - g.origin) / g.optionWidth)))
      setAlternate(g.index)
    }
  }

  function up(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current
    if (g.pointer !== e.pointerId) return
    // A quick swipe can end before the browser delivers its final pointermove.
    if (id === 'space') drag(e)
    lastPointerUp.current = performance.now()
    const slide = hint && Math.abs(g.y - e.clientY) > 22
    const key = options[g.index] || (slide ? hint! : id)
    const evidence = !input.session?.privateField && input.language === 'zh' && settings.correct && /^[a-z]$/.test(key) && !slide ? touchEvidence(e.clientX, e.clientY,
      [...(e.currentTarget.closest('.keyboard')?.querySelectorAll<HTMLButtonElement>('.letter') || [])].map(button => {
        const r = button.getBoundingClientRect()
        return { key: button.dataset.key!, x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height }
      })) : undefined
    stop()
    if (!g.handled && (g.index >= 0 || slide || Math.hypot(e.clientX - g.x, e.clientY - g.y) < 76)) input.press(key, false, evidence, kind === 'plain')
  }

  const active = pressed || input.physical === id
  const preview = pressed && settings.preview && popup && alternate === -1
  return (
    <button
      type="button" aria-label={label || id} data-key={id} aria-pressed={selected}
      className={clsx(kind !== 'preedit-arrow' && 'key', className, kind, { held: active, selected, raised: alternate > -1 || preview })}
      style={kind === 'preedit-arrow' ? undefined : { flexGrow: unit }}
      onPointerDown={down} onPointerMove={drag} onPointerUp={up}
      onPointerCancel={stop} onLostPointerCapture={(e) => { if (gesture.current.pointer === e.pointerId) stop() }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (!e.detail && performance.now() - lastPointerUp.current > 480) { feedback(settings); input.press(id, false, undefined, kind === 'plain') } }}
    >
      <span className="cap">
        {hint && <span className="hint" aria-hidden>{hint}</span>}
        <span className="legend">{children ?? id}</span>
      </span>
      {preview && <span aria-hidden className="key-preview">{popup}</span>}
      {alternate !== -1 && (
        <span aria-hidden className="alternates" style={{ marginLeft: menuX }}>
          {options.map((s, i) => <span key={s} style={{ width: gesture.current.optionWidth }} className={i === alternate ? 'on' : ''}>{s}</span>)}
        </span>
      )}
    </button>
  )
}
