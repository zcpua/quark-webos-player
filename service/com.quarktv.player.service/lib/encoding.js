'use strict';

var fs = require('fs');
var path = require('path');

var table = null;

function loadTable() {
  if (table) return table;
  var buf = fs.readFileSync(path.join(__dirname, 'gbk-table.bin'));
  table = buf;
  return table;
}

function gbkIndex(b1, b2) {
  if (b1 < 0x81 || b1 > 0xFE) return -1;
  var off;
  if (b2 >= 0x40 && b2 <= 0x7E) off = b2 - 0x40;
  else if (b2 >= 0x80 && b2 <= 0xFE) off = b2 - 0x41;
  else return -1;
  return (b1 - 0x81) * 190 + off;
}

function decodeGbk(buf) {
  var tab = loadTable();
  var out = '';
  for (var i = 0; i < buf.length; i++) {
    var b = buf[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
      continue;
    }
    if (i + 1 >= buf.length) {
      out += '\uFFFD';
      break;
    }
    var idx = gbkIndex(b, buf[i + 1]);
    if (idx < 0) {
      out += '\uFFFD';
      continue;
    }
    var cp = tab[idx * 2] | (tab[idx * 2 + 1] << 8);
    out += String.fromCharCode(cp);
    i++;
  }
  return out;
}

function isUtf8(buf) {
  var i = 0;
  while (i < buf.length) {
    var b = buf[i];
    var n = 0;
    if (b < 0x80) { i++; continue; }
    if ((b & 0xE0) === 0xC0) n = 1;
    else if ((b & 0xF0) === 0xE0) n = 2;
    else if ((b & 0xF8) === 0xF0) n = 3;
    else return false;
    if (i + n >= buf.length) return false;
    for (var k = 1; k <= n; k++) {
      if ((buf[i + k] & 0xC0) !== 0x80) return false;
    }
    i += n + 1;
  }
  return true;
}

function decodeUtf16(buf, le) {
  var out = '';
  for (var i = 0; i + 1 < buf.length; i += 2) {
    var cp = le ? (buf[i] | (buf[i + 1] << 8)) : ((buf[i] << 8) | buf[i + 1]);
    out += String.fromCharCode(cp);
  }
  return out;
}

function decodeSubtitle(buf) {
  if (!buf || !buf.length) return '';
  if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
    return buf.slice(3).toString('utf8');
  }
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) {
    return decodeUtf16(buf.slice(2), true);
  }
  if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) {
    return decodeUtf16(buf.slice(2), false);
  }
  if (isUtf8(buf)) return buf.toString('utf8');
  return decodeGbk(buf);
}

module.exports = {
  decodeGbk: decodeGbk,
  decodeSubtitle: decodeSubtitle,
  isUtf8: isUtf8
};
