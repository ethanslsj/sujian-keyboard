# 素键维护说明

## 修改入口

| 位置 | 职责 |
| --- | --- |
| `src/ime.ts`、`src/lexicon.ts` | 按拼音查找词条、整句路径评分、简拼组合、上下文、近音与纠错 |
| `src/data/vocabulary.ts`、`src/spatial.ts`、`src/spelling.ts` | 常用语、学科用词、英文混输、触点概率和拼写变体 |
| `src/useKeyboard.ts`、`src/text.ts`、`src/math.ts` | 编辑状态、选区、模板、候选确认与撤回 |
| `src/Keyboard.tsx`、`src/Key.tsx`、`src/sujian.css` | 两个平台共用的键面和触控手势 |
| `src/SystemKeyboard.tsx`、`src/android.ts` | 输入会话、敏感字段策略和相对编辑操作 |
| `android/app/src/main/java/io/github/ethanslsj/sujian/` | 输入法服务、应用首页、笔记、文件选择和本地资源加载 |
| `tests/android/` | 独立的测试编辑器和模拟器点击脚本，正式 APK 不包含此应用 |

前端或资源变动后先执行 `npm run build`，Android 的 `prepareKeyboardAssets` 任务从 `dist/` 取文件并复核词库散列。打包时扩展词库改名为 `extended.pack`，防止 Android 资源工具自动解压 `.gz`。安装包没有远程网页入口。

## 数据更新

一般的词条调整放在 `src/data/vocabulary.ts`。更新扩展包时，保留上游文件头、许可和版本来源，记录解压后的 SHA-256 到 `dictionary-source/PROVENANCE.json`。以下命令可重建当前数据。

```sh
node scripts/build-lexicon.mjs dictionary-source/base.dict.yaml.gz dictionary-source/41448.dict.yaml.gz
npm run benchmark
npm test
npm run build
```

脚本去除基础表已包含的编码与文字组合，限制词频并生成前缀、简拼索引。生成的 `public/dictionaries/extended.json.gz` 和 `src/data/extended-meta.json` 要一起提交。构建日期和 gzip 压缩器版本可能影响文件散列。更新依赖后可运行 `node scripts/third-party-notices.mjs` 更新组件声明。

## Android 签名与更新

正式包使用 `io.github.ethanslsj.sujian`。升级时保留包名和签名，递增 `android/app/build.gradle` 中的 `versionCode`，并同步 `versionName`、`package.json` 和锁文件中的版本号。2.0.0 的 `versionCode` 为 `20000`。

2.0.0 的签名证书 SHA-256 为 `d7cd8c525a19dc974ec34b626c529c70aae7ee9ec4093b582fb12cc25b876fe3`。证书指纹用于核对发布者，安装包本身的散列记录在每个版本的 `SHA256SUMS.txt`。

维护者本机使用 Windows 当前账户的 DPAPI 保护签名口令。`%LOCALAPPDATA%\SujianKeyboard\signing` 内有 `sujian.p12` 和 `pass.dpapi`，两者均不在仓库内。仅复制 DPAPI 文件不能保证换机后恢复。重装系统或更换账户前，可将密钥另存为使用独立口令保护的 PKCS#12 文件，并将口令与备份分开保管。

```powershell
./scripts/backup-signing.ps1 -Destination 'E:\Backups\sujian-release.p12'
```

该示例需要一个已有的备份目录和未占用的文件名。脚本交互式读取两次新口令。恢复时在新电脑上将备份另存为专用目录中的 `sujian.p12`，在该目录用 `Read-Host -AsSecureString | ConvertFrom-SecureString | Set-Content -Encoding ascii -NoNewline pass.dpapi` 录入备份口令，然后核对证书指纹。不要将密钥、口令或 DPAPI 文件提交到 Git。

在持有该签名的 Windows 账户下运行 `npm ci` 和 `./scripts/release.ps1`。脚本会检查类型、运行引擎测试、构建网页与 Android 正式版、执行 lint、验证 APK 签名并生成 `build/release/` 下的 APK 与校验文件。其余平台可提供 `SUJIAN_KEYSTORE` 和 `SUJIAN_STORE_PASSWORD` 环境变量并调用 `./android/gradlew -p android --no-daemon :app:assembleRelease`，别名为 `sujian`。未指定签名时 Gradle 输出未签名的正式包。独立维护的分支可使用自己的签名和包名。

发布前根据 [VALIDATION.md](VALIDATION.md) 复测。将对应源码提交并打版本标签，在 GitHub Releases 附上签名 APK 和校验文件。通过公开链接重新下载后核对 SHA-256。CI 只构建调试版并运行自动检查，不接触正式签名。
