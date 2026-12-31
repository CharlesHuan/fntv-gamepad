# 飞牛影视 Windows 手柄版

基于 [QiaoKes/fntv-electron](https://github.com/QiaoKes/fntv-electron) 制作，采用原有飞牛影视网页，手柄交互参考飞牛 TV 1.4.1。本项目为第三方客户端。完整页面和按键拆分见 [手柄交互说明](TV-INTERACTION.md)。

## 使用

免安装 ZIP 完整解压后，双击 `启动客户端.cmd` 进入真实客户端。连接飞牛影视的服务器地址和影视账号，已有便携配置保存在程序旁的 `portable-data`。

程序使用 Windows XInput 手柄输入。已安装的系统虚拟 Xbox 手柄也可直接操作本客户端。

安装后打开「飞牛影视手柄版」，输入飞牛影视的服务器地址和影视账号。服务器地址包括端口。登录会话使用 Windows 安全存储保存。

在 Steam 中通过「添加非 Steam 游戏」选择本程序。使用 Steam Input 的标准游戏手柄布局。PC 手柄可使用 XInput 模式，NS 手柄可通过 Steam Input 映射。实体手柄兼容性需要在目标电脑上验证。

Windows 默认全屏启动，F11 切换窗口。命令行参数 `--windowed` 以窗口启动。鼠标和键盘可随时使用。

## 按键

| 按键 | 浏览界面 | 播放界面 |
| --- | --- | --- |
| 十字键、左摇杆 | 横向选片、纵向换行，每行记忆位置 | 下展开控制栏，再下进入功能；左右预览、松手跳转 |
| A | 进入详情、播放所选集、确认 | 视频/进度条暂停继续；功能内容确认选项 |
| B | 关闭弹层、返回，首页先回首行再双按退出 | 收起整个控制栏；隐藏时 2 秒内双按退出播放 |
| X | 网页视频播放或暂停 | 播放或暂停 |
| Y | 搜索 | 展开控制栏 |
| LB、RB | 切换分类 | 上一集、下一集 |
| 右摇杆上下 | 有视频时调节音量 | 每步调节 5% 音量，长推连续调节 |
| RT 加上下 | 音量 | 音量 |
| START | 当前影片操作、页面筛选与排序 | 展开底部控制栏 |
| BACK | 按键说明 | 控制栏 |

屏幕键盘支持英文、数字、符号和离线逐字拼音选字。Home 键保留给 Steam。退出客户端会结束程序，可继续在 Steam 大屏操作。

原生播放器与网页播放器都提供底部控制界面。网页的选集、字幕、清晰度等页面通过原有网页处理流程打开，详细按键见 `TV-INTERACTION.md`。

## 数据与播放

免安装版的配置、会话、网页缓存、日志和 mpv 设置存放在程序旁的 `portable-data`。目录中的 `portable-mode` 文件启用便携存储。常规安装版使用用户目录 `.fntv-gamepad`。本机播放代理只监听 `127.0.0.1:22346`。各 mpv 实例使用独立通信管道。

播放器运行包取自 [QiaoKes/fntv-mpv-config](https://github.com/QiaoKes/fntv-mpv-config/releases/tag/fntv-mpv-v20260826_013404)，文件为 `mpv-package-20260825_173358.zip`。包内含 mpv、uosc 及上游配置。手柄播放器脚本单独位于 `src/modules/gamepad-native/controller.lua`。

离线拼音数据由 [pinyin-pro 3.29.5](https://github.com/zh-lx/pinyin-pro) 生成，MIT 许可证见 `src/preload/gamepad/PINYIN-LICENSE.txt`。客户端沿用上游 GPL-3.0 许可证，见 `LICENSE`。其他依赖保留各自许可证。

## 构建

建议使用 Node.js 22 或 24、Go 1.24 及以上版本，并准备完整的上游 mpv 运行包。将运行包解压到 `third_party/fntv-mpv`，其中应直接包含 `mpv.exe`。

```powershell
npm ci
npm test
npm run build:win
npm run build:portable
```

构建脚本会生成 Go 输入组件并复制手柄 Lua 脚本。产物在 `release`。便携版使用构建时指定的更新源和 Ed25519 验签公钥。未配置时跳过 OTA，不访问更新服务器。

## 验证范围

自动化检查覆盖输入边沿和重复、焦点导航、屏幕键盘、弹层返回、真实 mpv 播放控制及 Windows 打包启动。实体八位堂、Steam 叠加层切换和登录真实 NAS 后的完整媒体库浏览播放仍需在目标设备验证。首次 HTTPS 自签名证书信任提示可能需要键鼠确认。
