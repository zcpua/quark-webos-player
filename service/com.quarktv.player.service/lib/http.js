'use strict';

var http = require('http');
var https = require('https');
var urlLib = require('url');

function request(options) {
  return new Promise(function (resolve, reject) {
    var target = urlLib.parse(options.url);
    var lib = target.protocol === 'http:' ? http : https;
    var headers = options.headers || {};
    var req = lib.request({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      path: target.path,
      method: options.method || 'GET',
      headers: headers
    }, function (res) {
      if (options.stream) {
        resolve(res);
        return;
      }
      var chunks = [];
      var size = 0;
      var limit = options.limit || 16 * 1024 * 1024;
      res.on('data', function (chunk) {
        size += chunk.length;
        if (size > limit) {
          req.destroy();
          reject(new Error('response too large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', function () {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
          url: options.url
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(options.timeout || 25000, function () {
      req.destroy(new Error('request timeout'));
    });
    if (options.body) req.write(options.body);
    req.end();
  });
}

function requestFollow(options, hops) {
  hops = hops || 0;
  return request(options).then(function (res) {
    var status = res.status;
    var location = res.headers && res.headers.location;
    if (location && status >= 300 && status < 400 && hops < 8) {
      var next = urlLib.resolve(options.url, location);
      var nextHeaders = {};
      var src = options.headers || {};
      Object.keys(src).forEach(function (key) {
        if (key.toLowerCase() !== 'host') nextHeaders[key] = src[key];
      });
      return requestFollow({
        url: next,
        method: 'GET',
        headers: nextHeaders,
        timeout: options.timeout,
        limit: options.limit,
        stream: options.stream
      }, hops + 1);
    }
    return res;
  });
}

function readJson(res) {
  var text = res.body.toString('utf8');
  try {
    return JSON.parse(text);
  } catch (err) {
    var wrapped = new Error('invalid json response');
    wrapped.status = res.status;
    wrapped.body = text.slice(0, 300);
    throw wrapped;
  }
}

module.exports = {
  request: request,
  requestFollow: requestFollow,
  readJson: readJson
};
