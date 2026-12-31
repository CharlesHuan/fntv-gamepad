# 飞牛影视 Windows 手柄版

WebDirect 2.6.2-gamepad.15-web.19，基于 [QiaoKes/fntv-electron](https://github.com/QiaoKes/fntv-electron) 的第三方 Windows 客户端。保留原网页播放流程，支持 XInput 导航、屏幕键盘、LB / RB 切集和播放时自动隐藏鼠标。

[使用和构建](GAMEPAD.md) · [手柄操作说明](TV-INTERACTION.md) · [版本记录](CHANGELOG.md) · [GPL-3.0 许可证](LICENSE)

## 首次使用

首次运行时填写自己的服务器和账号。运行 Electron 客户端及其 Go 代理前，在本机环境中提供有权使用的飞牛影视客户端参数 `FNTV_API_KEY` 和 `FNTV_API_SECRET`。它们用于请求认证，与个人账号和密码分开。请勿将真实值写入源码、启动脚本或提交记录。

登录会话使用系统安全存储。只有从旧版迁移加密密码时，才需要临时提供与原配置一致的 32 字节 `FNTV_LEGACY_KEY`。新安装不需要设置此项。

## 构建与测试

在 Windows x64 上使用 Node.js 22 或 24 和 Go 1.24 及以上版本。原生 mpv 运行包的下载和目录结构见 [构建说明](GAMEPAD.md#构建)。

```powershell
npm ci
npm test
npm run build:portable
```

## 更新

源码默认关闭便携版 OTA。自行部署时，在 `src/modules/updater/portableOta.ts` 中配置 `feed`（一个或两个 HTTPS 根地址，不带末尾斜杠）和 `publicKey`（Base64 编码的 Ed25519 SPKI 公钥），然后重新构建。签名私钥只应保存在发布端。
