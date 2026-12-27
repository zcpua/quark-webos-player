'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var http = require('http');
var sign = require('../service/com.quarktv.player.service/lib/sign');
var encoding = require('../service/com.quarktv.player.service/lib/encoding');
var subtitles = require('../service/com.quarktv.player.service/lib/subtitles');
var proxy = require('../service/com.quarktv.player.service/lib/proxy');
var serverLib = require('../service/com.quarktv.player.service/lib/server');
var QuarkClient = require('../service/com.quarktv.player.service/lib/quark');
var storeLib = require('../service/com.quarktv.player.service/lib/store');

var passed = 0;
function test(name, fn) {
  return Promise.resolve().then(fn).then(function () {
    passed++;
    console.log('ok', name);
  }).catch(function (err) {
    console.error('FAIL', name);
    console.error(err && err.stack || err);
    process.exitCode = 1;
  });
}

function request(port, pathname, options) {
  options = options || {};
  return new Promise(function (resolve, reject) {
    var req = http.request({
      hostname: '127.0.0.1',
      port: port,
      path: pathname,
      method: options.method || 'GET',
      headers: options.headers || {}
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      });
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

var chain = Promise.resolve();
function add(name, fn) {
  chain = chain.then(function () { return test(name, fn); });
}

add('sign matches known vector', function () {
  var signed = sign.signRequest('GET', '/oauth/authorize', 'kw2dvtd7p4t3pjl2d9ed9yc8yej8kw2d', 'device', '1700000000000');
  assert.strictEqual(signed.timestamp, '1700000000000');
  assert.strictEqual(signed.token, sign.sha256('GET&/oauth/authorize&1700000000000&kw2dvtd7p4t3pjl2d9ed9yc8yej8kw2d'));
  assert.strictEqual(signed.reqId, sign.md5('device1700000000000'));
});

add('gbk decode of 你好', function () {
  var buf = Buffer.from([0xC4, 0xE3, 0xBA, 0xC3]);
  assert.strictEqual(encoding.decodeGbk(buf), '你好');
  assert.strictEqual(encoding.decodeSubtitle(buf), '你好');
  assert.strictEqual(encoding.decodeSubtitle(Buffer.from('你好', 'utf8')), '你好');
});

add('subtitle matching prefers same name and chinese tags', function () {
  var files = [
    { fid: '1', filename: 'movie.mkv' },
    { fid: '2', filename: 'movie.srt' },
    { fid: '3', filename: 'movie.zh.srt' },
    { fid: '4', filename: 'other.srt' },
    { fid: '5', filename: 'movie.ass' }
  ];
  var picked = subtitles.pickSubtitles('movie.mkv', files);
  assert.ok(picked.length >= 3);
  assert.strictEqual(picked[0].name, 'movie.zh.srt');
  var names = picked.map(function (x) { return x.name; });
  assert.ok(names.indexOf('movie.zh.srt') >= 0);
  assert.ok(names.indexOf('other.srt') < 0);
});

add('parse srt and ass cues', function () {
  var srt = '1\n00:00:01,000 --> 00:00:02,500\n第一句\n\n2\n00:00:03,000 --> 00:00:04,000\n第二句\n';
  var cues = subtitles.parseSrtOrVtt(srt);
  assert.strictEqual(cues.length, 2);
  assert.strictEqual(cues[0].text, '第一句');
  assert.strictEqual(cues[0].start, 1000);
  var ass = '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\b1}你好\\N世界\n';
  var assCues = subtitles.parseAss(ass);
  assert.strictEqual(assCues.length, 1);
  assert.strictEqual(assCues[0].text, '你好\n世界');
});

add('gbk srt file parses', function () {
  var gbk = Buffer.concat([
    Buffer.from('1\n00:00:00,000 --> 00:00:01,000\n', 'ascii'),
    Buffer.from([0xC4, 0xE3, 0xBA, 0xC3]),
    Buffer.from('\n', 'ascii')
  ]);
  var parsed = subtitles.parseSubtitleBuffer(gbk, 'a.srt');
  assert.strictEqual(parsed.cues[0].text, '你好');
  assert.strictEqual(parsed.encodingGuess, 'gbk');
});

add('proxy forwards range requests', function () {
  var payload = Buffer.alloc(1000, 7);
  var upstream = http.createServer(function (req, res) {
    var range = req.headers.range || '';
    var m = /bytes=(\d+)-(\d+)/.exec(range);
    if (!m) {
      res.writeHead(200, { 'Content-Length': payload.length, 'Accept-Ranges': 'bytes' });
      res.end(payload);
      return;
    }
    var start = parseInt(m[1], 10);
    var end = parseInt(m[2], 10);
    var slice = payload.slice(start, end + 1);
    res.writeHead(206, {
      'Content-Range': 'bytes ' + start + '-' + end + '/' + payload.length,
      'Content-Length': slice.length,
      'Accept-Ranges': 'bytes'
    });
    res.end(slice);
  });
  return new Promise(function (resolve, reject) {
    upstream.listen(0, '127.0.0.1', function () {
      var upPort = upstream.address().port;
      var front = http.createServer(function (req, res) {
        proxy.pipeProxy(req, res, 'http://127.0.0.1:' + upPort + '/file', {});
      });
      front.listen(0, '127.0.0.1', function () {
        request(front.address().port, '/media', { headers: { Range: 'bytes=10-19' } }).then(function (res) {
          assert.strictEqual(res.status, 206);
          assert.strictEqual(res.body.length, 10);
          assert.strictEqual(res.headers['content-range'], 'bytes 10-19/1000');
          front.close();
          upstream.close();
          resolve();
        }).catch(function (err) {
          front.close();
          upstream.close();
          reject(err);
        });
      });
    });
  });
});

add('mock harness lists files and serves ui', function () {
  var dataDir = path.join(__dirname, '..', 'data', 'test-mock');
  var server = serverLib.createApp({
    mock: true,
    dataDir: dataDir,
    wwwDir: path.join(__dirname, '..', 'service', 'com.quarktv.player.service', 'www')
  });
  return serverLib.listen(server, 0, '127.0.0.1').then(function (port) {
    return request(port, '/').then(function (res) {
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.toString('utf8').indexOf('夸克网盘') >= 0);
      return request(port, '/api/files?fid=0');
    }).then(function (res) {
      var json = JSON.parse(res.body.toString('utf8'));
      assert.ok(json.files.length >= 2);
      assert.ok(json.files.some(function (f) { return f.isVideo; }));
      server.close();
    });
  });
});

add('mkv embedded text subtitles extract', function () {
  var mkv = require('../service/com.quarktv.player.service/lib/mkv');
  var buf = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.mkv'));
  var reader = function (offset, length) {
    return Promise.resolve(buf.slice(offset, offset + length));
  };
  return mkv.extractTextSubtitles(reader, buf.length).then(function (tracks) {
    assert.ok(tracks.length >= 1);
    assert.strictEqual(tracks[0].codec, 'S_TEXT/UTF8');
    assert.ok(tracks[0].cues.length >= 1);
    assert.strictEqual(tracks[0].cues[0].text, '你好，电视');
  });
});

add('quark client login poll waiting is classified', function () {
  // Uses a fake store and does not call the network: poll without query token.
  var dir = path.join(__dirname, '..', 'data', 'test-session');
  var store = new storeLib.Store(dir);
  store.clearSession();
  var client = new QuarkClient(store);
  return client.pollLogin().then(function (state) {
    assert.strictEqual(state.state, 'idle');
  });
});

chain.then(function () {
  if (process.exitCode) {
    console.error('tests failed');
    process.exit(1);
  }
  console.log(passed + ' tests passed');
});
