import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { frame, mathLine, scripts, type Frame } from './text'
import type { KeyboardController } from './useKeyboard'

const tokens = new RegExp(`([${scripts.sup}]+|[${scripts.sub}]+|[a-zA-Z]+|[α-ωΑ-Ω]+|[0-9]+⁄[0-9]+|[=+−×÷≠±≤≥≈])`, 'g')
const hasScript = new RegExp(`[${scripts.sup}${scripts.sub}]`)
const operators = /^(?:sin|cos|tan|log|cot|ln|lim|lg|exp|sec|csc|arcsin|arccos|arctan|abs|min|max)$/

function span(name: string, text?: string) {
  const el = document.createElement('span')
  el.className = name
  if (text) el.textContent = text
  return el
}

type RenderedDoc = {
  keys: string[]
  nodes: HTMLSpanElement[]
  hasBr: boolean
}

function renderLine(line: string, py?: string, pyEnd = -1) {
  const row = span('line')
  const addRun = (s: string) => {
    if (s.length === 0) return
    const math = mathLine(s)
    const run = span(math ? 'math-line' : 'text-line')
    if (!math && !hasScript.test(s)) {
      run.textContent = s
      row.append(run)
      return
    }
    let pos = 0
    for (const part of s.split(tokens)) {
      if (!part) continue
      if (scripts.sup.includes(part[0])) run.append(span('upper-index', part))
      else if (scripts.sub.includes(part[0])) run.append(span('lower-index', part))
      else if (math && /^\d+⁄\d+$/.test(part)) {
        const [top, bottom] = part.split('⁄')
        run.append(span('fraction-top', top), '⁄', span('fraction-bottom', bottom))
      }
      else if (math && /^[=+−×÷≠±≤≥≈]$/.test(part) && pos && !/[\s(]/.test(s[pos - 1]) && !/\s/.test(s[pos + 1] || '')) {
        run.append(span('infix', part))
      }
      else if (math && !operators.test(part) && /^[a-zA-Zα-ωΑ-Ω]+$/.test(part)) run.append(span('variable', part))
      else run.append(part)
      pos += part.length
    }
    row.append(run)
  }
    const add = (s: string) => s.split(/([\u3400-\u9fff，。？！：、；]+)/).forEach(addRun)
  if (py && pyEnd >= 0) {
    add(line.slice(0, pyEnd - py.length))
    row.append(span('pending', py))
    add(line.slice(pyEnd))
  } else add(line)
  return row
}

// Decorations preserve every Unicode character, so selection offsets and plain-text copies agree.
function draw(root: HTMLElement, d: Frame, prev: RenderedDoc | null): RenderedDoc {
  const lines = d.text.split('\n')
  const keys = new Array<string>(lines.length)
  const pyEnds = new Array<number>(lines.length)
  let base = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (d.py && d.start > base && d.start <= base + line.length) {
      const pyEnd = d.start - base
      pyEnds[i] = pyEnd
      keys[i] = `${line}\0${pyEnd}\0${d.py}`
    } else {
      pyEnds[i] = -1
      keys[i] = line
    }
    base += line.length + 1
  }
  const needBr = !d.text || d.text.endsWith('\n')

  const expectedChildren = prev ? prev.nodes.length * 2 - 1 + (prev.hasBr ? 1 : 0) : -1
  if (prev && prev.nodes.length > 0 && root.childNodes.length === expectedChildren && root.firstChild === prev.nodes[0]) {
    const oldLen = prev.keys.length
    const newLen = keys.length
    let prefix = 0
    while (prefix < oldLen && prefix < newLen && prev.keys[prefix] === keys[prefix]) prefix++
    let suffix = 0
    while (suffix < oldLen - prefix && suffix < newLen - prefix && prev.keys[oldLen - 1 - suffix] === keys[newLen - 1 - suffix]) suffix++

    if (oldLen === newLen) {
      const nodes = prev.nodes.slice()
      for (let i = prefix; i < newLen - suffix; i++) {
        const next = renderLine(lines[i], d.py, pyEnds[i])
        root.replaceChild(next, nodes[i])
        nodes[i] = next
      }
      if (needBr && !prev.hasBr) root.append(document.createElement('br'))
      else if (!needBr && prev.hasBr && root.lastChild?.nodeName === 'BR') root.lastChild.remove()
      return { keys, nodes, hasBr: needBr }
    }

    if (prefix > 0 || suffix > 0) {
      if (prev.hasBr && root.lastChild?.nodeName === 'BR') root.lastChild.remove()
      const oldMidEnd = oldLen - suffix
      const newMidEnd = newLen - suffix
      const nodes = new Array<HTMLSpanElement>(newLen)
      for (let i = 0; i < prefix; i++) nodes[i] = prev.nodes[i]
      for (let i = 0; i < suffix; i++) nodes[newMidEnd + i] = prev.nodes[oldMidEnd + i]
      for (let i = prefix; i < newMidEnd; i++) nodes[i] = renderLine(lines[i], d.py, pyEnds[i])

      const removeEnd = suffix > 0 ? prev.nodes[oldMidEnd] : null
      let cursor = prefix > 0 ? prev.nodes[prefix - 1].nextSibling : root.firstChild
      while (cursor && cursor !== removeEnd) {
        const next = cursor.nextSibling
        cursor.remove()
        cursor = next
      }

      const frag = document.createDocumentFragment()
      if (prefix > 0) {
        for (let i = prefix; i < newMidEnd; i++) frag.append('\n', nodes[i])
        if (suffix > 0) frag.append('\n')
      } else {
        for (let i = 0; i < newMidEnd; i++) frag.append(nodes[i], '\n')
      }
      root.insertBefore(frag, removeEnd)
      if (needBr) root.append(document.createElement('br'))
      return { keys, nodes, hasBr: needBr }
    }
  }

  const fragment = document.createDocumentFragment()
  const nodes = new Array<HTMLSpanElement>(lines.length)
  for (let i = 0; i < lines.length; i++) {
    const row = renderLine(lines[i], d.py, pyEnds[i])
    nodes[i] = row
    fragment.append(row)
    if (i < lines.length - 1) fragment.append('\n')
  }
  if (needBr) fragment.append(document.createElement('br'))
  root.replaceChildren(fragment)
  return { keys, nodes, hasBr: needBr }
}

function point(root: HTMLElement, target: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let n: Node | null
  while ((n = walker.nextNode())) {
    const len = (n as Text).length
    if (target < len || (target === len && n.textContent !== '\n')) return { node: n, offset: target }
    target -= len
  }
  return { node: root, offset: Math.max(0, root.childNodes.length - 1) }
}

function readRange(root: HTMLElement) {
  const selection = getSelection()
  if (!selection?.rangeCount || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return
  const range = selection.getRangeAt(0)
  const lead = document.createRange()
  lead.selectNodeContents(root)
  lead.setEnd(range.startContainer, range.startOffset)
  const start = lead.toString().length
  return { start, end: start + range.toString().length }
}

interface EditorProps {
  input: KeyboardController
  fieldRef: RefObject<HTMLDivElement | null>
  active: boolean
  onClipboard?: (text: string) => void
}

export default function Editor({ input, fieldRef, active, onClipboard }: EditorProps) {
  const { doc, pyCursor } = input
  const marker = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const current = useRef(input)
  const last = useRef<Frame | null>(null)
  const rendered = useRef<RenderedDoc | null>(null)
  const positionRef = useRef<(() => void) | null>(null)
  current.current = input

  useLayoutEffect(() => {
    const root = fieldRef.current!
    const caret = marker.current!
    const viewport = scroll.current!
    if (composing.current) return
    if (!last.current) root.setAttribute('virtualkeyboardpolicy', 'manual')
    const changed = !last.current || doc.text !== last.current.text || doc.py !== last.current.py
      || (!!doc.py && doc.start !== last.current.start)
    if (changed) rendered.current = draw(root, doc, last.current ? rendered.current : null)
    last.current = doc
    if (!active) {
      positionRef.current = null
      return
    }
    if (document.activeElement !== root) root.focus({ preventScroll: true })
    const start = doc.start - doc.py.length + pyCursor
    const end = doc.start === doc.end ? start : doc.end
    const anchor = point(root, start)
    const focus = start === end ? anchor : point(root, end)
    const range = new Range()
    range.setStart(anchor.node, anchor.offset)
    range.setEnd(focus.node, focus.offset)
    const old = readRange(root)
    if (old?.start !== start || old?.end !== end) {
      const sel = getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }

    const position = () => {
      if (!root.isConnected || composing.current || doc.start !== doc.end) return
      const bounds = root.getBoundingClientRect()
      const endBreak = start === doc.text.length && root.lastElementChild?.tagName === 'BR'
      const rect = endBreak ? root.lastElementChild!.getBoundingClientRect() : range.getBoundingClientRect()
      const style = getComputedStyle(root)
      const size = parseFloat(style.fontSize)
      const lh = parseFloat(style.lineHeight)
      const height = Math.max(size * 1.13, Math.min(rect.height * 0.93, size * 1.48))
      let x = 0
      let y = (lh - height) / 2
      if (rect.height) {
        x = rect.left - bounds.left
        y = rect.top - bounds.top + (rect.height - height) / 2
      } else if (start) y = bounds.height - lh + (lh - height) / 2
      caret.style.height = `${height}px`
      caret.style.transform = `translate(${Math.round(x + 1.5)}px, ${Math.round(y)}px)`
      const pad = Math.min(12, viewport.clientHeight / 5)
      const max = viewport.scrollTop + viewport.clientHeight - pad
      if (y + height > max) viewport.scrollTop = y + height + pad - viewport.clientHeight
      else if (y < viewport.scrollTop) viewport.scrollTop = Math.max(0, y - pad)
    }
    positionRef.current = position
    position()
  }, [doc, pyCursor, fieldRef, active])

  useEffect(() => {
    if (!active) return
    const root = fieldRef.current
    const viewport = scroll.current
    if (!root || !viewport) return
    const reposition = () => positionRef.current?.()
    const observer = new ResizeObserver(reposition)
    observer.observe(root)
    observer.observe(viewport)
    document.fonts.addEventListener('loadingdone', reposition)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', reposition)
    }
  }, [fieldRef, active])

  useEffect(() => {
    const sync = () => {
      const root = fieldRef.current
      if (root && active && document.activeElement === root && !composing.current) {
        const selection = readRange(root)
        if (selection) current.current.select(selection.start, selection.end)
      }
    }
    document.addEventListener('selectionchange', sync)
    return () => document.removeEventListener('selectionchange', sync)
  }, [fieldRef, active])

  function syncSelection() {
    // Some browsers dispatch selectionchange after the very next key or paste event.
    if (!active || composing.current || !fieldRef.current) return doc
    const selection = readRange(fieldRef.current)
    if (!selection) return doc
    input.select(selection.start, selection.end)
    return selection
  }

  function nativeInput() {
    if (composing.current) return
    const field = fieldRef.current!
    const text = field.innerText.replace(/\r/g, '').replace(/\n$/, (s) => field.lastChild?.nodeName === 'BR' ? '' : s)
    // Native IMEs can create block elements whose visual newlines are absent from textContent.
    const breaks = Math.max(0, text.length - (field.textContent?.length || 0))
    const next = Math.min((readRange(field)?.end ?? text.length) + breaks, text.length)
    last.current = null
    input.apply(frame(text, next))
  }

  return (
    <div className="editor-scroll" ref={scroll}>
      <div className="editor-inner">
        <div
          className="writing" ref={fieldRef} contentEditable="plaintext-only" role="textbox"
          inputMode="none" aria-multiline="true" aria-label="输入文字或公式"
          autoCorrect="off" autoCapitalize="off" spellCheck={false} suppressContentEditableWarning
          onKeyDown={(e) => { syncSelection(); input.keyDown(e) }} onKeyUp={input.keyUp}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false; nativeInput() }}
          onInput={nativeInput}
          onPaste={(e) => {
            e.preventDefault()
            syncSelection()
            const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
            onClipboard?.(text)
            input.insert(text)
          }}
          onCopy={() => {
            const { start, end } = syncSelection()
            if (start !== end) onClipboard?.(doc.text.slice(start, end))
          }}
          onCut={(e) => {
            const { start, end } = syncSelection()
            if (start === end) return
            e.preventDefault()
            const text = doc.text.slice(start, end)
            e.clipboardData.setData('text/plain', text)
            onClipboard?.(text)
            input.insert('')
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); input.insert(e.dataTransfer.getData('text/plain')) }}
        />
        {!doc.text && <div className="placeholder">输入文字或公式…</div>}
        <div ref={marker} aria-hidden className="caret" hidden={doc.start !== doc.end || !active} />
      </div>
    </div>
  )
}
