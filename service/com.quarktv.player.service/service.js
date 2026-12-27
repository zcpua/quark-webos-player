'use strict';

var Service;
try {
  Service = require('webos-service');
} catch (err) {
  Service = null;
}

var serverLib = require('./lib/server');

var PORT = 18765;
var httpServer = null;
var started = null;

function startHttp() {
  if (started) return started;
  httpServer = serverLib.createApp({
    wwwDir: require('path').join(__dirname, 'www')
  });
  started = serverLib.listen(httpServer, PORT, '127.0.0.1').catch(function () {
    return serverLib.listen(httpServer, 0, '127.0.0.1');
  });
  return started;
}

if (Service) {
  var service = new Service('com.quarktv.player.service');

  service.register('start', function (msg) {
    startHttp().then(function (port) {
      msg.respond({ returnValue: true, port: port });
    }, function (err) {
      msg.respond({ returnValue: false, errorText: String(err && err.message) });
    });
  });

  var keep = service.register('keepAlive', function (msg) {
    msg.respond({ returnValue: true, subscribed: !!msg.isSubscription });
  });
  keep.on('cancel', function () {});
}

module.exports = {
  startHttp: startHttp
};
