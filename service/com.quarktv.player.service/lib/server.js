'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var urlLib = require('url');
var querystring = require('querystring');
var QuarkClient = require('./quark');
var storeLib = require('./store');
var subtitles = require('./subtitles');
var formats = require('./formats');
var fileExt = formats.extension;
var proxy = require('./proxy');
var mkv = require('./mkv');

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8'
};

function sendJson(res, status, obj) {
  var body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    req.on('data', function (c) { chunks.push(c); });
    req.on('end', function () {
      var raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

function createApp(options) {
  options = options || {};
  var store = options.store || new storeLib.Store(options.dataDir);
  var client = options.client || new QuarkClient(store, options.quarkConfig);
  var wwwDir = options.wwwDir || path.join(__dirname, '..', 'www');
  var media = Object.create(null);
  var mediaSeq = 1;
  var mock = !!options.mock;

  function rememberMedia(info) {
    var id = String(mediaSeq++);
    // Each open MKV can keep its seek index and cached subtitle blocks.
    delete media[mediaSeq - 9];
    media[id] = info;
    return id;
  }

  function mediaPath(id, name) {
    var base = (server && server.publicBase) || '';
    var ext = fileExt(name);
    return base + '/media/' + id + (ext ? '.' + ext : '');
  }

  function serveStatic(req, res, pathname) {
    var rel = pathname === '/' ? '/index.html' : pathname;
    rel = decodeURIComponent(rel.split('?')[0]);
    if (rel.indexOf('..') >= 0) {
      res.writeHead(400); res.end('bad path'); return;
    }
    var file = path.join(wwwDir, rel);
    fs.readFile(file, function (err, data) {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      var ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  }

  function mockFiles(fid) {
    if (fid && fid !== '0') {
      return [
        { fid: 'v1', filename: '示例影片.mkv', isdir: 0, size: 12345678, category: 1, parent_fid: fid },
        { fid: 'v2', filename: '续集 02.mp4', isdir: 0, size: 95317, category: 1, parent_fid: fid },
        { fid: 's1', filename: '示例影片.zh.srt', isdir: 0, size: 1200, category: 0, parent_fid: fid },
        { fid: 's2', filename: '示例影片.ass', isdir: 0, size: 2200, category: 0, parent_fid: fid }
      ];
    }
    return [
      { fid: 'd1', filename: '电影', isdir: 1, size: 0, category: 0, parent_fid: '0' },
      { fid: 'd2', filename: '剧集', isdir: 1, size: 0, category: 0, parent_fid: '0' },
      { fid: 'v0', filename: '根目录预告.mp4', isdir: 0, size: 2048000, category: 1, parent_fid: '0' }
    ];
  }

  function decorate(files) {
    return files.map(function (f) {
      var name = f.filename || f.name || '';
      return {
        fid: f.fid,
        parentFid: f.parent_fid || f.parentFid || '0',
        name: name,
        isDir: f.isdir === 1 || f.isDir === true,
        size: f.size || 0,
        category: f.category || 0,
        updatedAt: f.updated_at || f.updatedAt || 0,
        isVideo: !(f.isdir === 1 || f.isDir) && formats.isVideo(name, f.category, f.mime_type || f.content_type),
        isSubtitle: !(f.isdir === 1 || f.isDir) && subtitles.isSubtitle(name)
      };
    });
  }

  function listFiles(fid) {
    if (mock) return Promise.resolve(decorate(mockFiles(fid)));
    return client.listAll(fid || '0').then(decorate);
  }

  function getLink(fid) {
    if (mock) {
      return Promise.resolve({
        fid: fid,
        name: 'mock',
        size: 0,
        url: 'mock://' + fid
      });
    }
    return client.downloadLink(fid);
  }

  function playbackSource(fid, name, streaming, quality) {
    var source = streaming ? client.streamingLink(fid, quality) : getLink(fid);
    return source.then(function (link) {
      var fileName = name || link.name;
      if (mock) {
        var mockId = rememberMedia({ mock: true, name: fileName, originalName: fileName });
        return {
          fid: fid, name: fileName, size: link.size, mode: 'proxy',
          directUrl: '', proxyPath: mediaPath(mockId, fileName), mediaId: mockId,
          probe: { ok: true, mock: true, headersRequired: false }
        };
      }
      return proxy.probeUrl(link.url).then(function (probe) {
        var chosen = probe.chosen || {};
        var last = probe.attempts[probe.attempts.length - 1];
        if (!probe.ok && last.status && last.status !== 416) {
          throw new Error('Video source HTTP ' + last.status);
        }
        // HLS segments may be relative to the original playlist URL.
        var hls = /\.m3u8(?:[?#]|$)/i.test(link.url) || /mpegurl/i.test(chosen.contentType);
        var mediaName = streaming ? 'stream.mp4' : fileName;
        var id = rememberMedia({
          url: link.url, headers: chosen.headers || {}, name: mediaName,
          size: link.size, fid: fid, originalName: fileName, streaming: streaming
        });
        var direct = hls || (!streaming && probe.ok && !probe.headersRequired && /\.(mp4|m4v|mov)$/i.test(mediaName));
        return {
          fid: fid, name: fileName, size: link.size, streaming: streaming,
          mode: direct ? 'direct' : 'proxy',
          directUrl: link.url, proxyPath: hls ? '' : mediaPath(id, mediaName),
          mediaId: id, resolution: link.resolution, qualities: link.qualities,
          probe: { ok: probe.ok, headersRequired: probe.headersRequired, attempts: probe.attempts }
        };
      });
    });
  }

  function selectSource(fid, name, mode, retry, quality) {
    if (mock) return playbackSource(fid, name, false);
    if (retry) return playbackSource(fid, name, retry === 'stream', quality);
    // Some webOS players report 'playing' for a 4K MKV but never advance.
    var streamFirst = mode === 'auto' && formats.preferStream(name);
    return playbackSource(fid, name, streamFirst).then(function (info) {
      info.alternate = streamFirst ? 'original' : 'stream';
      return info;
    }, function (err) {
      if (err.code === 'NOT_LOGGED_IN') throw err;
      return playbackSource(fid, name, !streamFirst).catch(function () { throw err; });
    });
  }

  async function openEmbedded(info) {
    if (mock) {
      var buf = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'test', 'fixtures', 'sample.mkv'));
      return mkv.openSubtitles(function (offset, length) {
        return Promise.resolve(buf.slice(offset, offset + length));
      }, buf.length);
    }
    // The MP4 rendition and the original MKV share the same timeline.
    var original = info.streaming ? await client.downloadLink(info.fid) : info;
    var headers = original.headers;
    if (!headers) {
      var probe = await proxy.probeUrl(original.url);
      headers = (probe.chosen && probe.chosen.headers) || {};
    }
    var reader = async function (offset, length) {
      var resp = await proxy.fetchRange(original.url, offset, offset + length - 1, headers);
      if (resp.status !== 206 && !(offset === 0 && resp.status === 200)) {
        throw new Error('Subtitle range HTTP ' + resp.status);
      }
      return resp.body;
    };
    return mkv.openSubtitles(reader, original.size);
  }

  var server = http.createServer(function (req, res) {
    // The TV may access its own LAN address for playback. Other devices
    // must not be able to browse the drive or request playback links.
    if (req.socket.remoteAddress !== '127.0.0.1' && req.socket.remoteAddress !== req.socket.localAddress) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Range'
      });
      res.end();
      return;
    }

    var parsed = urlLib.parse(req.url);
    var pathname = parsed.pathname || '/';
    var query = querystring.parse(parsed.query || '');

    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === '/api/health') {
      sendJson(res, 200, { ok: true, mock: mock, mediaBase: (server && server.publicBase) || '' });
      return;
    }

    if (pathname === '/api/session' && req.method === 'GET') {
      var session = client.publicSession();
      if (mock) session = { loggedIn: true, nickname: '演示账号', deviceId: 'mock', hasAccessToken: true };
      sendJson(res, 200, session);
      return;
    }

    if (pathname === '/api/login/start' && req.method === 'POST') {
      if (mock) {
        sendJson(res, 200, { dataUrl: '', mock: true, state: 'confirmed' });
        return;
      }
      client.startLogin().then(function (qr) {
        sendJson(res, 200, qr);
      }).catch(function (err) {
        sendJson(res, 500, { error: err.message });
      });
      return;
    }

    if (pathname === '/api/login/poll' && req.method === 'GET') {
      if (mock) {
        sendJson(res, 200, { state: 'confirmed' });
        return;
      }
      client.pollLogin().then(function (state) {
        if (state.state === 'confirmed') {
          return client.userInfo().then(function (user) {
            state.user = user;
            sendJson(res, 200, state);
          }).catch(function () {
            sendJson(res, 200, state);
          });
        }
        sendJson(res, 200, state);
      }).catch(function (err) {
        sendJson(res, 500, { error: err.message });
      });
      return;
    }

    if (pathname === '/api/logout' && req.method === 'POST') {
      client.logout();
      store.clearHistory();
      media = Object.create(null);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/files' && req.method === 'GET') {
      listFiles(query.fid || '0').then(function (files) {
        sendJson(res, 200, { fid: query.fid || '0', files: files });
      }).catch(function (err) {
        var status = err.code === 'NOT_LOGGED_IN' ? 401 : 500;
        sendJson(res, status, { error: err.message, code: err.code || '' });
      });
      return;
    }

    if (pathname === '/api/recent' && req.method === 'GET') {
      var recent = store.recent().slice(0, 100);
      var latest = recent[0];
      function sendRecent() {
        sendJson(res, 200, { files: recent.filter(function (file) { return file.name; }) });
      }
      // Older versions only stored an ID and the playback position.
      if (!mock && latest && !latest.name) {
        client.downloadLink(latest.fid).then(function (link) {
          latest.name = link.name;
          latest.size = link.size;
          latest.parentFid = '0';
          store.rememberFile(latest);
        }).then(sendRecent, sendRecent);
      } else sendRecent();
      return;
    }

    if (pathname === '/api/progress' && req.method === 'GET') {
      sendJson(res, 200, store.getProgress(query.fid) || { position: 0 });
      return;
    }

    if (pathname === '/api/progress' && req.method === 'POST') {
      readBody(req).then(function (body) {
        var saved = store.saveProgress(body.fid, Number(body.position) || 0, Number(body.duration) || 0, body.name ? body : null);
        sendJson(res, 200, saved);
      }).catch(function (err) {
        sendJson(res, 400, { error: err.message });
      });
      return;
    }

    if (pathname === '/api/qualities' && req.method === 'GET') {
      if (mock) return sendJson(res, 200, { qualities: [] });
      client.streamingLink(query.fid).then(function (link) {
        sendJson(res, 200, { qualities: link.qualities });
      }).catch(function () {
        sendJson(res, 200, { qualities: [] });
      });
      return;
    }

    if (pathname === '/api/play' && req.method === 'GET') {
      var fid = query.fid;
      var parentFid = query.parent || '0';
      var fileName = query.name || '';
      var retry = /^(stream|original)$/.test(query.source) ? query.source : '';
      Promise.all([
        selectSource(fid, fileName, query.mode || 'auto', retry, query.quality),
        retry ? [] : listFiles(parentFid).catch(function () { return []; })
      ]).then(function (parts) {
        var info = parts[0];
        // A quality switch changes the video URL but not the original MKV.
        var previous = media[query.previous];
        if (previous && previous.fid === fid && previous.index) {
          media[info.mediaId].index = previous.index;
        }
        info.progress = store.getProgress(fid);
        if (!retry) {
          info.episodes = parts[1].filter(function (file) { return file.isVideo && (fileExt(file.name) !== 'iso' || file.fid === fid); }).map(function (file) {
            return { fid: file.fid, name: file.name, size: file.size, parentFid: parentFid, isVideo: true };
          }).sort(function (a, b) {
            return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
          });
        }
        info.subtitles = subtitles.pickSubtitles(info.name, parts[1].map(function (f) {
          return { fid: f.fid, filename: f.name };
        }));
        sendJson(res, 200, info);
      }).catch(function (err) {
        sendJson(res, 500, { error: err.message });
      });
      return;
    }

    if (pathname === '/api/subtitle' && req.method === 'GET') {
      getLink(query.fid).then(function (link) {
        if (mock) {
          var sample = '1\n00:00:00,500 --> 00:00:02,500\n你好，世界\n\n2\n00:00:02,500 --> 00:00:05,000\n字幕测试\n';
          var parsedSub = subtitles.parseSubtitleBuffer(Buffer.from(sample, 'utf8'), query.name || 'a.srt');
          sendJson(res, 200, parsedSub);
          return null;
        }
        return proxy.fetchRange(link.url, 0, 8 * 1024 * 1024 - 1, {}).then(function (resp) {
          if (resp.status >= 400) throw new Error('subtitle download failed: ' + resp.status);
          var parsedSub = subtitles.parseSubtitleBuffer(resp.body, query.name || link.name || 'sub.srt');
          sendJson(res, 200, {
            cues: parsedSub.cues,
            encodingGuess: parsedSub.encodingGuess,
            count: parsedSub.cues.length
          });
        });
      }).catch(function (err) {
        sendJson(res, 500, { error: err.message });
      });
      return;
    }

    if (pathname === '/api/embedded' && req.method === 'GET') {
      var mediaId = query.mediaId;
      var info = media[mediaId];
      if (!info) {
        sendJson(res, 404, { error: 'unknown media' });
        return;
      }
      if (fileExt(info.originalName) !== 'mkv') {
        sendJson(res, 200, { tracks: [] });
        return;
      }
      if (!info.index) {
        info.index = openEmbedded(info).catch(function (err) {
          info.index = null;
          throw err;
        });
      }
      info.index.then(function (index) {
        if (!query.track) return { tracks: index.tracks };
        var from = Math.max(0, Number(query.from) || 0);
        var until = from + 30000;
        return index.read(Number(query.track), from, until).then(function (cues) {
          return { from: from, until: until, cues: cues };
        });
      }).then(function (data) {
        sendJson(res, 200, data);
      }).catch(function (err) {
        sendJson(res, 500, { error: err.message });
      });
      return;
    }

    if (pathname.indexOf('/media/') === 0) {
      var id = pathname.slice('/media/'.length).split('/')[0].replace(/\.[A-Za-z0-9]{1,8}$/, '');
      var item = media[id];
      if (!item) {
        res.writeHead(404); res.end('missing media'); return;
      }
      if (item.mock) {
        serveMockMedia(req, res, item.name);
        return;
      }
      proxy.pipeProxy(req, res, item.url, item.headers, item.name);
      return;
    }

    serveStatic(req, res, pathname);
  });

  server.appClient = client;
  server.appStore = store;
  return server;
}

function serveMockMedia(req, res, name) {
  var isMkv = fileExt(name) === 'mkv';
  var file = path.join(__dirname, '..', '..', '..', 'test', 'fixtures', isMkv ? 'sample.mkv' : 'sample.mp4');
  var type = isMkv ? 'video/x-matroska' : 'video/mp4';
  fs.stat(file, function (err, st) {
    if (err) {
      res.writeHead(404); res.end('mock media missing'); return;
    }
    var range = req.headers.range;
    if (!range) {
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': st.size,
        'Accept-Ranges': 'bytes'
      });
      fs.createReadStream(file).pipe(res);
      return;
    }
    var m = /bytes=(\d*)-(\d*)/.exec(range);
    var start = m && m[1] ? parseInt(m[1], 10) : 0;
    var end = m && m[2] ? parseInt(m[2], 10) : st.size - 1;
    if (end >= st.size) end = st.size - 1;
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size,
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes'
    });
    fs.createReadStream(file, { start: start, end: end }).pipe(res);
  });
}

function preferLanIPv4(addresses) {
  var list = (addresses || []).filter(function (addr) { return !!addr && addr !== '127.0.0.1'; });
  function rank(addr) {
    if (addr.indexOf('192.168.') === 0) return 0;
    if (addr.indexOf('10.') === 0) return 1;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(addr)) return 2;
    return 3;
  }
  list.sort(function (a, b) { return rank(a) - rank(b); });
  return list[0] || '';
}

function lanIPv4() {
  var os = require('os');
  var ifaces = os.networkInterfaces();
  var preferred = '';
  try {
    var route = fs.readFileSync('/proc/net/route', 'utf8').split('\n');
    for (var i = 1; i < route.length; i++) {
      var parts = route[i].trim().split(/\s+/);
      if (parts.length >= 2 && parts[1] === '00000000' && ifaces[parts[0]]) {
        preferred = parts[0];
        break;
      }
    }
  } catch (err) {}

  function collect(name) {
    var out = [];
    (ifaces[name] || []).forEach(function (info) {
      var family = info.family;
      if (family !== 'IPv4' && family !== 4) return;
      if (info.internal) return;
      out.push(info.address);
    });
    return out;
  }

  if (preferred) {
    var picked = preferLanIPv4(collect(preferred));
    if (picked) return picked;
  }
  var all = [];
  Object.keys(ifaces).forEach(function (name) {
    all = all.concat(collect(name));
  });
  return preferLanIPv4(all);
}

function listen(server, port, host) {
  return new Promise(function (resolve, reject) {
    function onError(err) {
      server.removeListener('error', onError);
      reject(err);
    }
    server.once('listening', function () {
      server.removeListener('error', onError);
      resolve(server.address().port);
    });
    server.on('error', onError);
    server.listen(port || 0, host || '127.0.0.1');
  });
}

module.exports = {
  createApp: createApp,
  listen: listen,
  preferLanIPv4: preferLanIPv4,
  lanIPv4: lanIPv4
};
