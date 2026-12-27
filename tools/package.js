'use strict';

var { spawnSync } = require('child_process');
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var root = path.join(__dirname, '..');
var dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

var cli = path.join(root, 'node_modules', '.bin', 'ares-package');
var result = spawnSync(cli, [
  path.join(root, 'app'),
  path.join(root, 'service'),
  '-o', dist,
  '--no-minify'
], { stdio: 'inherit' });

if (result.status !== 0) process.exit(result.status || 1);

var ipks = fs.readdirSync(dist).filter(function (name) { return name.endsWith('.ipk'); });
if (!ipks.length) {
  console.error('no ipk produced');
  process.exit(1);
}
ipks.forEach(function (name) {
  var file = path.join(dist, name);
  var hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  console.log(name, hash);
  fs.writeFileSync(path.join(dist, name + '.sha256'), hash + '  ' + name + '\n');
});
