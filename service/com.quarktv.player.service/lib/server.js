'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var urlLib = require('url');
var querystring = require('querystring');
var QuarkClient = require('./quark');
var storeLib = require('./store');
var subtitles = require('./subtitles');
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
  var media = {};
  var mediaSeq = 1;
  var mock = !!options.mock;

  function rememberMedia(info) {
    var id = String(mediaSeq++);
    media[id] = info;
    return id;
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
        isVideo: !(f.isdir === 1 || f.isDir) && subtitles.isVideo(name),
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

  var server = http.createServer(function (req, res) {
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
      sendJson(res, 200, { ok: true, mock: mock });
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

    if (pathname === '/api/progress' && req.method === 'GET') {
      sendJson(res, 200, store.getProgress(query.fid) || { position: 0 });
      return;
    }

    if (pathname === '/api/progress' && req.method === 'POST') {
      readBody(req).then(function (body) {
        var saved = store.saveProgress(body.fid, Number(body.position) || 0, Number(body.duration) || 0);
        sendJson(res, 200, saved);
      }).catch(function (err) {
        sendJson(res, 400, { error: err.message });
      });
      return;
    }

    if (pathname === '/api/play' && req.method === 'GET') {
      var fid = query.fid;
      var parentFid = query.parent || '0';
      var fileName = query.name || '';
      Promise.all([
        getLink(fid),
        listFiles(parentFid),
        Promise.resolve(store.getProgress(fid))
      ]).then(function (parts) {
        var link = parts[0];
        var siblings = parts[1];
        var progress = parts[2];
        var matched = subtitles.pickSubtitles(fileName || link.name, siblings.map(function (f) {
          return { fid: f.fid, filename: f.name };
        }));
        if (mock) {
          var mockId = rememberMedia({ url: '', headers: {}, mock: true, name: fileName });
          sendJson(res, 200, {
            fid: fid,
            name: fileName,
            size: link.size,
            mode: 'proxy',
            directUrl: '',
            proxyPath: '/media/' + mockId,
            probe: { ok: true, mock: true, headersRequired: false },
            subtitles: matched,
            progress: progress
          });
          return null;
        }
        return proxy.probeUrl(link.url).then(function (probe) {
          var headers = (probe.chosen && probe.chosen.headers) || {};
          var id = rememberMedia({
            url: link.url,
            headers: headers,
            name: fileName || link.name,
            size: link.size,
            fid: fid
          });
          var mode = 'proxy';
          if (probe.ok && !probe.headersRequired) mode = 'direct';
          sendJson(res, 200, {
            fid: fid,
            name: fileName || link.name,
            size: link.size,
            mode: mode,
            directUrl: link.url,
            proxyPath: '/media/' + id,
            mediaId: id,
            probe: {
              ok: probe.ok,
              headersRequired: probe.headersRequired,
              attempts: probe.attempts
            },
            subtitles: matched,
            progress: progress
          });
        });
      }).catch(function (err) {
        sendJson(res, 500, { error: err.message });
      });
      return;
    }

    if (pathname === '/api/subtitle' && req.method === 'GET') {
      getLink(query.fid).then(function (link) {
        if (mock) {
          var sample = '1\n00:00:00,500 --> 00:00:02,500\n你好，夸克\n\n2\n00:00:02,500 --> 00:00:05,000\n字幕测试\n';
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
      if (mock || !/\.mkv$/i.test(info.name || '')) {
        sendJson(res, 200, { tracks: [] });
        return;
      }
      var size = info.size || 0;
      var reader = function (offset, length) {
        var end = offset + length - 1;
        return proxy.fetchRange(info.url, offset, end, info.headers).then(function (resp) {
          return resp.body;
        });
      };
      mkv.extractTextSubtitles(reader, size).then(function (tracks) {
        sendJson(res, 200, { tracks: tracks });
      }).catch(function (err) {
        sendJson(res, 500, { error: err.message });
      });
      return;
    }

    if (pathname.indexOf('/media/') === 0) {
      var id = pathname.slice('/media/'.length);
      var item = media[id];
      if (!item) {
        res.writeHead(404); res.end('missing media'); return;
      }
      if (item.mock) {
        serveMockMedia(req, res);
        return;
      }
      proxy.pipeProxy(req, res, item.url, item.headers);
      return;
    }

    serveStatic(req, res, pathname);
  });

  server.appClient = client;
  server.appStore = store;
  return server;
}

function serveMockMedia(req, res) {
  var file = path.join(__dirname, '..', '..', '..', 'test', 'fixtures', 'sample.mp4');
  fs.stat(file, function (err, st) {
    if (err) {
      res.writeHead(404); res.end('mock media missing'); return;
    }
    var range = req.headers.range;
    if (!range) {
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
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
      'Content-Type': 'video/mp4',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size,
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes'
    });
    fs.createReadStream(file, { start: start, end: end }).pipe(res);
  });
}

function listen(server, port, host) {
  return new Promise(function (resolve, reject) {
    server.listen(port || 0, host || '127.0.0.1', function () {
      resolve(server.address().port);
    });
    server.on('error', reject);
  });
}

module.exports = {
  createApp: createApp,
  listen: listen
};
