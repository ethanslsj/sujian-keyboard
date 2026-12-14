# 素键 2.4.0 验证记录

## 2.4.0 回归结果

针对英文 `c`、连续 LaTeX、浏览器工具栏、语音听写和剪贴板容量的本轮验证：

| 检查 | 结果 | 覆盖范围 |
| --- | --- | --- |
| TypeScript 和核心输入 | 21/21 | 公式定界、转义美元符、显示公式、已有公式内模板、汉字词库与选区编辑。 |
| 浏览器 UI | 27/27 | 连续 LaTeX、普通英文和网址、公式括号、50 条剪贴板、语音中英文开关、候选确认、浏览器无建议字段与私密输入字段。 |
| 独立边界测试 | 47/47 | 输入、公式、存储、隐私、扩展词库、手势与窄屏。另由独立测试者复测了 11 个英文与公式场景。 |
| Android 构建和签名 | 5/5 | 版本码与发布证书校验通过，Release lint 为 0 错误、2 提示。ARM64 版 44.85 MiB，通用版 54.70 MiB。 |
| Android 系统语音与气息 | 12/12 | Android 15 上使用正式签名通用版、系统 SpeechRecognizer 与独立的模拟 RecognitionService。覆盖中英文参数、候选、确认、取消、首次接近和移开停止。 |
| Android 跨应用输入 | 27/27 | 正式通用版与独立编辑器。覆盖混拼、英文、搜索、选区、数字、密码、七个数理分类和分式。 |
| Android 剪贴板 | 18/18 | 系统复制、固定、粘贴、敏感标记和私密字段、暂停与恢复、清空和关闭。 |

测试编辑器模拟网址栏的 URI 与 NO_SUGGESTIONS 标记，英文预览确认后写入 `hello world`。中文测试先输入 `xxkjian`，服务收到 `zh-CN` 和 48 个专业词提示，再按「线性空见」「线性空间」的顺序返回候选。键盘根据代数语境把「线性空间」排到第一位。测试服务只返回固定结果，不随正式包发布。实际浏览器的字段标记、手机传感器、真实语音识别率和服务网络行为仍取决于设备和应用。

## 2.3.0 验证记录

2026-12-14 在 Windows、JDK 17、Node.js 26、Android 15 API 35 x86_64 模拟器完成 2.3.0 验收。正式 APK 使用与 2.2.0 一致的发布证书，通用版从 2.2.0 覆盖升级时保留了系统输入法选择和 `teh` 的英文拼写学习记录。安卓专用词库 526,489 条词和 317,361 组索引逐项与网页原始词库比较。语音包 14 个文件、共 68,292,271 字节全部还原后逐字节相同，SHA-256 与原始模型内容一致。

| 检查 | 结果 | 覆盖范围 |
| --- | --- | --- |
| 引擎与编辑操作 | 20/20 | 整句、逐键混拼、专业词、学习、纠错、数学编辑和扩展词库切换。 |
| 压缩后的扩展词库 | 全量通过 | 逐项核对编码、汉字、音节分割、词频、索引候选和排序。另用 `xxkjian` 等输入对比两种格式下的候选结果。 |
| 压缩后的 Vosk 模型 | 全量通过 | 两个 FST、声学模型、说话人向量提取器和配置等文件逐字节还原并计算 SHA-256。调试版模拟器离线识别合成语音“今天天气很好”，并测试中断解压恢复。 |
| APK 版本与签名 | 5/5 通过 | 一个通用 APK 和四个架构 APK 均包含目标设备 ABI、版本码正确、签名与 2.2.0 相同，无联网权限。 |
| 模拟器覆盖安装 | 通过 | 从签名 2.2.0 覆盖安装签名 2.3.0，保留输入法选择和已有拼写学习。重新打开键盘后，确认学习记录和扩展词库均可用。 |
| APK 体积 | 44.75–54.70 MiB | 通用版比 2.2.0 小 17.4%，单架构版小约 31.9–32.5%。扩展词库为 3.65 MiB，Vosk 包为 35.6 MiB。 |
| 网页界面 | 24/24 | 输入、数学键盘、数理常驻运算符、剪贴板、听写、桌面和窄屏布局。 |
| 独立边界测试 | 47/47 | 输入、词库损坏与恢复、存储和隐私、MathML/LaTeX 模板、指针手势与窄屏布局。 |
| 连续输入压力测试 | 20/20 轮 | 每轮连续输入 205 个字母并提交。 |
| Android 剪贴板 | 18/18 | 系统选区复制、固定、Unicode 公式粘贴、撤销、敏感字段过滤、无痕暂停、清空和重新启用。 |
| Android 跨应用输入 | 27/27 | 拼音、专业词、搜索、选区、口令框、数理符号、分式和英文。 |

两组 Android 操作测试使用最终签名通用版和独立原生编辑器。一次覆盖升级后立即唤起键盘时，系统等待输入法超时，再点输入框即恢复。未观察到应用崩溃。ARM 实体手机仍待验证。各版本的大小与下载地址见[发布说明](release-notes-2.3.0.md)，本地构建生成 `build/release/SHA256SUMS-2.3.0.txt`。

## 2.2.0 验证记录

2026-12-14 的本地验收使用 Windows、JDK 17、Node.js 26、Chromium 和 Android 15 API 35 模拟器。将 2.2.0 正式 APK 覆盖安装到 2.1.0 后，首次安装时间、已选输入法和之前学习的英文拼写均保留。跨应用测试使用单独的原生编辑器。语音测试使用合成普通话和模拟的接近传感器，尚未在实体手机上测试真人说话、环境噪声或不同厂商传感器的表现。

| 测试 | 结果 | 覆盖范围 |
| --- | --- | --- |
| TypeScript、生产网页、Android 构建 | 通过 | 正式 APK 的签名与 2.0.0 相同。仅声明麦克风权限，无联网权限。包内网页、扩展包、语音模型和许可文件与本地文件一致，不含测试录音。 |
| Android lint | 0 错误，2 提示 | 返回手势属性仅在新版 Android 生效，Gradle 可更新。 |
| 引擎与编辑操作 | 19/19 | 整句、逐键混拼、隔音符、专业词、学习、纠错、字素删除、数学和选区。 |
| 浏览器主流程 | 24/24 | 混拼、纠错、无痕、词库、语音、剪贴板开关、剪贴板与语音互斥和过期会话隔离。 |
| 数理与剪贴板 | 13/13 | 七类常驻符号、括号变体、复制和剪切去重、选区替换、固定和删除、20 条容量、5 条固定上限、超长内容、清空、关闭、无痕暂停和刷新清理。 |
| 独立边界测试 | 47/47 | 存储 5 项、输入 12 项、数学 6 项、词库与隐私 5 项、扩展包 8 项、指针 6 项、布局 5 项。 |
| 连续输入压力测试 | 20/20 轮 | 每轮在全新浏览器上下文中无延迟输入 205 个字母，提交后检查字数、内容及页面异常。 |
| 正式版跨应用操作 | 27/27 | 临时拼音、混拼、数理术语、搜索、发送、邮箱、密码、数字、电话、选区、表情、隐私、常驻数理运算、模板填空和英语学习。 |
| Android 剪贴板实测 | 18/18 | 通过原生文本选区和 Ctrl+C 创建带系统时间戳的真实剪贴板；验证手动启用时导入当前剪贴板、固定排序、Unicode 数学公式替换选区、退格、敏感标记、密码、PIN、禁止学习字段、无痕暂停与恢复、取消清空/关闭、确认清空/关闭，以及再次启用时导入当前剪贴板。 |

另在 440 dpi 模拟器上实看 1080×2340 竖屏、约 320 dp 窄屏和横屏键盘布局，顶部符号栏未截断；正式 APK 约 66.2 MiB。设备实测快照位于本地 `test-results/android/` 目录，不提交编辑器截图、运行日志或测试内容。

另做了一轮独立探索测试，首次运行 68 项中 66 项通过。修复了带隔音符的个人词条排序和 `zhonggou` 缺少「中国」纠错候选的问题。复测 68 项通过，其中部分用例只记录行为。两项修复都加入了 `tests/input.test.mjs` 的断言。

正式版模拟器上先拒绝再允许麦克风权限。开启气息输入后，将接近传感器读数从 9 改成 0 再恢复到 9，系统报告麦克风从空闲变为录音再停止。未确认时，编辑器没有收到文字。调试版另验证切换到密码框会停止录音。

## 混拼与专业词

逐键输入 `xxkj`、`xxkji`、`xxkjia` 和 `xxkjian`，默认前两位均为「线性空间」「信息空间」。学习「信息空间」后，两词仍可选。正式版的独立编辑器测试验证了空格选中「线性空间」以及连续输入「二重积分」「麦克斯韦方程组」「今天天气很好」。

`npm run test:terms` 逐条检查候选是否消耗了所有输入字母。全拼测试包含 1,409 个词。混拼和简拼测试包含其中的 1,214 个三字及以上词。混拼采用前面各字的首字母和末字全拼。

| 输入 | 词数 | 基础首选 | 基础前五 | 加载扩展后首选 | 加载扩展后前五 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 全拼 | 1,409 | 1,377 | 1,409 | 1,377 | 1,409 |
| 混拼 | 1,214 | 1,174 | 1,214 | 1,174 | 1,214 |
| 简拼 | 1,214 | 1,160 | 1,214 | 1,158 | 1,213 |

加载扩展后，`css` 的「磁矢势」排在第六位。全表检查要求全拼与混拼进入前五，纯简拼进入前十，同时输出所有未进入前五的条目。

## 选词回归样例

`npm run benchmark` 使用固定的手写输入，开启扩展词库与智能纠错，个人词库留空。开发中使用过这些用例调参，结果仅用于跟踪回归，不能推算日常输入准确率。计时针对桌面 Node.js 候选计算，不包含手机触摸、界面绘制或输入框响应。

| 组别 | 样例数 | 2.1.0 首选命中 | 2.1.0 前五命中 |
| --- | ---: | ---: | ---: |
| 日常整句 | 30 | 30 | 30 |
| 学科和技术词汇 | 20 | 20 | 20 |
| 简拼与混合简拼 | 20 | 20 | 20 |
| 拼写与纠错 | 15 | 13 | 15 |
| 总计 | 85 | 83 | 85 |

`nihaoo` 和 `shurufaa` 的首选为「你好哦」和「输入法啊」。目标词「你好」和「输入法」可在第二位选择。整句组也包含漏字输入，例如 `qingwenfujinyouditezhanma`。

## 复现网页检查

在仓库根目录执行 `npm ci` 和下列命令。Playwright 会按需启动生产页面服务。

```sh
npm run check
npm test
npm run benchmark
npm run test:terms
npm run build
npx playwright install chromium
npm run test:ui
```

独立脚本需要在另一个终端保持 `npm start` 运行。依次执行 `npm run test:edge` 和 `npm run test:stress`。可以用 `SUJIAN_TEST_BROWSER` 指定现有 Chromium，用 `SUJIAN_URL` 指定独立脚本的测试地址。

## 复现 Android 测试

使用全新的测试模拟器，配置为 Android 15 API 35、1080×2340、440 dpi、竖屏、三键导航和默认字号。本次使用 WebView 124。先运行 `npm run build`，再执行下列命令。Windows 下使用 `android\gradlew.bat`，模拟器序列号可通过 `SUJIAN_EMULATOR` 指定。

```sh
./android/gradlew -p android -PwithTestEditor :app:assembleDebug :testeditor:assembleDebug
adb -s emulator-5570 install -r android/app/build/outputs/apk/debug/app-universal-debug.apk
adb -s emulator-5570 install -r tests/android/editor/build/outputs/apk/debug/testeditor-debug.apk
adb -s emulator-5570 shell ime enable io.github.ethanslsj.sujian.debug/io.github.ethanslsj.sujian.KeyboardService
adb -s emulator-5570 shell ime set io.github.ethanslsj.sujian.debug/io.github.ethanslsj.sujian.KeyboardService
python tests/android/smoke.py
```

验证正式版时改用发行 APK 和 `io.github.ethanslsj.sujian/.KeyboardService`。脚本只在 `emulator-` 序列号上工作。它会点击屏幕并读取独立编辑器的文本、动作和选区结果，依赖上述模拟器尺寸。最后一个场景会记住测试拼写 `teh`。若旧版已记住该拼写，可先设置 `$env:SUJIAN_TEST_TYPO='thw'` 再运行脚本。

在专用模拟器完成升级和学习验证后，可用 `python tests/android/clipboard.py` 测试正式版剪贴板。脚本会清空模拟器内素键正式版的应用数据，再重新启用输入法。上述两项测试均可用 `SUJIAN_KEY_DELAY=0.09` 设置按键间隔，单位为秒。

## 复现系统听写与气息测试

在上述 Android 15 测试模拟器中安装最新的测试编辑器和素键。选择素键，在「键盘设置 → 语音听写」开启气息输入、优先使用系统语音识别，并允许麦克风权限。模拟服务只生成测试数据。在没有其他语音引擎的专用模拟器中运行以下命令，脚本会暂时选择测试服务，退出时还原之前的选择。

```sh
adb -s emulator-5570 shell pm grant dev.sujian.testeditor android.permission.RECORD_AUDIO
python tests/android/voice.py
```

## 复现离线语音测试

在有中文语音包和 `System.Speech` 的 Windows 上，用 PowerShell 在仓库根目录生成合成语音并安装调试版与测试包。`SpeechProbe` 使用独立临时目录模拟上次解压中断，重新加载模型并识别 16 kHz 单声道 PCM。

```powershell
.\tests\android\voice-sample.ps1
.\android\gradlew.bat -p android :app:assembleDebug :app:assembleDebugAndroidTest
adb -s emulator-5570 install -r android/app/build/outputs/apk/debug/app-universal-debug.apk
adb -s emulator-5570 install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb -s emulator-5570 shell am instrument -w io.github.ethanslsj.sujian.debug.test/io.github.ethanslsj.sujian.SpeechProbe
```

本次结果为 `transcript=今天天气很好`、`recovery=ok` 和 `INSTRUMENTATION_CODE: -1`。该测试直接给识别器提供音频。接近感应、麦克风启停和编辑器状态另行测试。
