function createQualityMenu(api, showOverlay, subtitles) {
  var t = I18N.t;
  var panel = document.getElementById('quality-panel');
  var box = document.getElementById('quality-options');
  var toggle = document.getElementById('quality-toggle');
  var current;

  function label(id) {
    if (!id) return t('original');
    if (/^[248]k$/i.test(id)) return id.toUpperCase();
    return id === 'dolby_vision' ? 'Dolby Vision' : t(id);
  }

  function isOpen() { return !panel.classList.contains('hidden'); }

  function hide() {
    panel.classList.add('hidden');
    showOverlay();
  }

  function render() {
    box.innerHTML = '';
    var active;
    (current.qualities || []).forEach(function (quality) {
      var button = document.createElement('button');
      button.className = 'sub-option';
      var selected = current.resolution === quality.id;
      button.setAttribute('aria-pressed', String(selected));
      if (selected) active = button;
      var title = document.createElement('span');
      title.textContent = label(quality.id);
      button.appendChild(title);
      if (quality.width && quality.height) {
        var dims = document.createElement('small');
        dims.textContent = quality.width + ' × ' + quality.height;
        button.appendChild(dims);
      }
      button.onclick = function () {
        hide();
        if (!selected) current.change(quality.id);
      };
      box.appendChild(button);
    });
    if (!box.firstChild) {
      var note = document.createElement('p');
      note.textContent = t(current.qualities ? 'qualityEmpty' : 'loading');
      box.appendChild(note);
    }
    (active || box.firstChild).focus();
  }

  function open() {
    if (!current) return;
    if (subtitles.isOpen()) subtitles.hide();
    panel.classList.remove('hidden');
    showOverlay();
    render();
    if (!current.qualities) {
      var request = current;
      api('/api/qualities?fid=' + encodeURIComponent(request.fid)).then(function (data) {
        if (request !== current || !isOpen()) return;
        current.qualities = data.qualities;
        render();
      }).catch(function () {
        if (request === current && isOpen()) box.textContent = t('networkError');
      });
    }
  }

  function keydown(key) {
    var buttons = box.querySelectorAll('button');
    var index = Array.prototype.indexOf.call(buttons, document.activeElement);
    if (!buttons.length || (index < 0 && key === 13)) return hide();
    if (key === 13) buttons[index].click();
    else if (key === 38 || key === 40) {
      var next = Math.max(0, Math.min(buttons.length - 1, index + (key === 38 ? -1 : 1)));
      buttons[next].focus();
    }
  }

  toggle.onclick = function () { if (isOpen()) hide(); else open(); };
  document.getElementById('quality-dismiss').onclick = hide;
  document.getElementById('sub-toggle').addEventListener('click', function () {
    if (isOpen()) hide();
  });
  return {
    set: function (source, change) {
      current = { fid: source.fid, qualities: source.qualities, resolution: source.resolution, change: change };
      toggle.textContent = t('quality') + ' · ' + label(source.resolution);
      if (isOpen()) render();
    },
    close: function () {
      current = null;
      panel.classList.add('hidden');
      toggle.textContent = t('quality');
    },
    open: open, hide: hide, keydown: keydown, isOpen: isOpen
  };
}
