// The selected subtitle source is independent of the active video rendition.
function createSubtitleMenu(api, toast, showOverlay) {
  var t = I18N.t;
  function $(id) { return document.getElementById(id); }
  var video = $('video');
  var panel = $('sub-panel');
  var layer = $('sub-layer');
  var lines = [$('sub-primary'), $('sub-secondary')];
  var tabs = [$('tab-primary'), $('tab-secondary')];
  var box = $('sub-options');
  var session = null;
  var size = 42;
  var delay = 0;
  try { size = Number(localStorage.getItem('quarktv.subSize')) || size; } catch (e) {}

  function trackLabel(track) {
    var name = track.name || '';
    var lang = track.language || 'eng';
    var zh = I18N.getLang() === 'zh';
    if (/simplified|chs|简体/i.test(name)) return zh ? '简体中文' : 'Chinese (Simplified)';
    if (/traditional|cht|繁体/i.test(name)) {
      var region = /hong kong/i.test(name) ? (zh ? '（香港）' : ' · HK') :
        /taiwan/i.test(name) ? (zh ? '（台湾）' : ' · TW') : '';
      return (zh ? '繁体中文' : 'Chinese (Traditional)') + region;
    }
    var langs = zh ? { eng: '英语', chi: '中文', zho: '中文', jpn: '日语', kor: '韩语' } :
      { eng: 'English', chi: 'Chinese', zho: 'Chinese', jpn: 'Japanese', kor: 'Korean' };
    var label = langs[lang] || lang;
    return name && name !== label ? label + ' · ' + name : label;
  }

  function supported(track) {
    return track.text && (track.indexed || (track.cues && track.cues.length));
  }

  function currentMs() {
    return Math.max(0, Math.round(video.currentTime * 1000) - delay);
  }

  function update() {
    if (!session) return;
    var now = currentMs();
    for (var slot = 0; slot < 2; slot++) {
      var text = activeText(session.selected[slot], now);
      if (lines[slot].textContent !== text) lines[slot].textContent = text;
    }
  }

  function activeText(selected, now) {
    var text = '';
    if (selected) {
      if (selected.track && selected.track.indexed && !selected.loading &&
          (now < selected.from || now >= selected.until - 8000) && Date.now() >= selected.retryAt) {
        loadWindow(selected, Math.max(0, now - 1500));
      }
      for (var i = 0; i < selected.cues.length; i++) {
        var cue = selected.cues[i];
        if (now >= cue.start && now < cue.end) { text = cue.text; break; }
      }
    }
    return text;
  }

  function loadWindow(selected, from) {
    selected.loading = true;
    api(session.path + '&track=' + selected.track.number + '&from=' + from).then(function (data) {
      if (!session || session.selected.indexOf(selected) < 0) return;
      selected.loading = false;
      selected.cues = data.cues;
      selected.from = data.from;
      selected.until = data.until;
      update();
    }).catch(function () {
      if (!session || session.selected.indexOf(selected) < 0) return;
      selected.loading = false;
      if (!selected.retryAt) toast(t('subError'));
      selected.retryAt = Date.now() + 5000;
    });
  }

  function select(slot, key, remember) {
    var item = session.options.filter(function (option) {
      return option.key === key && !option.disabled;
    })[0];
    var selected = item && {
      track: item.track, label: item.label, cues: item.track && item.track.cues || [],
      from: 0, until: 0, retryAt: 0
    };
    session.selected[slot] = selected;
    session.keys[slot] = item ? key : 'off';
    if (remember) {
      try { localStorage.setItem(session.storageKeys[slot], session.keys[slot]); } catch (e) {}
    }
    var labels = session.selected.map(function (s) { return s && s.label; });
    $('sub-current').textContent = labels.filter(Boolean).join(' + ') || t('off');
    if (item && item.external) {
      var sub = item.external;
      api('/api/subtitle?fid=' + encodeURIComponent(sub.fid) + '&name=' + encodeURIComponent(sub.name)).then(function (data) {
        if (!session || session.selected[slot] !== selected) return;
        selected.cues = data.cues || [];
        update();
      }).catch(function () {
        if (session && session.selected[slot] === selected) toast(t('subError'));
      });
    }
    update();
  }

  function start(info) {
    close();
    delay = 0;
    var storageKey = 'quarktv.subtitle.' + info.fid;
    var current = session = {
      keys: ['', ''], selected: [null, null], slot: 0,
      storageKeys: [storageKey, storageKey + '.secondary'],
      path: '/api/embedded?mediaId=' + encodeURIComponent(info.mediaId),
      options: (info.subtitles || []).map(function (sub) {
        return { key: 'ext-' + sub.fid, label: sub.name, external: sub };
      })
    };
    function restore() {
      if (current !== session) return;
      current.loading = false;
      var available = current.options.filter(function (o) { return !o.disabled; });
      var saved = ['', ''];
      try { saved = current.storageKeys.map(function (key) { return localStorage.getItem(key); }); } catch (e) {}
      if (!current.keys[0]) {
        var preferred = available.filter(function (o) { return o.key === saved[0]; })[0] ||
          available.filter(function (o) { return o.external; })[0] ||
          available.filter(function (o) { return /简体|simplified/i.test(o.label); })[0] ||
          available.filter(function (o) { return /中文|Chinese/i.test(o.label); })[0] || available[0];
        var primary = saved[0] === 'off' || !preferred ? 'off' : preferred.key;
        select(0, primary === current.keys[1] ? 'off' : primary);
      }
      if (!current.keys[1]) select(1, saved[1] === current.keys[0] ? 'off' : saved[1]);
      if (isOpen()) render();
    }
    if (info.mediaId && /\.mkv$/i.test(info.name)) {
      current.loading = true;
      api(current.path).then(function (data) {
        if (current !== session) return;
        (data.tracks || []).forEach(function (track) {
          current.options.push({
            key: 'track-' + track.number, label: trackLabel(track), track: track,
            disabled: !supported(track)
          });
        });
        restore();
      }).catch(function () {
        current.error = true;
        restore();
      });
    } else {
      restore();
    }
  }

  function bindMedia(info) {
    if (!session || !info.mediaId) return;
    session.path = '/api/embedded?mediaId=' + encodeURIComponent(info.mediaId);
  }

  function isOpen() { return !panel.classList.contains('hidden'); }

  function adjust(kind, delta) {
    if (kind === 'size') {
      size = Math.max(24, Math.min(72, size + delta * 4));
      try { localStorage.setItem('quarktv.subSize', String(size)); } catch (e) {}
    } else {
      delay += delta * 500;
    }
    layer.style.fontSize = size + 'px';
    $('sub-size').textContent = t('subSize') + '  ' + size;
    $('sub-delay').textContent = t('subDelay') + '  ' + (delay > 0 ? '+' : '') + (delay / 1000).toFixed(1) + ' s';
    update();
  }

  function render() {
    box.innerHTML = '';
    var slot = session.slot;
    var other = 1 - slot;
    tabs.forEach(function (tab, i) {
      tab.setAttribute('aria-pressed', String(i === slot));
      tab.querySelector('small').textContent = session.selected[i] ? session.selected[i].label : t('off');
    });
    var active;
    function option(key, label, hint, disabled) {
      var btn = document.createElement('button');
      btn.className = 'sub-option';
      btn.disabled = !!disabled;
      var picked = key === (session.keys[slot] || 'off');
      btn.setAttribute('aria-pressed', String(picked));
      if (picked) active = btn;
      var title = document.createElement('span');
      title.textContent = label;
      btn.appendChild(title);
      var meta = document.createElement('small');
      meta.textContent = hint;
      btn.appendChild(meta);
      btn.onclick = function () { select(slot, key, true); hide(); };
      box.appendChild(btn);
    }
    option('off', t(slot ? 'secondaryOff' : 'primaryOff'), '');
    session.options.forEach(function (item) {
      var hint = item.external ? t('external') : t('embedded') + ' ' + item.track.number;
      if (item.disabled) hint = item.track.text ? t('noIndex') : t('pgsSkip');
      var inUse = item.key === session.keys[other];
      if (inUse) hint = t(other ? 'secondary' : 'primary') + ' ✓';
      option(item.key, item.label, hint, item.disabled || inUse);
    });
    $('sub-note').textContent = session.loading ? t('extracting') : session.error ? t('subError') :
      session.options.length ? '' : t('noSub');
    adjust('size', 0);
    (active || box.firstChild).focus();
  }

  function open() {
    if (!session) return;
    panel.classList.remove('hidden');
    showOverlay();
    render();
  }

  function hide() {
    panel.classList.add('hidden');
    showOverlay();
  }

  function close() {
    session = null;
    panel.classList.add('hidden');
    lines.forEach(function (line) { line.textContent = ''; });
    $('sub-current').textContent = t('off');
  }

  function keydown(key) {
    var buttons = panel.querySelectorAll('button:not(:disabled)');
    var i = Array.prototype.indexOf.call(buttons, document.activeElement);
    if (i < 0) i = 0;
    if (key === 13) buttons[i].click();
    else if (key === 403 || key === 404) hide();
    else if (key >= 37 && key <= 40) {
      var step = key === 38 || key === 37 ? -1 : 1;
      if (key === 37 || key === 39) {
        var kind = buttons[i].getAttribute('data-adjust');
        if (kind) return adjust(kind, step);
        return tabs[key === 37 ? 0 : 1].click();
      }
      buttons[Math.max(0, Math.min(buttons.length - 1, i + step))].focus();
    }
  }

  layer.style.fontSize = size + 'px';
  $('sub-toggle').onclick = function () { if (isOpen()) hide(); else open(); };
  $('sub-dismiss').onclick = hide;
  tabs.forEach(function (tab, i) {
    tab.onclick = function () { session.slot = i; render(); };
  });
  var adjusters = panel.querySelectorAll('[data-adjust]');
  for (var i = 0; i < adjusters.length; i++) {
    adjusters[i].onclick = function () { adjust(this.getAttribute('data-adjust'), Number(this.value)); };
  }
  video.addEventListener('timeupdate', update);
  video.addEventListener('seeked', update);
  video.addEventListener('click', showOverlay);
  video.addEventListener('mousemove', showOverlay);
  return { start: start, bindMedia: bindMedia, close: close, isOpen: isOpen, open: open, hide: hide, keydown: keydown };
}
