'use strict';

var httpLib = require('./http');
var urlLib = require('url');
var http = require('http');
var https = require('https');

var TV_UA = 'Mozilla/5.0 (Linux; U; Android 13; zh-cn; M2004J7AC Build/UKQ1.231108.001) AppleWebKit/533.1 (KHTML, like Gecko) Mobile Safari/533.1';

function headerSets() {
  return [
    { name: 'none', headers: {} },
    { name: 'ua', headers: { 'User-Agent': TV_UA } },
    { name: 'ua-referer', headers: { 'User-Agent': TV_UA, Referer: 'https://pan.quark.cn/' } }
  ];
}

function probeOnce(url, headers) {
  return new Promise(function (resolve) {
    var target = urlLib.parse(url);
    var lib = target.protocol === 'http:' ? http : https;
    var reqHeaders = { Range: 'bytes=0-1' };
    Object.keys(headers || {}).forEach(function (k) { reqHeaders[k] = headers[k]; });
    var req = lib.request({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      path: target.path,
      method: 'GET',
      headers: reqHeaders
    }, function (res) {
      var status = res.statusCode;
      var location = res.headers.location;
      res.resume();
      if (location && status >= 300 && status < 400) {
        var next = urlLib.resolve(url, location);
        probeOnce(next, headers).then(resolve);
        return;
      }
      resolve({
        ok: status === 200 || status === 206,
        status: status,
        acceptRanges: res.headers['accept-ranges'] || '',
        contentRange: res.headers['content-range'] || '',
        contentType: res.headers['content-type'] || '',
        contentLength: res.headers['content-length'] || ''
      });
    });
    req.on('error', function (err) {
      resolve({ ok: false, status: 0, error: err.message });
    });
    req.setTimeout(15000, function () {
      req.destroy();
      resolve({ ok: false, status: 0, error: 'timeout' });
    });
    req.end();
  });
}

function probeUrl(url) {
  var sets = headerSets();
  var results = [];
  function next(i) {
    if (i >= sets.length) {
      var chosen = null;
      for (var n = 0; n < results.length; n++) {
        if (results[n].ok) { chosen = results[n]; break; }
      }
      return Promise.resolve({
        attempts: results,
        ok: !!chosen,
        headersRequired: !!(chosen && chosen.name !== 'none'),
        chosen: chosen
      });
    }
    return probeOnce(url, sets[i].headers).then(function (result) {
      result.name = sets[i].name;
      result.headers = sets[i].headers;
      results.push(result);
      if (result.ok && sets[i].name === 'none') {
        return {
          attempts: results,
          ok: true,
          headersRequired: false,
          chosen: result
        };
      }
      return next(i + 1);
    });
  }
  return next(0);
}

function fetchRange(url, start, end, headers) {
  var reqHeaders = {};
  Object.keys(headers || {}).forEach(function (k) { reqHeaders[k] = headers[k]; });
  if (start != null) {
    reqHeaders.Range = 'bytes=' + start + '-' + (end == null ? '' : end);
  }
  return httpLib.requestFollow({
    url: url,
    method: 'GET',
    headers: reqHeaders,
    limit: (end != null && start != null) ? (end - start + 1 + 64) : 8 * 1024 * 1024,
    timeout: 30000
  });
}

function pipeProxy(req, res, url, headers) {
  var target = url;
  var hops = 0;

  function go(current) {
    var parsed = urlLib.parse(current);
    var lib = parsed.protocol === 'http:' ? http : https;
    var outHeaders = {};
    Object.keys(headers || {}).forEach(function (k) { outHeaders[k] = headers[k]; });
    if (req.headers.range) outHeaders.Range = req.headers.range;
    var upstream = lib.request({
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.path,
      method: 'GET',
      headers: outHeaders
    }, function (up) {
      if (up.headers.location && up.statusCode >= 300 && up.statusCode < 400 && hops < 8) {
        hops++;
        up.resume();
        go(urlLib.resolve(current, up.headers.location));
        return;
      }
      var headersOut = {
        'Accept-Ranges': up.headers['accept-ranges'] || 'bytes',
        'Content-Type': up.headers['content-type'] || 'application/octet-stream',
        'Access-Control-Allow-Origin': '*'
      };
      if (up.headers['content-length']) headersOut['Content-Length'] = up.headers['content-length'];
      if (up.headers['content-range']) headersOut['Content-Range'] = up.headers['content-range'];
      res.writeHead(up.statusCode, headersOut);
      up.pipe(res);
    });
    upstream.on('error', function (err) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('proxy error: ' + err.message);
    });
    req.on('close', function () { upstream.destroy(); });
    upstream.end();
  }

  go(target);
}

module.exports = {
  probeUrl: probeUrl,
  fetchRange: fetchRange,
  pipeProxy: pipeProxy,
  TV_UA: TV_UA
};
