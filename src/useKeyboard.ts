import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { predictNext, segmentChoice, setPersonalPairs, type Candidate } from './ime'
import { decodeTouch, type TouchEvidence } from './spatial'
import { beginScript, commandChoices, endScript, exitFormula, mathValue, nextSlot, templateFrame, trimEmptyFormula, writeScript, type ScriptRun } from './math'
import { useExtension } from './extension'
import { zhPunctuation, type Language, type Layout, type MathTab, type Shift } from './layouts'
import { readLocal, remember, rememberPair, writeLocal, type PersonalPair, type PersonalWord, type usePreferences } from './preferences'
import { isEnglish, suggestEnglish } from './spelling'
import { suggestEmoji } from './emoji'
import { deleteAt, frame, offsetBy, splice, typeSymbol, type Frame } from './text'
import { changeBetween, send, type Session } from './android'

const noPairs: PersonalPair[] = []
const sample = '把想法写下来。\n从一句问候，到一个公式。\neⁱᶿ = cos θ + i sin θ'
const keys: Record<string, string> = { Backspace: 'delete', Delete: 'forwardDelete', Enter: 'enter', ' ': 'space', Escape: 'escape' }
const modKeys = new Set(['shift', 'greekShift', 'letters', 'abc', 'math', 'numbers', 'symbols', 'emoji', 'lang', 'hide', 'xⁿ', 'xₙ'])

// Frame.start stays at the end of the pending text for Android's committed-text diff.
// Save the independent caret with the frame so undo also restores the editing position.
type KeyboardFrame = Frame & { pyCursor?: number; phrase?: { code: string; text: string } }
type LastChoice = {
  original: KeyboardFrame
  committed: KeyboardFrame
  expected: string
  replacement: string
  undoOnBackspace: boolean
  previousWords: PersonalWord[]
  learnedWords: PersonalWord[]
  previousPairs?: PersonalPair[]
  learnedPairs?: PersonalPair[]
}
type PendingRestore = {
  request: number
  choice: LastChoice
  timer: number
  actions: { run: () => void; freshInput: boolean }[]
}
function cursorIn(d: KeyboardFrame) { return d.pyCursor ?? d.py.length }

export function useKeyboard({ settings, words, setWords, pairs = [], setPairs }: Omit<ReturnType<typeof usePreferences>, 'pairs' | 'setPairs'> & { pairs?: PersonalPair[]; setPairs?: (update: (old: PersonalPair[]) => PersonalPair[]) => void }, session?: Session) {
  const extension = useExtension()
  const [incognito, setIncognito] = useState(false)
  const savedDocument = useRef<KeyboardFrame | null>(null)
  const lastSpace = useRef(0)
  const [touch, setTouch] = useState<TouchEvidence | null>(null)
  const [doc, setDoc] = useState<KeyboardFrame>(() => {
    if (session) return frame('')
    const initial = readLocal('started', false) ? '' : sample
    return frame(settings.keepDraft ? readLocal('draft', initial) : initial)
  })
  const live = useRef(doc)
  const past = useRef<KeyboardFrame[]>([])
  const future = useRef<KeyboardFrame[]>([])
  const skipFix = useRef('')
  const lastChoice = useRef<LastChoice | null>(null)
  const restoreSequence = useRef(0)
  const pendingRestore = useRef<PendingRestore | null>(null)
  const [language, setLanguage] = useState<Language>(session?.latin ? 'en' : 'zh')
  const [layout, setLayout] = useState<Layout>(session?.numeric ? 'numbers' : 'letters')
  const [shift, setShift] = useState<Shift>('off')
  const [mathTab, setMathTab] = useState<MathTab>('常用')
  const [greekCaps, setGreekCaps] = useState(false)
  const [scriptRun, setScript] = useState<ScriptRun | null>(null)
  const script = scriptRun?.mode ?? null
  const scriptGlyphs = !!scriptRun && !scriptRun.grouped
  const [hideSuggestions, setHideSuggestions] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [filter, setFilter] = useState<'全部' | '整段' | '首字'>('全部')
  const [hidden, setHidden] = useState(false)
  const [physical, setPhysical] = useState('')
  const releaseTimer = useRef<number | undefined>(undefined)
  const lastShift = useRef(0)
  const shiftTap = useRef(false)
  const firstEdit = useRef(true)
  const controls = { press, choose, chooseEnglish, choosePrediction, move, setPyCursor, cancelPreedit, insert }
  const latest = useRef(controls)
  latest.current = controls

  useEffect(() => () => window.clearTimeout(releaseTimer.current), [])
  useEffect(() => {
    // Build the phrase-continuation index while idle, not on the first commit.
    const id = window.setTimeout(() => predictNext('一'), 600)
    return () => window.clearTimeout(id)
  }, [])
  useEffect(() => {
    const id = session?.id
    if (id === undefined) return
    // The editor moved its own selection. Forget relative positions but keep the layout.
    window.sujianCursor = updated => {
      if (updated !== id) return
      resetExternal()
    }
    window.sujianRestored = (target, request, success) => {
      const pending = pendingRestore.current
      if (target !== id || pending?.request !== request) return
      window.clearTimeout(pending.timer)
      pendingRestore.current = null
      flushSync(() => {
        if (success) undoLearning(pending.choice)
        else resetExternal()
      })
      // Recompute candidates and frequencies between queued keys. If the editor
      // rejected the replacement, only replay input independent of the old word.
      for (const action of pending.actions) {
        if (success || action.freshInput) flushSync(action.run)
      }
    }
    return () => {
      window.clearTimeout(pendingRestore.current?.timer)
      pendingRestore.current = null
      delete window.sujianCursor
      delete window.sujianRestored
    }
  }, [session?.id])
  useEffect(() => {
    if (incognito || session) return
    if (!settings.keepDraft) {
      writeLocal('draft', null)
      return
    }
    const save = () => writeLocal('draft', live.current.text)
    const id = window.setTimeout(save, 180)
    window.addEventListener('pagehide', save)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener('pagehide', save)
    }
  }, [doc.text, settings.keepDraft, incognito, session])

  const beforeOf = (d: KeyboardFrame) => d.text.slice(0, d.start - d.py.length)
  const before = beforeOf(doc)
  const englishWord = !incognito && !session?.privateField && !session?.latin && !session?.noSuggestions && language === 'en' && layout === 'letters' && !doc.py && doc.start === doc.end && !hideSuggestions
    ? before.slice(-32).match(/(?:^|[\s(，、。“‘\u3400-\u9fff])([A-Za-z][a-z]{1,25})$/)?.[1] || '' : ''
  const privatePairs = incognito || !!session?.privateField
  const activePairs = privatePairs ? noPairs : pairs
  // Ranking reads the installed pairs; install them before candidates are computed.
  useMemo(() => setPersonalPairs(activePairs), [activePairs])
  const canLearnPairs = settings.learning && !privatePairs && !!setPairs
  // Do not let a context typed while learning was paused become the prefix of a
  // newly learned pair after the user resumes learning.
  const learningFence = useRef<string | null>(null)
  const previousCanLearnPairs = useRef(canLearnPairs)
  useEffect(() => {
    if (canLearnPairs && !previousCanLearnPairs.current) learningFence.current = live.current.text
    if (!canLearnPairs) learningFence.current = null
    previousCanLearnPairs.current = canLearnPairs
  }, [canLearnPairs])
  const learnableContext = (context: string) => {
    const fence = learningFence.current
    if (fence === null) return context
    return context.startsWith(fence) ? context.slice(fence.length) : ''
  }
  const learnPair = (context: string, text: string) => {
    if (!canLearnPairs) return
    const suffix = learnableContext(context)
    if (suffix) setPairs!(old => rememberPair(old, suffix, text))
  }
  const choices = useMemo(() => !incognito && doc.py ? doc.py.startsWith('\\') ? commandChoices(doc.py) : decodeTouch(doc.py, before, words, settings.correct, touch, settings.fuzzy) : [], [doc.py, before, words, settings.correct, settings.fuzzy, extension.revision, incognito, touch, activePairs])
  const choicesFor = (d: KeyboardFrame) => {
    if (incognito || !d.py) return []
    if (d === doc) return choices
    return d.py.startsWith('\\') ? commandChoices(d.py) : decodeTouch(d.py, beforeOf(d), words, settings.correct, null, settings.fuzzy)
  }
  const isFirstChar = (item: Candidate) => item.used < doc.py.length && /^\p{Script=Han}$/u.test(item.text)
  const isWhole = (item: Candidate) => item.used === doc.py.length && item.kind !== 'literal'
  const canFilter = expanded && choices.some(isFirstChar) && choices.some(isWhole)
  const visibleChoices = canFilter && filter !== '全部' ? choices.filter(filter === '首字' ? isFirstChar : isWhole) : choices
  function expand(open: boolean) {
    setExpanded(open)
    setFilter('全部')
  }
  const predictions = useMemo(() => !privatePairs && !session?.noSuggestions && !doc.py && !hideSuggestions && language === 'zh' && layout === 'letters'
    ? predictNext(before, activePairs, words) : [], [privatePairs, session?.noSuggestions, doc.py, hideSuggestions, language, layout, before, activePairs, words])
  const emojiSuggestions = useMemo(() => {
    if (!settings.emojiSuggestions || privatePairs || session?.noSuggestions || session?.latin || session?.secret ||
        layout !== 'letters' || hideSuggestions || doc.start !== doc.end || expanded) return []
    const first = choices[0]
    if (doc.py && (!first || first.used !== doc.py.length || !/^\p{Script=Han}+$/u.test(first.text))) return []
    const context = doc.py ? before.slice(-48) + first.text : before
    return suggestEmoji(context).filter(icon => !predictions.includes(icon))
  }, [settings.emojiSuggestions, privatePairs, session, layout, hideSuggestions, doc, expanded, choices, before, predictions])
  const personalEnglish = useMemo(() => words.filter(w => /^[A-Za-z]+$/.test(w.text)).map(w => w.text), [words])
  const english = useMemo(() => {
    if (!englishWord || !settings.correct) return { options: [], fix: '' }
    return suggestEnglish(englishWord, before.slice(0, -englishWord.length), personalEnglish)
  }, [englishWord, settings.correct, before, personalEnglish])

  function apply(next: KeyboardFrame, mode: 'record' | 'merge' | 'restore' = 'record') {
    const start = Math.max(0, Math.min(next.text.length, next.start))
    const pyCursor = Math.max(0, Math.min(next.py.length, cursorIn(next)))
    next = { ...next, start, end: Math.max(start, Math.min(next.text.length, next.end)), pyCursor }
    const prev = live.current
    // A restore is sent separately with the exact text to replace. A generic diff
    // can align on the wrong side of repeated letters or a truncated local buffer.
    if (session && mode !== 'restore') {
      const edit = changeBetween(prev, next)
      if (edit?.type === 'select') send('select', session.id, edit)
      else if (edit) send('edit', session.id, edit)
      if (next.text.length > 2048 && !next.py && next.start === next.end && next.start === next.text.length) next = frame(next.text.slice(-256))
    }
    const changed = prev.text !== next.text || prev.py !== next.py
    if (!session && changed && mode === 'record') {
      past.current.push(prev)
      if (past.current.length > 150) past.current.shift()
    }
    if (changed && mode !== 'restore') future.current = []
    if (changed && firstEdit.current) {
      if (!incognito && !session) writeLocal('started', true)
      firstEdit.current = false
    }
    lastChoice.current = null
    setScript(null)
    setHideSuggestions(false)
    setExpanded(false)
    skipFix.current = ''
    live.current = next
    setDoc(next)
  }

  function history(redo = false) {
    const source = redo ? future : past
    const target = redo ? past : future
    const previous = source.current.pop()
    if (!previous) return
    target.current.push(live.current)
    apply(previous, 'restore')
    if (previous.py) { setLanguage('zh'); setLayout('letters') }
  }

  function setPyCursor(offset: number) {
    if (pendingRestore.current) return defer(() => latest.current.setPyCursor(offset))
    const d = live.current
    if (!d.py) return
    const pyCursor = Math.max(0, Math.min(offset, d.py.length))
    if (pyCursor === cursorIn(d)) return
    lastChoice.current = null
    live.current = { ...d, pyCursor }
    setDoc(live.current)
    setExpanded(false)
  }

  function select(start: number, end: number) {
    const d = live.current
    const from = d.start - d.py.length
    if (d.py && start === end && start >= from && start <= d.start) {
      setPyCursor(start - from)
      return
    }
    if (d.start === start && d.end === end) return
    apply(frame(d.text, start, end), 'merge')
  }

  function move(delta: number) {
    if (pendingRestore.current) return defer(() => latest.current.move(delta))
    const { text, start, end } = live.current
    if (live.current.py) {
      setPyCursor(cursorIn(live.current) + delta)
      return
    }
    if (session && (session.secret || (start === end && (start + delta < 0 || end + delta > text.length)))) {
      send('move', session.id, { by: delta })
      resetExternal()
      return
    }
    const edge = delta < 0 ? start : end
    const position = start === end ? offsetBy(text, edge, delta) : edge
    select(position, position)
  }

  function insert(text: string) {
    if (pendingRestore.current) return defer(() => latest.current.insert(text))
    apply(splice(live.current, text))
  }

  function choosePrediction(text: string) {
    if (pendingRestore.current) return defer(() => latest.current.choosePrediction(text))
    const d = live.current
    learnPair(d.text.slice(0, d.start), text)
    insert(text)
  }

  function editPreedit(from: number, to: number, value: string) {
    const d = live.current
    const py = d.py.slice(0, from) + value + d.py.slice(to)
    if (!py && d.py) { cancelPreedit(); return }
    const next = splice(d, py, d.start - d.py.length)
    const atEnd = cursorIn(d) === d.py.length
    // Keep ordinary typing in one undo step. Corrections in the middle can be undone separately.
    const record = !d.py || (!atEnd && !!py)
    const previous = past.current.at(-1)
    if (!py && previous?.text === next.text && previous.start === next.start && previous.end === next.end) past.current.pop()
    apply({ ...next, py, pyCursor: from + value.length, phrase: d.py ? d.phrase : undefined }, record ? 'record' : 'merge')
  }

  function cancelPreedit() {
    if (pendingRestore.current) return defer(() => latest.current.cancelPreedit())
    if (!live.current.py) return
    let index = past.current.length - 1
    while (index >= 0 && past.current[index].py) index--
    if (index < 0 || live.current.phrase) {
      const d = live.current
      const start = d.start - d.py.length
      apply(frame(d.text.slice(0, start) + d.text.slice(d.end), start))
      return
    }
    const current = live.current
    const previous = past.current[index]
    past.current.splice(index)
    future.current.push(current)
    apply(previous, 'restore')
  }

  function resetExternal() {
    live.current = frame('')
    lastChoice.current = null
    window.clearTimeout(pendingRestore.current?.timer)
    pendingRestore.current = null
    setTouch(null)
    skipFix.current = ''
    setDoc(live.current)
    setExpanded(false)
    setScript(null)
    setHideSuggestions(false)
  }

  function toggleIncognito() {
    if (!incognito) { savedDocument.current = live.current; apply(frame('')); setLanguage('en') }
    else { apply(savedDocument.current || frame('')); savedDocument.current = null; setLanguage('zh') }
    past.current = []; future.current = []
    setIncognito(!incognito)
    setLayout('letters')
  }

  function insertMath(value: string, latex = settings.latex) {
    const current = endScript(live.current, scriptRun)
    const base = current.py ? splice(current, '', current.start - current.py.length, current.end) : current
    apply(templateFrame(base, value, latex))
    setLayout('math')
    if (value.includes('□') && (current.py || mathTab === '公式')) setMathTab('变量')
  }

  function finishScript() {
    const next = endScript(live.current, scriptRun)
    if (next !== live.current) apply(next, 'merge')
    setScript(null)
  }

  function leaveMath() {
    finishScript()
    const next = exitFormula(live.current)
    if (next !== live.current) apply(next, 'merge')
  }

  function advanceSlot(backwards = false) {
    apply(nextSlot(endScript(live.current, scriptRun), backwards), 'merge')
  }

  function replace(text: string) {
    const d = live.current
    if (d.start !== d.end) insert(text)
    else apply(frame(text))
  }

  function choose(item: Candidate, suffix = '') {
    if (pendingRestore.current) return defer(() => latest.current.choose(item, suffix))
    const d = live.current
    if (!d.py) return
    const from = d.start - d.py.length
    if (item.kind === 'respell') {
      // Replace the typed pinyin with its repaired spelling and keep composing.
      editPreedit(0, d.py.length, item.text)
      return
    }
    if (item.kind === 'template') {
      if (item.latex) insertMath(settings.latex ? item.latex : item.text)
      else insertMath(item.text, true)
      return
    }
    const rest = d.py.slice(item.used)
    const value = item.text + rest + suffix
    const combined = { code: (d.phrase?.code || '') + item.code, text: (d.phrase?.text || '') + item.text }
    let learnedWords = words
    let learnedPairs = pairs
    const learning = settings.learning && !incognito && item.kind !== 'literal'
    // A short abbreviation is only the route used for this selection. The full
    // spelling stored below already makes the phrase reachable from initials;
    // pinning the abbreviation itself makes a transient partial completion win.
    const firstChoice = learning ? choicesFor(d)[0] : undefined
    const selectedAlternative = !!firstChoice && (firstChoice.text !== item.text
      || firstChoice.code !== item.code || firstChoice.kind !== item.kind)
    if (learning && item.text.length <= (session ? 8 : 24)) {
      learnedWords = remember(words, item.code, item.text)
      if (!rest && d.phrase && combined.text.length <= (session ? 8 : 12)) {
        learnedWords = remember(learnedWords, combined.code, combined.text)
      }
    }
    if (learning) {
      // Remember the words inside a sentence only when a non-default candidate
      // was explicitly chosen: automatic sentence segmentation is not a word pick.
      const pieces = item.text.length > 2 ? segmentChoice(item.code, item.text) : undefined
      if (selectedAlternative && pieces && pieces.length > 1) {
        for (const piece of pieces) if (piece.changed && piece.text.length <= 8) learnedWords = remember(learnedWords, piece.code, piece.text)
      }
      if (canLearnPairs) {
        let context = learnableContext(d.text.slice(0, from))
        for (const piece of pieces && pieces.length > 1 ? pieces : [{ text: item.text }]) {
          learnedPairs = rememberPair(learnedPairs, context, piece.text)
          context += piece.text
        }
        if (learnedPairs !== pairs) setPairs!(() => learnedPairs)
      }
      if (learnedWords !== words) setWords(learnedWords)
    }
    const next = splice(d, value, from, d.end)
    apply({ ...next, py: suffix ? '' : rest, phrase: rest && !suffix ? combined : undefined })
    if (item.kind !== 'literal' && !session?.privateField && (!suffix || item.kind === 'correction')) {
      lastChoice.current = {
        original: d, committed: live.current, previousWords: words, learnedWords, previousPairs: pairs, learnedPairs,
        expected: suffix ? value : item.text, replacement: '', undoOnBackspace: item.kind === 'correction',
      }
    }
  }

  function undoLearning(choice: LastChoice) {
    // A dictionary import or another editor's storage event takes precedence over local undo.
    if (choice.previousWords !== choice.learnedWords) {
      setWords(current => current === choice.learnedWords ? choice.previousWords : current)
    }
    // A reselected word was a mistake: forget the context it was learned in as well.
    if (setPairs && choice.previousPairs && choice.previousPairs !== choice.learnedPairs) {
      setPairs(current => current === choice.learnedPairs ? choice.previousPairs! : current)
    }
  }

  function defer(run: () => void, freshInput = false) {
    pendingRestore.current?.actions.push({ run, freshInput })
  }

  function reselect() {
    const choice = lastChoice.current
    if (!choice || choice.committed !== live.current) return
    setTouch(null)
    if (session) {
      const request = ++restoreSequence.current
      const timer = window.setTimeout(() => window.sujianRestored?.(session.id, request, false), 2000)
      pendingRestore.current = { request, choice, timer, actions: [] }
      apply(choice.original, 'restore')
      send('restore', session.id, { request, expected: choice.expected, text: choice.replacement })
    } else {
      undoLearning(choice)
      history()
    }
    if (choice.replacement) skipFix.current = choice.original.text
  }

  function chooseEnglish(text: string, suffix = '', learn = true) {
    if (pendingRestore.current) return defer(() => latest.current.chooseEnglish(text, suffix, learn))
    const d = live.current
    const learnedWords = settings.learning && !incognito && learn ? remember(words, text.toLowerCase(), text) : words
    if (learnedWords !== words) setWords(learnedWords)
    apply(splice(d, text + suffix, d.start - englishWord.length))
    lastChoice.current = {
      original: d, committed: live.current, previousWords: words, learnedWords,
      expected: text + suffix, replacement: englishWord, undoOnBackspace: true,
    }
  }

  function erase(word = false, forward = false) {
    const d = live.current
    if (!word && !forward && lastChoice.current?.undoOnBackspace) {
      reselect()
      return
    }
    if (d.py) {
      const at = cursorIn(d)
      if (word) editPreedit(0, d.py.length, '')
      else if (forward && at < d.py.length) editPreedit(at, at + 1, '')
      else if (!forward && at > 0) editPreedit(at - 1, at, '')
      return
    }
    if (scriptRun && !forward) {
      if (d.start === scriptRun.start) { finishScript(); return }
      const content = d.text.slice(scriptRun.start, d.start)
      const command = settings.latex && content.match(/\\[a-zA-Z]+$/)?.[0]
      const count = word ? content.length : command ? command.length : 1
      apply(splice(d, '', d.start - count))
      setScript(scriptRun)
      return
    }
    if (session && !forward && d.start === 0 && d.end === 0) send('delete', session.id, { word })
    else {
      const next = deleteAt(d, word, forward)
      apply(settings.latex && layout === 'math' ? trimEmptyFormula(next) : next)
    }
  }

  function modifier(key: string) {
    if (key === 'shift') {
      const quick = performance.now() - lastShift.current < 430
      lastShift.current = performance.now()
      setShift(shift === 'off' ? 'once' : shift === 'once' && quick ? 'lock' : 'off')
      return
    }
    if (key === 'greekShift') { setGreekCaps(!greekCaps); return }
    if (key === 'hide') { if (session) send('hide', session.id); else setHidden(!hidden); return }
    if (key === 'xⁿ' || key === 'xₙ') {
      const mode = key === 'xⁿ' ? 'sup' : 'sub'
      if (script === mode) { finishScript(); return }
      const next = beginScript(endScript(live.current, scriptRun), mode, settings.latex)
      if (next.doc !== live.current) apply(next.doc)
      setScript(next.run)
      if (next.run && mathTab === '公式') setMathTab('变量')
      return
    }
    const d = live.current
    if (d.py) {
      const variable = key === 'math' && /^(?:[a-z]|sin|cos|tan|ln|log|lim)$/.test(d.py)
      const top = choicesFor(d)[0]
      if (variable && settings.latex) apply(templateFrame(splice(d, '', d.start - d.py.length), d.py.length === 1 ? d.py : '\\' + d.py, true))
      else if (key !== 'lang' && !variable && top) choose(top)
      else apply({ ...d, py: '' })
    }
    if (layout === 'math' && key !== 'math') leaveMath()
    lastChoice.current = null
    setShift('off')
    setScript(null)
    setExpanded(false)
    if (key === 'lang') setLanguage(language === 'zh' ? 'en' : 'zh')
    if (key === 'math') setMathTab('常用')
    setLayout(key === 'numbers' || key === 'symbols' || key === 'math' || key === 'emoji' ? key : 'letters')
  }

  function press(key: string, hardware = false, evidence?: TouchEvidence, shortcut = false) {
    if (pendingRestore.current) {
      return defer(() => latest.current.press(key, hardware, evidence, shortcut), /^[a-zA-Z]$/.test(key))
    }
    if (key === 'enter' && !live.current.py && layout === 'math') leaveMath()
    let d = live.current
    if (session && key === 'enter' && !d.py) {
      if (session.action === '换行' && !session.secret) insert('\n')
      else send('action', session.id)
      return
    }
    if (session?.numeric) {
      if (key === 'delete' || key === 'deleteWord') send('delete', session.id)
      else if (key === 'left' || key === 'right') send('move', session.id, { by: key === 'left' ? -1 : 1 })
      else if (/^[0-9]$/.test(key) || session.numberKeys.includes(key)) send('text', session.id, { text: key })
      return
    }
    if (session?.secret) {
      if (['shift','numbers','symbols','abc','hide','letters'].includes(key)) { modifier(key); return }
      if (key === 'caps') { setShift('lock'); return }
      if (key === 'delete' || key === 'deleteWord') { send('delete', session.id); return }
      if (key === 'space' || [...key].length === 1) {
        const text = key === 'space' ? ' ' : shift === 'off' ? key : key.toUpperCase()
        send('text', session.id, { text })
        if (shift === 'once') setShift('off')
      }
      return
    }
    if (key === 'left' || key === 'right') { move(key === 'left' ? -1 : 1); return }
    const at = cursorIn(d)
    // The touch decoder only scores alternatives for the final letter.
    setTouch(at === d.py.length && evidence ? evidence : null)
    if (key === 'nextSlot') { advanceSlot(); return }
    if (key === 'caps') { setShift('lock'); return }
    if (layout === 'math' && !d.py && (key === '_' || key === '^')) key = key === '_' ? 'xₙ' : 'xⁿ'
    if (modKeys.has(key)) { modifier(key); return }
    if (key === 'delete' || key === 'deleteWord' || key === 'forwardDelete') { erase(key === 'deleteWord', key === 'forwardDelete'); return }
    if (key === 'escape') {
      if (expanded) setExpanded(false)
      else if (d.py) cancelPreedit()
      else if (english.options.length || predictions.length || emojiSuggestions.length) setHideSuggestions(true)
      else if (script) finishScript()
      else if (layout !== 'letters') modifier('abc')
      else setHidden(!hidden)
      return
    }
    if (!hardware && shift !== 'off' && (layout === 'letters' || (layout === 'math' && mathTab === '变量')) && /^[a-z]$/.test(key)) {
      key = key.toUpperCase()
      if (shift === 'once') setShift('off')
    }
    if (scriptRun && key !== 'enter') {
      if (/^[a-zA-Zα-ωΑ-Ω0-9+−=(),.\-]$/.test(key)) {
        const next = writeScript(d, scriptRun, key, settings.latex)
        apply(next.doc)
        setScript(next.run)
        return
      }
      finishScript()
      if (key === 'space') return
      d = live.current
    }
    const liveBefore = beforeOf(d)
    const currentVisible = d === doc ? visibleChoices : choicesFor(d)
    if (d.py && hardware && /^[1-9]$/.test(key) && currentVisible[Number(key) - 1]) {
      choose(currentVisible[Number(key) - 1])
      return
    }
    if (key === 'space') {
      const now = performance.now()
      const double = !session?.latin && !session?.noSuggestions && settings.doubleSpace && now - lastSpace.current < 360 && /\S $/.test(liveBefore) && !d.py && layout === 'letters'
      lastSpace.current = now
      if (double) { apply(splice(d, language === 'zh' ? '。' : '. ', d.start - 1)); lastSpace.current = 0; return }
      if (d.py && currentVisible[0]) {
        const mixed = currentVisible[0].kind === 'literal' && isEnglish(d.py)
        choose(currentVisible[0], mixed ? ' ' : '')
      } else if (d === doc && english.fix && d.text === skipFix.current && settings.learning && !incognito) {
        // Undo followed by a second space affirms the user's original spelling.
        setWords((old) => remember(old, englishWord.toLowerCase(), englishWord))
        insert(' ')
      } else if (d === doc && english.fix && d.text !== skipFix.current) chooseEnglish(english.fix, ' ', false)
      else insert(' ')
      return
    }
    if (key === 'enter') {
      if (d.py) apply({ ...d, py: '' })
      else insert('\n')
      return
    }
    if (d.py && key === '\\') {
      const top = choicesFor(d)[0]
      if (top) choose(top)
      else apply({ ...d, py: '' }, 'merge')
      editPreedit(0, 0, '\\')
      return
    }
    if (!incognito && (key === '\\' || (d.py.startsWith('\\') && /^[a-zA-Z]$/.test(key)))) {
      editPreedit(at, at, key)
      return
    }
    const chinese = !incognito && language === 'zh' && layout === 'letters'
    if (hardware && chinese && zhPunctuation[key] && !/[0-9]$/.test(liveBefore)) key = zhPunctuation[key]
    if (chinese && (/^[a-z]$/.test(key) || (key === "'" && d.py))) {
      if (key === "'" && (!at || d.py[at - 1] === "'" || d.py[at] === "'")) return
      editPreedit(at, at, key)
      return
    }
    if (d.py && /^(?:[a-z]|sin|cos|tan|ln|log|lim)$/.test(d.py) && /^(?:x²|x³|[+*/^=−×÷(])$/.test(key)) {
      apply(typeSymbol(d, key))
      return
    }
    const top = d.py ? choicesFor(d)[0] : undefined
    if (d.py && top && (!/^[A-Z]$/.test(key) || (d.py.length > 1 && top.kind !== 'literal'))) {
      const suffix = hardware && chinese && zhPunctuation[key] && !/[0-9]$/.test(liveBefore + top.text)
        ? zhPunctuation[key] : key
      if (/^[()[\]{}⟨⟩（）【】《》“”「」‘’]$/.test(suffix) && top.used >= d.py.length) {
        choose(top)
        apply(typeSymbol(live.current, suffix))
        return
      }
      choose(top, suffix)
      return
    }
    const value = !d.py && (layout === 'math' || shortcut) && key !== '$' ? mathValue(key, settings.latex) : undefined
    if (!incognito && value) {
      let base = d
      if (settings.latex && /^\^/.test(value) && d.start === d.end && /(?:^|[\s，。：])[A-Za-z]$/.test(d.text.slice(0, d.start))) base = frame(d.text, d.start - 1, d.end)
      const result = templateFrame(base, value, settings.latex)
      if (shortcut && layout !== 'math' && settings.latex && result.start !== result.end) setLayout('math')
      apply(shortcut && layout !== 'math' && settings.latex && result.start === result.end ? exitFormula(result) : result)
    }
    else apply(typeSymbol(d, key))
  }

  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    const key = e.key
    if (key === 'Shift' && !e.repeat) { shiftTap.current = true; return }
    shiftTap.current = false
    if (e.ctrlKey || e.metaKey) {
      switch (key.toLowerCase()) {
        case 'z': history(e.shiftKey); break
        case 'y': history(true); break
        case ' ': press('lang'); break
        case 'a': select(0, live.current.text.length); break
        case 'backspace': erase(true); break
        case 'delete': erase(true, true); break
        default: return
      }
      e.preventDefault()
      return
    }
    if (key === 'Tab' && live.current.text.includes('□')) { e.preventDefault(); advanceSlot(e.shiftKey); return }
    if (e.altKey || key === 'Tab') return
    if (live.current.py && !e.shiftKey && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) {
      e.preventDefault()
      if (key === 'Home' || key === 'End') setPyCursor(key === 'Home' ? 0 : live.current.py.length)
      else move(key === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (key === 'ArrowDown' && live.current.py) { if (!expanded) expand(true); e.preventDefault(); return }
    if (key === 'ArrowUp' && expanded) { setExpanded(false); e.preventDefault(); return }
    const id = keys[key] || (key.length === 1 ? key : '')
    if (!id) return
    e.preventDefault()
    window.clearTimeout(releaseTimer.current)
    setPhysical(id.toLowerCase())
    releaseTimer.current = window.setTimeout(() => setPhysical(''), 160)
    press(id, true)
  }

  function keyUp(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Shift' && shiftTap.current && !e.ctrlKey && !e.metaKey && !e.altKey) press('lang')
    shiftTap.current = false
  }

  return {
    doc, layout, language, shift, hidden, english, choices: visibleChoices, emojiSuggestions, greekCaps, script, scriptGlyphs, physical,
    pyCursor: cursorIn(doc), setPyCursor, settings,
    expanded, setExpanded: expand, canFilter, filter, setFilter, setHideSuggestions, mathTab, setMathTab, press, choose, chooseEnglish,
    apply, select, move, insert, insertMath, leaveMath, replace, resetExternal, history, keyDown, keyUp, predictions, choosePrediction, incognito, toggleIncognito,
    session, canUndo: past.current.length > 0, canRedo: future.current.length > 0,
    canReselect: lastChoice.current?.committed === doc && layout === 'letters' && language === 'zh' && !incognito,
    reselect, cancelPreedit,
  }
}

export type KeyboardController = ReturnType<typeof useKeyboard>
