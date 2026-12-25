import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { packLexicon } from '../scripts/pack-lexicon.mjs'

// Use Vite's TS and raw text loaders so tests exercise the exact bundled dictionaries.
const vite = await createServer({
  configFile: false, logLevel: 'silent', appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(() => vite.close())
const { candidates, installExtension, scienceTerms } = await vite.ssrLoadModule('/src/ime.ts')
const { readPacked } = await vite.ssrLoadModule('/src/packed.ts')
const { templateFrame, nextSlot, commandChoices, exitFormula, trimEmptyFormula } = await vite.ssrLoadModule('/src/math.ts')
const { touchEvidence, decodeTouch } = await vite.ssrLoadModule('/src/spatial.ts')
const { suggestEnglish } = await vite.ssrLoadModule('/src/spelling.ts')
const { frame, deleteAt, typeSymbol, offsetBy } = await vite.ssrLoadModule('/src/text.ts')
const { calculate, toLatex, typeset } = await vite.ssrLoadModule('/src/assistant.ts')
const { validWords, remember, readLocal } = await vite.ssrLoadModule('/src/preferences.ts')
const { changeBetween } = await vite.ssrLoadModule('/src/android.ts')
const first = (letters, before = '', custom = []) => candidates(letters, before, custom, true)[0].text

test('full spellings, partial input, initials and syllable boundaries', () => {
  assert.equal(first('nihao'), '你好')
  assert.equal(first('nih'), '你好')
  assert.equal(first('nhm'), '你好吗')
  assert.equal(first("xi'an"), '西安')
  assert.equal(first('xian'), '先')
  const prefix = candidates('nihao', '', [], true).find((c) => c.text === '你')
  assert.equal('nihao'.slice(prefix.used), 'hao')
})

function checkMixed() {
  for (const [raw, expected] of [['wzshangban','我在上班'], ['wzchifan','我在吃饭'], ['wzkanshu','我在看书'],
    ["w'z'shang'ban", '我在上班'], ["wz'chi'fan", '我在吃饭'], ['wzxuexi', '我在学习'],
    ['wzxuexishuxue','我在学习数学'], ['wzshangbanle','我在上班了']]) {
    const [top] = candidates(raw, '', [], true)
    assert.equal(top.text, expected, raw)
    assert.equal(top.used, raw.length)
  }
  assert.ok(!candidates("wzk'an'shu", '', [], true).some(item => item.text === '我在看书'))
  for (const [raw, single, expected] of [["ji'an", '见', '吉安'], ["xi'an", '先', '西安']]) {
    for (const personal of [[], remember([], raw.replace("'", ''), single)]) {
      const options = candidates(raw, '', personal, true)
      assert.equal(options[0].text, expected, raw)
      assert.equal(options[0].used, raw.length)
      assert.ok(!options.some(item => item.text === single && item.used === raw.length))
    }
  }
  const learned = remember([], 'xxkjian', '线性空间')
  assert.ok(!candidates("xxkji'an", '', learned, true).some(item => item.text === '线性空间'))
  for (const raw of ['xxkj', 'xxkji', 'xxkjia', 'xxkjian', "x'x'k'j", "x'x'k'jian", 'xxkongjian']) {
    const options = candidates(raw, '', [], true)
    assert.deepEqual(options.slice(0, 2).map(item => item.text), ['线性空间', '信息空间'], raw)
    assert.equal(options[0].code, 'xianxingkongjian')
    assert.equal(options[0].used, raw.length)
    assert.ok(options.some(c => c.kind === 'literal' && c.text === raw))
  }
  assert.ok(!candidates("xxkji'an", '', [], true).some(item => item.text === '线性空间'))
  for (const [raw, expected] of [['xianxkjian', '线性空间'], ['bjdxue','北京大学'], ['rgzhneng','人工智能'],
    ['xxkjiande','线性空间的'], ['jttqhenh','今天天气很好'], ['jttqhenha','今天天气很好'], ['jttqhenhao','今天天气很好']]) {
    assert.equal(first(raw), expected, raw)
  }
  for (const raw of ['xxkj','xxkjian']) {
    const preferred = remember([], raw, '信息空间')
    const words = candidates(raw, '', preferred, false).map(item => item.text)
    assert.equal(words[0], '信息空间')
    assert.ok(words.slice(1, 5).includes('线性空间'), raw)
  }
}

test('mixed spellings keep matching as each syllable is extended or separated', checkMixed)

test('manual shortcuts accept separators and correction keeps full words selectable', () => {
  const words = [{code:"xi'an", text:'西安市', uses:10, manual:true}]
  assert.equal(first("xi'an", '', words), '西安市')
  assert.equal(first('xxkjian', '', remember([], 'xxkjian', '自定义简码', true)), '自定义简码')
  assert.ok(candidates('zhonggou', '', [], true).some(c => c.text === '中国' && c.kind === 'correction'))
  assert.ok(!candidates('zhonggou', '', [], false).some(c => c.kind === 'correction'))
  assert.equal(first('chonggou'), '重构')
})

test('adjacent-key substitution corrects a valid but unintended pinyin phrase', () => {
  const options = candidates('ciamian', '', [], true)
  assert.equal(options[0].text, '下面')
  assert.equal(options[0].kind, 'correction')
  assert.ok(options.some(item => item.kind === 'literal' && item.text === 'ciamian'))
  assert.equal(first('xiamian'), '下面')
  assert.ok(!candidates('ciamian', '', [], false).some(item => item.text === '下面'))
})

test('scientific readings, polyphones and long terms work with the core alone', () => {
  for (const [raw, text] of [['echjfen','二重积分'],['jihanshu','奇函数'],['wjfen','微积分'],
    ['xxyshe','线性映射'],['tzxliang','特征向量'],['duichenjuzhen','对称矩阵'],['hanglieshi','行列式'],
    ['yxwxxkjian','有限维线性空间'],['mkswfczu','麦克斯韦方程组'],['xdefcheng','薛定谔方程'],
    ['jialilvebianhuan','伽利略变换'],['jiaodongliangshouhengdinglv','角动量守恒定律']]) {
    assert.ok(candidates(raw, '', [], true).slice(0,5).some(c=>c.text === text && c.used === raw.length), raw)
  }
  assert.ok(new Set(scienceTerms.map(t => t.text)).size >= 1409)
  for (const {spelling,text} of scienceTerms) {
    const parts = spelling.split("'")
    assert.equal(parts.length, [...text].length, text)
    const codes = [parts.join('')]
    if (parts.length >= 3) codes.push(parts.slice(0,-1).map(s=>s[0]).join('') + parts.at(-1))
    for (const raw of codes) {
      assert.ok(candidates(raw,'',[],true).slice(0,5).some(c=>c.text === text && c.used === raw.length), raw + ' → ' + text)
    }
  }
})

test('whole sentences and context-sensitive homophones', () => {
  assert.equal(first('woxiangshuruyigeshuxuegongshi'), '我想输入一个数学公式')
  assert.equal(first('wojintianxiangquchaoshimaidongxi'), '我今天想去超市买东西')
  assert.equal(first('jintiantianqihenhao'), '今天天气很好')
  assert.equal(first('yizhihanshu'), '已知函数')
  assert.equal(first('zai'), '在')
  assert.equal(first('zai', '明天'), '再')
  assert.equal(first('jing', '北'), '京')
})

test('correction repairs adjacent keys and transpositions without losing literal input', () => {
  for (const raw of ['nihap', 'nihoa']) {
    const options = candidates(raw, '', [], true)
    assert.equal(options[0].text, '你好')
    assert.equal(options[0].kind, 'correction')
    assert.ok(options.some((item) => item.kind === 'literal' && item.text === raw))
    assert.ok(candidates(raw, '', [], false).every((item) => item.kind !== 'correction'))
  }
  assert.equal(first('woxiangqubeijinhwan'), '我想去北京玩')
  assert.equal(candidates('shuxue', '', [], true)[0].kind, undefined)
})

test('recover omitted initials at valid syllable boundaries without forcing a commit', () => {
  for (const [raw, code, text] of [
    ['eijing', 'beijing', '北京'], ['nihaohijie', 'nihaoshijie', '你好世界'],
    ['shuxueenxi', 'shuxuefenxi', '数学分析'], ['ifenxiaxian', 'jifenxiaxian', '积分下限'],
    ['zaoshangao', 'zaoshanghao', '早上好'], ['yingiao', 'yingxiao', '营销'],
  ]) {
    const list = candidates(raw, '', [], true)
    assert.equal(list[0].text, text, raw)
    assert.equal(list[0].kind, 'correction')
    assert.ok(list.some(c => c.kind === 'respell' && c.code === code))
    assert.ok(list.some(c => c.kind === 'literal' && c.text === raw))
    assert.ok(!candidates(raw, '', [], false).some(c => c.kind === 'correction'))
  }
  for (const raw of ['niao', 'jinti', 'many', 'python', "xi'an", "shu'xue'en'xi"]) {
    assert.notEqual(candidates(raw, '', [], true)[0].kind, 'correction', raw)
  }
})

test('custom words override frequencies and imported entries are bounded', () => {
  const words = remember([], 'xian', '西安')
  assert.equal(first('xian', '', words), '西安')
  assert.equal(first('shi', '', remember(words, 'shi', '示', true)), '示')
  assert.deepEqual(validWords([null, { code: '9', text: 'test' }, { code: 'a', text: 'a'.repeat(61) }]), [])
})

test('frequent single-character choices cannot split common words and sentences', () => {
  const personal = [['shi','是'],['jian','见'],['jie','接'],['ni','你'],['hao','号']].map(([code,text]) => ({code,text,uses:1000}))
  assert.equal(first('hao','',personal), '号')
  assert.equal(first('shijie','',personal), '世界')
  assert.equal(first('shijian','',personal), '时间')
  assert.equal(first('nihaoshijie','',personal), '你好世界')
  const pinned = remember(personal, 'ms', '明天下午三点', true)
  assert.equal(remember(pinned, 'mingtian', '明天')[0].text, '明天下午三点')
})

test('opt-in fuzzy pinyin keeps exact readings first and respects explicit boundaries', () => {
  for (const [code, match] of [['zongguo','中国'], ['sijie','世界'], ['lihao','你好']]) {
    const options = candidates(code, '', [], true, true)
    assert.equal(options[0].text, first(code))
    assert.ok(options.some(c => c.kind === 'fuzzy' && c.text === match))
    assert.ok(!candidates(code, '', [], true).some(c => c.kind === 'fuzzy'))
  }
  assert.equal(candidates("xi'an",'',[],true,true)[0].text, '西安')
  assert.equal(first('nvhai'), '女孩')
})

test('uncommitted pinyin stays inside the keyboard and edits preserve suffixes and UTF-16 offsets', () => {
  const d = frame('AB',1)
  const typing = frame('AnihaoB',6,6,'nihao')
  assert.equal(changeBetween(d, typing), null)
  assert.deepEqual(changeBetween(typing,frame('A你好B',3)), {type:'edit',left:0,right:0,text:'你好',start:0,end:0})
  const emoji = frame('A👨‍👩‍👧‍👦B',12)
  assert.deepEqual(changeBetween(emoji,deleteAt(emoji)), {type:'edit',left:11,right:0,text:'',start:0,end:0})
  assert.deepEqual(changeBetween(frame('a😀'),frame('a😎')), {type:'edit',left:2,right:0,text:'😎',start:0,end:0})
  const fraction = templateFrame(frame(''), '(□)/(□)')
  assert.deepEqual(changeBetween(frame(''),fraction), {type:'edit',left:0,right:0,text:'(□)/(□)',start:-6,end:-5})
  assert.deepEqual(changeBetween(fraction,nextSlot(fraction)), {type:'select',start:4,end:5})
})

test('English and mixed input retain intended spellings', () => {
  assert.equal(first('hello'), 'hello')
  assert.equal(first('women'), '我们')
  assert.equal(first('wozaiyongpythonbiancheng'), '我在用Python编程')
  assert.equal(first('nihaohelloworld'), '你好hello world')
  assert.equal(first('wodemail'), '我的mail')
  assert.equal(first('nihaomany'), '你好忙')
  assert.equal(suggestEnglish('teh', '', []).fix, 'the')
  assert.equal(suggestEnglish('teh', '', ['teh']).fix, '')
  assert.equal(suggestEnglish('wo', 'hello ', []).options[0], 'world')
})

test('math mnemonics, paired symbols and word deletion', () => {
  assert.ok(candidates('qiuhe', '', [], true).some((item) => item.text === '∑'))
  assert.ok(candidates('pai', '', [], true).some((item) => item.text === 'π'))
  const root = typeSymbol(frame(''), '√')
  assert.equal(root.text, '√()')
  assert.equal(root.start, 2)
  assert.equal(typeSymbol(frame('12', 0, 2), '√').text, '√(12)')
  assert.equal(typeSymbol(frame('r'), 'x²').text, 'r²')
  assert.equal(typeSymbol(frame('1'), 'a⁄b').text, '1⁄')
  assert.equal(deleteAt(frame('hello world'), true).text, 'hello ')
  assert.equal(offsetBy('a\u0301b', 2, -1), 0)
})

test('local transformations produce Unicode, LaTeX and numeric output', () => {
  assert.equal(typeset('x^2+y_1*4'), 'x² + y₁ × 4')
  assert.equal(toLatex('eⁱᶿ = cos θ + i sin θ'), 'e^{i\\theta} = \\cos \\theta + i \\sin \\theta')
  assert.equal(calculate('√(9) + 2²'), '7')
  assert.equal(calculate('½ + 1⁄4'), '0.75')
  assert.equal(toLatex('⅔'), '\\frac{2}{3}')
  assert.equal(calculate('sin(π/2) + 2(3+4)'), '15')
  assert.equal(calculate('SIN(pi/2) + 2Sqrt(9)'), '7')
  assert.equal(calculate('2pi / PI'), '2')
  assert.equal(calculate('spin(1)'), '')
  assert.equal(toLatex('\\sin \\theta + cos θ'), '\\sin \\theta + \\cos \\theta')
  assert.equal(calculate('1÷0'), '')
  assert.equal(calculate('unknown(10)'), '')
})

test('math templates fill selected slots and do not nest dollar wrappers', () => {
  const d = templateFrame(frame(''), '\\frac{□}{□}', true)
  assert.equal(d.text, '$\\frac{□}{□}$')
  assert.equal(d.text.slice(d.start, d.end), '□')
  const next = nextSlot(d)
  assert.ok(next.start > d.start)
  assert.equal(nextSlot(next).start, d.start)
  assert.equal(templateFrame(frame('$x$', 1, 2), '\\sqrt{□}', true).text, '$\\sqrt{x}$')
  assert.equal(commandChoices('\\fr')[0].text, '\\frac{□}{□}')
  const fraction = templateFrame(frame(''), '(□)/(□)')
  const nested = typeSymbol(fraction, '√')
  assert.equal(nested.text.slice(nested.start, nested.end), '□')
  assert.equal(nested.text, '(√(□))/(□)')
  const wrapped = typeSymbol(nested, '(')
  assert.equal(wrapped.text.slice(wrapped.start, wrapped.end), '□')
})

test('inline, display and escaped dollars keep a single balanced formula', () => {
  const add = (doc, value) => templateFrame(doc, value, true)
  assert.deepEqual(add(frame('$$a$$', 3), 'b'), frame('$$ab$$', 4))
  assert.deepEqual(add(frame('\\$5 '), 'c'), frame('\\$5 $c$', 6))
  assert.deepEqual(add(frame('$x$'), 'y'), frame('$xy$', 3))
  assert.deepEqual(add(frame('a$x$b', 2, 3), '\\sqrt{□}'), frame('a$\\sqrt{x}$b', 10))
  assert.deepEqual(exitFormula(frame('a$x$b', 3)), frame('a$x$b', 4))
  assert.deepEqual(trimEmptyFormula(deleteAt(add(frame('hello '), 'c'))), frame('hello '))
})

test('grapheme deletion preserves emoji families and combining marks', () => {
  assert.equal(deleteAt(frame('a👨‍👩‍👧‍👦')).text, 'a')
  assert.equal(deleteAt(frame('a\u0301')).text, '')
})

test('both legacy dictionary formats import with bounded and stable priority', () => {
  const imported = validWords({ lexicon: [{ key: 'sujian', text: '素键', count: 7 }], shortcuts: [{ trigger: 'dz', expansion: '实验室 B 座' }] })
  assert.equal(imported.length, 2)
  assert.equal(first('dz', '', imported), '实验室 B 座')
  const manual = remember([], 'shuxue', '数学研究组', true)
  assert.equal(first('shuxue', '', manual), '数学研究组')
})

test('corrupt storage falls back without passing objects into the text editor', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw = '{"text":"broken"}'
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => raw } })
  try {
    assert.equal(readLocal('draft', 'safe'), 'safe')
    raw = '23'; assert.deepEqual(readLocal('settings', {}), {})
    raw = '[]'; assert.equal(readLocal('draft', 'safe'), 'safe')
    raw = 'false'; assert.equal(readLocal('started', true), false)
    raw = '"saved draft"'; assert.equal(readLocal('draft', 'safe'), 'saved draft')
    raw = 'not json'; assert.equal(readLocal('draft', 'safe'), 'safe')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('touch probabilities preserve English, explicit syllables and earlier spelling repairs', () => {
  const evidence = touchEvidence(40, 20, [{ key:'o', x:20,y:20,width:40,height:50 }, { key:'p',x:60,y:20,width:40,height:50 }])
  assert.ok(Math.abs(evidence[0].p - evidence[1].p) < .001)
  assert.equal(decodeTouch('nihap', '', [], true, evidence)[0].text, '你好')
  assert.equal(decodeTouch('nihao', '', [], true, evidence)[0].text, '你好')
  assert.ok(decodeTouch('nihap', '', [], false, evidence).every(c => c.kind !== 'correction'))
  for (const [word, neighbor] of [['year','e'], ['app','o'], ['web','n'], ['openai','o']]) {
    const edge = [{ key:word.at(-1), p:.4 }, { key:neighbor, p:.3 }]
    assert.equal(decodeTouch(word, '', [], true, edge)[0].text, word)
  }
  const earlierTypo = decodeTouch('xuexieni', '', [], true, [
    { key:'i', p:.42 }, { key:'u', p:.37 }, { key:'o', p:.1 },
  ])
  assert.equal(earlierTypo[0].text, '谢谢你')
  assert.ok(earlierTypo.some(c => c.text === '学写怒'))
  assert.equal(decodeTouch('wodemail', '', [], true, [
    { key:'l', p:.42 }, { key:'o', p:.37 },
  ])[0].text, '我的mail')
  const separated = decodeTouch("ni'haop", '', [], true, [
    { key:'p', p:.42 }, { key:'o', p:.37 },
  ])
  assert.equal(separated[0].text, candidates("ni'haop", '', [], true)[0].text)
})

test('Android dictionary preserves all readings, frequencies, hint lists and candidate order', () => {
  const source = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionaries/extended.json.gz', import.meta.url))))
  const meta = JSON.parse(readFileSync(new URL('../src/data/extended-meta.json', import.meta.url)))
  const bytes = packLexicon(source)
  assert.equal(bytes.length, meta.packedBytes)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), meta.packedSha256)
  const binary = Uint8Array.from(bytes).buffer
  assert.throws(() => readPacked(binary.slice(0, -1), meta.count))
  const packed = readPacked(binary, meta.count)
  const words = source.dictionary.split('\n')
  assert.equal(packed.rows.length, words.length)
  for (const [index, line] of words.entries()) {
    const [code, text, frequency, lengths = ''] = line.split(' ')
    const word = packed.word(index)
    assert.equal(word.code, code)
    assert.equal(word.text, text)
    assert.equal(word.lengths, lengths)
    assert.equal(word.weight, Math.log(parseInt(frequency, 36) + 1))
  }
  const hints = source.hints.split('\n')
  assert.equal(packed.hints.length, hints.length)
  for (const [index, line] of hints.entries()) {
    const ids = Array.from(packed.ids(index), id => id.toString(36))
    assert.equal(packed.hints.row(index) + ids.join(' '), line)
  }
  const cases = ['xxkj', 'xxkji', 'xxkjia', 'xxkjian', 'xxkjiande', 'lmcxiang', 'jiajshan', 'limancaixiang', 'mkswfczu', 'zhonggou', 'nihaoo', 'xi\'an']
  const results = () => cases.map(py => candidates(py, '', [], true))
  try {
    installExtension(source.dictionary, source.hints)
    const expected = results()
    installExtension(packed)
    assert.deepEqual(results(), expected)
    checkMixed()
  } finally { installExtension('', '') }
  assert.ok(!candidates('jiajshan', '', [], true).some(c => c.text === '夹金山'))
})

test('extended pack improves vocabulary while retaining core sentence ranking', () => {
  const pack = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionaries/extended.json.gz', import.meta.url))))
  assert.ok(pack.count > 500000)
  const includes = (raw,text) => candidates(raw, '', [], true).some(c => c.text === text)
  assert.ok(!includes('jiajshan', '夹金山'))
  installExtension(pack.dictionary, pack.hints)
  try {
    checkMixed()
    assert.ok(includes('jiajshan', '夹金山'), 'overflow entry beyond the displayed initials')
    assert.ok(includes('xyse', '象牙色'))
    assert.ok(includes('lmcxiang', '黎曼猜想'))
    assert.ok(includes('zhonggou', '中国'))
    for (const [py, text] of [['limancaixiang', '黎曼猜想'], ['jiqixuexi','机器学习'], ['rengongzhineng','人工智能']]) {
      assert.ok(candidates(py, '', [], true).some(c => c.text === text), py)
    }
    assert.equal(first('nihao'), '你好')
    assert.equal(first('woxiangshuruyigeshuxuegongshi'), '我想输入一个数学公式')
    assert.equal(first('wojintianxiangquchaoshimaidongxi'), '我今天想去超市买东西')
    assert.equal(first('nihoa'), '你好')
    assert.equal(first('jttqhh'), '今天天气很好')
    assert.equal(first('zhongg'), '中国')
    assert.equal(first('qingwenfujinyouditezhanma'), '请问附近有地铁站吗')
    assert.equal(first('nihaoo'), '你好哦')
    assert.equal(candidates('nihaoo','',[],true)[1].text, '你好')
    const start = performance.now()
    for (const py of ['ni','sh','zhongguo','limancaixiang','jintiantianqihenhao','xxkjian','jttqhenhao','a'.repeat(64),'xian'.repeat(16),'z'.repeat(193)]) candidates(py, '', [], true)
    assert.ok(performance.now() - start < 1000, 'dictionary lookup should be bounded')
  } finally { installExtension('', '') }
  assert.ok(!includes('jiajshan', '夹金山'), 'disabling the extension clears mixed caches')
  assert.equal(first('xxkjian'), '线性空间')
})

test('core travel, pickup and science terms work without spelling repairs', () => {
  installExtension('')
  for (const [raw, text] of [
    ['djpai', '登机牌'], ['kuaidiqujianma', '快递取件码'], ['saomazhifu', '扫码支付'],
    ['liman', '黎曼'], ['limancaixiang', '黎曼猜想'], ['lmcxiang', '黎曼猜想'],
    ["li'man'qu'mian", '黎曼曲面'], ['lbgcdu', '勒贝格测度'], ['xielv', '斜率'], ['shdlv', '守恒定律'],
  ]) {
    const [top] = candidates(raw, '', [], true)
    assert.equal(top.text, text, raw)
    assert.equal(top.used, raw.length, raw)
    assert.notEqual(top.kind, 'correction', raw)
  }
  assert.equal(first('qujian'), '区间')
  assert.equal(first('keji'), '科技')
  assert.equal(first('keji', '勒贝格'), '可积')
})
