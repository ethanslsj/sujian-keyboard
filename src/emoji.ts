const meanings = [
  ['👋 😊', '你好|您好|大家好|嗨|哈喽|hello|hi|hey'],
  ['👋 🤗', '回头见|明天见|再见|拜拜|晚点见|bye|goodbye|see you'],
  ['☀️ 🌻', '早安|早上好|早呀|good morning|morning'],
  ['🌙 💤', '晚安|睡觉|睡了|好梦|困了|good night|goodnight|sleepy'],
  ['🙏 ❤️', '谢谢|谢谢你|感谢|多谢|辛苦了|感激|thanks|thank you|thx'],
  ['🤝 😊', '不客气|没关系|不用谢|没事|you are welcome|no problem'],
  ['🥺 🙏', '抱歉|对不起|不好意思|sorry'],
  ['👌 ✅', '好的|收到|没问题|搞定|明白了|ok|okay|got it|done'],
  ['👍 👏', '太棒了|真棒|好棒|厉害|漂亮|好评|赞同|点赞|赞|well done|great|awesome|nice'],
  ['💪 🔥', '加油|冲呀|坚持|必胜|努力|good luck|you can do it'],
  ['😂 🤣', '哈哈|笑死|笑死了|好好笑|太好笑了|笑哭|lol|haha|lmao'],
  ['😊 😄', '开心|高兴|快乐|真好|太好了|好开心|happy|glad'],
  ['😢 🫂', '不开心|不高兴|不快乐|难过|伤心|想哭|委屈|失落|失望|sad|unhappy|not happy'],
  ['😭 💔', '哭了|大哭|心碎|崩溃|crying|heartbroken'],
  ['😡 😤', '生气|气死了|愤怒|火大|angry|furious'],
  ['😅 🫠', '尴尬|无语|汗颜|尬住|好累|累了|awkward|tired'],
  ['😮 🤯', '惊讶|震惊|天哪|天啊|哇塞|没想到|wow|omg'],
  ['🤔 ❓', '为什么|怎么回事|疑惑|不明白|不懂|好奇|why|confused'],
  ['❤️ 🥰', '喜欢你|爱你|我爱你|喜欢|比心|爱心|love|love you'],
  ['🤗 🫂', '想你|抱抱|拥抱|想念|miss you|hugs'],
  ['🎂 🎉', '生日快乐|过生日|生日|happy birthday|birthday'],
  ['🎉 🥳', '恭喜|祝贺|庆祝|成功了|节日快乐|恭喜你|congratulations|congrats|celebrate'],
  ['🧧 🎆', '新年快乐|春节快乐|过年好|新春快乐|happy new year'],
  ['🎄 🎁', '圣诞快乐|圣诞节|merry christmas|christmas'],
  ['🌹 ❤️', '情人节快乐|玫瑰|鲜花|flowers|rose'],
  ['☔ 🌧️', '下雨|下雨了|雨天|带伞|rain|raining'],
  ['☀️ 😎', '天气真好|晴天|太阳|好热|sunny|sunshine'],
  ['❄️ ☃️', '下雪|下雪了|好冷|雪人|snow|snowing'],
  ['☕ 🍵', '咖啡|喝茶|下午茶|coffee|tea'],
  ['🧋 😋', '奶茶|珍珠奶茶|bubble tea|boba'],
  ['🍚 😋', '吃饭|开饭|好吃|饿了|美食|午饭|晚饭|好饿|hungry|dinner|lunch'],
  ['🍻 🥂', '干杯|喝酒|啤酒|cheers|beer'],
  ['🐱 😺', '猫咪|小猫|猫猫|撸猫|cat|kitten'],
  ['🐶 🐾', '小狗|狗狗|遛狗|dog|puppy'],
  ['📚 ✍️', '学习|看书|考试|复习|作业|读书|study|exam'],
  ['🎓 🎉', '毕业|毕业了|毕业快乐|graduation'],
  ['🏀 ⛹️', '篮球|打球|basketball'],
  ['⚽ 🥅', '足球|踢球|soccer|football'],
  ['✈️ 🧳', '旅行|旅游|出发|度假|出差|travel|vacation'],
  ['🏠 😊', '回家|到家|到家了|回家了|home'],
  ['🎵 🎧', '听歌|音乐|唱歌|music'],
]

const phrases = new Map<string, string[]>()
let longest = 0
for (const [icons, aliases] of meanings) {
  const options = icons.split(' ')
  for (const phrase of aliases.split('|')) {
    phrases.set(phrase, options)
    longest = Math.max(longest, phrase.length)
  }
}

export function suggestEmoji(text: string): string[] {
  const tail = text.slice(-48).toLowerCase().replace(/[ \t，。！？,.!?~～…]+$/u, '')
  const message = tail.replace(/(\p{Script=Han})[呀啊啦哦哇呢吧]+$/u, '$1')
  for (let start = Math.max(0, message.length - longest); start < message.length; start++) {
    const phrase = message.slice(start)
    const options = phrases.get(phrase)
    if (!options) continue
    const before = message.slice(0, start)
    if (/^[a-z]/.test(phrase) && /[a-z0-9@_./-]$/.test(before)) continue
    if (/(?:不|别|没|没有|不是|并非|不太|不怎么|\bnot (?:very )?|\bno |n't )$/.test(before)) return []
    return options
  }
  return []
}
