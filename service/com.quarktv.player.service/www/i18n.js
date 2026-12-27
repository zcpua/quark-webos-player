(function (root) {
  var dict = {
    zh: {
      appName: '夸克网盘',
      loginTitle: '用夸克 App 扫码登录',
      loginHint: '打开手机夸克网盘，扫描电视上的二维码并确认授权。',
      loginWaiting: '等待扫码确认…',
      loginExpired: '二维码已过期，请重新获取',
      refreshQr: '刷新二维码',
      loading: '加载中…',
      empty: '这个文件夹是空的',
      back: '返回',
      logout: '退出登录',
      language: 'English',
      video: '视频',
      folder: '文件夹',
      subtitle: '字幕',
      resumeTitle: '继续播放？',
      resumeAsk: '上次看到',
      resumeYes: '继续播放',
      resumeNo: '从头播放',
      playError: '播放失败',
      retryProxy: '改用本机转发重试',
      subtitles: '字幕',
      subOff: '关闭字幕',
      subSize: '字幕大小',
      subDelay: '字幕延迟',
      embedded: '内挂字幕',
      external: '外挂字幕',
      noSub: '未找到字幕',
      settings: '设置',
      playMode: '播放方式',
      modeAuto: '自动（先直链，失败再转发）',
      modeDirect: '直链',
      modeProxy: '本机转发',
      disclaimer: '非官方应用，与夸克无关。仅用于播放你自己网盘里的个人文件。',
      seekHint: '左右键快退/快进，确认键暂停',
      extracting: '正在读取内挂字幕…',
      pgsSkip: '图形字幕暂不支持显示',
      networkError: '网络请求失败'
    },
    en: {
      appName: 'Quark Drive',
      loginTitle: 'Scan with the Quark app',
      loginHint: 'Open Quark Drive on your phone, scan the QR code, and confirm.',
      loginWaiting: 'Waiting for confirmation…',
      loginExpired: 'QR code expired. Please refresh.',
      refreshQr: 'Refresh QR code',
      loading: 'Loading…',
      empty: 'This folder is empty',
      back: 'Back',
      logout: 'Sign out',
      language: '中文',
      video: 'Video',
      folder: 'Folder',
      subtitle: 'Subtitle',
      resumeTitle: 'Resume playback?',
      resumeAsk: 'Last position',
      resumeYes: 'Resume',
      resumeNo: 'Start over',
      playError: 'Playback failed',
      retryProxy: 'Retry via local proxy',
      subtitles: 'Subtitles',
      subOff: 'Subtitles off',
      subSize: 'Subtitle size',
      subDelay: 'Subtitle delay',
      embedded: 'Embedded',
      external: 'External',
      noSub: 'No subtitles found',
      settings: 'Settings',
      playMode: 'Playback mode',
      modeAuto: 'Auto (direct, then proxy)',
      modeDirect: 'Direct link',
      modeProxy: 'Local proxy',
      disclaimer: 'Unofficial app, not affiliated with Quark. For your own personal files only.',
      seekHint: 'Left/Right seek, OK pause',
      extracting: 'Reading embedded subtitles…',
      pgsSkip: 'Bitmap subtitles are not rendered',
      networkError: 'Network request failed'
    }
  };

  var lang = 'zh';
  try { lang = localStorage.getItem('quarktv.lang') || 'zh'; } catch (e) {}

  function t(key) {
    var table = dict[lang] || dict.zh;
    return table[key] || dict.zh[key] || key;
  }

  function setLang(next) {
    lang = next === 'en' ? 'en' : 'zh';
    try { localStorage.setItem('quarktv.lang', lang); } catch (e) {}
  }

  function getLang() { return lang; }

  root.I18N = { t: t, setLang: setLang, getLang: getLang };
})(window);
