function createLibrary(api, state, playFile, startLogin, toast, formatTime, formatSize, toggleLang) {
  var t = I18N.t;
  var page = 'home', stack = [], root = [], recent = [], files = [];
  var generation = 0, rows = [], active, view = 'grid', filter = false, confirmLogout = false;
  var icons = {
    drive: 'M3 6h7l2 3h9v11H3z M3 9h9',
    home: 'M3 10l9-7 9 7v10h-7v-6h-4v6H3z',
    recent: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
    settings: 'M9 3h6l.6 2.6 2.3 1.3 2.5-.6 2.4 5-2 1.7v2.4l1 2-4.6 3-2.3-1.4-2 .7L12 22H7l-.5-3-2-1.5-2 .2-1.5-5L3.5 11 4 8.5 3 6l4-2 2 1z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    play: 'M6 4l14 8-14 8z', next: 'M9 5l7 7-7 7', back: 'M20 12H4m7-7-7 7 7 7',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    list: 'M4 5h16M4 12h16M4 19h16', pause: 'M7 5v14M17 5v14',
    language: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
    logout: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5'
  };
  function $(id) { return document.getElementById(id); }
  function el(parent, tag, cls, label) {
    var node = document.createElement(tag);
    node.className = cls;
    if (label) node.textContent = label;
    parent.appendChild(node);
    return node;
  }
  function icon(parent, id) {
    var span = el(parent, 'span', 'ico ' + id);
    span.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + icons[id] + '"/></svg>';
  }
  function clock() {
    var d = new Date();
    $('clock').textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  clock();
  setInterval(clock, 15000);
  icon($('settings-btn'), 'settings');
  $('settings-btn').setAttribute('aria-label', t('settings'));
  function row() { rows.push([]); }
  function bind(node, action) {
    var index = [rows.length - 1, rows[rows.length - 1].length];
    rows[index[0]].push(node);
    node.onfocus = function () { active = index; };
    node.onclick = function () { active = index; action(); };
    return node;
  }
  function button(parent, cls, action) { return bind(el(parent, 'button', cls), action); }
  function focus(r, c) {
    var group = rows[Math.max(0, Math.min(rows.length - 1, r))];
    if (!group || !group.length) return focus(0, 0);
    var btn = group[Math.max(0, Math.min(group.length - 1, c))];
    btn.focus();
    var list = $('file-list');
    if (list && list.contains(btn)) {
      var top = btn.offsetTop, bottom = top + btn.offsetHeight;
      if (top < list.scrollTop + 8) list.scrollTop = top - 8;
      if (bottom > list.scrollTop + list.clientHeight - 8) list.scrollTop = bottom - list.clientHeight + 8;
    }
  }
  function keydown(k) {
    if (!active || !rows.length) return;
    var r = active[0], c = active[1];
    if (k === 13) rows[r][c].click();
    else if (k === 37 || k === 39) focus(r, c + (k === 37 ? -1 : 1));
    else if (k === 38 || k === 40) focus(r + (k === 38 ? -1 : 1), c);
  }
  function navigate(next) {
    generation++;
    page = next;
    stack = [];
    filter = false;
    confirmLogout = false;
    files = root;
    render();
  }
  function back() {
    if (confirmLogout) { confirmLogout = false; render([3,0]); return; }
    if (!stack.length) { navigate('home'); return; }
    generation++;
    var prior = stack.pop();
    page = prior.page;
    files = prior.files;
    filter = prior.filter;
    render(prior.focus);
  }
  function enter(file) {
    if (file.isVideo) return playFile(file);
    if (!file.isDir) return toast(t('notVideo'));
    var id = ++generation;
    stack.push({ name: file.name, files: files, page: page, focus: active, filter: filter });
    page = 'drive';
    files = null;
    filter = false;
    render();
    api('/api/files?fid=' + encodeURIComponent(file.fid)).then(function (data) {
      if (generation !== id) return;
      files = data.files;
      render();
    }).catch(function (err) {
      if (generation !== id) return;
      back();
      if (err.status === 401) startLogin(); else toast(err.message);
    });
  }
  function title(file) {
    if (!file.isVideo) return file.name;
    return file.name.replace(/\.[^.]+$/, '').replace(/[. _-]+(?:2160p|1080p|720p|WEB-DL|BluRay|HDR|x265|H\.265)\b.*/i, '').replace(/[._]+/g, ' ').trim() || file.name;
  }
  function ratio(file) { return Math.min(100, Math.round(100 * file.position / file.duration)) || 0; }
  function bar(parent, file) {
    el(el(parent, 'div', 'progress'), 'i', '').style.width = ratio(file) + '%';
  }
  function history(file) { return recent.filter(function (r) { return r.fid === file.fid; })[0]; }
  function tile(parent, file, cls) {
    var btn = button(parent, 'row ' + cls + (file.isVideo ? ' video' : ''), function () { enter(file); });
    var played = file.isVideo && history(file);
    var art = el(btn, 'div', 'art');
    if (file.isDir) el(art, 'i', 'folder');
    else if (file.isVideo) icon(art, 'play');
    else el(art, 'b', 'paper', file.isSubtitle ? 'CC' : '···');
    var copy = el(btn, 'div', 'copy');
    el(copy, 'strong', '', title(file));
    var detail = file.isDir ? t('folder') : [file.name.split('.').pop().toUpperCase(), formatSize(file.size)].filter(Boolean).join('   ·   ');
    if (played) detail = formatTime(played.position) + ' / ' + formatTime(played.duration);
    el(copy, 'small', '', detail);
    if (played) bar(copy, played);
    if (cls === 'line') {
      el(btn, 'span', 'detail', file.position ? new Date(file.updatedAt).toLocaleDateString() : file.isDir ? '' : formatSize(file.size));
      icon(btn, 'next');
    }
    btn.onfocus = (function (set) {
      return function () { set(); $('foot-meta').textContent = file.name; };
    })(btn.onfocus);
  }
  function home(main) {
    function heading(id) {
      row();
      var btn = button(main, 'section-link', function () { navigate(id); });
      el(btn, 'span', '', t(id));
      icon(btn, 'next');
    }
    heading('recent');
    row();
    var strip = el(main, 'div', 'continue-row');
    recent.slice(0, 3).forEach(function (file) {
      var btn = button(strip, 'watch', function () { playFile(file, true); });
      var meta = el(btn, 'div', 'watch-head');
      icon(meta, 'play');
      el(meta, 'small', '', file.name.split('.').pop().toUpperCase());
      el(btn, 'strong', '', title(file));
      el(btn, 'span', 'duration', formatTime(file.position) + ' / ' + formatTime(file.duration));
      bar(btn, file);
    });
    if (!recent.length) {
      var empty = button(strip, 'watch welcome', function () { navigate('drive'); });
      icon(empty, 'recent');
      el(empty, 'strong', '', t('noRecent'));
      el(empty, 'span', 'duration', t('openDrive') + '  ›');
    }
    heading('drive');
    var shortcuts = el(main, 'div', 'shortcuts');
    var items = root.filter(function (f) { return f.isDir || f.isVideo; }).slice(0, 5);
    if (items.length) row();
    items.forEach(function (f) { tile(shortcuts, f, 'shortcut'); });
    if (!items.length) el(shortcuts, 'p', 'empty', t('empty'));
  }
  function listing(main) {
    var isDrive = page === 'drive';
    var items = isDrive ? files : recent;
    if (isDrive && filter && items) items = items.filter(function (f) { return f.isDir || f.isVideo; });
    var head = el(main, 'div', 'section-head');
    row();
    icon(button(head, 'round', back), 'back');
    var label = stack.length ? stack[stack.length - 1].name : t(page);
    el(head, 'h2', '', label);
    el(head, 'small', '', items ? String(items.length) : '');
    if (isDrive) {
      var toggle = button(head, 'chip', function () { filter = !filter; render([1,1]); });
      toggle.textContent = t(filter ? 'videoFilter' : 'allFiles');
      var layout = button(head, 'round', function () { view = view === 'grid' ? 'line' : 'grid'; render([1,2]); });
      icon(layout, view === 'grid' ? 'list' : 'grid');
      layout.setAttribute('aria-label', t('layout'));
    }
    var grid = isDrive && view === 'grid';
    var list = el(main, 'div', grid ? 'file-grid' : 'file-lines');
    list.id = 'file-list';
    if (!items || !items.length) {
      var empty = el(list, 'div', 'empty');
      icon(empty, isDrive ? 'drive' : 'recent');
      el(empty, 'p', '', t(!items ? 'loading' : isDrive ? 'empty' : 'noRecent'));
      return;
    }
    items.forEach(function (file, i) {
      if (i % (grid ? 4 : 1) === 0) row();
      tile(list, file, grid ? 'card' : 'line');
    });
  }
  function settings(main) {
    var area = el(main, 'div', 'preferences');
    el(area, 'h2', '', t('settings'));
    function setting(id, label, value, action) {
      row();
      var btn = button(area, 'setting', action);
      icon(btn, id);
      el(btn, 'strong', '', t(label));
      el(btn, 'small', '', value);
      icon(btn, 'next');
    }
    var modes = ['auto','proxy','direct'];
    setting('play','playMode',t(['modeAuto','modeProxy','modeDirect'][modes.indexOf(state.modePref)]),function () {
      state.modePref = modes[(modes.indexOf(state.modePref) + 1) % 3];
      try { localStorage.setItem('quarktv.mode',state.modePref); } catch (e) {}
      render([1,0]);
    });
    setting('language','languageLabel', t('language'), function () { toggleLang(); render([2,0]); });
    setting('logout','logout',confirmLogout ? t('confirmLogout') : '',function () {
      if (!confirmLogout) { confirmLogout = true; render([3,0]); return; }
      api('/api/logout', { method: 'POST' }).then(startLogin).catch(function (err) { toast(err.message); });
    });
    el(area, 'p', '', t('disclaimer'));
  }
  function render(target) {
    rows = [];
    var main = $('library');
    var nav = $('nav');
    nav.innerHTML = main.innerHTML = '';
    $('browse-screen').className = 'screen active ' + page;
    $('foot-hint').textContent = t('navHint');
    $('foot-meta').textContent = '';
    row();
    ['home','drive','recent'].forEach(function (id) {
      var node = button(nav, page === id ? 'chosen' : '', function () { navigate(id); });
      node.textContent = t(id);
    });
    bind($('settings-btn'), function () { navigate('settings'); });
    if (page === 'home') home(main);
    else if (page === 'settings') settings(main);
    else listing(main);
    var first = target || [page === 'drive' || page === 'recent' ? Math.min(rows.length - 1, 2) : page === 'home' ? 2 : 1,0];
    focus(first[0], first[1]);
  }
  function load() {
    var id = ++generation;
    $('library').textContent = t('loading');
    return Promise.all([api('/api/files?fid=0'), api('/api/recent').catch(function () { return { files: [] }; })]).then(function (data) {
      if (id !== generation) return;
      root = data[0].files;
      recent = data[1].files;
      navigate('home');
    }).catch(function (err) {
      if (err.status === 401) startLogin();
      else { root = recent = []; navigate('home'); toast(err.message); }
    });
  }
  function restore() {
    render(active);
    var id = generation;
    api('/api/recent').then(function (data) {
      if (generation !== id || state.screen !== 'browse') return;
      recent = data.files;
      render(active);
    }).catch(function () {});
  }
  return { load: load, restore: restore, keydown: keydown, back: back, title: title, icon: icon };
}
