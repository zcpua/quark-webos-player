(function () {
  var t = I18N.t;
  var state = {
    stack: [{ fid: '0', name: '/' }],
    files: [],
    focus: 0,
    screen: 'login',
    pollTimer: null,
    play: null,
    cues: [],
    subDelay: 0,
    subSize: 42,
    overlayTimer: null,
    modePref: 'auto'
  };

  try {
    state.modePref = localStorage.getItem('quarktv.mode') || 'auto';
    state.subSize = parseInt(localStorage.getItem('quarktv.subSize') || '42', 10) || 42;
  } catch (e) {}

  function $(id) { return document.getElementById(id); }

  function api(path, options) {
    options = options || {};
    return fetch(path, {
      method: options.method || 'GET',
      headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          var err = new Error(data.error || t('networkError'));
          err.status = res.status;
          err.code = data.code;
          throw err;
        }
        return data;
      });
    });
  }

  function toast(text) {
    var el = $('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    setTimeout(function () { el.classList.add('hidden'); }, 2400);
  }

  function applyI18n() {
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = t(nodes[i].getAttribute('data-i18n'));
    }
  }

  function showScreen(name) {
    state.screen = name;
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].classList.remove('active');
    $(name + '-screen').classList.add('active');
  }

  function formatSize(n) {
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    function pad(v) { return (v < 10 ? '0' : '') + v; }
    return (h ? pad(h) + ':' : '') + pad(m) + ':' + pad(s);
  }

  function currentDir() {
    return state.stack[state.stack.length - 1];
  }

  function renderFiles() {
    var list = $('file-list');
    list.innerHTML = '';
    $('path-label').textContent = state.stack.map(function (x, index) {
      return index === 0 ? '' : x.name;
    }).join(' / ') || '/';
    if (!state.files.length) {
      var empty = document.createElement('div');
      empty.className = 'row';
      empty.textContent = t('empty');
      list.appendChild(empty);
      return;
    }
    state.files.forEach(function (file, index) {
      var row = document.createElement('div');
      row.className = 'row focusable' + (file.isVideo ? ' video' : '') + (index === state.focus ? ' focused' : '');
      row.setAttribute('data-index', String(index));
      var left = document.createElement('div');
      var tag = document.createElement('span');
      tag.className = 'tag' + (file.isVideo ? ' video' : file.isSubtitle ? ' sub' : '');
      tag.textContent = file.isDir ? t('folder') : file.isVideo ? t('video') : file.isSubtitle ? t('subtitle') : '';
      left.appendChild(tag);
      left.appendChild(document.createTextNode(file.name));
      var meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = file.isDir ? '' : formatSize(file.size);
      row.appendChild(left);
      row.appendChild(meta);
      row.onclick = function () {
        state.focus = index;
        activateFocused();
      };
      list.appendChild(row);
    });
    var focused = list.querySelector('.focused');
    if (focused && focused.scrollIntoView) focused.scrollIntoView({ block: 'nearest' });
  }

  function loadDir() {
    showScreen('browse');
    $('file-list').innerHTML = '<div class="row">' + t('loading') + '</div>';
    return api('/api/files?fid=' + encodeURIComponent(currentDir().fid)).then(function (data) {
      state.files = data.files || [];
      state.focus = 0;
      renderFiles();
    }).catch(function (err) {
      if (err.status === 401) startLogin();
      else toast(err.message);
    });
  }

  function stopPoll() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function startLogin() {
    stopPoll();
    showScreen('login');
    $('login-status').textContent = t('loading');
    api('/api/login/start', { method: 'POST' }).then(function (qr) {
      if (qr.mock) {
        return loadDir();
      }
      $('qr-img').src = qr.dataUrl;
      $('login-status').textContent = t('loginWaiting');
      state.pollTimer = setInterval(pollLogin, 2000);
    }).catch(function (err) {
      $('login-status').textContent = err.message;
    });
  }

  function pollLogin() {
    api('/api/login/poll').then(function (res) {
      if (res.state === 'confirmed') {
        stopPoll();
        loadDir();
      } else if (res.state === 'expired') {
        stopPoll();
        $('login-status').textContent = t('loginExpired');
      } else {
        $('login-status').textContent = t('loginWaiting');
      }
    }).catch(function (err) {
      $('login-status').textContent = err.message;
    });
  }

  function activateFocused() {
    var file = state.files[state.focus];
    if (!file) return;
    if (file.isDir) {
      state.stack.push({ fid: file.fid, name: file.name });
      loadDir();
      return;
    }
    if (file.isVideo) playFile(file);
  }

  function goBack() {
    if (state.screen === 'player') {
      closePlayer();
      return;
    }
    if (state.screen === 'browse' && state.stack.length > 1) {
      state.stack.pop();
      loadDir();
    }
  }

  function playFile(file) {
    showScreen('player');
    $('player-title').textContent = file.name;
    $('sub-layer').textContent = '';
    $('sub-layer').style.fontSize = state.subSize + 'px';
    api('/api/play?fid=' + encodeURIComponent(file.fid) +
      '&parent=' + encodeURIComponent(currentDir().fid) +
      '&name=' + encodeURIComponent(file.name)).then(function (info) {
      state.play = info;
      state.play.file = file;
      state.cues = [];
      var progress = info.progress && info.progress.position ? info.progress.position : 0;
      if (progress > 15) {
        $('resume-text').textContent = t('resumeAsk') + ' ' + formatTime(progress);
        $('resume-dialog').classList.remove('hidden');
        $('resume-yes').focus();
        state.pendingStart = progress;
      } else {
        beginPlayback(0);
      }
      if (info.subtitles && info.subtitles.length) {
        loadExternalSub(info.subtitles[0]);
      }
    }).catch(function (err) {
      toast(err.message);
      showScreen('browse');
    });
  }

  function playbackUrl(mode) {
    var info = state.play;
    if (!info) return '';
    var chosen = mode || state.modePref;
    if (chosen === 'auto') chosen = info.mode === 'direct' ? 'direct' : 'proxy';
    if (chosen === 'direct' && info.directUrl) return info.directUrl;
    return info.proxyPath;
  }

  function beginPlayback(startAt) {
    $('resume-dialog').classList.add('hidden');
    var video = $('video');
    var url = playbackUrl();
    video.src = url;
    video.onloadedmetadata = function () {
      if (startAt > 0 && startAt < video.duration - 5) video.currentTime = startAt;
      video.play();
    };
    video.onerror = function () {
      if (state.play && url === state.play.directUrl && state.play.proxyPath) {
        toast(t('retryProxy'));
        video.src = state.play.proxyPath;
        video.play();
        return;
      }
      toast(t('playError'));
    };
    showOverlay();
    if (state.play && /\.mkv$/i.test(state.play.name || '') && state.play.mediaId) {
      loadEmbedded(state.play.mediaId);
    }
  }

  function loadExternalSub(sub) {
    api('/api/subtitle?fid=' + encodeURIComponent(sub.fid) + '&name=' + encodeURIComponent(sub.name)).then(function (data) {
      state.cues = data.cues || [];
      state.activeSub = sub.name;
    }).catch(function (err) {
      toast(err.message);
    });
  }

  function loadEmbedded(mediaId) {
    api('/api/embedded?mediaId=' + encodeURIComponent(mediaId)).then(function (data) {
      state.embedded = data.tracks || [];
      if ((!state.cues || !state.cues.length) && state.embedded.length) {
        for (var i = 0; i < state.embedded.length; i++) {
          if (state.embedded[i].cues && state.embedded[i].cues.length) {
            state.cues = state.embedded[i].cues;
            state.activeSub = state.embedded[i].name || state.embedded[i].language || ('track ' + state.embedded[i].number);
            break;
          }
        }
      }
    }).catch(function () {});
  }

  function closePlayer() {
    var video = $('video');
    if (state.play && video.currentTime) {
      api('/api/progress', {
        method: 'POST',
        body: { fid: state.play.fid, position: video.currentTime, duration: video.duration || 0 }
      }).catch(function () {});
    }
    video.pause();
    video.removeAttribute('src');
    video.load();
    $('sub-panel').classList.add('hidden');
    showScreen('browse');
    renderFiles();
  }

  function showOverlay() {
    $('player-overlay').classList.remove('hidden');
    if (state.overlayTimer) clearTimeout(state.overlayTimer);
    state.overlayTimer = setTimeout(function () {
      if (state.screen === 'player' && $('sub-panel').classList.contains('hidden')) {
        $('player-overlay').classList.add('hidden');
      }
    }, 4000);
  }

  function updateSubtitle() {
    var video = $('video');
    var now = (video.currentTime || 0) * 1000 + state.subDelay;
    var text = '';
    for (var i = 0; i < state.cues.length; i++) {
      if (now >= state.cues[i].start && now <= state.cues[i].end) {
        text = state.cues[i].text;
        break;
      }
    }
    $('sub-layer').textContent = text;
  }

  function openSubPanel() {
    var panel = $('sub-panel');
    var box = $('sub-options');
    box.innerHTML = '';
    function addBtn(label, fn) {
      var btn = document.createElement('button');
      btn.className = 'btn focusable';
      btn.style.display = 'block';
      btn.style.width = '100%';
      btn.style.marginBottom = '10px';
      btn.textContent = label;
      btn.onclick = fn;
      box.appendChild(btn);
    }
    addBtn(t('subOff'), function () { state.cues = []; $('sub-layer').textContent = ''; });
    var info = state.play || {};
    (info.subtitles || []).forEach(function (sub) {
      addBtn(t('external') + ' · ' + sub.name, function () { loadExternalSub(sub); });
    });
    (state.embedded || []).forEach(function (track) {
      var label = t('embedded') + ' · ' + (track.name || track.language || track.codec);
      if (!track.text) label += ' (' + t('pgsSkip') + ')';
      addBtn(label, function () {
        if (track.cues) state.cues = track.cues;
      });
    });
    addBtn(t('subSize') + ' +', function () {
      state.subSize = Math.min(72, state.subSize + 4);
      $('sub-layer').style.fontSize = state.subSize + 'px';
      try { localStorage.setItem('quarktv.subSize', String(state.subSize)); } catch (e) {}
    });
    addBtn(t('subSize') + ' -', function () {
      state.subSize = Math.max(24, state.subSize - 4);
      $('sub-layer').style.fontSize = state.subSize + 'px';
    });
    addBtn(t('subDelay') + ' +0.5s', function () { state.subDelay += 500; });
    addBtn(t('subDelay') + ' -0.5s', function () { state.subDelay -= 500; });
    panel.classList.remove('hidden');
    showOverlay();
    var first = box.querySelector('button');
    if (first) first.focus();
  }

  function moveFocus(delta) {
    if (state.screen === 'browse') {
      if (!state.files.length) return;
      state.focus = Math.max(0, Math.min(state.files.length - 1, state.focus + delta));
      renderFiles();
    } else if (state.screen === 'player') {
      var video = $('video');
      if (delta < 0) video.currentTime = Math.max(0, video.currentTime - 10);
      else video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
      showOverlay();
    }
  }

  document.addEventListener('keydown', function (ev) {
    var key = ev.keyCode;
    if (key === 461 || key === 8 || key === 27) {
      ev.preventDefault();
      if (!$('sub-panel').classList.contains('hidden')) {
        $('sub-panel').classList.add('hidden');
        return;
      }
      goBack();
      return;
    }
    if (state.screen === 'browse') {
      if (key === 38) { ev.preventDefault(); moveFocus(-1); }
      else if (key === 40) { ev.preventDefault(); moveFocus(1); }
      else if (key === 13) { ev.preventDefault(); activateFocused(); }
      return;
    }
    if (state.screen === 'player') {
      var video = $('video');
      if (!$('resume-dialog').classList.contains('hidden')) return;
      if (key === 37) { ev.preventDefault(); moveFocus(-1); }
      else if (key === 39) { ev.preventDefault(); moveFocus(1); }
      else if (key === 13 || key === 415 || key === 19) {
        ev.preventDefault();
        if (video.paused) video.play(); else video.pause();
        showOverlay();
      } else if (key === 38 || key === 403 || key === 404) {
        ev.preventDefault();
        if ($('sub-panel').classList.contains('hidden')) openSubPanel();
        else $('sub-panel').classList.add('hidden');
      } else if (key === 40) {
        ev.preventDefault();
        showOverlay();
      }
    }
  });

  $('video').addEventListener('timeupdate', function () {
    var video = $('video');
    var dur = video.duration || 0;
    $('player-time').textContent = formatTime(video.currentTime) + ' / ' + formatTime(dur);
    $('time-fill').style.width = (dur ? (video.currentTime / dur * 100) : 0) + '%';
    updateSubtitle();
    if (state.play && Math.floor(video.currentTime) % 5 === 0) {
      api('/api/progress', {
        method: 'POST',
        body: { fid: state.play.fid, position: video.currentTime, duration: dur }
      }).catch(function () {});
    }
  });

  $('refresh-qr').onclick = startLogin;
  $('logout-btn').onclick = function () {
    api('/api/logout', { method: 'POST' }).then(startLogin);
  };
  $('resume-yes').onclick = function () { beginPlayback(state.pendingStart || 0); };
  $('resume-no').onclick = function () { beginPlayback(0); };
  $('settings-btn').onclick = function () {
    var next = state.modePref === 'auto' ? 'proxy' : state.modePref === 'proxy' ? 'direct' : 'auto';
    state.modePref = next;
    try { localStorage.setItem('quarktv.mode', next); } catch (e) {}
    toast(t('playMode') + ': ' + (next === 'auto' ? t('modeAuto') : next === 'proxy' ? t('modeProxy') : t('modeDirect')));
  };

  function toggleLang() {
    I18N.setLang(I18N.getLang() === 'zh' ? 'en' : 'zh');
    applyI18n();
    if (state.screen === 'browse') renderFiles();
  }
  $('lang-btn').onclick = toggleLang;
  $('lang-btn-2').onclick = toggleLang;

  applyI18n();
  api('/api/session').then(function (session) {
    if (session.loggedIn) loadDir();
    else startLogin();
  }).catch(function () {
    startLogin();
  });
})();
