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

add('video formats share detection, streaming preference and proxy MIME types', function () {
  var formats = require('../service/com.quarktv.player.service/lib/formats');
  'asf wmv avi mp4 m4v mov 3gp 3g2 mkv ts trp tp mts m2ts mpg mpeg vob webm flv ogv h265'.split(' ').forEach(function (ext) {
    var name = 'episode.' + ext.toUpperCase();
    assert.ok(formats.isVideo(name), name);
    assert.ok(formats.videoType(name).startsWith('video/'), name);
  });
  assert.strictEqual(formats.videoType('clip.TRP'), 'video/mp2t');
  assert.strictEqual(formats.videoType('film.vob'), 'video/mpeg');
  assert.ok(formats.isVideo('AVSEQ01.DAT'));
  assert.ok(formats.isVideo('clip.dat', 1));
  assert.ok(!formats.isVideo('data.dat'));
  assert.ok(!formats.isVideo('episode.srt'));
  assert.ok(formats.isVideo('clip', 0, 'video/mp4'));
  assert.ok(formats.preferStream('clip.rmvb'));
  assert.ok(!formats.preferStream('clip.mp4'));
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

add('lan address prefers the home network', function () {
  assert.strictEqual(serverLib.preferLanIPv4(['172.17.0.1', '10.0.0.8', '192.168.1.100']), '192.168.1.100');
  assert.strictEqual(serverLib.preferLanIPv4(['127.0.0.1', '']), '');
});

add('play proxy path uses the tv lan address', function () {
  var dataDir = path.join(__dirname, '..', 'data', 'test-public-base');
  var server = serverLib.createApp({
    mock: true,
    dataDir: dataDir,
    wwwDir: path.join(__dirname, '..', 'service', 'com.quarktv.player.service', 'www')
  });
  server.publicBase = 'http://192.168.1.100:18765';
  return serverLib.listen(server, 0, '127.0.0.1').then(function (port) {
    return request(port, '/api/play?fid=v0&parent=0&name=' + encodeURIComponent('根目录预告.mp4')).then(function (res) {
      var json = JSON.parse(res.body.toString('utf8'));
      assert.strictEqual(json.mode, 'proxy');
      assert.ok(/^http:\/\/192\.168\.1\.100:18765\/media\/\d+\.mp4$/.test(json.proxyPath));
      return request(port, '/api/play?fid=v1&parent=d1&name=' + encodeURIComponent('示例影片.mkv'));
    }).then(function (res) {
      var json = JSON.parse(res.body.toString('utf8'));
      assert.ok(/^http:\/\/192\.168\.1\.100:18765\/media\/\d+\.mkv$/.test(json.proxyPath));
      var pathOnly = json.proxyPath.replace(/^https?:\/\/[^/]+/, '');
      return request(port, pathOnly);
    }).then(function (res) {
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['content-type'], 'video/x-matroska');
      assert.deepStrictEqual(res.body, fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.mkv')));
      server.close();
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
      assert.ok(res.body.toString('utf8').indexOf('Calvino.top') >= 0);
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

add('indexed MKV reads only the selected time window and caches cues', async function () {
  var mkv = require('../service/com.quarktv.player.service/lib/mkv');
  var buf = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.mkv'));
  var reads = [];
  var index = await mkv.openSubtitles(async function (offset, length) {
    reads.push({ offset: offset, length: length });
    return buf.slice(offset, offset + length);
  }, 5 * 1024 * 1024 * 1024);
  var track = index.tracks[0];
  assert.ok(track.indexed);
  assert.ok(!track.cues);
  reads.length = 0;
  var first = await index.read(track.number, 500, 1500);
  assert.deepStrictEqual(first, [{ start: 400, end: 2000, text: '你好，电视' }]);
  assert.strictEqual(reads.length, 1);
  assert.ok(reads[0].length <= 4096);
  assert.deepStrictEqual(await index.read(track.number, 500, 1500), first);
  assert.strictEqual(reads.length, 1);
  var next = await index.read(track.number, 3000, 4000);
  assert.strictEqual(next[0].text, '字幕编码测试');
  assert.deepStrictEqual(await index.read(track.number, 6000, 9000), []);
  await assert.rejects(index.read(999, 0, 30000), /no indexed text track/);
});

add('auto MKV streams MP4, keeps original subtitles and falls back if streaming fails', async function () {
  var files = {
    '/original': fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.mkv')),
    '/stream': fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.mp4'))
  };
  var origin = http.createServer(function (req, res) {
    if (req.url === '/stream' && !req.headers.referer) {
      res.writeHead(403);
      res.end();
      return;
    }
    var file = files[req.url];
    var range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    var start = Number(range[1]);
    var end = Math.min(Number(range[2] || file.length - 1), file.length - 1);
    res.writeHead(206, {
      'Content-Type': 'application/octet-stream',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + file.length
    });
    res.end(file.slice(start, end + 1));
  });
  var base = 'http://127.0.0.1:' + await serverLib.listen(origin, 0);
  var downloads = 0;
  var client = {
    listAll: async function () {
      return [
        { filename: 'movie.zh.srt', fid: 'sub' },
        { filename: 'movie10.mp4', fid: 'ten' },
        { filename: 'movie2.mkv', fid: 'two' },
        { filename: 'movie1.mkv', fid: 'dir', isdir: 1 },
        { filename: 'movie.MKV', fid: 'video' }
      ];
    },
    downloadLink: async function () {
      downloads++;
      return { url: base + '/original', size: 5000000000 };
    },
    streamingLink: async function (fid, resolution) {
      return { url: base + '/stream', resolution: resolution || '4k',
        qualities: [{ id: '4k', width: 3840, height: 1740 }, { id: 'high', width: 960, height: 436 }] };
    }
  };
  var server = serverLib.createApp({ client: client, dataDir: path.join(__dirname, '..', 'data', 'test-mock') });
  try {
    var port = await serverLib.listen(server, 0);
    var play = '/api/play?fid=video&name=movie.MKV&mode=auto';
    var info = JSON.parse((await request(port, play)).body);
    assert.strictEqual(info.mode, 'proxy');
    assert.strictEqual(info.alternate, 'original');
    assert.strictEqual(info.subtitles[0].fid, 'sub');
    assert.deepStrictEqual(info.episodes.map(function (item) { return item.fid; }), ['video', 'two', 'ten']);
    assert.ok(info.episodes.every(function (item) { return item.parentFid === '0'; }));
    assert.strictEqual(downloads, 0);
    assert.ok(info.proxyPath.endsWith('.mp4'));
    var chunk = await request(port, info.proxyPath, { headers: { Range: 'bytes=0-99' } });
    assert.strictEqual(chunk.headers['content-type'], 'video/mp4');
    assert.deepStrictEqual(chunk.body, files['/stream'].slice(0, 100));
    var embedded = '/api/embedded?mediaId=' + info.mediaId;
    var tracks = JSON.parse((await request(port, embedded)).body).tracks;
    assert.ok(tracks[0].indexed);
    var cues = JSON.parse((await request(port, embedded + '&track=' + tracks[0].number + '&from=0')).body).cues;
    assert.strictEqual(cues[0].text, '你好，电视');
    assert.strictEqual(downloads, 1);
    var switched = JSON.parse((await request(port, play + '&source=stream&quality=high&previous=' + info.mediaId)).body);
    assert.strictEqual(switched.resolution, 'high');
    var subPath = '/api/embedded?mediaId=' + switched.mediaId + '&track=' + tracks[0].number + '&from=2200';
    assert.strictEqual(JSON.parse((await request(port, subPath)).body).cues[0].text, '字幕编码测试');
    assert.strictEqual(downloads, 1);
    client.streamingLink = async function () { throw new Error('not available'); };
    var fallback = JSON.parse((await request(port, play)).body);
    assert.ok(fallback.proxyPath.endsWith('.mkv'));
    assert.strictEqual(fallback.alternate, undefined);
  } finally {
    server.close();
    origin.close();
  }
});

add('quality selection excludes unavailable streams and keeps signed URLs private', async function () {
  var client = new QuarkClient({ loadSession: function () { return { deviceId: 'device', accessToken: 'test' }; } });
  client.apiGet = async function () {
    return { data: { video_info: [
      { resolution: 'dolby_vision', accessable: 0 },
      { resolution: '4k', accessable: 1, width: 3840, height: 1740, url: 'first' },
      { resolution: 'high', accessable: 1, width: 960, height: 436, url: 'second' }
    ] } };
  };
  assert.strictEqual((await client.streamingLink('video')).url, 'first');
  var choice = await client.streamingLink('video', 'high');
  assert.strictEqual(choice.url, 'second');
  assert.deepStrictEqual(choice.qualities, [
    { id: '4k', width: 3840, height: 1740 },
    { id: 'high', width: 960, height: 436 }
  ]);
  await assert.rejects(client.streamingLink('video', 'low'), /no streaming url/);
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
