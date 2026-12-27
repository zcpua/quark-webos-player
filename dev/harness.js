'use strict';

var path = require('path');
var serverLib = require('../service/com.quarktv.player.service/lib/server');

var mock = process.env.QUARKTV_MOCK === '1';
var port = parseInt(process.env.PORT || '8787', 10);
var dataDir = process.env.QUARKTV_DATA || path.join(__dirname, '..', 'data');

var server = serverLib.createApp({
  mock: mock,
  dataDir: dataDir,
  wwwDir: path.join(__dirname, '..', 'service', 'com.quarktv.player.service', 'www')
});

serverLib.listen(server, port, '127.0.0.1').then(function (bound) {
  console.log('Quark TV harness listening on http://127.0.0.1:' + bound + (mock ? ' (mock)' : ''));
}).catch(function (err) {
  console.error(err);
  process.exit(1);
});
