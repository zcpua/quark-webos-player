(function () {
  var t = I18N.t;
  var state = {
    screen: 'login',
    pollTimer: null,
    play: null,
    overlayTimer: null,
    modePref: 'auto'
  };

  try {
    state.modePref = localStorage.getItem('quarktv.mode') || 'auto';
  } catch (e) {}

  function $(id) { return document.getElementById(id); }

  // The bootstrap page is discarded by location.replace(). Hold the Luna
  // subscription in the page that actually owns the player.
  if (window.PalmServiceBridge) {
    state.keepAlive = new PalmServiceBridge();
    state.keepAlive.onservicecallback = function () {};
    state.keepAlive.call('luna://com.quarktv.player.service/keepAlive', '{"subscribe":true}');
  }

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

  var subtitleMenu = createSubtitleMenu(api, toast, showOverlay);
  var qualityMenu = createQualityMenu(api, showOverlay, subtitleMenu);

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

  var library = createLibrary(api, state, playFile, startLogin, toast, formatTime, formatSize, toggleLang);
  function loadDir() {
    showScreen('browse');
    return library.load();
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

  function goBack() {
    if (state.screen === 'player') closePlayer();
    else if (state.screen === 'browse') library.back();
  }

  function playFile(file, resume, autoNext) {
    var request = {};
    state.playRequest = request;
    showScreen('player');
    $('play-status').textContent = t('loading');
    $('player-overlay').classList.remove('hidden');
    $('player-time').textContent = '00:00 / 00:00';
    $('time-fill').style.width = '0';
    $('player-title').textContent = library.title(file);
    api('/api/play?fid=' + encodeURIComponent(file.fid) +
      '&mode=' + encodeURIComponent(state.modePref) +
      '&parent=' + encodeURIComponent(file.parentFid || '0') +
      '&name=' + encodeURIComponent(file.name)).then(function (info) {
      if (state.playRequest !== request) return;
      state.play = info;
      info.parentFid = file.parentFid || '0';
      info.originalSize = file.size;
      var progress = info.progress && info.progress.position ? info.progress.position : 0;
      var siblings = info.episodes || [];
      info.episodeIndex = siblings.findIndex(function (item) { return item.fid === info.fid; });
      if (info.episodeIndex < 0) {
        info.episodes = [file];
        info.episodeIndex = 0;
      }
      if (autoNext) {
        beginPlayback(0);
      } else if (resume) {
        beginPlayback(info.progress && progress >= info.progress.duration * 0.99 ? 0 : progress);
      } else if (progress > 15) {
        $('play-status').textContent = '';
        $('player-overlay').classList.add('hidden');
        $('resume-text').textContent = t('resumeAsk') + ' ' + formatTime(progress);
        $('resume-dialog').classList.remove('hidden');
        $('resume-yes').focus();
        state.pendingStart = progress;
      } else {
        beginPlayback(0);
      }
    }).catch(function (err) {
      if (state.playRequest !== request) return;
      toast(err.message);
      closePlayer();
    });
  }

  function playbackUrl(info) {
    if (!info.proxyPath) return info.directUrl;
    var chosen = state.modePref;
    if (chosen === 'auto') chosen = info.mode === 'direct' ? 'direct' : 'proxy';
    if (chosen === 'direct' && info.directUrl) return info.directUrl;
    return info.proxyPath;
  }

  function beginPlayback(startAt) {
    $('resume-dialog').classList.add('hidden');
    var video = $('video');
    var info = state.play;
    var status = $('play-status');

    var pendingQuality = null;

    function start(source, url, position, message, previous) {
      clearTimeout(state.startTimer);
      pendingQuality = null;
      var direct = url === source.directUrl;
      var failed = false;
      var initialTime = 0;
      function active() {
        return state.play === info && video.onerror === onError && !failed;
      }
      function onError(err) {
        if (!active() || (err && err.name === 'AbortError')) return;
        clearTimeout(state.startTimer);
        var code = video.error && video.error.code;
        if (err && err.name === 'NotAllowedError') {
          status.textContent = t('playBlocked');
          return;
        }
        failed = true;
        var resumeAt = video.currentTime || position;
        if (direct && source.proxyPath) {
          start(source, source.proxyPath, resumeAt, 'retryProxy', previous);
          return;
        }
        if (previous) {
          toast(t('qualityError'));
          start(previous.source, previous.url, previous.position, 'loading');
          return;
        }
        var reason = { 2: 'playNetwork', 3: 'playDecode', 4: 'playSource' }[code];
        var mode = source.streaming ? 'modeStream' : direct ? 'modeDirect' : 'modeProxy';
        var errorText = t(reason || 'playError') + ' (' + t(mode) +
          ' · ' + (code || (err && err.name) || '?') + ')';
        if (!source.alternate) {
          status.textContent = errorText;
          return;
        }
        var retry = source.alternate === 'stream' ? 'retryStream' : 'retryOriginal';
        status.textContent = t(retry);
        api('/api/play?source=' + source.alternate + '&fid=' + encodeURIComponent(info.fid) +
          '&name=' + encodeURIComponent(info.name)).then(function (next) {
          if (state.play !== info) return;
          start(next, playbackUrl(next), resumeAt, retry);
        }).catch(function () {
          if (state.play === info) status.textContent = errorText;
        });
      }

      status.textContent = t(message);
      video.onerror = onError;
      subtitleMenu.bindMedia(source);
      qualityMenu.set(source, function (quality) {
        if (!active()) return;
        var request = pendingQuality = {};
        status.textContent = t('switching');
        api('/api/play?source=stream&fid=' + encodeURIComponent(info.fid) +
          '&name=' + encodeURIComponent(info.name) + '&quality=' + encodeURIComponent(quality) +
          '&previous=' + encodeURIComponent(source.mediaId)).then(function (next) {
          if (!active() || pendingQuality !== request) return;
          var at = video.currentTime || position;
          start(next, playbackUrl(next), at, 'switching',
            { source: source, url: url, position: at, paused: video.paused });
        }).catch(function () {
          if (!active() || pendingQuality !== request) return;
          pendingQuality = null;
          status.textContent = '';
          toast(t('qualityError'));
        });
      });
      video.onloadedmetadata = function () {
        if (position > 0 && position < video.duration) {
          initialTime = position;
          video.currentTime = position;
        }
      };
      video.onwaiting = function () {
        if (active()) status.textContent = t('buffering');
      };
      video.onplaying = function () {
        status.textContent = '';
      };
      video.ontimeupdate = function () {
        if (!active() || video.paused || video.seeking || video.currentTime <= initialTime) return;
        clearTimeout(state.startTimer);
        status.textContent = '';
        video.ontimeupdate = null;
        if (previous && previous.paused) video.pause();
        previous = null;
      };
      state.startTimer = setTimeout(function () {
        if (!active()) return;
        if (video.paused) return;
        if (previous || (direct && source.proxyPath) || source.alternate) onError({ name: 'Timeout' });
        else status.textContent = t('playTimeout');
      }, 20000);
      video.src = url;
      // Some players defer even metadata until play() is called.
      requestPlay(video);
    }

    start(info, playbackUrl(info), startAt, info.streaming ? 'retryStream' : 'loading');
    subtitleMenu.start(info);
    showOverlay();
  }

  function requestPlay(video) {
    var onError = video.onerror;
    if (!onError) return;
    try {
      var pending = video.play();
      if (pending && pending.catch) pending.catch(onError);
    } catch (err) {
      onError(err);
    }
  }

  function releaseVideo() {
    var video = $('video');
    if (state.play && video.currentTime) {
      api('/api/progress', {
        method: 'POST',
        body: { fid: state.play.fid, name: state.play.name, size: state.play.originalSize, parentFid: state.play.parentFid, position: video.currentTime, duration: video.duration || 0 }
      }).catch(function () {});
    }
    state.playRequest = null;
    state.play = null;
    hideOverlay();
    subtitleMenu.close();
    qualityMenu.close();
    clearTimeout(state.startTimer);
    $('resume-dialog').classList.add('hidden');
    video.onloadedmetadata = null;
    video.onplaying = null;
    video.onwaiting = null;
    video.ontimeupdate = null;
    video.onerror = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  function closePlayer() {
    releaseVideo();
    showScreen('browse');
    library.restore();
  }

  function switchEpisode(index, automatic) {
    var file = state.play && state.play.episodes[index];
    if (!file || index === state.play.episodeIndex) return;
    releaseVideo();
    playFile(file, true, automatic);
  }

  var episodes = $('episodes-panel');
  var episodeList = $('episodes-list');
  function episodesOpen() { return !episodes.classList.contains('hidden'); }
  function closeEpisodes() {
    episodes.classList.add('hidden');
    showOverlay();
  }
  $('episodes-dismiss').onclick = closeEpisodes;
  $('episodes-toggle').onclick = function () {
    var info = state.play;
    episodeList.innerHTML = '';
    info.episodes.forEach(function (file, i) {
      var option = document.createElement('button');
      option.className = 'sub-option';
      option.setAttribute('aria-pressed', String(i === info.episodeIndex));
      var title = document.createElement('span');
      title.textContent = (i + 1) + '   ' + library.title(file);
      option.appendChild(title);
      option.onclick = function () {
        if (i === info.episodeIndex) closeEpisodes();
        else switchEpisode(i, false);
      };
      episodeList.appendChild(option);
    });
    episodes.classList.remove('hidden');
    episodeList.children[info.episodeIndex].focus();
  };
  function episodeKey(key) {
    var buttons = episodeList.children;
    var i = Array.prototype.indexOf.call(buttons, document.activeElement);
    if (key === 13) (buttons[i] || $('episodes-dismiss')).click();
    if (key === 38 || key === 40) {
      buttons[Math.max(0, Math.min(buttons.length - 1, i + (key === 38 ? -1 : 1)))].focus();
    }
  }

  var menuItems = [$('episodes-toggle'), $('quality-toggle'), $('sub-toggle')];
  function menuOpen() { return !$('play-menu').classList.contains('hidden'); }
  function panelOpen() { return episodesOpen() || subtitleMenu.isOpen() || qualityMenu.isOpen(); }
  function hideMenu() {
    $('play-menu').classList.add('hidden');
    $('menu-open').hidden = false;
  }
  function hideOverlay() {
    clearTimeout(state.overlayTimer);
    hideMenu();
    episodes.classList.add('hidden');
    $('player-overlay').classList.add('hidden');
  }
  function openMenu(index) {
    if (!state.play) return;
    $('menu-open').hidden = true;
    $('play-menu').classList.remove('hidden');
    menuItems[index].focus();
    showOverlay();
  }
  $('menu-open').onclick = function () { openMenu(0); };
  menuItems.forEach(function (item) {
    item.addEventListener('click', function () {
      clearTimeout(state.overlayTimer);
      hideMenu();
      $('player-overlay').classList.add('hidden');
    });
  });

  function showOverlay() {
    if (!state.play || panelOpen() || !$('resume-dialog').classList.contains('hidden')) return;
    $('player-overlay').classList.remove('hidden');
    clearTimeout(state.overlayTimer);
    state.overlayTimer = setTimeout(hideOverlay, 4000);
  }

  function moveFocus(delta) {
    var video = $('video');
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta * 10));
    showOverlay();
  }

  var player = $('video');
  function updateControl() {
    $('play-toggle').innerHTML = '';
    library.icon($('play-toggle'), player.paused ? 'play' : 'pause');
    $('play-toggle').setAttribute('aria-label', t(player.paused ? 'play' : 'pause'));
  }
  player.addEventListener('play', updateControl);
  player.addEventListener('pause', function () {
    updateControl();
    if (state.play) $('play-status').textContent = '';
  });
  updateControl();
  player.addEventListener('ended', function () {
    if (!state.play || !player.ended) return;
    switchEpisode(state.play.episodeIndex + 1, true);
  });
  var pointer;
  $('player-screen').addEventListener('mousemove', function (ev) {
    if (pointer && Math.abs(ev.clientX - pointer.x) + Math.abs(ev.clientY - pointer.y) < 12) return;
    pointer = { x: ev.clientX, y: ev.clientY };
    showOverlay();
  });
  function togglePlayback() {
    if (!state.play || !$('resume-dialog').classList.contains('hidden')) return;
    if (episodesOpen()) closeEpisodes();
    if (subtitleMenu.isOpen()) subtitleMenu.hide();
    if (qualityMenu.isOpen()) qualityMenu.hide();
    hideMenu();
    if (player.paused) requestPlay(player); else player.pause();
    showOverlay();
  }
  $('video-hit-area').onclick = togglePlayback;
  player.onclick = togglePlayback;
  $('play-toggle').onclick = togglePlayback;
  $('timeline').onclick = function (ev) {
    var rect = this.getBoundingClientRect();
    if (player.duration) player.currentTime = player.duration * (ev.clientX - rect.left) / rect.width;
    showOverlay();
  };

  document.addEventListener('keydown', function (ev) {
    var key = ev.keyCode;
    if (key === 461 || key === 8 || key === 27) {
      ev.preventDefault();
      if (episodesOpen()) { closeEpisodes(); openMenu(0); return; }
      if (qualityMenu.isOpen()) {
        qualityMenu.hide();
        openMenu(1);
        return;
      }
      if (subtitleMenu.isOpen()) {
        subtitleMenu.hide();
        openMenu(2);
        return;
      }
      if (menuOpen()) { hideMenu(); showOverlay(); return; }
      goBack();
      return;
    }
    if (state.screen === 'browse') {
      if (key === 13 || (key >= 37 && key <= 40)) {
        ev.preventDefault();
        library.keydown(key);
      }
      return;
    }
    if (state.screen === 'login' && key >= 37 && key <= 40) {
      ev.preventDefault();
      $(key === 38 || key === 39 ? 'lang-btn' : 'refresh-qr').focus();
    }
    if (state.screen === 'player') {
      var video = $('video');
      if (!$('resume-dialog').classList.contains('hidden')) {
        if (key === 37 || key === 39) {
          ev.preventDefault();
          $(key === 37 ? 'resume-yes' : 'resume-no').focus();
        }
        return;
      }
      if (episodesOpen()) { ev.preventDefault(); episodeKey(key); return; }
      if (subtitleMenu.isOpen() || qualityMenu.isOpen()) {
        ev.preventDefault();
        if (qualityMenu.isOpen()) qualityMenu.keydown(key);
        else subtitleMenu.keydown(key);
        return;
      }
      if (menuOpen()) {
        ev.preventDefault();
        var index = Math.max(0, menuItems.indexOf(document.activeElement));
        if (key === 37 || key === 39) openMenu(Math.max(0, Math.min(menuItems.length - 1, index + (key === 37 ? -1 : 1))));
        else if (key === 13) menuItems[index].click();
        else if (key === 38 || key === 40) { hideMenu(); showOverlay(); }
        return;
      }
      if (key === 37) { ev.preventDefault(); moveFocus(-1); }
      else if (key === 39) { ev.preventDefault(); moveFocus(1); }
      else if (key === 13 || key === 415 || key === 19) {
        ev.preventDefault();
        togglePlayback();
      } else if (key === 38 || key === 403 || key === 404) {
        ev.preventDefault();
        showOverlay();
      } else if (key === 40) {
        ev.preventDefault();
        openMenu(0);
      }
    }
  });

  $('video').addEventListener('timeupdate', function () {
    var video = $('video');
    var dur = video.duration || 0;
    $('player-time').textContent = formatTime(video.currentTime) + ' / ' + formatTime(dur);
    $('time-fill').style.width = (dur ? (video.currentTime / dur * 100) : 0) + '%';
    var interval = Math.floor(video.currentTime / 5);
    if (state.play && interval > 0 && state.play.savedInterval !== interval) {
      state.play.savedInterval = interval;
      api('/api/progress', {
        method: 'POST',
        body: { fid: state.play.fid, name: state.play.name, size: state.play.originalSize, parentFid: state.play.parentFid, position: video.currentTime, duration: dur }
      }).catch(function () {});
    }
  });

  $('refresh-qr').onclick = startLogin;
  $('resume-yes').onclick = function () { beginPlayback(state.pendingStart || 0); };
  $('resume-no').onclick = function () { beginPlayback(0); };
  function toggleLang() {
    I18N.setLang(I18N.getLang() === 'zh' ? 'en' : 'zh');
    applyI18n();

  }
  $('lang-btn').onclick = toggleLang;


  applyI18n();
  api('/api/session').then(function (session) {
    if (session.loggedIn) loadDir();
    else startLogin();
  }).catch(function () {
    startLogin();
  });
})();
