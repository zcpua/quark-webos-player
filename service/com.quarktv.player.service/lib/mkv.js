'use strict';

var subtitles = require('./subtitles');

// Minimal Matroska reader for embedded text subtitles.
// reader(offset, length) must return a Promise<Buffer>.

var ID_SEGMENT = 0x18538067;
var ID_TRACKS = 0x1654AE6B;
var ID_TRACK_ENTRY = 0xAE;
var ID_TRACK_NUMBER = 0xD7;
var ID_TRACK_TYPE = 0x83;
var ID_CODEC_ID = 0x86;
var ID_LANGUAGE = 0x22B59C;
var ID_NAME = 0x536E;
var ID_CLUSTER = 0x1F43B675;
var ID_TIMECODE = 0xE7;
var ID_SIMPLE_BLOCK = 0xA3;
var ID_BLOCK_GROUP = 0xA0;
var ID_BLOCK = 0xA1;
var ID_BLOCK_DURATION = 0x9B;
var ID_INFO = 0x1549A966;
var ID_TIMECODE_SCALE = 0x2AD7B1;

function readVint(buf, offset, keepMarker) {
  if (offset >= buf.length) return null;
  var first = buf[offset];
  if (!first) return null;
  var mask = 0x80;
  var len = 1;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || offset + len > buf.length) return null;
  var value = keepMarker ? first : (first & (mask - 1));
  for (var i = 1; i < len; i++) {
    value = (value * 256) + buf[offset + i];
  }
  return { length: len, value: value };
}

function readId(buf, offset) {
  return readVint(buf, offset, true);
}

function readSize(buf, offset) {
  var vint = readVint(buf, offset, false);
  if (!vint) return null;
  var unknown = true;
  var mask = 0x80;
  var first = buf[offset];
  var len = vint.length;
  var allOnes = (first & (mask - 1)) === (mask - 1);
  // recompute properly
  var bits = 0;
  var m = 0x80;
  while (m && (first & m) === 0) { bits++; m >>= 1; }
  var dataBits = 7 - bits;
  var max = Math.pow(2, dataBits) - 1;
  var value = first & max;
  for (var i = 1; i < len; i++) {
    if (buf[offset + i] !== 0xFF) allOnes = false;
    value = value * 256 + buf[offset + i];
    max = max * 256 + 255;
  }
  if ((first & max) === max && allOnesCheck(buf, offset, len)) {
    return { length: len, value: -1 };
  }
  return { length: len, value: value };
}

function allOnesCheck(buf, offset, len) {
  var first = buf[offset];
  var m = 0x80;
  while (m && (first & m) === 0) m >>= 1;
  if ((first & (m - 1)) !== (m - 1)) return false;
  for (var i = 1; i < len; i++) if (buf[offset + i] !== 0xFF) return false;
  return true;
}

function readUint(buf, offset, size) {
  var value = 0;
  for (var i = 0; i < size; i++) value = value * 256 + buf[offset + i];
  return value;
}

function MkvScanner(reader, fileSize) {
  this.reader = reader;
  this.fileSize = fileSize || 0;
  this.timecodeScale = 1000000;
  this.tracks = [];
  this.cuesByTrack = {};
}

MkvScanner.prototype.read = function (offset, length) {
  return this.reader(offset, length);
};

MkvScanner.prototype.scan = function () {
  var self = this;
  return this.read(0, Math.min(this.fileSize || 1024 * 1024, 1024 * 1024)).then(function (head) {
    return self.walkBuffer(head, 0, head.length, 0).then(function () {
      return {
        tracks: self.tracks,
        cuesByTrack: self.cuesByTrack
      };
    });
  });
};

// Walk top-level elements. For large files, re-read windows as we advance.
MkvScanner.prototype.walkFile = function () {
  var self = this;
  var offset = 0;
  var windowSize = 512 * 1024;
  var tracksFound = false;

  function step() {
    if (self.fileSize && offset >= self.fileSize) {
      return Promise.resolve({ tracks: self.tracks, cuesByTrack: self.cuesByTrack });
    }
    return self.read(offset, windowSize).then(function (buf) {
      if (!buf.length) return { tracks: self.tracks, cuesByTrack: self.cuesByTrack };
      return self.consumeWindow(buf, offset).then(function (consumed) {
        if (consumed <= 0) consumed = buf.length;
        offset += consumed;
        if (buf.length < windowSize) {
          return { tracks: self.tracks, cuesByTrack: self.cuesByTrack };
        }
        return step();
      });
    });
  }

  return step();
};

MkvScanner.prototype.consumeWindow = function (buf, fileOffset) {
  // Parse as many complete top-level elements as fit in this buffer.
  var self = this;
  var pos = 0;
  function next() {
    if (pos >= buf.length) return Promise.resolve(pos);
    var id = readId(buf, pos);
    if (!id) return Promise.resolve(pos > 0 ? pos : 0);
    var size = readSize(buf, pos + id.length);
    if (!size) return Promise.resolve(pos > 0 ? pos : 0);
    var header = id.length + size.length;
    var dataStart = pos + header;
    var dataSize = size.value;
    if (id.value === ID_SEGMENT) {
      pos = dataStart;
      return next();
    }
    if (dataSize < 0) {
      // unknown size: treat rest of buffer as payload start
      dataSize = buf.length - dataStart;
    }
    if (dataStart + dataSize > buf.length) {
      // element spans beyond this window; if we already consumed something, return
      if (pos > 0) return Promise.resolve(pos);
      // need a larger read for this element
      return self.read(fileOffset + pos, header + Math.min(dataSize, 2 * 1024 * 1024)).then(function (big) {
        return self.handleElement(id.value, big, header, dataSize, fileOffset + pos).then(function () {
          return header + dataSize;
        });
      });
    }
    return self.handleElement(id.value, buf, dataStart, dataSize, fileOffset + pos).then(function () {
      pos = dataStart + dataSize;
      return next();
    });
  }
  return next();
};

MkvScanner.prototype.handleElement = function (id, buf, dataStart, dataSize, fileOffset) {
  if (id === ID_TRACKS) {
    this.parseTracks(buf, dataStart, dataStart + dataSize);
    return Promise.resolve();
  }
  if (id === ID_INFO) {
    this.parseInfo(buf, dataStart, dataStart + dataSize);
    return Promise.resolve();
  }
  if (id === ID_CLUSTER) {
    this.parseCluster(buf, dataStart, dataStart + dataSize);
    return Promise.resolve();
  }
  return Promise.resolve();
};

MkvScanner.prototype.parseInfo = function (buf, start, end) {
  var pos = start;
  while (pos < end) {
    var id = readId(buf, pos);
    if (!id) break;
    var size = readSize(buf, pos + id.length);
    if (!size || size.value < 0) break;
    var data = pos + id.length + size.length;
    if (id.value === ID_TIMECODE_SCALE) this.timecodeScale = readUint(buf, data, size.value);
    pos = data + size.value;
  }
};

MkvScanner.prototype.parseTracks = function (buf, start, end) {
  var pos = start;
  while (pos < end) {
    var id = readId(buf, pos);
    if (!id) break;
    var size = readSize(buf, pos + id.length);
    if (!size || size.value < 0) break;
    var data = pos + id.length + size.length;
    if (id.value === ID_TRACK_ENTRY) this.parseTrackEntry(buf, data, data + size.value);
    pos = data + size.value;
  }
};

MkvScanner.prototype.parseTrackEntry = function (buf, start, end) {
  var track = { number: 0, type: 0, codec: '', language: '', name: '' };
  var pos = start;
  while (pos < end) {
    var id = readId(buf, pos);
    if (!id) break;
    var size = readSize(buf, pos + id.length);
    if (!size || size.value < 0) break;
    var data = pos + id.length + size.length;
    if (data + size.value > buf.length) break;
    if (id.value === ID_TRACK_NUMBER) track.number = readUint(buf, data, size.value);
    else if (id.value === ID_TRACK_TYPE) track.type = readUint(buf, data, size.value);
    else if (id.value === ID_CODEC_ID) track.codec = buf.slice(data, data + size.value).toString('utf8');
    else if (id.value === ID_LANGUAGE) track.language = buf.slice(data, data + size.value).toString('utf8');
    else if (id.value === ID_NAME) track.name = buf.slice(data, data + size.value).toString('utf8');
    pos = data + size.value;
  }
  if (track.type === 0x11) {
    track.text = /^S_TEXT\//.test(track.codec);
    track.pgs = track.codec.indexOf('PGS') >= 0 || track.codec.indexOf('HDMV') >= 0;
    this.tracks.push(track);
    this.cuesByTrack[track.number] = [];
  }
};

MkvScanner.prototype.parseCluster = function (buf, start, end) {
  var clusterTime = 0;
  var pos = start;
  var blocks = [];
  while (pos < end && pos < buf.length) {
    var id = readId(buf, pos);
    if (!id) break;
    var size = readSize(buf, pos + id.length);
    if (!size || size.value < 0) break;
    var data = pos + id.length + size.length;
    if (data + size.value > buf.length) break;
    if (id.value === ID_TIMECODE) clusterTime = readUint(buf, data, size.value);
    else if (id.value === ID_SIMPLE_BLOCK) blocks.push({ data: data, size: size.value, duration: 0 });
    else if (id.value === ID_BLOCK_GROUP) this.collectBlockGroup(buf, data, data + size.value, blocks);
    pos = data + size.value;
  }
  for (var i = 0; i < blocks.length; i++) {
    this.consumeBlock(buf, blocks[i], clusterTime);
  }
};

MkvScanner.prototype.collectBlockGroup = function (buf, start, end, blocks) {
  var pos = start;
  var block = null;
  var duration = 0;
  while (pos < end) {
    var id = readId(buf, pos);
    if (!id) break;
    var size = readSize(buf, pos + id.length);
    if (!size || size.value < 0) break;
    var data = pos + id.length + size.length;
    if (id.value === ID_BLOCK) block = { data: data, size: size.value, duration: 0 };
    else if (id.value === ID_BLOCK_DURATION) duration = readUint(buf, data, size.value);
    pos = data + size.value;
  }
  if (block) {
    block.duration = duration;
    blocks.push(block);
  }
};

MkvScanner.prototype.consumeBlock = function (buf, block, clusterTime) {
  var trackVint = readVint(buf, block.data, false);
  if (!trackVint) return;
  var trackNumber = trackVint.value;
  if (!this.cuesByTrack[trackNumber]) return;
  var track = null;
  for (var i = 0; i < this.tracks.length; i++) {
    if (this.tracks[i].number === trackNumber) track = this.tracks[i];
  }
  if (!track || !track.text) return;
  var rel = buf.readInt16BE(block.data + trackVint.length);
  var text = blockText(track, buf, block, trackVint.length);
  if (!text) return;
  var startMs = Math.round((clusterTime + rel) * this.timecodeScale / 1000000);
  var durMs = block.duration ? Math.round(block.duration * this.timecodeScale / 1000000) : 3000;
  this.cuesByTrack[trackNumber].push({
    start: startMs,
    end: startMs + durMs,
    text: text
  });
};

function extractTextSubtitles(reader, fileSize) {
  var scanner = new MkvScanner(reader, fileSize);
  return scanner.walkFile().then(function (result) {
    var tracks = [];
    for (var i = 0; i < result.tracks.length; i++) {
      var t = result.tracks[i];
      tracks.push({
        number: t.number,
        codec: t.codec,
        language: t.language,
        name: t.name,
        text: !!t.text,
        pgs: !!t.pgs,
        cues: t.text ? (result.cuesByTrack[t.number] || []) : []
      });
    }
    return tracks;
  });
}

function blockText(track, buf, block, trackLength) {
  var payloadStart = block.data + trackLength + 3;
  var payload = buf.slice(payloadStart, block.data + block.size);
  var text = payload.toString('utf8');
  if (track.codec.indexOf('ASS') >= 0 || track.codec.indexOf('SSA') >= 0) {
    // Matroska ASS: ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text
    var parts = text.split(',');
    if (parts.length >= 9) text = parts.slice(8).join(',');
  }
  return subtitles.cleanText(text);
}

// SeekHead/Cues offsets are relative to Segment data. CueRelativePosition
// is relative to Cluster data, excluding its variable-length header.
var ID_SEEK_HEAD = 0x114D9B74;
var ID_CUES = 0x1C53BB6B;

function elements(buf, start, end, visit) {
  end = Math.min(end, buf.length);
  while (start < end) {
    var id = readId(buf, start);
    if (!id) break;
    var size = readSize(buf, start + id.length);
    if (!size) break;
    var data = start + id.length + size.length;
    var next = size.value < 0 ? end : data + size.value;
    if (next > end && id.value !== ID_SEGMENT) break;
    if (visit(id.value, data, Math.min(next, end)) === false) break;
    start = next;
  }
}

function fields(buf, start, end) {
  var values = {};
  elements(buf, start, end, function (id, data, next) {
    if (next - data <= 8) values[id] = readUint(buf, data, next - data);
  });
  return values;
}

function readCueIndex(buf, start, end, segment, scanner) {
  var scale = scanner.timecodeScale / 1000000;
  elements(buf, start, end, function (id, data, next) {
    if (id !== 0xBB) return; // CuePoint
    var time = fields(buf, data, next)[0xB3];
    if (time == null) return;
    elements(buf, data, next, function (child, from, to) {
      if (child !== 0xB7) return; // CueTrackPositions
      var pos = fields(buf, from, to);
      var list = scanner.cuesByTrack[pos[0xF7]];
      if (!list || pos[0xF1] == null || pos[0xF0] == null) return;
      list.push({
        start: Math.round(time * scale),
        end: Math.round((time + (pos[0xB2] || 0)) * scale),
        offset: segment + pos[0xF1] + pos[0xF0]
      });
    });
  });
}

async function openSubtitles(reader, fileSize) {
  if (fileSize && fileSize <= 4 * 1024 * 1024) {
    return { tracks: await extractTextSubtitles(reader, fileSize) };
  }
  var scanner = new MkvScanner(reader, fileSize);
  var head = await reader(0, 128 * 1024);
  var segment, cuesOffset;
  elements(head, 0, head.length, function (id, data, next) {
    if (id !== ID_SEGMENT) return;
    segment = data;
    elements(head, data, next, function (child, from, to) {
      if (child === ID_INFO) scanner.parseInfo(head, from, to);
      if (child === ID_TRACKS) scanner.parseTracks(head, from, to);
      if (child === ID_SEEK_HEAD) {
        elements(head, from, to, function (entry, a, b) {
          if (entry !== 0x4DBB) return;
          var seek = fields(head, a, b);
          if (seek[0x53AB] === ID_CUES) cuesOffset = segment + seek[0x53AC];
        });
      }
      if (child === ID_CLUSTER) return false;
    });
  });
  if (cuesOffset && scanner.tracks.some(function (track) { return track.text; })) {
    var prefix = await reader(cuesOffset, 12);
    var size = readSize(prefix, 4);
    if (prefix.length >= 5 && prefix.readUInt32BE(0) === ID_CUES && size && size.value > 0 && size.value <= 8 * 1024 * 1024) {
      var cues = await reader(cuesOffset + 4 + size.length, size.value);
      readCueIndex(cues, 0, cues.length, segment, scanner);
    }
  }
  scanner.tracks.forEach(function (track) {
    track.indexed = scanner.cuesByTrack[track.number].length > 0;
  });
  return {
    tracks: scanner.tracks,
    read: async function (number, from, until) {
      var track = scanner.tracks.filter(function (item) { return item.number === number; })[0];
      if (!track || !track.text || !track.indexed) throw new Error('no indexed text track');
      var entries = scanner.cuesByTrack[number].filter(function (cue) {
        return cue.start < until && (cue.end > cue.start ? cue.end : cue.start + 10000) >= from;
      });
      var out = [];
      // Bound parallel requests so subtitle prefetch cannot starve the player.
      for (var i = 0; i < entries.length; i += 3) {
        var batch = await Promise.all(entries.slice(i, i + 3).map(function (cue) {
          return readCue(reader, cue, track, scanner);
        }));
        out = out.concat(batch.filter(Boolean));
      }
      return out;
    }
  };
}

async function readCue(reader, cue, track, scanner) {
  if (cue.cached) return cue.cached;
  var buf = await reader(cue.offset, 4096);
  // Cluster ID (4 bytes) + EBML size (1..8). Validate the block and
  // track number to avoid a second network round trip per subtitle.
  for (var i = 5; i <= 12; i++) {
    var id = buf[i];
    if (id !== ID_BLOCK_GROUP && id !== ID_SIMPLE_BLOCK) continue;
    var size = readSize(buf, i + 1);
    if (!size || size.value <= 0) continue;
    var data = i + 1 + size.length;
    if (data + size.value > buf.length) continue;
    var blocks = [];
    if (id === ID_BLOCK_GROUP) scanner.collectBlockGroup(buf, data, data + size.value, blocks);
    else blocks.push({ data: data, size: size.value });
    var block = blocks[0];
    if (!block) continue;
    var n = readVint(buf, block.data, false);
    if (!n || n.value !== track.number || block.size < n.length + 3) continue;
    var text = blockText(track, buf, block, n.length);
    var duration = block.duration ? Math.round(block.duration * scanner.timecodeScale / 1000000) : 3000;
    cue.cached = { start: cue.start, end: cue.end > cue.start ? cue.end : cue.start + duration, text: text };
    return cue.cached;
  }
  return null;
}

module.exports = {
  openSubtitles: openSubtitles,
  extractTextSubtitles: extractTextSubtitles,
  MkvScanner: MkvScanner,
  readVint: readVint
};
