'use strict';

var crypto = require('crypto');

function md5(text) {
  return crypto.createHash('md5').update(String(text), 'utf8').digest('hex');
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

// Quark TV request signature:
// x-pan-token = sha256(METHOD + "&" + pathname + "&" + timestampMs + "&" + signKey)
// req_id = md5(deviceId + timestampMs)
function signRequest(method, pathname, signKey, deviceId, timestamp) {
  var tm = timestamp || String(Date.now());
  return {
    timestamp: tm,
    token: sha256(String(method).toUpperCase() + '&' + pathname + '&' + tm + '&' + signKey),
    reqId: md5(String(deviceId) + tm)
  };
}

function newDeviceId(seed) {
  return md5(seed || (String(Date.now()) + '-' + Math.random()));
}

module.exports = {
  md5: md5,
  sha256: sha256,
  signRequest: signRequest,
  newDeviceId: newDeviceId
};
