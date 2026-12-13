# 素键 2.0.0 验证记录

2026-12-13 的本地验收使用 Windows、JDK 17、Node.js 26、Chromium 和 Android 15 模拟器。正式 APK 已安装并设为系统输入法。跨应用测试在另外安装的原生编辑器中完成。没有使用实体手机。

| 测试 | 结果 | 覆盖范围 |
| --- | --- | --- |
| TypeScript、生产网页、Gradle Release | 通过 | APK 签名验证通过，清单注册 IME，无联网权限。包内网页和扩展包与本地文件一致。 |
| Android lint | 0 错误，2 提示 | 返回手势属性仅在新版 Android 生效，Gradle 可更新。 |
| 引擎与编辑操作 | 16/16 | 整句与简拼、单字学习对长词的影响、上下文、拼写、近音、混输、字素删除、数学和相对选区。 |
| 浏览器主流程 | 12/12 | 候选、纠错撤回、表情、手势、无痕、预览、大词库过滤删除、离线恢复和多种尺寸。 |
| 独立边界测试 | 47/47 | 存储 5 项、输入 12 项、数学 6 项、词库与隐私 5 项、扩展包 8 项、指针 6 项、布局 5 项。 |
| 连续输入压力测试 | 20/20 轮 | 每轮在全新浏览器上下文中无延迟输入 205 个字母，提交后检查字数、内容及页面异常。 |
| 安卓跨应用操作 | 21/21 | 临时拼音、离线术语、搜索、发送、邮箱、密码、数字、电话、选区、表情、隐私、模板填空和英语学习。 |

另用模拟器核对了首页的启用按钮和输入法选择器、键盘设置、系统返回、个人词库共享和横屏布局。测试中发现并修复过 WebView 一次点按触发两次、打包时扩展包被自动解压、试打框被遮挡和导航栏覆盖按键等问题。不同厂商的 WebView、输入框和系统设置尚需更多设备验证。

## 选词回归样例

`npm run benchmark` 使用固定的手写输入，开启扩展词库与智能纠错，个人词库留空。开发中使用过这些用例调参，结果仅用于跟踪回归，不能推算日常输入准确率。计时针对桌面 Node.js 候选计算，不包含手机触摸、界面绘制或输入框响应。

| 组别 | 样例数 | 优化前首选命中 | 2.0.0 首选命中 | 2.0.0 前五命中 |
| --- | ---: | ---: | ---: | ---: |
| 日常整句 | 30 | 27 | 30 | 30 |
| 学科和技术词汇 | 20 | 20 | 20 | 20 |
| 简拼与混合简拼 | 20 | 14 | 20 | 20 |
| 拼写与纠错 | 15 | 11 | 13 | 15 |
| 总计 | 85 | 72 | 83 | 85 |

`nihaoo` 和 `shurufaa` 的首选为「你好哦」和「输入法啊」。目标词「你好」和「输入法」可在第二位选择。整句组也包含漏字输入，例如 `qingwenfujinyouditezhanma`。

## 复现网页检查

在仓库根目录执行 `npm ci` 和下列命令。Playwright 会按需启动生产页面服务。

```sh
npm run check
npm test
npm run benchmark
npm run build
npx playwright install chromium
npm run test:ui
```

独立脚本需要在另一个终端保持 `npm start` 运行。依次执行 `npm run test:edge` 和 `npm run test:stress`。可以用 `SUJIAN_TEST_BROWSER` 指定现有 Chromium，用 `SUJIAN_URL` 指定独立脚本的测试地址。

## 复现 Android 测试

使用全新的测试模拟器，配置为 Android 15 API 35、1080×2340、440 dpi、竖屏、三键导航和默认字号。本次使用 WebView 124。先运行 `npm run build`，再执行下列命令。Windows 下使用 `android\gradlew.bat`，模拟器序列号可通过 `SUJIAN_EMULATOR` 指定。

```sh
./android/gradlew -p android -PwithTestEditor :app:assembleDebug :testeditor:assembleDebug
adb -s emulator-5570 install -r android/app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5570 install -r tests/android/editor/build/outputs/apk/debug/testeditor-debug.apk
adb -s emulator-5570 shell ime enable io.github.ethanslsj.sujian.debug/io.github.ethanslsj.sujian.KeyboardService
adb -s emulator-5570 shell ime set io.github.ethanslsj.sujian.debug/io.github.ethanslsj.sujian.KeyboardService
python tests/android/smoke.py
```

验证正式版时改用发行 APK 和 `io.github.ethanslsj.sujian/.KeyboardService`。测试点击屏幕并读取独立编辑器的文本、动作和选区结果，依赖上述模拟器尺寸。最后一个场景会记住测试拼写 `teh`，重复执行前请在测试模拟器里移除此词条，保持默认设置。脚本仅在 `emulator-` 序列号上工作。
