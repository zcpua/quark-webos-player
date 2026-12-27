'use strict';

var QuarkClient = require('../service/com.quarktv.player.service/lib/quark');
var storeLib = require('../service/com.quarktv.player.service/lib/store');
var path = require('path');

var store = new storeLib.Store(path.join(__dirname, '..', 'data', 'live'));
store.clearSession();
var client = new QuarkClient(store);

client.startLogin().then(function (qr) {
  console.log('qr mime', qr.mime);
  console.log('qr bytes', Buffer.from(qr.imageBase64, 'base64').length);
  console.log('query token length', qr.queryToken.length);
  return client.pollLogin();
}).then(function (state) {
  console.log('poll state', state.state, state.message || '');
  if (state.state !== 'waiting') {
    throw new Error('expected waiting before scan, got ' + state.state);
  }
  return client.listAll('0').then(function () {
    throw new Error('list should fail before login');
  }, function (err) {
    console.log('list before login rejected:', err.message);
  });
}).then(function () {
  console.log('live checks passed');
}).catch(function (err) {
  console.error(err);
  process.exit(1);
});
