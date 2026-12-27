# 夸克网盘 webOS 电视端

在 LG webOS 电视上浏览并播放你自己夸克网盘里的视频。应用和后台服务打包在同一个 `.ipk` 里，全部在电视本机运行，不需要另外搭服务器。

这是非官方项目，与夸克、LG 均无关联。只用于访问你本人账号中的个人文件，请勿用于商业用途或传播他人内容。夸克 TV 接口并非公开文档接口，随时可能失效。

其他家人或朋友也可以用同样的方式安装。开发者模式安装不需要 root；已经 root 的电视也可以通过 Homebrew Channel 安装。

## 功能

- 电视屏幕显示二维码，用手机夸克 App 扫码登录
- 登录令牌保存在电视本机，过期后自动刷新
- 遥控器方向键和 Magic Remote 指针浏览文件夹，视频文件会高亮
- 记住每个文件的上次播放位置
- 使用电视原生 `<video>` 播放，支持拖动进度
- 自动匹配同目录同名字幕（`.srt` / `.vtt` / `.ass` / `.ssa`，例如 `a.mkv` 和 `a.zh.srt`）
- 尽量读取 MKV 内挂文本字幕；图形字幕（PGS）会列出但不渲染
- 可手动选择字幕，并调整大小和延迟
- 字幕支持 UTF-8、UTF-16 和 GBK
- 界面默认简体中文，可切换英文
- 若直链播放失败，或探测发现需要额外请求头，会改由电视本机服务按 Range 转发视频流

## 环境要求

- LG webOS 电视，建议 webOS 5.0 或更新（后台服务使用 Node.js 8 及以上可用的语法）
- 电视与电脑在同一局域网
- 电脑安装 Node.js 16 或更新，用于打包和安装
- 一个 LG 开发者账号，以及手机上的夸克网盘 App

香港等地区销售的近年 LG 电视一般是 webOS 6 或更新，满足上述要求。更早的 webOS 4 电视使用很旧的 Node.js，本项目未做适配。

## 开启开发者模式

1. 打开电视，确认已联网。
2. 在 LG Content Store 搜索并安装 **Developer Mode**。
3. 打开 Developer Mode，用 LG 开发者账号登录。
4. 打开 **Dev Mode Status**，电视会重启。
5. 记下屏幕上的电视 IP，以及左下角的 Passphrase。
6. 开发者模式有剩余时间。到期前保持电视联网，在 Developer Mode 应用里点 **EXTEND** 续期。过期后，通过开发者模式安装的应用会被卸载。

官方说明见 [Developer Mode App](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)。

## 用 ares-cli 安装

在电脑上安装 CLI：

```bash
npm install -g @webos-tools/cli
```

把电视加为设备。按提示选择 `add`，IP 填电视地址，端口 `9922`，用户 `prisoner`：

```bash
ares-setup-device
```

在电视上打开 Developer Mode，点 **Key Server**，然后在电脑上取密钥。Passphrase 必须和电视上显示的完全一致：

```bash
ares-novacom --device tv --getkey
```

确认能连上：

```bash
ares-device --system-info --device tv
```

如果你拿到的是本仓库已经打好的安装包：

```bash
ares-install --device tv dist/com.quarktv.player_1.0.0_all.ipk
ares-launch --device tv com.quarktv.player
```

仓库地址：https://github.com/zcpua/quark-webos-player

安装包在仓库的 `dist/com.quarktv.player_1.0.0_all.ipk`：
https://raw.githubusercontent.com/zcpua/quark-webos-player/main/dist/com.quarktv.player_1.0.0_all.ipk

发布页和安装包下载：
https://github.com/zcpua/quark-webos-player/releases/tag/v1.0.0
https://github.com/zcpua/quark-webos-player/releases/download/v1.0.0/com.quarktv.player_1.0.0_all.ipk

这个仓库是私有的，打开上面的地址需要登录有权限的 GitHub 账号。

如果要从源码重新打包：

```bash
npm install
npm test
npm run package
ares-package app service -o dist --no-minify
ares-install --device tv dist/com.quarktv.player_1.0.0_all.ipk
ares-launch --device tv com.quarktv.player
```

`ares-package` 需要同时传入应用目录 `app` 和服务目录 `service`。服务名是 `com.quarktv.player.service`。

## 使用

1. 在电视应用列表打开「夸克网盘」。
2. 用手机夸克 App 扫描屏幕上的二维码，并确认登录。
3. 用方向键选择文件夹或视频，按确认键进入或播放。Magic Remote 也可以直接点击。
4. 播放中：左右键快退或快进 10 秒，确认键暂停，上键打开字幕面板，返回键退出播放。
5. 设置按钮可在「自动 / 直链 / 本机转发」之间切换。默认是自动：先尝试直链，失败后再走本机转发。

登录信息写在电视的 `/media/internal/quarktv-player/`。退出登录会清除令牌。

## Homebrew Channel 安装

这适用于已经 root、并安装了 Homebrew Channel 的电视。本应用本身不需要 root。

1. 把 `dist/com.quarktv.player_1.0.0_all.ipk` 放到一个电视能访问的 HTTPS 地址，例如 GitHub Release。
2. 按 `homebrew/manifest.json` 的格式填写版本、下载地址和 SHA-256。哈希必须对应当前这个 ipk。
3. 再准备一个仓库索引 JSON，里面列出这个 manifest 的地址。格式见 [Homebrew Channel 仓库说明](https://github.com/webosbrew/webos-homebrew-channel/issues/133)。
4. 在 Homebrew Channel 里添加该仓库地址，然后安装「夸克网盘」。

示例清单在 `homebrew/manifest.json`，下载地址指向 GitHub Release `v1.0.0`。这个仓库目前是私有的，电视上的 Homebrew Channel 通常无法直接下载需要登录的地址。真正给 Homebrew Channel 用之前，需要把仓库或 Release 设为可匿名访问，或者把 ipk、图标和清单放到电视能直接访问的 HTTPS 地址，并重新计算哈希。

## 电脑上预览

没有电视时，可以在电脑浏览器里跑同一套界面和后台逻辑：

```bash
npm install
npm run dev
```

然后打开 `http://127.0.0.1:8787/`。这会请求真实的夸克 TV 登录接口并显示二维码。

如果只想看文件夹和播放界面、不登录：

```bash
npm run dev:mock
```

真实接口的无登录检查：

```bash
npm run test:live
```

## 已知限制

- 没有在实体电视上验证。直链能否被电视 `<video>` 直接播放、拖动是否稳定，需要实机确认。
- 夸克下载是否要求会员、是否限速，取决于账号和夸克当前策略。
- 内挂字幕需要扫描 MKV，大文件会比较慢。
- PGS 等图形字幕不会画到画面上。
- 本项目不提供上传、分享或离线下载。

## 许可证

本项目使用 MIT 许可证。夸克 TV 协议是按公开的接口行为自行实现的，没有复制 OpenList（AGPL-3.0）或 NetdiskGo（Apache-2.0）的代码。
