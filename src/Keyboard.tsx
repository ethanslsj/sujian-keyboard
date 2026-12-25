import { ArrowBigUp, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CornerDownLeft, Delete, Keyboard as KeyboardIcon, Smile, Space, Undo2, X } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { feedback, Key } from './Key'
import { alternates, digits, emojiSets, formulas, letterHints, mathLayouts, mathShortcuts, mathTabs, quickSymbols, row1, row2, row3 } from './layouts'
import type { Preferences } from './preferences'
import { scriptOf } from './text'
import { toLatex } from './assistant'
import type { KeyboardController } from './useKeyboard'
import type { Candidate } from './ime'

interface BoardProps { input: KeyboardController; settings: Preferences }

function MathSwitch({ input, settings }: BoardProps) {
  return (
    <>
      <button className="math-switch" aria-label="数理键盘" onClick={() => { feedback(settings, true); input.press('math') }}>
        <span className="fx">ƒ<span>x</span></span><span>数理</span>
      </button>
      <span className="rail-divider" />
    </>
  )
}

function CandidateButton({ input, settings, item }: BoardProps & { item: Candidate }) {
  const tag = item.kind === 'correction' ? '纠错' : item.kind === 'fuzzy' ? '近音' : item.kind === 'respell' ? '改拼音' : ''
  return <button title={item.kind === 'correction' ? '纠错候选，退格可恢复' : item.kind === 'respell' ? '把输入的拼音改成这个拼写，再继续选词' : undefined}
    className={item.kind === 'literal' || item.kind === 'respell' ? 'literal' : ''}
    onClick={() => { feedback(settings); input.choose(item) }}>
    {item.label || item.text}{tag && <small className="candidate-tag">{tag}</small>}
  </button>
}

function CandidateBar({ input, settings }: BoardProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const { choices, doc, expanded } = input
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollLeft = 0 }, [doc.py, doc.start, expanded])
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [expanded])
  return (
    <div className="candidate-bar" role="region" aria-label="候选栏">
      <MathSwitch input={input} settings={settings} />
      {expanded ? <div className="choice-tools">
        {input.canFilter && (['全部', '整段', '首字'] as const).map(name => (
          <button key={name} aria-pressed={input.filter === name} onClick={() => input.setFilter(name)}>{name}</button>
        ))}
        <button className="cancel-code" aria-label="取消本次输入" onClick={input.cancelPreedit}><X /></button>
      </div> : (
        <div className="candidates" ref={scroller}>
          {doc.py ? choices.slice(0, 18).map((item) => (
            <CandidateButton key={item.text} item={item} input={input} settings={settings} />
          )) : input.predictions.length ? input.predictions.map(item => <button key={item} onClick={() => { feedback(settings); input.choosePrediction(item) }}>{item}</button>) : input.english.options.map((item) => (
            <button key={item} onClick={() => { feedback(settings); input.chooseEnglish(item) }}>{item}</button>
          ))}
        </div>
      )}
      {doc.py ? <button className="bar-action" aria-expanded={expanded} aria-label={expanded ? '收起候选词' : '展开候选词'} onClick={() => input.setExpanded(!expanded)}>{expanded ? <ChevronUp /> : <ChevronDown />}</button>
        : <button className="bar-action" aria-label={input.predictions.length ? '关闭联想词' : '关闭英文建议'} onClick={() => input.setHideSuggestions(true)}><X /></button>}
    </div>
  )
}

export function Reselect({ input }: { input: KeyboardController }) {
  if (!input.canReselect) return null
  return <button className="reselect" aria-label="重选上一个候选词" onClick={() => { feedback(input.settings); input.reselect() }}>
    <Undo2 size={15} />重选
  </button>
}

function ShiftIcon({ lock, on }: { lock?: boolean; on?: boolean }) {
  return <span className={clsx('shift-icon', { lock })}><ArrowBigUp strokeWidth={1.8} fill={on ? 'currentColor' : 'none'} /></span>
}

const arrow = <CornerDownLeft className="return-icon" strokeWidth={2.2} />
const del = <Delete className="delete-icon" strokeWidth={1.85} />

export default function Keyboard({ input, settings }: BoardProps) {
  const { layout, language, script, shift, mathTab, greekCaps, expanded, doc } = input
  const [emojiTab, setEmojiTab] = useState<keyof typeof emojiSets>('笑脸')
  const common = { input, settings }
  const cn = language === 'zh'
  const letters = layout === 'letters'
  const math = layout === 'math'
  const numeric = layout === 'numbers'
  const showWords = doc.py || input.english.options.length > 0 || input.predictions.length > 0
  const actionLabel = doc.py ? '输入原文' : input.session?.action || '换行'
  const enterFace = doc.py || actionLabel === '换行' ? arrow : <span className="enter-label">{actionLabel}</span>

  function letter(id: string, hint?: string) {
    const char = cn || shift !== 'off' ? id.toUpperCase() : id
    const options = hint ? [hint] : alternates[id]
    return (
      <Key key={id} id={id} {...common} hint={hint} subHint={hint ? undefined : letterHints[id]} options={options} popup={char}
        className={clsx('letter', { homing: id === 'f' || id === 'j' })}>{char}</Key>
    )
  }

  function symbol(id: string, unit = 1) {
    const options = doc.py && id === '，' ? ["'", ...alternates[id]] : alternates[id]
    return <Key key={id} id={id} {...common} options={options} popup={id} className="symbol" unit={unit} />
  }

  function action(id: string, label: string, content: ReactNode, unit = 1, selected?: boolean, kind: 'modifier' | 'return' = 'modifier') {
    return <Key id={id} {...common} label={label} kind={kind} unit={unit} selected={selected}>{content}</Key>
  }

  function mathKey(id: string, row: number) {
    switch (id) {
      case 'delete': return action(id, '退格', del)
      case 'abc': return action(id, '返回字母键盘', 'ABC')
      case 'greekShift': return action(id, '希腊字母大小写', <ShiftIcon on={greekCaps} />, 1, greekCaps)
      case 'left': return action(id, '光标左移', <ChevronLeft />)
      case 'right': return action(id, '光标右移', <ChevronRight />)
      case 'space': return <Key id="space" label="空格" {...common}><Space /></Key>
      case 'enter': return action(id, actionLabel, enterFace, 1, undefined, 'return')
      case 'nextSlot': return action(id, '下一个公式空位', '下一格')
    }
    const key = greekCaps && mathTab === '希腊' && row < 3 ? id.toUpperCase() : id
    const output = script && scriptOf(key, script) || key
    const selected = id === 'xⁿ' ? script === 'sup' : id === 'xₙ' ? script === 'sub' : undefined
    return <Key id={key} {...common} selected={selected} options={alternates[id]} className={clsx('math-key', { small: output.length > 2, scripted: key !== output })} popup={output}>{output}</Key>
  }

  if (input.session?.numeric) {
    const extras = [...input.session.numberKeys]
    const controls = [action('delete', '退格', del), action('left', '光标左移', <ChevronLeft />), action('right', '光标右移', <ChevronRight />)]
    return <section className="keyboard number-pad" aria-label="数字键盘">
      {['123', '456', '789'].map((row, i) => <div key={row} className="key-row">
        {[...row].map(key => symbol(key))}
        {i === 1 && extras.length === 3 ? symbol(extras[0]) : controls[i]}
      </div>)}
      <div className="key-row">
        {extras.length > 1 && symbol(extras[extras.length - 2])}
        {symbol('0', 3 - Math.min(extras.length, 2))}
        {extras.length > 0 && symbol(extras[extras.length - 1])}
        {action('enter', actionLabel, enterFace, 1, undefined, 'return')}
      </div>
    </section>
  }

  if (layout === 'emoji' && !input.hidden) {
    return <section className="keyboard" aria-label="表情键盘" onMouseDown={event => event.preventDefault()}>
      <div className="rail"><div className="math-tabs">
        <button className="bar-action" aria-label="返回字母键盘" onClick={() => input.press('abc')}><KeyboardIcon /></button>
        {(Object.keys(emojiSets) as Array<keyof typeof emojiSets>).map(tab => <button key={tab} className={tab === emojiTab ? 'current' : ''} aria-pressed={tab === emojiTab} onClick={() => setEmojiTab(tab)}>{tab}</button>)}
        <button className="bar-action" aria-label="退格" onClick={() => input.press('delete')}>{del}</button>
      </div></div>
      <div className="keybed emoji-choices" key={emojiTab}>
        {emojiSets[emojiTab].split(' ').map(emoji => <button key={emoji} onClick={() => { feedback(settings); input.insert(emoji) }}>{emoji}</button>)}
      </div>
    </section>
  }

  if (input.hidden) {
    return (
      <div className="collapsed">
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => input.press('hide')}><KeyboardIcon size={20} />展开键盘</button>
      </div>
    )
  }
  return (
    <section className={clsx('keyboard', { 'math-board': math })} aria-label="素键虚拟键盘" onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
      <div className="rail">
        {input.session?.secret ? <div className="secret-symbols">{[...'1234567890'].map(symbolId => symbol(symbolId))}</div> : showWords ? <CandidateBar {...common} /> : math ? (
          <div className="math-tabs" role="group" aria-label="数理分类">
            {mathTabs.map((tab) => (
              <button key={tab} className={mathTab === tab ? 'current' : ''} aria-pressed={tab === mathTab}
                onClick={() => { feedback(settings); input.setMathTab(tab) }}>{tab}</button>
            ))}
            <span className="rail-divider" />
            <button className="bar-action" aria-label="返回字母键盘" onClick={() => input.press('abc')}><KeyboardIcon /></button>
          </div>
        ) : (
          <div className="shortcuts" role="group" aria-label="数理快捷输入">
            <MathSwitch {...common} />
            <div className="quick-symbols">
              {quickSymbols.map((id, index) => (
                <Key key={id} id={id} {...common} options={alternates[id]} kind="plain" className={`quick quick-${index}`}>
                  {id === 'x²' ? <span className="squared"><i>x</i>²</span> : id}
                </Key>
              ))}
            </div>
            <span className="rail-divider" />
            <button className="bar-action" aria-label="表情键盘" onClick={() => input.press('emoji')}><Smile /></button>
            {!input.session && <button className="bar-action" aria-label="收起键盘" onClick={() => input.press('hide')}><ChevronDown /></button>}
          </div>
        )}
      </div>
      {math && <div className="math-shortcuts" role="group" aria-label="常用数理符号">
        {mathShortcuts.map(id => {
          const output = script && scriptOf(id, script) || id
          return <Key key={id} id={id} {...common} options={alternates[id]} kind="plain" className={clsx({ scripted: output !== id })}>{output}</Key>
        })}
      </div>}
      <div className={clsx('keybed', { 'math-bed': math })}>
        {expanded && doc.py ? (
          <div className="all-choices" key={doc.py + input.filter}>
            {input.choices.map(item => <CandidateButton key={item.text} item={item} {...common} />)}
            {!input.choices.length && <button className="literal" onClick={() => input.press('enter')}>{doc.py}</button>}
          </div>
        ) : math && mathTab === '公式' ? (
          <div className="formulas">
            {formulas.map(([name, expression]) => (
              <button key={name} onClick={() => { feedback(settings); input.insertMath(settings.latex ? toLatex(expression) : expression) }}>
                <span>{name}</span><span>{expression}</span>
              </button>
            ))}
          </div>
        ) : math && mathTab !== '公式' ? (
          mathLayouts[mathTab].map((row, i) => (
            <div key={i} className="key-row">{row.map((id) => <Fragment key={id}>{mathKey(id, i)}</Fragment>)}</div>
          ))
        ) : (
          <>
            {letters ? (
              <>
                <div className="key-row">{row1.map((id, i) => letter(id, digits[i]))}</div>
                <div className="key-row home-row">{row2.map((id) => letter(id))}</div>
                <div className="key-row">
                  {action('shift', '大写切换', <ShiftIcon lock={shift === 'lock'} on={shift !== 'off'} />, 1.5, shift !== 'off')}
                  {row3.map((id) => letter(id))}
                  {action('delete', '退格', del, 1.5)}
                </div>
              </>
            ) : (
              <>
                <div className="key-row">{(numeric ? digits : [...'[]{}#%+=_~']).map((key) => symbol(key))}</div>
                <div className="key-row">{(numeric ? [...'@#¥%&*-+()'] : cn ? [...'、；：“”‘’《》…'] : [...'\\|<>$^`&*@']).map((key) => symbol(key))}</div>
                <div className="key-row">
                  {(numeric ? [...`/=:;?!'"`] : cn ? [...'（）【】！？·￥'] : [...'?!:;€£¥/']).map((key) => symbol(key, 8.5 / 8))}
                  {action('delete', '退格', del, 1.5)}
                </div>
              </>
            )}
            <div className="key-row bottom-row">
              {action(letters ? 'numbers' : 'abc', letters ? '数字键盘' : '返回字母键盘', letters ? '123' : 'ABC', 1.25)}
              {action(layout === 'symbols' ? 'numbers' : 'symbols', layout === 'symbols' ? '数字' : '符号键盘', layout === 'symbols' ? '123' : '符号', 1)}
              {symbol(cn && !numeric ? '，' : ',')}
              <Key {...common} id="space" label="空格" unit={3.15} className="space-key">{doc.py ? <><ChevronLeft aria-hidden />选词<ChevronRight aria-hidden /></> : cn ? '空格' : 'space'}</Key>
              {symbol(cn && !numeric ? '。' : '.')}
              {input.session?.secret ? symbol('@', 1.15) : action('lang', '中英文切换', <span className="language"><b className={cn ? 'on' : ''}>中</b><i>/</i><b className={cn ? '' : 'on'}>英</b></span>, 1.15)}
              {action('enter', actionLabel, enterFace, 1.45, undefined, 'return')}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
