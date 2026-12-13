# 素键 · Sujian

一把可以在 Android 的聊天框、笔记和搜索栏里使用的中文键盘。灰白键面配蓝色首选词，常用数学符号就在字母上方。拼音、英文、数理和词库都在设备上运行。

**[下载 Android APK · 2.0.0 · 10.7 MiB](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.0.0/Sujian-2.0.0.apk)**　[所有版本与校验文件](https://github.com/ethanslsj/sujian-keyboard/releases)　[报告问题](https://github.com/ethanslsj/sujian-keyboard/issues)

<p>
  <img src="screenshots/android-setup.png" width="30%" alt="首次启用素键" />
  <img src="screenshots/android-pinyin.png" width="30%" alt="输入 jttqhh，首选今天天气很好" />
  <img src="screenshots/android-math.png" width="30%" alt="分式模板已选中分母，直接继续输入" />
</p>

## 在手机上使用

1. 用手机浏览器下载上方的 `.apk` 文件并安装。安装要求 Android 8.0 或更高版本，建议将 Android System WebView 更新到较新版本。
2. 打开素键，点「启用素键」，在系统输入法列表里打开素键。返回首页点「选择素键」。
3. 点试打框，输入 `nihao` 后按空格，确认出现「你好」。在其他应用点输入框即可使用。地球按钮可切换到其他输入法。

系统键盘使用 Android 的 `InputMethodService`，由本地 WebView 显示键面。若长时间停在启动界面，可点提示切换输入法，更新系统 WebView 后重试。已在 Android 15 模拟器验证，其他厂商系统和自绘编辑器可能存在差异。

## 常用操作

| 想做什么 | 操作 |
| --- | --- |
| 中文输入 | 输入 `nihaoshijie`、`jttqhh` 或 `beijdx`，空格选首词，回车保留原文。点候选栏右侧箭头可展开选词。 |
| 分隔读音 | 长按中文逗号选 `'`，区分 `xi'an` 和 `xian`。`ü` 用 `v`。设置中可选平翘舌、n/l 和部分前后鼻音的近音候选。 |
| 英文和混输 | 用「中/英」切换，中文里也能输入 `wozaiyongpythonbiancheng`。英文纠错后立即退格能恢复原拼写，再按空格可以保留它。 |
| 编辑和表情 | 滑动空格移动光标，退格左滑删词，长按连删。第一排字母上下滑可输入数字。点笑脸选择表情。 |
| 写公式 | 数理 → 模板 → 分式，输入分子，点「下一格」写分母。工具栏可在 Unicode 和 LaTeX 间切换，另有函数、希腊字母、单位和矩阵。 |
| 笔记与公式预览 | 在应用首页打开笔记，可撤销、重做、预览、复制，或用输入助手排版、计算和转换 LaTeX。公式在外部应用中的显示取决于对方支持的格式。 |
| 自定义常用语 | 齿轮 → 个人词库，添加词条和简码。可按文字或拼音搜索，支持两版旧词库 JSON 的导入和导出，上限 5000 条。 |

## 离线与隐私

Android APK 未申请联网权限。约 6.5 万条基础字词和 526,489 条扩展记录随包提供，扩展包默认启用，约 8.5 MiB。首次加载期间可先使用基础输入。点「仅用基础词库」可以停用扩展。来源链接会交给外部浏览器打开。

系统键盘将待选拼音保留在候选栏，确认后写入当前应用。为处理退格和移动光标，它会在内存中跟踪本次编辑，必要时读取光标前的一小段文字。系统键盘不保存正文草稿。默认会在本机记录选中的短词和确认保留的拼写。设置 → 本地模式可关闭学习，个人词库可单独删除或清空。

工具栏盾牌会在当前输入会话中停用个人词库和学习。对于应用标记的密码框，素键直接输入字符，关闭选词、按键放大和学习。此识别依赖目标应用正确标记输入框。笔记的「本地输入」按钮可进入独立的无痕编辑区，退出时清空临时内容。普通笔记默认也不保存草稿。

## 开发与维护

使用 Node.js 22.12+、JDK 17、Android SDK Platform 36 和 Build Tools 35.0.0。设置 `ANDROID_HOME` 和 `JAVA_HOME` 后，在仓库根目录运行下列命令。Windows 下可用 `android\gradlew.bat` 替代 `./android/gradlew`。

```sh
npm ci
npm run check
npm test
npm run build
./android/gradlew -p android :app:assembleDebug :app:lintDebug
```

调试包位于 `android/app/build/outputs/apk/debug/app-debug.apk`，包名带 `.debug` 后缀。`npm start` 可单独运行网页版笔记，在浏览器打开 <http://localhost:4173>。Windows 也可在构建后双击 `Start-Sujian.cmd`。网页的扩展词库按需从部署站点下载，HTTPS 或 localhost 支持离线缓存。

查看[维护和签名说明](MAINTENANCE.md)、[验证记录和复现步骤](VALIDATION.md)以及 [GitHub Actions](https://github.com/ethanslsj/sujian-keyboard/actions)。欢迎附上输入字母、预期候选、实际候选、Android 版本和 WebView 版本提交问题，请用虚构文本复现。

## 数据与许可

项目整合了素键和轻键的键面、词条、触控、编辑及公式功能。两份原工程没有提供覆盖全部应用代码的统一许可证。第三方材料分别遵循各自的许可，详见 [public/licenses](public/licenses)。

- Rime pinyin-simp 基础数据采用 Apache 2.0，英文词频表采用 ISC，字体采用 SIL OFL。组件声明见 [components.txt](public/licenses/components.txt)。
- 扩展包取自[雾凇拼音](https://github.com/iDvel/rime-ice)，按上游 GPL-3.0 和原始数据注释保留来源。[对应源数据](dictionary-source)、[散列及修改记录](dictionary-source/PROVENANCE.json)、[构建脚本](scripts/build-lexicon.mjs)和[许可全文](public/licenses/rime-ice.txt)随源码发布。
