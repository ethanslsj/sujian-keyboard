import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createServer } from 'vite'

// Use Vite's TS and raw text loaders so tests exercise the exact bundled dictionaries.
const vite = await createServer({
  configFile: false, logLevel: 'silent', appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(() => vite.close())
const { candidates, installExtension, predictNext, setPersonalPairs, segmentChoice } = await vite.ssrLoadModule('/src/ime.ts')
const { remember, rememberPair, mergeMemory, memoryBackup, validPairs, pairLimit } = await vite.ssrLoadModule('/src/preferences.ts')
const { formulas, searchFormulas } = await vite.ssrLoadModule('/src/math.ts')
const { suggestEmoji } = await vite.ssrLoadModule('/src/emoji.ts')

const today = () => Math.floor(Date.now() / 86400000)
const top = (raw, before = '', personal = []) => candidates(raw, before, personal, true)[0].text
const repeat = (n, step, start) => { let value = start; for (let i = 0; i < n; i++) value = step(value); return value }

test('semantic emoji match the current phrase and respect negation and boundaries', () => {
  assert.equal(suggestEmoji('祝你生日快乐呀！')[0], '🎂')
  assert.equal(suggestEmoji('今天好开心啊')[0], '😊')
  assert.equal(suggestEmoji('今天不开心。')[0], '😢')
  assert.equal(suggestEmoji('我想喝奶茶')[0], '🧋')
  assert.equal(suggestEmoji('good NIGHT! ')[0], '🌙')
  for (const text of ['不喜欢', '不太高兴', 'unhappy😢', 'not great', 'sushi', 'example.com/hi', '谢谢\n']) {
    assert.deepEqual(suggestEmoji(text), [], text)
  }
})

test('predictNext avoids junk continuations without personal data', () => {
  const banned = {
    '打开': ['始', '发', '心', '展', '放'],
    '这个': ['月', '性', '股'],
    '老师': ['傅', '兄', '父'],
    '我在': ['线', '于', '此'],
    '辛苦了': ['解'],
  }
  for (const [context, bad] of Object.entries(banned)) {
    const result = predictNext(context)
    for (const word of bad) assert.ok(!result.includes(word), `predictNext(${context}) should not contain ${word}: ${result}`)
  }
  const contexts = ['我', '我们', '今天', '谢谢', '明天', '因为', '学习', '问题', '可以', '工作', '天气', '好的', '打开', '这个', '我在']
  for (const context of contexts) {
    const result = predictNext(context)
    assert.ok(Array.isArray(result), context)
    assert.ok(result.length <= 6, `${context}: ${result}`)
    assert.equal(new Set(result).size, result.length, `${context} has duplicates: ${result}`)
    for (const word of result) {
      assert.equal(typeof word, 'string')
      assert.ok(word.length > 0 && word.length <= 6, `${context}: bad item ${word}`)
    }
  }
  assert.ok(predictNext('今天').includes('天气'))
})

test('specific contexts, technical prefixes and personal phrases outrank ambiguous tails', () => {
  const pairs = rememberPair(repeat(7, p => rememberPair(p, '周一下午', '例会'), []), '周五下午', '团建')
  assert.equal(predictNext('计划周五下午', pairs)[0], '团建')
  assert.equal(predictNext('周一下午', pairs)[0], '例会')
  const words = remember([], 'wozhengzailushang', '我正在路上', true)
  assert.equal(predictNext('他说我正在', [], words)[0], '路上')
  assert.deepEqual(predictNext('我正。在', [], words), predictNext('在'))
  for (const [prefix, end] of [['数学分', '析'], ['微分方', '程'], ['泰勒展', '开'], ['不定积', '分']]) {
    assert.equal(predictNext('学习' + prefix)[0], end)
  }
  assert.ok(predictNext('矩阵的秩。我的').includes('朋友'))
})

test('manual associations, legacy backups, merge and capacity preserve personal choices', () => {
  const words = remember([], 'jhm', '集合名', true)
  const learned = rememberPair([], '明天上午', '开会')
  const pairs = rememberPair(learned, '明天上午', 'A 组答辩', today(), true)
  assert.equal(predictNext('明天上午', pairs)[0], 'A 组答辩')
  assert.ok(!predictNext('今天上午', pairs).includes('A 组答辩'))
  const data = JSON.parse(memoryBackup(words, pairs))
  assert.deepEqual(mergeMemory(data, [], []), { words, pairs })
  assert.deepEqual(mergeMemory(data, words, pairs), { words, pairs })
  assert.deepEqual(mergeMemory(words, [], pairs), { words, pairs })
  assert.deepEqual(mergeMemory({ pairs }, words, []), { words, pairs })
  assert.throws(() => mergeMemory({ pairs: [{ key: 'abc', text: 'text' }] }, words, pairs))
  assert.equal(validPairs([{ key: '九个字的前文太长了', text: '忽略' }]).length, 0)
  const full = Array.from({length: pairLimit}, (_, index) => ({ key: '前文', text: String.fromCharCode(0x4e00 + index), uses: 1, at: today() }))
  full[0].manual = true
  const next = rememberPair(full, '今天晚上', '学校')
  assert.equal(next.length, pairLimit)
  assert.ok(next.includes(full[0]))
  assert.ok(!next.includes(full[1]))
})

test('formula shortcuts provide real Unicode and LaTeX with matching fill slots', () => {
  for (const item of formulas) {
    assert.ok(item.unicode && item.latex && !item.latex.includes('$'), item.name)
    assert.equal(item.unicode.split('□').length, item.latex.split('□').length, item.name)
    for (const code of item.codes) assert.equal(searchFormulas(code)[0], item)
  }
  for (const code of ['qiugen', 'dingjifen', 'fenshi', 'juzhen', 'taile', 'gaosijifen']) {
    const item = candidates(code, '', [], true)[1]
    assert.equal(item.kind, 'template', code)
    assert.equal(item.latex, searchFormulas(code)[0].latex)
  }
  assert.ok(searchFormulas('qiugen')[0].latex.includes('\\frac'))
  assert.equal(top('juzhen'), '矩阵')
  assert.equal(top('jifen'), '积分')
})

test('learned pairs drive next-word prediction', () => {
  const pairs = repeat(3, p => rememberPair(p, '我在', '开会'), [])
  assert.equal(predictNext('我在', pairs)[0], '开会')
  assert.equal(predictNext('今天我在', pairs)[0], '开会')
  const tired = rememberPair([], '辛苦', '休息')
  assert.ok(predictNext('好辛苦', tired).includes('休息'))
})

test('rememberPair ignores non-Han context and non-Han text', () => {
  const pairs = rememberPair([], '我在', '开会')
  assert.equal(rememberPair(pairs, 'abc', '开会'), pairs)
  assert.equal(rememberPair(pairs, '我在', 'hello'), pairs)
})

test('learned pairs boost candidates in context', () => {
  try {
    const pairs = repeat(4, p => rememberPair(p, '下午', '公示'), [])
    setPersonalPairs(pairs)
    assert.equal(top('gongshi', '下午'), '公示')
    setPersonalPairs([])
    assert.equal(top('gongshi', '下午'), '公式')
  } finally {
    setPersonalPairs([])
  }
})

test('repeatedly learned words enter sentences, a single pick does not', () => {
  const words = repeat(3, w => remember(w, 'shijie', '视界'), [])
  assert.equal(top('nihaoshijie', '', words), '你好视界')
  const once = remember([], 'shijie', '视界')
  assert.equal(top('nihaoshijie', '', once), '你好世界')
})

test('a large dictionary retains initials, multi-word substitutions and phrase completions', () => {
  const filler = Array.from({ length: 4998 }, (_, index) => ({ code: 'ceshi', text: '测试' + index, uses: 1 }))
  const learned = repeat(3, words => remember(words, 'shijie', '视界'), filler)
  const words = remember(learned, 'wozaikaihui', '我在开会', true)
  assert.equal(top('nihaoshijie', '', words), '你好视界')
  assert.equal(top('wzkaihui', '', words), '我在开会')
  assert.equal(predictNext('我在开', [], words)[0], '会')
})

test('old personal words decay', () => {
  const stale = repeat(3, w => remember(w, 'shijie', '视界', false, today() - 400), [])
  assert.equal(top('nihaoshijie', '', stale), '你好世界')
  const fresh = repeat(3, w => remember(w, 'shijie', '视界', false, today()), [])
  assert.equal(top('nihaoshijie', '', fresh), '你好视界')
})

test('personal words are reachable by initials', () => {
  const words = repeat(3, w => remember(w, 'zhangsan', '张三'), [])
  const texts = candidates('zs', '', words, true).slice(0, 3).map(c => c.text)
  assert.ok(texts.includes('张三'), texts.join(' '))
  assert.equal(top('zs'), '这是')
})

test('dictionary ranking is unchanged without personal data', () => {
  assert.equal(top('shijie'), '世界')
  assert.equal(top('nihao'), '你好')
})

test('science context continues terms and picks technical homophones', () => {
  assert.deepEqual(predictNext('矩阵的').slice(0, 2), ['秩', '迹'])
  assert.ok(predictNext('质点的').includes('力'))
  assert.ok(predictNext('微分方程').includes('的解'))
  assert.ok(predictNext('由').includes('定义'))
  // Everyday text keeps everyday suggestions.
  assert.ok(predictNext('我的').includes('朋友'))
  assert.equal(top('zhi', '矩阵的'), '秩')
  assert.equal(top('ji', '矩阵的'), '迹')
  assert.equal(top('jie', '方程的'), '解')
  assert.equal(top('gen', '方程的'), '根')
  assert.equal(top('jie', '今天的'), '接')
  assert.equal(top('shi', '我觉得'), '是')
})

test('a committed sentence splits into words and marks chosen homophones', () => {
  assert.deepEqual(segmentChoice('nihaoshijie', '你好视界').map(p => [p.text, p.changed]), [['你好', false], ['视界', true]])
  assert.deepEqual(segmentChoice('woxiangshuruyigeshuxuegongshi', '我想输入一个数学公示').at(-1), { code: 'gongshi', text: '公示', changed: true })
  assert.equal(segmentChoice('nihao', 'hello'), undefined)
})

test('pinyin slips are repaired across a whole sentence', () => {
  for (const [typo, target] of [
    ['woxianshuruyigeshuxuegongshi', '我想输入一个数学公式'],
    ['haodewozidaole', '好的我知道了'],
    ['zongguo', '中国'],
    ['woyaoquhuochezan', '我要去火车站'],
  ]) {
    const options = candidates(typo, '', [], true).slice(0, 3).map(c => c.text)
    assert.ok(options.includes(target), `${typo} → ${options}`)
  }
  // Clean input and a typed particle stay as typed.
  assert.equal(top('woxiangshuruyigeshuxuegongshi'), '我想输入一个数学公式')
  assert.equal(top('nihao'), '你好')
  assert.equal(candidates('zongguo', '', [], false)[0].kind, undefined)
})

test('words learned from full pinyin come back from initials and mixed spellings', () => {
  let words = remember([], 'wozaikaihui', '我在开会')
  words = remember(words, 'xinkule', '辛苦了')
  words = remember(words, 'mingtianxiawusandiankaihui', '明天下午三点开会')
  for (const code of ['wzkh', 'wzkaihui', 'wozaikh', 'wozkh']) assert.equal(top(code, '', words), '我在开会', code)
  assert.equal(top('xkl', '', words), '辛苦了')
  assert.equal(top('mtxwsdkh', '', words), '明天下午三点开会')
  // Typing only the start of a learned sentence offers it second, after the plain reading.
  assert.equal(candidates('mtxw', '', words, true)[1].text, '明天下午三点开会')
  // A two-character word picked once does not take over its ambiguous initials.
  const once = remember([], 'zhangsan', '张三')
  assert.equal(top('zs', '', once), '这是')
  assert.ok(candidates('zs', '', once, true).slice(0, 3).some(c => c.text === '张三'))
  assert.equal(top('zs', '', remember(once, 'zhangsan', '张三')), '张三')
})

test('a repaired sentence also offers its corrected pinyin', () => {
  const options = candidates('woxihuanchigngguo', '', [], true)
  const respell = options.find(c => c.kind === 'respell')
  assert.equal(respell?.text, 'woxihuanchigangguo')
  assert.equal(respell?.label, "wo'xi'huan'chi'gang'guo")
  assert.ok(options.indexOf(respell) <= 3)
  assert.ok(!candidates('nihao', '', [], true).some(c => c.kind === 'respell'))
})

const prefixes = [
  ['jinti', '今天'], ['jintia', '今天'], ['wojint', '我今天'],
  ['wojintianxiangquc', '我今天想去吃'], ['wojintianxiangquchaoshim', '我今天想去超市买'],
  ['mingtianzaoshan', '明天早上'], ['zheshiyigejianda', '这是一个简单'],
  ['woyaoquhuochezha', '我要去火车站'], ['shuxuefenx', '数学分析'],
]

function checkPrefixes() {
  for (const [code, expected] of prefixes) {
    const [first] = candidates(code, '', [], true)
    assert.notEqual(first.kind, 'correction', code)
    assert.equal(first.text, expected, code)
    assert.equal(first.used, code.length)
    assert.ok(first.code.startsWith(code), code)
  }
  assert.equal(top('jinti', '', remember([], 'jinti', '近体')), '近体')
  assert.equal(top('nihaoo'), '你好哦')
  assert.equal(top('shurufaa'), '输入法啊')
}

function checkRepairs() {
  for (const [raw, key, text] of [
    ['ihao', 'nihao', '你好'], ['xinxingdaishu', 'xianxingdaishu', '线性代数'],
    ['tezhegxiangliagn', 'tezhengxiangliang', '特征向量'], ['jifenxxaixian', 'jifenxiaxian', '积分下限'],
  ]) {
    const choices = candidates(raw, '', [], true)
    assert.equal(choices[0].text, text, raw)
    assert.equal(choices[0].code, key, raw)
    assert.equal(choices[0].used, raw.length)
    assert.ok(choices.some(c => c.kind === 'respell' && c.code === key), raw)
    assert.ok(choices.some(c => c.kind === 'literal' && c.text === raw), raw)
    assert.ok(!candidates(raw, '', [], false).some(c => c.kind === 'correction' || c.kind === 'respell'))
  }
}

test('strong pinyin continuations do not get replaced by sentence repair', checkPrefixes)
test('omissions and multiple slips recover a whole dictionary term', checkRepairs)
test('extended dictionary keeps coherent prefixes and whole-word repairs', () => {
  const pack = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionaries/extended.json.gz', import.meta.url))))
  try {
    installExtension(pack.dictionary, pack.hints)
    checkPrefixes()
    checkRepairs()
    for (const [raw, expected] of [
      ['edingyi', '定义'], ['esuishi', '随时'], ['suiushi', '随时'],
      ['shuxueenxi', '数学分析'], ['nihaohijie', '你好世界'],
    ]) assert.equal(top(raw), expected, raw)
  } finally { installExtension('') }
})

const { respellings } = await vite.ssrLoadModule('/src/respell.ts')

test('syllables alone can repair a slip, an omission, a repeat or a boundary swap', () => {
  for (const [raw, label] of [
    ['jioiti', "ji'pi'ti"], ['zhogti', "zhong'ti"], ['jippiti', "ji'pi'ti"],
    ['jiipti', "ji'pi'ti"], ['nihoa', "ni'hao"], ['jioitibba', "ji'pi'ti'ba"],
  ]) assert.equal(respellings(raw)[0]?.label, label, raw)
  for (const raw of ['nihao', 'jipiti', 'shuxuefenx', 'jintia', "ji'pi'ti", 'x'.repeat(60)]) {
    assert.deepEqual(respellings(raw), [], raw)
  }
})

function checkSpellingOptions() {
  for (const [raw, label] of [['jioiti', "ji'pi'ti"], ['jioitibba', "ji'pi'ti'ba"], ['wodejioiti', "wo'de'ji'pi'ti"]]) {
    const list = candidates(raw, '', [], true)
    const options = list.filter(item => item.kind === 'respell')
    const key = label.replaceAll("'", '')
    assert.ok(options.length <= 2 && options.length === new Set(options.map(item => item.code)).size)
    assert.ok(list.slice(0, 4).some(item => item.kind === 'respell' && item.label === label && item.code === key && item.used === raw.length), raw)
    assert.ok(list.some(item => item.kind === 'literal' && item.text === raw))
    assert.ok(!candidates(raw, '', [], false).some(item => item.kind === 'respell'))
  }
  for (const raw of ["ji'pi'ti", 'nihao', 'python', 'wodemail', 'xxkjian', 'wozaiyongpythonbiancheng']) {
    assert.ok(!candidates(raw, '', [], true).some(item => item.kind === 'respell'), raw)
  }
}

function checkModifiers() {
  for (const particle of ['d', 'de']) {
    for (const [head, tail, text] of [
      ['woxihuan', 'yanse', '我喜欢的颜色'], ['jintian', 'tianqihenhao', '今天的天气很好'],
      ['zheshiwozuotianmai', 'shu', '这是我昨天买的书'], ['zheshiwoxiangyao', '', '这是我想要的'],
      ['wojuedezheshiyigehenzhongyao', 'wenti', '我觉得这是一个很重要的问题'],
      ['xxkjian', 'weishu', '线性空间的维数'], ['jt', 'tq', '今天的天气'],
    ]) {
      const raw = head + particle + tail
      for (const correct of [true, false]) {
        const [first] = candidates(raw, '', [], correct)
        assert.equal(first.text, text, `${raw} correct=${correct}`)
        assert.equal(first.used, raw.length)
        assert.notEqual(first.kind, 'correction', raw)
        assert.ok(first.code.includes('de'), raw)
      }
    }
    const head = 'zheshiwoxihuan' + particle
    for (let i = 0; i <= 'pengyou'.length; i++) {
      const raw = head + 'pengyou'.slice(0, i)
      const list = candidates(raw, '', [], true)
      assert.ok(list.slice(0, 3).some(item => item.text.startsWith('这是我喜欢的') && item.kind !== 'correction'), raw)
      if (i === 1) {
        const prefix = list.find(item => item.text === '这是我喜欢的')
        assert.equal(prefix?.used, head.length)
        assert.equal(prefix?.code, 'zheshiwoxihuande')
        assert.notEqual(prefix?.kind, 'correction')
      }
    }
    for (const [raw, text, key] of [
      ['woxihaun' + particle + 'yanse', '我喜欢的颜色', 'woxihuandeyanse'],
      ['woxihuan' + particle + 'pengyiu', '我喜欢的朋友', 'woxihuandepengyou'],
    ]) {
      const list = candidates(raw, '', [], true)
      assert.equal(list[0].text, text, raw)
      assert.equal(list[0].code, key)
      assert.ok(list.some(item => item.kind === 'respell' && item.code === key), raw)
    }
  }
  assert.equal(top('d'), '的')
  assert.equal(top('dpengyou', '我喜欢'), '的朋友')
  assert.equal(top('dyanse', '我喜欢'), '的颜色')
  for (const [raw, text] of [
    ['wodshu', '我的书'], ['woddiannao', '我的电脑'], ['woxiangyaoddongxi', '我想要的东西'],
    ['woxhdedongxi', '我喜欢的东西'], ['wozaideguo', '我在德国'], ['woxiangdedao', '我想得到'],
    ['zheshiwodemudi', '这是我的目的'], ['wozaidenggongjiaoche', '我在等公交车'],
    ['woxiangdao', '我想到'], ['woxiangdian', '我想点'], ['bjdxue', '北京大学'], ['shdlv', '守恒定律'],
  ]) assert.equal(top(raw), text, raw)
}

test('core spelling suggestions are editable without a matching phrase', checkSpellingOptions)
test('core preserves de and its initial d through mixed, partial and corrected sentences', checkModifiers)
test('extended dictionary retains independent spelling options and modifier paths', () => {
  const pack = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionaries/extended.json.gz', import.meta.url))))
  try {
    installExtension(pack.dictionary, pack.hints)
    checkSpellingOptions()
    checkModifiers()
  } finally { installExtension('') }
})
