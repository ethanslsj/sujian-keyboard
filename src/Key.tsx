import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { flushSync } from 'react-dom'
import { alternateNotes } from './layouts'
import type { Preferences } from './preferences'
import type { KeyboardController } from './useKeyboard'
import { touchEvidence } from './spatial'
import { android } from './android'

type LetterTouch = { button: HTMLButtonElement; release?: () => void }
const letterTouches = new WeakMap<Element, LetterTouch[]>()

// Overlapping thumbs can lift in reverse order. Only wait for earlier touches on this keyboard.
function queueLetter(button: HTMLButtonElement) {
  const board = button.closest('.keyboard')!
  const queue = letterTouches.get(board) ?? []
  letterTouches.set(board, queue)
  const touch: LetterTouch = { button }
  queue.push(touch)
  return (release: () => void = () => {}) => {
    touch.release = release
    while (queue.length) {
      const first = queue[0]
      if (!first.release) return
      queue.shift()
      if (!first.button.isConnected) continue
      // Refresh the controller between batched taps, e.g. one-shot Shift applies just once.
      if (queue.at(0)?.release) flushSync(first.release)
      else first.release()
    }
  }
}

type LetterBox = { key: string; x: number; y: number; width: number; height: number }
type BoardCache = {
  keys: LetterBox[]
  rects: WeakMap<HTMLButtonElement, { left: number; top: number; width: number; height: number }>
  first: HTMLButtonElement
}
const boardGeometry = new WeakMap<Element, BoardCache>()

function readBoardGeometry(board: Element): BoardCache | undefined {
  const letters = board.querySelectorAll<HTMLButtonElement>('.letter')
  if (!letters.length) return
  const rects = new WeakMap<HTMLButtonElement, { left: number; top: number; width: number; height: number }>()
  const keys: LetterBox[] = []
  for (const letter of letters) {
    const rect = letter.getBoundingClientRect()
    rects.set(letter, { left: rect.left, top: rect.top, width: rect.width, height: rect.height })
    keys.push({ key: letter.dataset.key!, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height })
  }
  const cache: BoardCache = { keys, rects, first: letters[0] }
  boardGeometry.set(board, cache)
  if (typeof ResizeObserver !== 'undefined') {
    let initial = true
    const ro = new ResizeObserver(() => {
      if (initial) { initial = false; return }
      boardGeometry.delete(board)
      ro.disconnect()
    })
    ro.observe(board)
  }
  return cache
}

function letterEvidence(button: HTMLButtonElement, x: number, y: number) {
  const hit = button.getBoundingClientRect()
  // In the center of a key even the nearest neighbor is below decodeTouch's threshold.
  if (Math.abs(x - hit.left - hit.width / 2) < hit.width * .24 &&
      Math.abs(y - hit.top - hit.height / 2) < hit.height * .24) return
  const board = button.closest('.keyboard')
  if (!board) return
  let cache = boardGeometry.get(board)
  const ref = cache?.first.isConnected ? cache.rects.get(button) : undefined
  if (!ref || Math.abs(ref.left - hit.left) >= 0.5 || Math.abs(ref.top - hit.top) >= 0.5 ||
      Math.abs(ref.width - hit.width) >= 0.5 || Math.abs(ref.height - hit.height) >= 0.5) {
    cache = readBoardGeometry(board)
  }
  if (!cache) return
  return touchEvidence(x, y, cache.keys)
}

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
  subHint?: string
  input: KeyboardController
  settings: Preferences
  selected?: boolean
  options?: string[]
  popup?: string
  className?: string
}

export function Key({ id, label, input, settings, popup, hint, subHint, children, className, selected, options = [], unit = 1, kind }: KeyProps) {
  if (input.session?.secret) { options = []; subHint = undefined }
  const [pressed, setPressed] = useState(false)
  const [alternate, setAlternate] = useState(-1)
  const [menuX, setMenuX] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  const menuKey = useRef<DOMRect | null>(null)
  const finishLetter = useRef<ReturnType<typeof queueLetter> | undefined>(undefined)
  const gesture = useRef({ x: 0, y: 0, pointer: -1, handled: false, preedit: false, count: 0, index: -1, optionWidth: 42, origin: 0 })
  const controller = useRef(input)
  const lastPointerUp = useRef(-Infinity)
  controller.current = input
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    finishLetter.current?.()
  }, [])

  function releaseLetter(commit?: () => void) {
    const finish = finishLetter.current
    finishLetter.current = undefined
    if (finish) finish(commit)
    else commit?.()
  }

  function stop(commit?: () => void) {
    window.clearTimeout(timer.current)
    menuKey.current = null
    setAlternate(-1)
    setPressed(false)
    gesture.current.pointer = -1
    releaseLetter(commit)
  }

  function repeatKey() {
    const g = gesture.current
    if (g.pointer === -1) return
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
    if (e.pointerType === 'touch' && button.classList.contains('letter')) {
      finishLetter.current = queueLetter(button)
    }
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
    } else if (options.length || finishLetter.current) {
      timer.current = window.setTimeout(() => {
        // A long press is an independent symbol gesture, so let finished taps through.
        releaseLetter()
        if (!options.length) return
        const rect = button.getBoundingClientRect()
        menuKey.current = rect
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
    const dy = e.clientY - g.y
    if (id === 'space') {
      const step = window.innerWidth < 600 ? 9 : 14
      if (!g.handled && Math.abs(dy) > Math.abs(dx)) return
      const movement = Math.trunc(dx / step)
      if (movement) {
        g.handled = true
        // Keep the DOM selection in sync before a following hardware key can read it.
        flushSync(() => controller.current.move(movement))
        g.x += movement * step
      }
    } else if (id === 'delete' && dx < -32 && -dx > Math.abs(dy) && !g.handled) {
      g.handled = true
      window.clearTimeout(timer.current)
      controller.current.press('deleteWord')
    } else if (id === 'delete' && Math.hypot(dx, dy) >= 76) {
      // Sliding away also stops a running repeat. Releasing must not delete again.
      stop()
    } else if (menuKey.current) {
      // Returning to the original key restores its default, even for menus shifted at the edge.
      const rect = menuKey.current
      const overKey = e.clientX >= rect.left && e.clientX <= rect.right &&
        e.clientY >= rect.top && e.clientY <= rect.bottom
      const index = Math.floor((e.clientX - g.origin) / g.optionWidth)
      g.index = overKey ? 0 : Math.min(options.length - 1, Math.max(0, index))
      setAlternate(g.index)
    }
  }

  function up(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current
    if (g.pointer !== e.pointerId) return
    // A quick swipe can end before the browser delivers its final pointermove.
    if (id === 'space' || id === 'delete' || g.index !== -1) drag(e)
    lastPointerUp.current = performance.now()
    const dx = Math.abs(g.x - e.clientX)
    const dy = Math.abs(g.y - e.clientY)
    const slide = hint && dy > 22 && dy > dx
    const key = options[g.index] || (slide ? hint! : id)
    const menuBelow = kind === 'plain' && !!input.session
    const away = menuBelow ? g.y - e.clientY : e.clientY - g.y
    const cancelled = !slide && (g.index >= 0 ? away > 52 : Math.hypot(dx, dy) >= 76)
    if (g.handled || cancelled) return stop()
    const { currentTarget, clientX, clientY } = e
    stop(() => {
      const current = controller.current
      const scoreTouch = !current.session?.privateField && current.language === 'zh' && settings.correct &&
        current.doc.py.length >= 2 && current.pyCursor === current.doc.py.length && /^[a-z]$/.test(key) && !slide
      const evidence = scoreTouch ? letterEvidence(currentTarget, clientX, clientY) : undefined
      current.press(key, false, evidence, kind === 'plain')
    })
  }

  const active = pressed || input.physical === id
  const preview = pressed && settings.preview && popup && alternate === -1
  return (
    <button
      type="button" aria-label={label || id} data-key={id} aria-pressed={selected}
      className={clsx(kind !== 'preedit-arrow' && 'key', className, kind, { held: active, selected, raised: alternate > -1 || preview })}
      style={kind === 'preedit-arrow' ? undefined : { flexGrow: unit }}
      onPointerDown={down} onPointerMove={drag} onPointerUp={up}
      onPointerCancel={e => { if (gesture.current.pointer === e.pointerId) stop() }}
      onLostPointerCapture={e => { if (gesture.current.pointer === e.pointerId) stop() }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (!e.detail && performance.now() - lastPointerUp.current > 480) { feedback(settings); input.press(id, false, undefined, kind === 'plain') } }}
    >
      <span className="cap">
        {(hint || subHint) && <span className="hint" aria-hidden>{hint || subHint}</span>}
        <span className="legend">{children ?? id}</span>
      </span>
      {preview && <span aria-hidden className="key-preview">{popup}</span>}
      {alternate !== -1 && (
        <span aria-hidden className="alternates" style={{ marginLeft: menuX }}>
          {options.map((s, i) => <span key={s} data-note={alternateNotes[s]} style={{ width: gesture.current.optionWidth }} className={i === alternate ? 'on' : ''}>{s}</span>)}
        </span>
      )}
    </button>
  )
}
