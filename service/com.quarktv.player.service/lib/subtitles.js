'use strict';

var encoding = require('./encoding');

var VIDEO_EXT = {
  mp4: 1, mkv: 1, avi: 1, mov: 1, wmv: 1, flv: 1, ts: 1, m2ts: 1, mts: 1,
  webm: 1, mpg: 1, mpeg: 1, m4v: 1, '3gp': 1, rmvb: 1, rm: 1, f4v: 1, iso: 1
};

var SUB_EXT = { srt: 1, vtt: 1, ass: 1, ssa: 1 };

var ZH_HINTS = ['zh', 'chs', 'cht', 'chi', 'cn', 'sc', 'tc', 'zh-cn', 'zh-tw', 'zh-hk', 'gb', 'big5', '简', '繁', '中文', '中字', '简体', '繁体'];

function extOf(name) {
  var m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

function baseName(name) {
  return String(name || '').replace(/\.[^.]+$/, '');
}

function isVideo(name) {
  return !!VIDEO_EXT[extOf(name)];
}

function isSubtitle(name) {
  return !!SUB_EXT[extOf(name)];
}

function normalize(name) {
  return String(name || '').toLowerCase();
}

function scoreSubtitle(videoName, subName) {
  if (!isSubtitle(subName)) return -1;
  var videoBase = normalize(baseName(videoName));
  var subBase = normalize(baseName(subName));
  if (subBase === videoBase) return 80;
  if (subBase.indexOf(videoBase) === 0) {
    var rest = subBase.slice(videoBase.length).replace(/^[.\-_ ]+/, '');
    var score = 60;
    for (var i = 0; i < ZH_HINTS.length; i++) {
      if (rest.indexOf(ZH_HINTS[i]) >= 0) score += 40;
    }
    return score;
  }
  return -1;
}

function pickSubtitles(videoName, files) {
  var matched = [];
  for (var i = 0; i < files.length; i++) {
    var file = files[i];
    var name = file.filename || file.name || '';
    var score = scoreSubtitle(videoName, name);
    if (score >= 0) {
      matched.push({
        fid: file.fid,
        name: name,
        score: score,
        ext: extOf(name)
      });
    }
  }
  matched.sort(function (a, b) { return b.score - a.score; });
  return matched;
}

function pad(n, w) {
  var s = String(n);
  while (s.length < w) s = '0' + s;
  return s;
}

function parseTimestamp(text) {
  var m = /(\d+):(\d{2}):(\d{2})[.,](\d{1,3})/.exec(text);
  if (!m) {
    m = /(\d+):(\d{2})[.,](\d{1,3})/.exec(text);
    if (!m) return 0;
    return (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) * 1000 + parseInt((m[3] + '00').slice(0, 3), 10);
  }
  var ms = (m[4] + '00').slice(0, 3);
  return ((parseInt(m[1], 10) * 3600) + (parseInt(m[2], 10) * 60) + parseInt(m[3], 10)) * 1000 + parseInt(ms, 10);
}

function cleanText(text) {
  return String(text || '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\N/gi, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\r/g, '')
    .trim();
}

function parseSrtOrVtt(text) {
  var lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  var cues = [];
  var i = 0;
  while (i < lines.length) {
    var line = lines[i];
    if (!line || /^WEBVTT/.test(line) || /^NOTE/.test(line) || /^\d+$/.test(line.trim())) {
      i++;
      continue;
    }
    if (line.indexOf('-->') >= 0) {
      var parts = line.split('-->');
      var start = parseTimestamp(parts[0]);
      var end = parseTimestamp(parts[1] || '');
      i++;
      var body = [];
      while (i < lines.length && lines[i].trim() !== '') {
        body.push(lines[i]);
        i++;
      }
      var cueText = cleanText(body.join('\n'));
      if (cueText) cues.push({ start: start, end: end || start + 2000, text: cueText });
      continue;
    }
    i++;
  }
  return cues;
}

function parseAss(text) {
  var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  var format = null;
  var cues = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (/^Format:/i.test(line) && !format) {
      var fields = line.slice(7).split(',');
      var lower = [];
      for (var f = 0; f < fields.length; f++) lower.push(fields[f].trim().toLowerCase());
      if (lower.indexOf('text') >= 0) format = lower;
    } else if (/^Dialogue:/i.test(line) && format) {
      var parts = line.slice(9).split(',');
      var textIndex = format.indexOf('text');
      var payload = parts.slice(textIndex).join(',');
      var start = parseTimestamp(parts[format.indexOf('start')] || '');
      var end = parseTimestamp(parts[format.indexOf('end')] || '');
      var cueText = cleanText(payload);
      if (cueText) cues.push({ start: start, end: end || start + 2000, text: cueText });
    }
  }
  return cues;
}

function parseSubtitleBuffer(buf, name) {
  var text = encoding.decodeSubtitle(buf);
  var ext = extOf(name);
  var cues = (ext === 'ass' || ext === 'ssa') ? parseAss(text) : parseSrtOrVtt(text);
  return { text: text, cues: cues, encodingGuess: encoding.isUtf8(buf) ? 'utf-8' : 'gbk' };
}

function cuesToVtt(cues) {
  var out = ['WEBVTT', ''];
  for (var i = 0; i < cues.length; i++) {
    var c = cues[i];
    out.push(formatVttTime(c.start) + ' --> ' + formatVttTime(c.end));
    out.push(c.text);
    out.push('');
  }
  return out.join('\n');
}

function formatVttTime(ms) {
  if (ms < 0) ms = 0;
  var h = Math.floor(ms / 3600000);
  var m = Math.floor((ms % 3600000) / 60000);
  var s = Math.floor((ms % 60000) / 1000);
  var milli = ms % 1000;
  return pad(h, 2) + ':' + pad(m, 2) + ':' + pad(s, 2) + '.' + pad(milli, 3);
}

module.exports = {
  extOf: extOf,
  baseName: baseName,
  isVideo: isVideo,
  isSubtitle: isSubtitle,
  pickSubtitles: pickSubtitles,
  parseSubtitleBuffer: parseSubtitleBuffer,
  parseSrtOrVtt: parseSrtOrVtt,
  parseAss: parseAss,
  cuesToVtt: cuesToVtt,
  cleanText: cleanText
};
