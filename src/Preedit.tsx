import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Key } from './Key'
import type { KeyboardController } from './useKeyboard'
import './preedit.css'

export default function Preedit({ input }: { input: KeyboardController }) {
  const { doc: { py }, pyCursor, settings } = input
  const viewport = useRef<HTMLDivElement>(null)
  const code = useRef<HTMLSpanElement>(null)
  const caret = useRef<HTMLSpanElement>(null)
  const revealRef = useRef<(() => void) | null>(null)
  const name = py.startsWith('\\') ? '命令' : '拼音'

  useLayoutEffect(() => {
    const scroller = viewport.current!
    const marker = caret.current!
    const reveal = () => {
      const box = scroller.getBoundingClientRect()
      const x = marker.getBoundingClientRect().left - box.left
      const pad = Math.min(14, box.width / 4)
      if (x < pad) scroller.scrollLeft += x - pad
      else if (x > box.width - pad) scroller.scrollLeft += x - box.width + pad
    }
    revealRef.current = reveal
    reveal()
  }, [py, pyCursor])

  useEffect(() => {
    const scroller = viewport.current
    if (!scroller) return
    const observer = new ResizeObserver(() => revealRef.current?.())
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [])

  return <div className="keyboard-state typing preedit" dir="ltr" onMouseDown={e => e.preventDefault()}>
    <div className="preedit-scroll" ref={viewport} role="slider" tabIndex={0}
      aria-label={`${name}光标`} aria-valuemin={0} aria-valuemax={py.length} aria-valuenow={pyCursor}
      aria-valuetext={`${py}，第 ${pyCursor} 位`} onKeyDown={input.keyDown} onKeyUp={input.keyUp}
      onClick={event => {
        // The strip uses fixed-width ASCII, including the syllable separator.
        const bounds = code.current!.getBoundingClientRect()
        if (bounds.width) input.setPyCursor(Math.round((event.clientX - bounds.left) * py.length / bounds.width))
      }}>
      <span className="preedit-code" ref={code}>{py}<span aria-hidden className="preedit-caret" ref={caret} style={{ left: `${100 * pyCursor / py.length}%` }} /></span>
    </div>
    <Key kind="preedit-arrow" id="left" label={`${name}光标左移`} settings={settings} input={input}><ChevronLeft size={18} /></Key>
    <Key kind="preedit-arrow" id="right" label={`${name}光标右移`} settings={settings} input={input}><ChevronRight size={18} /></Key>
  </div>
}
