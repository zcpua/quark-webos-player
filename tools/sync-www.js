'use strict';

var fs = require('fs');
var path = require('path');

var src = path.join(__dirname, '..', 'web');
var dest = path.join(__dirname, '..', 'service', 'com.quarktv.player.service', 'www');

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from).forEach(function (name) {
    var a = path.join(from, name);
    var b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  });
}

copyDir(src, dest);
console.log('synced web UI to', dest);
