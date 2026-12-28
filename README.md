# Calvino.top

**简体中文** · [English](README.en.md) · [项目官网](https://webos-player.calvino.top/) · [自动续期](#开发者模式自动续期)

LG webOS 电视上的非官方夸克网盘播放器，支持最近播放、双语字幕和清晰度切换。

[下载 v1.1.1 安装包](https://github.com/zcpua/quark-webos-player/releases/download/v1.1.1/com.quarktv.player_1.1.1_all.ipk) · [版本说明](https://github.com/zcpua/quark-webos-player/releases/tag/v1.1.1) · [完整界面预览](preview/TV-UI.pdf)

![首页与最近播放（示例数据）](preview/home.jpg)

| 播放菜单 | 双语字幕 |
| --- | --- |
| ![播放菜单](preview/menu.jpg) | ![双语字幕](preview/subtitles.jpg) |


在 LG webOS 电视上浏览并播放你自己夸克网盘里的视频。应用和后台服务打包在同一个 `.ipk` 里，全部在电视本机运行，不需要另外搭服务器。

这是非官方项目，与夸克、LG 均无关联。只用于访问你本人账号中的个人文件，请遵守服务条款，仅播放有权访问的内容。夸克 TV 接口并非公开文档接口，随时可能失效。

开发者模式安装不需要 root；已经 root 的电视也可以通过 Homebrew Channel 安装。

## 功能

- 电视屏幕显示二维码，用手机夸克 App 扫码登录
- 登录令牌保存在电视本机，过期后自动刷新
- 遥控器方向键和 Magic Remote 指针浏览文件夹，视频文件会高亮
- 首页显示最近播放，按文件记录进度并支持续播
- 使用电视原生 `<video>` 播放，支持拖动进度
- 自动匹配同目录同名字幕（`.srt` / `.vtt` / `.ass` / `.ssa`，例如 `a.mkv` 和 `a.zh.srt`）
- 播放夸克提供的 MP4 时也可按时间索引读取原始 MKV 内挂文本字幕
- 用遥控器或播放菜单选择主、副两条字幕，可组合内挂和外挂字幕，按文件记住选择
- 按夸克返回的可用分辨率切换播放清晰度，保留播放进度及双语字幕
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

把电视加为设备。按提示选择 `add`，名称填 `tv`，IP 填电视地址，端口 `9922`，用户 `prisoner`：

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
ares-install --device tv dist/com.quarktv.player_1.1.1_all.ipk
ares-launch --device tv com.quarktv.player
```

下载的安装包若不在 `dist/` 下，请将命令中的路径换成实际保存位置。

如果要从源码重新打包：

```bash
npm install
npm test
npm run package
ares-install --device tv dist/com.quarktv.player_1.1.1_all.ipk
ares-launch --device tv com.quarktv.player
```

`ares-package` 需要同时传入应用目录 `app` 和服务目录 `service`。服务名是 `com.quarktv.player.service`。

## 开发者模式自动续期

这项可选设置用于延长 LG Developer Mode 会话，与夸克登录或会员续费无关。请在会话到期前操作。LG 提供的手动方式是让电视联网，在 Developer Mode 中点 EXTEND。下面的自动续期使用社区验证过的 LG 接口，接口可能变化，建议定期检查剩余时间。

### 1. 准备一台能按时开机的电脑

使用自己的电脑和已配对的电视。电脑需安装 Python 3.9 或更新版本和 webOS CLI。首次获取 Token 时，请打开电视，确认开发者模式有效，电脑与电视在同一局域网。下文的 `tv` 是配对时设置的设备名。先检查连接，失败时按安装教程重新打开 Key Server 并配对。

```sh
ares-device --system-info --device tv
```

### 2. 获取 Token 并试续期

请先查看[续期脚本源码](https://github.com/zcpua/quark-webos-player/blob/main/tools/renew.py)。脚本用已配对的 `ares-novacom` 读取电视上的 `/var/luna/preferences/devmode_enabled`，向 LG 发送续期请求。仅当 LG 返回 `result=success` 时才保存令牌。无需手抄 Token 或把它粘贴到网页。

Linux 或 macOS 在终端执行以下命令。

```sh
mkdir -p "$HOME/.webos-player"
chmod 700 "$HOME/.webos-player"
curl -fsS https://webos-player.calvino.top/renew.py -o "$HOME/.webos-player/renew.py" &&
python3 "$HOME/.webos-player/renew.py" --setup tv
```

Windows 在 PowerShell 执行以下命令。

```powershell
$dir = "$HOME\.webos-player"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Invoke-WebRequest https://webos-player.calvino.top/renew.py -OutFile "$dir\renew.py" -ErrorAction Stop
py -3 "$dir\renew.py" --setup tv
```

看到时间戳和 `OK` 后再配置定时任务。令牌以明文保存在当前用户主目录的 `.webos-player/devmode.token`，仅允许本人读取，不要上传、截图或分享。每次重新设置会替换这个文件，示例适用于一台电视。日常续期只需要电脑联网，使用同一系统用户运行，无需再次连接电视。

### 3A. Linux 或 macOS 定时任务

确认电脑启用了 cron。运行以下命令找到 Python 路径并编辑当前用户的任务表。

```sh
command -v python3
crontab -e
```

在编辑器里追加下面这一行，保存退出。将 `/usr/bin/python3` 替换成上一步输出的绝对路径。示例按电脑当地时间每天 09:15 执行一次。请选电脑开机且未休眠的时间，定时命令不带 `--setup`。

```cron
15 9 * * * /usr/bin/python3 "$HOME/.webos-player/renew.py" >> "$HOME/.webos-player/renew.log" 2>&1
```

用 `crontab -l` 确认任务已保存。首次定时执行后，用以下命令检查最近的结果。要停用时，在 `crontab -e` 中只删除新增的那一行。

```sh
tail -n 5 "$HOME/.webos-player/renew.log"
```

### 3B. Windows 任务计划程序

在 PowerShell 运行以下命令，依次得到 Python 程序和脚本的完整路径。

```powershell
py -3 -c "import sys; print(sys.executable)"
Write-Output "$HOME\.webos-player\renew.py"
```

打开「任务计划程序」→「创建基本任务」，命名为「webOS 自动续期」。触发器选择每天 09:15，操作选择「启动程序」。在「程序或脚本」填第一行路径，在「添加参数」填第二行路径并加英文双引号。用刚才的用户运行，可在设置里启用错过计划后尽快执行。

保存后右键「运行」，刷新并查看「上次运行结果」，`0x0` 表示脚本成功。要停用时右键禁用或删除此任务。

### 4. 验证和排错

在电视上打开 Developer Mode 查看 Remain Session。远程续期后倒计时可能要等电视完整重启才刷新。出现 ERROR 或持续未更新时，先确认网络和任务执行记录。临近到期请直接在电视上点 EXTEND。重新登录或更换电视后，重新运行第 2 步中带 `--setup tv` 的命令。

会话已过期时请重新开启开发者模式，必要时重新配对并安装播放器。停止使用自动续期后，删除定时任务和本地的 `devmode.token` 文件。

参考 [LG 开发者模式说明](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app) 和 [webOS Dev Manager 续期实现](https://github.com/webosbrew/dev-manager-desktop/blob/main/src/app/info/renew-script/renew-script.sh.ts)。

## 使用

1. 在电视应用列表打开「Calvino.top」。
2. 用手机夸克 App 扫描屏幕上的二维码，并确认登录。
3. 用方向键选择文件夹或视频，按确认键进入或播放。Magic Remote 也可以直接点击。
4. 播放中按左右键快退或快进 10 秒，按确认键或点击视频画面任意空白处暂停或继续。进度条和底部菜单空闲 4 秒后自动收起。
5. 播放时按 **↓** 打开菜单，用左右键选择「选集」「清晰度」或「字幕」，按确认进入。返回键逐层收起菜单。
6. 字幕面板中用左右键切换主、副字幕，上下键选轨后按确认。两条字幕可分别关闭，选择会按文件保存。正延迟让字幕更晚出现。
7. 清晰度面板中用上下键选择分辨率并确认。手动选择仅在本次播放时有效，档位随视频和账号而变化。
8. 「选集」列出同目录的视频，按文件名自然排序。播放结束时自动从头播放下一条，到最后一条停止。手动选集会恢复未看完的进度。
9. 在设置里可切换「自动 / 直链 / 本机转发」。自动模式对 MKV、AVI、WMV、FLV、RMVB 等优先通过电视本机转发夸克在线播放版本，无法播放时尝试原文件。其他视频优先尝试原文件。

## 登录与隐私

扫码授权后，客户端通过第三方服务 `api.extscreen.com` 交换授权码和刷新令牌。文件列表及播放地址由夸克接口提供。请在了解并信任这些服务后再登录。

登录令牌和播放记录优先保存在电视的 `/media/internal/quarktv-player/`。退出登录会清除令牌和播放记录。请勿公开本地 `data/`、二维码、令牌或带签名的播放地址。

## Homebrew Channel 安装

这适用于已经 root、并安装了 Homebrew Channel 的电视。本应用本身不需要 root。

[应用清单](homebrew/manifest.json) 指向 GitHub Release 的安装包。需按 [Homebrew Channel 仓库说明](https://github.com/webosbrew/webos-homebrew-channel/issues/133) 将清单加入仓库索引，再在电视上添加该索引。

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

## 视频格式

- 识别 MP4、M4V、MOV、MKV、MK3D、AVI、WebM、ASF、WMV、3GP、3GPP、3G2、3GPP2。
- 识别 TS、TRP、TP、MTS、M2TS、M2T、MPG、MPEG、MPE、M1V、M2V、VOB 和视频类 DAT。
- 对 FLV、F4V、MP4V、RM、RMVB、OGV、OGM、DivX、Xvid、MXF、H264、264、AVC、H265、265、HEVC 及 ISO 尝试在线播放。ISO 不支持挂载或导航光盘菜单。
- 识别扩展名并不保证原文件可解码。实际效果取决于电视型号、编码、码率、音轨和账号可用的在线播放版本。参见 [LG webOS 26 格式表](https://webostv.developer.lge.com/develop/specifications/video-audio-260)。

## 已知限制

- 已在 LG OLED55C5PCA 上验证 4K MP4 转发播放、续播、清晰度切换和 MKV 双语字幕。其他机型和编码组合的兼容性可能不同。
- 夸克下载是否要求会员、是否限速，取决于账号和夸克当前策略。
- 超过 4 MiB 的 MKV 依赖原文件的字幕索引和分段读取。缺少可用索引时可改用同目录同名的外挂字幕。
- PGS 等图形字幕不会画到画面上。
- 本项目不提供上传、分享或离线下载。

## 致谢

感谢 [OpenList](https://github.com/OpenListTeam/OpenList) 和 [NetdiskGo](https://github.com/pengstem/NetdiskGo) 的作者与贡献者。本项目在开发过程中参考了这两个开源项目。

## 许可证

[MIT](LICENSE)
