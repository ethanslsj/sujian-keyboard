# 素键维护说明

## 修改入口

| 位置 | 职责 |
| --- | --- |
| `src/ime.ts`、`src/lexicon.ts`、`src/mixed.ts` | 按拼音查找词条、整句路径评分、简拼与混拼、上下文、近音与纠错 |
| `src/data/science.txt`、`src/data/syllables.txt` | 数理术语的分音、权重和混拼用的音节表 |
| `src/data/vocabulary.ts`、`src/spatial.ts`、`src/spelling.ts`、`src/respell.ts` | 常用语、学科用词、英文混输、触点概率、拼写变体和独立音节纠错 |
| `src/useKeyboard.ts`、`src/text.ts`、`src/math.ts` | 编辑状态、选区、模板、候选确认与撤回 |
| `src/Keyboard.tsx`、`src/Key.tsx`、`src/sujian.css` | 两个平台共用的键面和触控手势 |
| `src/layouts.ts`、`src/Clipboard.tsx` | `mathShortcuts` 定义常驻符号，剪贴板面板负责展示和网页版临时历史 |
| `src/SystemKeyboard.tsx`、`src/android.ts`、`src/ErrorBoundary.tsx` | 输入会话、敏感字段策略、类型化原生桥接消息、相对编辑操作与界面异常兜底 |
| `android/app/src/main/java/io/github/ethanslsj/sujian/`、`android/app/proguard-rules.pro` | `KeyboardService` 管理输入会话与主题底色，`ClipboardHistory` 管理本地剪贴板，`NotebookActivity` 管理听写权限，`VoiceInput` 处理传感器与录音，`OfflineSpeech` 加载模型并识别普通话，正式包通过 R8/ProGuard 规则保留桥接与原生依赖 |
| `tests/android/` | 独立的测试编辑器和模拟器点击脚本，正式 APK 不包含此应用 |

前端或资源变动后先执行 `npm run build`（或直接运行 `npm run verify` 执行完整类型检查、单测、术语校验、构建与 UI 测试）。网页保留可读 JSON 词库的 gzip 下载格式。构建 APK 时，`prepareAndroidDictionary` 将该数据无损转换为专用词库格式，然后以 Brotli 压缩。`src/packed.ts` 从 Android 内置格式重建排序索引，输入引擎按查询解码词条，不改变网页词库。`compressVoiceModel` 以文件 SHA-256 检验完整的 Vosk 模型，将数值文件按字节平面预处理后以 Brotli 压缩。手机上的 `OfflineSpeech` 在需要听写时分块还原文件并逐个验算 SHA-256。APK 内置的网页、两个词库和语音模型均完全离线。仅架构 APK 供同架构设备使用，通用包适合一般发布和自动选择。

## 数据更新

一般的词条调整放在 `src/data/vocabulary.ts`。专业词按 `高等代数 xian'xing'kong'jian 线性空间 14000` 的格式写入 `src/data/science.txt`。每个汉字对应一个无声调音节，`ü` 写作 `v`。专业词在基础词库中直接加载，调整这些词只需要重新构建网页和 APK。

混拼先用音节前缀找出可能的简拼键，再逐音节核对输入和用户明确指定的分隔。`i` 索引保留常见简拼，`m` 索引补全其他词条，避免补打末字时被同简拼的高频词挤掉。调整音节、简拼索引或排序后检查 `xxkj` 到 `xxkjian` 的逐键候选以及全表排名。

更新扩展包时，保留上游文件头、许可和版本来源，记录解压后的 SHA-256 到 `dictionary-source/PROVENANCE.json`。以下命令可重建当前数据。

```sh
node scripts/build-lexicon.mjs dictionary-source/base.dict.yaml.gz dictionary-source/41448.dict.yaml.gz
npm run benchmark
npm run test:terms
npm test
npm run build
```

脚本去除基础表已包含的编码与文字组合，限制词频并生成前缀、简拼索引。生成的 `src/data/hints.txt`、`public/dictionaries/extended.json.gz` 和 `src/data/extended-meta.json` 要一起提交。元数据同时记录网页 gzip 格式与 Android 专用格式的散列。Android 字典格式见 `scripts/pack-lexicon.mjs` 与 `src/packed.ts`，Android 语音容器见 `scripts/compress-voice.mjs` 与 `OfflineSpeech`。可运行 `npm test` 对 Android 字典还原出的每条词、读音、词频和索引候选排序进行全量逐项比对。压缩器版本可能影响文件散列。更新依赖后可运行 `node scripts/third-party-notices.mjs` 更新组件声明。

## 离线语音模型

`android/app/build.gradle` 的 `prepareVoiceModel` 任务会在缓存缺失时下载 [vosk-model-small-cn-0.22.zip](https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip)。也可把原始压缩包放到 `android/models/`。原始 ZIP SHA-256 为 `3af8b0e7e0f835ae9d414ce5df580237a3cfb08d586c9fbbb0f7ff29ad5b14ba`。`extractVoiceModel` 会安全地解压上游文件，`compressVoiceModel` 检查并压缩模型后放进 APK。设备首次听写时才将模型还原到应用的无备份私有目录。每个模型文件在安装时会重新验算 SHA-256。缓存和合成语音样本不进 Git。

更换模型时，同步调整 Gradle 文件名和散列、`OfflineSpeech` 的 `VERSION` 与 `REQUIRED`、`SpeechProbe` 的恢复测试路径以及 `public/licenses/android-speech.txt`。在测试模拟器上验证首次解压、录音授权、识别、切换输入框和取消操作。调试包的语音测试步骤见 [VALIDATION.md](VALIDATION.md)。

## 剪贴板与数理模式

系统键盘和 Android 笔记通过 `ClipboardHistory` 共享历史，只有当前可见且允许记录的界面才监听系统变化。关闭、清空和退出敏感输入时保存时间边界，防止下一次打开时重新导入旧内容。到期条目在可用会话内按最早到期时间清理，否则在下一次普通会话清理。系统键盘粘贴时用条目 ID 查回文本，经 `InputConnection` 替换选区。网页版只在内存中处理笔记里的复制、剪切和粘贴事件。

调整数理布局时检查八个分类、窄屏、横屏、长按括号、变量大小写、连续上下标和模板空位。公式和拼音别名共用 `src/math.ts` 中的公式表，表情短语见 `src/emoji.ts`。个人词库备份和兼容导入见 `src/preferences.ts`。`tests/ui/clipboard-math.spec.ts` 随 `npm run test:ui` 执行。Android 测试步骤见 [VALIDATION.md](VALIDATION.md)，验证时使用专用模拟器和合成文本。

## Android 签名与更新

正式包使用 `io.github.ethanslsj.sujian`。升级时保留包名和签名，递增 `android/app/build.gradle` 中的 `versionCode`，并同步 `versionName`、`package.json` 和锁文件中的版本号。2.4.0 使用通用版本码 `204000`，单架构 APK 使用 `204001` 至 `204004`，便于商店按设备送达精简安装包。

2.0.0 至 2.4.0 的签名证书 SHA-256 均为 `d7cd8c525a19dc974ec34b626c529c70aae7ee9ec4093b582fb12cc25b876fe3`。证书指纹用于核对发布者。2.3.0 起各安装包的散列记录在 `SHA256SUMS-<version>.txt`，之前版本使用 `SHA256SUMS.txt`。

维护者本机使用 Windows 当前账户的 DPAPI 保护签名口令。`%LOCALAPPDATA%\SujianKeyboard\signing` 内有 `sujian.p12` 和 `pass.dpapi`，两者均不在仓库内。仅复制 DPAPI 文件不能保证换机后恢复。重装系统或更换账户前，可将密钥另存为使用独立口令保护的 PKCS#12 文件，并将口令与备份分开保管。

```powershell
./scripts/backup-signing.ps1 -Destination 'E:\Backups\sujian-release.p12'
```

该示例需要一个已有的备份目录和未占用的文件名。脚本交互式读取两次新口令。恢复时在新电脑上将备份另存为专用目录中的 `sujian.p12`，在该目录用 `Read-Host -AsSecureString | ConvertFrom-SecureString | Set-Content -Encoding ascii -NoNewline pass.dpapi` 录入备份口令，然后核对证书指纹。不要将密钥、口令或 DPAPI 文件提交到 Git。

在持有该签名的 Windows 账户下运行 `npm ci` 和 `./scripts/release.ps1`。脚本会检查类型与核心测试、构建网页与 Android 正式版、执行 lint、逐项验证 APK 版本码、签名证书并生成 `build/release/` 下的五种 APK 与 `SHA256SUMS-<version>.txt`。其余平台可提供 `SUJIAN_KEYSTORE` 和 `SUJIAN_STORE_PASSWORD` 环境变量并调用 `./android/gradlew -p android --no-daemon :app:assembleRelease`。未指定签名时 Gradle 输出未签名的正式包。独立维护的分支可使用自己的签名和包名。

发布前根据 [VALIDATION.md](VALIDATION.md) 复测。将对应源码提交并打版本标签，在 GitHub Releases 附上签名 APK 和校验文件。通过公开链接重新下载后核对 SHA-256。CI 只构建调试版并运行自动检查，不接触正式签名。
