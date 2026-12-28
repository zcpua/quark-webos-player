export const zh = {
  lang: 'zh-Hans', path: '/', locale: 'zh_CN',
  title: 'webOS Player | LG 电视网盘播放器下载与安装指南',
  description: 'webOS Player 是为 LG 电视打造的开源网盘播放器，目前支持夸克网盘扫码登录和视频播放。下载 IPK，查看免 Root 安装、双语字幕和断点续播指南。',
  nav: ['播放功能', '安装指南', '自动续期', '常见问题'],
  heading: ['在 LG 电视上', '播放网盘视频'],
  intro: '这款开源播放器目前支持夸克网盘。用手机扫码登录，就能用遥控器选择并播放视频，无需另搭服务器。',
  download: '下载 IPK', preview: '界面预览', guide: '完整安装教程', close: '关闭',
  slides: ['首页与最近播放', '播放菜单与选集', '主副字幕选择', '清晰度切换', '网盘文件夹'],
  features: [
    ['断点续播', '从首页的最近播放接着看，每个视频单独记住进度。'],
    ['双语字幕', '同时显示两条字幕，自由搭配 MKV 内挂和外挂文本字幕。'],
    ['清晰度切换', '按片源和账号选择可用画质，切换时保留进度和字幕。'],
    ['遥控器选集', '按下方向键打开选集菜单，同一目录的视频自动连播。']
  ],
  requirements: '建议使用 webOS 5.0 或更新版本。准备一台与电视连接同一局域网的电脑、LG 开发者账号和手机夸克 App。',
  steps: [
    ['在电视上开启开发者模式', '从 LG Content Store 安装 Developer Mode 并登录。打开 Dev Mode Status，重启后记下电视 IP 和配对口令。'],
    ['在电脑上安装 IPK', '下载上方的安装包，按照完整教程安装 webOS CLI。打开电视的 Key Server，配对后用 ares-install 安装。'],
    ['登录夸克网盘并播放视频', '在电视上打开应用列表中的「Calvino.top」，用夸克 App 扫码并确认授权。选择网盘文件夹，按遥控器确认键播放视频。']
  ],
  faq: [
    ['需要 Root 电视吗？', '使用 LG 开发者模式安装无需 Root。请在会话到期前联网并点击 EXTEND 续期，到期后通过开发者模式安装的应用会被卸载。'],
    ['所有视频都能播放 4K 吗？', '可选清晰度取决于夸克为当前视频和账号提供的版本。原文件能否播放还取决于电视型号、编码、码率和音轨。项目已在 LG OLED55C5PCA 上验证 4K MP4 转发播放。'],
    ['如何同时显示中英文字幕？', '播放时按 ↓ 打开字幕菜单，分别为主字幕和副字幕选轨。支持 MKV 内挂文本字幕，也可以在视频旁放置同名的 SRT、VTT、ASS 或 SSA 文件，例如 movie.zh.srt 和 movie.en.srt。'],
    ['登录和播放记录如何处理？', '扫码后，播放器通过第三方服务 api.extscreen.com 交换授权码并刷新令牌，由夸克提供目录和播放地址。请确认信任这些服务后再登录。令牌和播放记录保存在电视本机，退出登录会清除两者。']
  ],
  notice: '非官方开源项目，与夸克、LG 无关联。请仅播放本人有权访问的内容。',
  thanks: '感谢开源项目', issues: '反馈问题'
}

export const en = {
  lang: 'en', path: '/en/', locale: 'en_US',
  title: 'webOS Player for LG TVs – Download & Installation Guide',
  description: 'Download webOS Player, an open-source video player for LG TVs. Learn how to install the IPK, sign in to Quark Drive with a QR code and play videos with dual subtitles.',
  nav: ['Features', 'Installation', 'Auto-renewal', 'FAQ'],
  heading: ['Cloud videos', 'on your LG TV'],
  intro: 'This open-source player currently supports Quark Drive. Scan a QR code to sign in, then use your remote to play videos. No extra server required.',
  download: 'Download IPK', preview: 'Preview', guide: 'Full installation guide', close: 'Close',
  slides: ['Home and recent videos', 'Playback menu and episodes', 'Dual subtitle tracks', 'Video quality', 'Drive folders'],
  features: [
    ['Resume playback', 'Pick up where you left off from the home screen. Each video keeps its own place.'],
    ['Dual subtitles', 'Show two tracks together. Mix embedded MKV text with external subtitle files.'],
    ['Video quality', 'Switch between available resolutions and keep your place and both subtitles.'],
    ['Episode controls', 'Press Down to pick an episode with the remote or autoplay the rest of the folder.']
  ],
  requirements: 'We recommend webOS 5.0 or later. You’ll need a computer on the same network as the TV, an LG developer account and the Quark mobile app.',
  steps: [
    ['Enable Developer Mode on the TV', 'Install Developer Mode from the LG Content Store. Sign in, turn on Dev Mode Status and note the TV’s IP address and passphrase after it restarts.'],
    ['Install the IPK from your computer', 'Download the package above and follow the full guide to set up the webOS CLI. Enable Key Server on the TV, pair it and run ares-install.'],
    ['Sign in to Quark Drive and play a video', 'Open Calvino.top in your TV’s app list. Scan the QR code with the Quark app and confirm access. Browse to a video and press OK to play.']
  ],
  faq: [
    ['Do I need to root my TV?', 'LG Developer Mode works without root. Keep the TV online and select EXTEND before your session expires. Expiration removes apps installed through Developer Mode.'],
    ['Can I play every video in 4K?', 'Resolutions depend on the streams Quark offers for each video and account. Direct playback also depends on the TV, codec, bitrate and audio track. The player has been tested with relayed 4K MP4 on an LG OLED55C5PCA.'],
    ['How can I show two subtitle tracks?', 'Press Down during playback, open Subtitles and choose a primary and a secondary track. Use embedded MKV text tracks or matching SRT, VTT, ASS or SSA files alongside the video, such as movie.zh.srt and movie.en.srt.'],
    ['How does the player handle my data?', 'After QR sign-in, the player uses api.extscreen.com, a third party, for code exchange and token refresh. Quark supplies file lists and playback URLs. Sign in only if you trust these services. Signing out clears tokens and watch history stored on your TV.']
  ],
  notice: 'An independent project unaffiliated with Quark or LG. Only play content you have permission to access.',
  thanks: 'With thanks to', issues: 'Report an issue'
}
