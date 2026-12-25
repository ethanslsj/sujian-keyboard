# 素键 · Sujian

一把可以在 Android 的聊天框、笔记和搜索栏里使用的中文键盘。灰白键面配蓝色首选词，数理模式固定显示常用运算符和括号。拼音、英文、数理和默认普通话听写都可离线使用，也可选择 Android 系统中英文语音识别。

**[下载素键 2.7.0 · ARM64 手机](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.7.0/Sujian-2.7.0-arm64-v8a.apk)**　[通用 APK](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.7.0/Sujian-2.7.0-universal.apk)　[全部安装包和发布说明](https://github.com/ethanslsj/sujian-keyboard/releases/tag/v2.7.0)　[SHA-256 校验文件](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.7.0/SHA256SUMS-2.7.0.txt)　[报告问题](https://github.com/ethanslsj/sujian-keyboard/issues)

多数近年的 Android 手机可选 ARM64 版。拿不准设备架构就选通用版。每个安装包都包含完整的离线词库和普通话听写模型，只需安装一个。浏览器的网页输入框保留剪贴板、学习和语音工具，密码及系统明确标记为私密的输入框除外。

<p>
  <img src="screenshots/android-mixed.png" width="30%" alt="输入 xxkjian，前两项为线性空间、信息空间" />
  <img src="screenshots/android-math.png" width="30%" alt="数理模式下顶部常驻四则运算、等号和括号" />
  <img src="screenshots/android-clipboard.png" width="30%" alt="剪贴板历史与固定条目" />
</p>

## 在手机上使用

1. 用手机浏览器下载上方的 `.apk` 文件并安装。支持 Android 8.0 及以上版本。已安装本仓库之前正式版的用户可以直接覆盖升级，保留个人词库和设置。
2. 打开素键，点「启用素键」，在系统输入法列表里打开素键。返回首页点「选择素键」。
3. 点试打框，输入 `nihao` 后按空格，确认出现「你好」。在其他应用点输入框即可使用。地球按钮可切换到其他输入法。

系统键盘使用 Android 的 `InputMethodService`，由本地 WebView 显示键面。若长时间停在启动界面，可点提示切换输入法，更新系统 WebView 后重试。已在 Android 15 模拟器验证，其他厂商系统和自绘编辑器可能存在差异。

## 混拼和数理词库

用常用简拼开头，再接一串全拼。试试 `wzshangban` →「我在上班」、`wzxuexishuxue` →「我在学习数学」。需要分开读时可以输入 `ji'an` →「吉安」。

输入「矩阵的」后可直接选「秩」「迹」，也可以打 `zhi` 或 `ji`。输错几个字母时，点「改拼音」可保留待选状态，检查修复后的整串拼音。用全拼选过「我在开会」后，试试输入 `wzkh` 或 `wzkaihui`。

同一个词里可以混用首字母、部分拼音和完整音节。逐键输入 `xxkj` → `xxkji` → `xxkjia` → `xxkjian`，默认前两项都会保留「线性空间」和「信息空间」。经常选用的词会按本机学习记录调整顺序。也可以用 `x'x'k'jian` 明确分隔音节。

基础词库收录了 [1,409 个数理术语](src/data/science.txt)，关闭扩展词库也可使用。

| 学科 | 词数 | 试一试 |
| --- | ---: | --- |
| 微积分 | 488 | `echjfen` → 二重积分 |
| 高等代数 | 393 | `tzxliang` → 特征向量，`xxkjiande` → 线性空间的 |
| 物理 | 528 | `mkswfczu` → 麦克斯韦方程组，`xdefcheng` → 薛定谔方程 |

## 气息输入和手动听写

气息输入默认关闭，由手机的接近传感器触发。打开素键的「键盘设置 → 语音听写 → 气息输入」，允许使用麦克风。打开字母键盘，把手机上方的听筒靠近嘴边，等到显示「正在听」再说话。移开手机或说完停顿后，检查预览，点「确认输入」才会写入当前应用。也可以取消或重新听写。

中文默认使用内置离线模型。英文键盘和网址栏也有麦克风，首次点击时可选择「开启并听写」。也可以在「语音听写」中打开「优先使用系统语音识别」。开启后，键盘会根据当前语言调用 Android 默认语音服务。系统服务可能联网，英文需要设备支持英文识别，中文在系统服务不可用时回退到内置模型。

中文系统听写会在本机根据光标前的文字判断微积分、高等代数或物理语境，再用对应的专业词为候选排序。Android 13 及以上还会向语音服务提供词表提示，具体效果取决于服务支持情况。点选候选后可预览，确认后再写入。未打开气息输入或手机没有接近传感器时，可直接点麦克风手动听写。首次使用内置模型会将语音包解压到应用私有目录。拒绝麦克风权限仍可正常打字。

## 常用操作

| 想做什么 | 操作 |
| --- | --- |
| 中文输入 | 输入 `nihaoshijie`、`jttqhh` 或 `beijdx`，空格选首词，回车保留原文。点候选栏右侧箭头可展开选词。 |
| 筛选候选 | 展开后，若同时有整段和首字候选，可点「整段」或「首字」。输入 `nihao` 后选「首字」里的「你」，还能接着选 `hao`。叉号只取消剩余拼音。 |
| 选错了 | 选词后立即点工具栏「重选」，恢复拼音和原来的拼音光标位置。切换输入框或移动正文光标会结束这次重选。 |
| 分隔读音 | 长按中文逗号选 `'`，区分 `xi'an` 和 `xian`。`ü` 用 `v`。设置中可选平翘舌、n/l 和部分前后鼻音的近音候选。 |
| 英文和混输 | 用「中/英」切换，中文里也能输入 `wozaiyongpythonbiancheng`。英文纠错后立即退格能恢复原拼写，再按空格可以保留它。 |
| 编辑和表情 | 横滑空格移动光标，退格左滑删词，长按连删，滑离退格键可停止连删。第一排字母上下滑可输入数字；中下排字母键右上角提示主长按符号，长按弹窗为非希腊符号附中文标注（如乘号、平方、无穷、求和、正负等）。点笑脸选择表情。 |
| 常用符号 | 数理键盘的七个分类顶部都有 `+ − × ÷ = ( )`。长按括号可选 `[]`、`{}`、`⟨⟩` 等变体。选中文字后按左括号可直接包裹选区。 |
| 写公式 | 数理 → 模板 → 分式，输入分子，点「下一格」写分母。工具栏可在 Unicode 和 LaTeX 间切换，另有函数、希腊字母、单位和矩阵。 |
| 剪贴板历史 | 点键盘上方的剪贴板图标并开启历史。轻点一条文字即可粘贴到光标位置或替换选区。图钉用来固定常用片段，垃圾桶可单条删除。网页版同步记录编辑区、排版预览与输入助手的复制内容。 |
| 笔记与公式预览 | 在应用首页打开笔记，可撤销、重做、预览、复制，或用输入助手排版、计算和转换 LaTeX。键盘设置可同步切换笔记与系统键盘的深色外观，桌面端候选栏支持滚轮横向滚动，弹窗按 `Esc` 逐级返回。公式在外部应用中的显示取决于对方支持的格式。 |
| 自定义常用语 | 齿轮 → 个人词库，添加词条和简码。可按文字或拼音搜索，支持两版旧词库 JSON 的导入和导出，上限 5000 条。 |

## 离线与隐私

Android APK 未申请联网权限。66,736 条基础记录、526,489 条扩展记录和普通话语音模型随包提供。扩展词库在 APK 中约占 3.65 MiB，默认启用。首次加载期间可先使用基础词库，点「仅用基础词库」可停用扩展。来源链接会交给外部浏览器打开。

内置识别在本机处理。启用系统语音服务时，声音交由 Android 服务处理，服务可能联网。密码框、数字框、隐私会话或还有待选拼音时不启动听写。隐藏键盘或切换输入框会中止听写，未确认的文字会被丢弃。

剪贴板历史默认关闭。开启后，Android 系统键盘和素键笔记共用应用私有存储。使用时可记录当前和新复制的纯文本及 HTML 文本内容，从普通浏览页或其他应用复制后再切回输入框、切回笔记窗口或旋转屏幕后会自动补抓，键盘收起且笔记不在前台时不监听。再次打开时只能取得系统还保留的那一条。跳过系统标记为敏感的内容、URI、Intent、图片、文件和超过 4,096 个 UTF-16 码元的文本。密码框、数字密码框、禁止学习的输入框、盾牌临时暂停和无痕模式下严格暂停记录并同步隔离边界。

最多保留 50 条，可固定 5 条。未固定的文字 24 小时后过期，素键不在使用时到期的记录在下次正常使用时清理。清空或关闭历史会移除全部条目，包括固定项，系统剪贴板不受影响。独立网页版只记录在本页编辑区、排版预览与输入助手中复制、剪切或粘贴的文字，刷新或关闭页面后清除。

系统键盘将待选拼音保留在候选栏，确认后写入当前应用。为处理退格和移动光标，它会在内存中跟踪本次编辑，必要时读取光标前的一小段文字。系统键盘不保存正文草稿。默认在本机记录选中的短词、确认保留的拼写和常用搭配，近期使用的内容排名更靠前。设置 → 本地模式可关闭学习，清空个人词库会一并删除联想习惯。

点工具栏盾牌进入「本次不学习」，当前输入框会暂停个人词库、学习、英文自动纠错和剪贴板记录。此时仍可粘贴已有条目和手动听写，再点一次盾牌可恢复。对于应用标记的密码框，素键直接输入字符，关闭选词、按键放大和学习。此识别依赖目标应用正确标记输入框。笔记的「本地输入」按钮可进入独立的无痕编辑区，退出时清空临时内容。普通笔记默认也不保存草稿。

## 开发与维护

使用 Node.js 22.12+、JDK 17、Android SDK Platform 36 和 Build Tools 35.0.0。设置 `ANDROID_HOME` 和 `JAVA_HOME` 后，在仓库根目录运行下列命令。Windows 下可用 `android\gradlew.bat` 替代 `./android/gradlew`。

```sh
npm ci
npm run verify
./android/gradlew -p android :app:assembleDebug :app:lintDebug
```

`npm run verify` 会依次运行类型检查（`npm run check`）、单元测试（`npm test`）、数理术语校验（`npm run test:terms`）、前端单文件构建（`npm run build`）和 Playwright 界面测试（`npm run test:ui`）。Android 正式版默认启用 R8 代码与资源缩减（规则见 `android/app/proguard-rules.pro`）。首次构建 Android 包时，Gradle 会从 [Vosk 官方站点](https://alphacephei.com/vosk/models)下载约 41.9 MiB 的中文模型，校验后缓存到 `android/models/`。通用调试包位于 `android/app/build/outputs/apk/debug/app-universal-debug.apk`，包名带 `.debug` 后缀。

`npm start` 可单独运行网页版笔记，在浏览器打开 <http://localhost:4173>。Windows 也可在构建后双击 `Start-Sujian.cmd`。网页的扩展词库按需从部署站点下载，HTTPS 或 localhost 支持离线缓存。气息输入和离线听写仅在 Android 系统键盘中提供。

查看[维护和签名说明](MAINTENANCE.md)、[验证记录和复现步骤](VALIDATION.md)以及 [GitHub Actions](https://github.com/ethanslsj/sujian-keyboard/actions)。欢迎附上输入字母、预期候选、实际候选、Android 版本和 WebView 版本提交问题，请用虚构文本复现。

## 数据与许可

项目整合了素键和轻键的键面、词条、触控、编辑及公式功能。两份原工程没有提供覆盖全部应用代码的统一许可证。第三方材料分别遵循各自的许可，详见 [public/licenses](public/licenses)。

- Rime pinyin-simp 基础数据采用 Apache 2.0，英文词频表采用 ISC，字体采用 SIL OFL。组件声明见 [components.txt](public/licenses/components.txt)。
- Android 离线听写使用 Vosk、JNA 和 `vosk-model-small-cn-0.22`。版本、来源和 Apache 2.0 许可见 [android-speech.txt](public/licenses/android-speech.txt)。
- 扩展包取自[雾凇拼音](https://github.com/iDvel/rime-ice)，按上游 GPL-3.0 和原始数据注释保留来源。[对应源数据](dictionary-source)、[散列及修改记录](dictionary-source/PROVENANCE.json)、[构建脚本](scripts/build-lexicon.mjs)和[许可全文](public/licenses/rime-ice.txt)随源码发布。
