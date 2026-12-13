import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createServer } from 'vite'

const cases = {
  sentence: `nihao 你好
nihaoshijie 你好世界
wojintianxiangquchaoshimaidongxi 我今天想去超市买东西
jintiantianqihenhao 今天天气很好
mingtianzaoshangjiudianjian 明天早上九点见
womenyihuieryiqichifanba 我们一会儿一起吃饭吧
qingwenfujinyouditezhanma 请问附近有地铁站吗
wozaidenggongjiaoche 我在等公交车
wozaishangban 我在上班
wozaichifan 我在吃饭
changjiangdaqiao 长江大桥
chongqinghuoguo 重庆火锅
zhongguorenminyinhang 中国人民银行
beijingdaxue 北京大学
shanghaijiaotongdaxue 上海交通大学
wojintianwanshangyoukong 我今天晚上有空
qingbangwochakanyixia 请帮我查看一下
woyaoquhuochezhan 我要去火车站
nizaiganshenme 你在干什么
woxiangshuruyigeshuxuegongshi 我想输入一个数学公式
zheshiyigejiandandewenti 这是一个简单的问题
xiacizaijian 下次再见
womenmingtianzaijian 我们明天再见
haodewozhidaole 好的我知道了
nihaoqingwenyoukongma 你好请问有空吗
xiexienidebangzhu 谢谢你的帮助
wozaiyongpythonbiancheng 我在用Python编程
nihaohelloworld 你好hello world
qingbawenjianfageiwo 请把文件发给我
wananshuigehaojiao 晚安睡个好觉`,
  science: `limancaixiang 黎曼猜想
shuxuefenxi 数学分析
gaodengshuxue 高等数学
xianxingdaishu 线性代数
gailvlun 概率论
suijibianliang 随机变量
tezhengzhi 特征值
tezhengxiangliang 特征向量
weifenfangcheng 微分方程
fuliyebianhuan 傅里叶变换
weijifen 微积分
niudundierdinglv 牛顿第二定律
liangzilixue 量子力学
jiangluosan 降落伞
rengongzhineng 人工智能
jiqixuexi 机器学习
shenduxuexi 深度学习
ziranyuyanchuli 自然语言处理
shujukujiegou 数据库结构
bianchengyuyan 编程语言`,
  shorthand: `nh 你好
nhm 你好吗
nhsj 你好世界
nih 你好
zhongg 中国
zg 中国
zgrm 中国人民
shuruf 输入法
srf 输入法
rgzn 人工智能
jqxx 机器学习
gdsx 高等数学
xxds 线性代数
sxgs 数学公式
jttq 今天天气
jttqhh 今天天气很好
wmmtj 我们明天见
beijdx 北京大学
shanghjt 上海交通
zhrmghg 中华人民共和国`,
  correction: `nihap 你好
nihoa 你好
nihaoo 你好
nihaoma 你好吗
nnhao 你好
zhonggup 中国
zhongugo 中国
zhognguo 中国
shurufa 输入法
shurufaa 输入法
jintiantianqihenhap 今天天气很好
woxiangqubeijinhwan 我想去北京玩
woxiangqubeijign 我想去北京
mingtianjain 明天见
shuxeu 数学`
}
const vite = await createServer({ configFile:false, logLevel:'silent', appType:'custom', server:{middlewareMode:true,hmr:false,watch:null}, optimizeDeps:{noDiscovery:true} })
const { candidates, installExtension } = await vite.ssrLoadModule('/src/ime.ts')
const pack = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionaries/extended.json.gz', import.meta.url))))
installExtension(pack.dictionary, pack.hints)
const scores = {}
const timings = []
for (const [group, rows] of Object.entries(cases)) {
  const score = { total: 0, first: 0, top5: 0, missed: [] }
  for (const pair of rows.split('\n')) {
    const split = pair.indexOf(' ')
    const code = pair.slice(0, split)
    const expected = pair.slice(split + 1)
    const results = candidates(code, '', [], true).map(item => item.text)
    score.total++
    if (results[0] === expected) score.first++
    else score.missed.push([code, expected, results[0]])
    if (results.slice(0, 5).includes(expected)) score.top5++
  }
  scores[group] = score
}
for (const line of cases.sentence.split('\n')) {
  const raw = line.split(' ')[0]
  for (let length = 1; length <= raw.length; length++) {
    const start = performance.now()
    candidates(raw.slice(0, length), '', [], true)
    timings.push(performance.now() - start)
  }
}
timings.sort((first, second) => first - second)
const percentile = fraction => Number(timings[Math.floor(timings.length * fraction)].toFixed(3))
console.log(JSON.stringify({scores, perKeyMs: {samples:timings.length, p50:percentile(.5), p95:percentile(.95), p99:percentile(.99)}}, null, 2))
await vite.close()
