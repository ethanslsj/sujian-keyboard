**[下载 ARM64 手机版 · 44.85 MiB](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/Sujian-2.3.0-arm64-v8a.apk)**　[下载通用版 · 54.70 MiB](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/Sujian-2.3.0-universal.apk)

素键 2.3.0 支持 Android 8.0 及以上版本。多数近年的手机可选 ARM64 版，拿不准设备架构就选通用版。只需安装一个 APK。同一版本的单架构包版本码较高，装好后要等下一版才能覆盖换回通用包。

已安装 2.2.0 的用户可直接覆盖升级。若升级后第一次点输入框时键盘未及时弹出，可再点一次。

### 安装包体积

| 适用设备 | APK 大小 | 比 2.2.0 缩小 |
| --- | ---: | ---: |
| [ARM64 手机](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/Sujian-2.3.0-arm64-v8a.apk) | 44.85 MiB | 32.3% |
| [通用版](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/Sujian-2.3.0-universal.apk) | 54.70 MiB | 17.4% |
| [32 位 ARM 手机](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/Sujian-2.3.0-armeabi-v7a.apk) | 44.75 MiB | 32.5% |
| [x86 设备](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/Sujian-2.3.0-x86.apk) | 45.11 MiB | 31.9% |
| [x86_64 设备](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/Sujian-2.3.0-x86_64.apk) | 45.07 MiB | 32.0% |

### 压缩与输入体验

- 相同的汉字和读音组合只存一份，候选索引按顺序记录相邻编号的差值。Android 扩展词库由 9.0 MiB 缩至 3.65 MiB，包含全部 526,489 条记录。查询时按需还原词条。
- 普通话模型分块压缩至 35.58 MiB，首次听写时在本机还原并逐文件校验。所有版本均支持离线听写和气息输入。
- `xxkjian` 可联想「线性空间」与「信息空间」。内置 1,409 个微积分、高等代数和物理术语。七个数理分类顶部都有 `+ − × ÷ = ( )`，长按括号可选其他括号。
- 点工具栏的剪贴板图标开启本地历史。最多保存 20 条，可固定 5 条，未固定的文字 24 小时后过期。

### 验证

逐条比对扩展词库和 317,361 组索引，逐字节比对全部 14 个语音模型文件。Android 15 模拟器的通用正式版通过 27 项跨应用输入测试和 18 项剪贴板测试。五种 APK 均沿用 2.2.0 的签名证书。实体手机的接近传感器和真人听写效果仍待验证。

[SHA-256 校验文件](https://github.com/ethanslsj/sujian-keyboard/releases/download/v2.3.0/SHA256SUMS-2.3.0.txt) · [验证记录](https://github.com/ethanslsj/sujian-keyboard/blob/v2.3.0/VALIDATION.md) · [使用说明](https://github.com/ethanslsj/sujian-keyboard/blob/v2.3.0/README.md)
