**[下载 ARM64 手机版](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.5.0/Sujian-2.5.0-arm64-v8a.apk)**　[通用版](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.5.0/Sujian-2.5.0-universal.apk)　[所有版本和安装包](https://github.com/ethanslsj/sujian-keyboard/releases/tag/v2.5.0)

支持 Android 8.0 及以上。多数手机选择 ARM64；不确定设备架构时选择通用版。已有正式版可直接覆盖安装，保留个人词库和设置。离线拼音、专业词库和普通话模型均随包提供。

未上屏的拼音现在可以直接编辑。点选拼音定位光标，使用左右箭头、空格横滑、退格或正向删除修改中间字母；按 Escape 或删除清空拼音会恢复此前选中的文字。系统键盘会等到选词后才把文字发到应用。

整句纠错增加相邻键误触候选。即使拼错后仍组成了另一个合法拼音，也能给出正确词，例如 `ciamian` 的首选为「下面」。独立 50 条留出集首选命中从 30 条提高到 36 条，前五命中从 35 条提高到 41 条，20 条原文对照保持全中。

触屏纠错会保留已识别的英文和技术名称，例如 `year`、`openai`、`Python`，并尊重用户输入的拼音分隔符。前段拼写已有纠正时，最后一个键的触点概率不会把它挤出首位。中英混输会保留已识别的英文尾词，例如 `wodemail` 首选「我的mail」，同时保留 `nihaomany` 的「你好忙」纠错。

关闭个人词库学习时，语音和剪贴板仍然可用。明确标记的密码或私密输入框继续遵循隐私限制。

数理、微积分、高等代数和物理词库沿用离线词库，不需要联网下载。本版未增加运行时依赖。APK 体积与 2.4.0 基本相同：ARM64 44.85 MiB，通用版 54.70 MiB。
