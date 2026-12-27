'use strict';

var fs = require('fs');
var path = require('path');
var os = require('os');

function mkdirp(dir) {
  if (!dir || dir === '/' || dir === '.') return;
  try {
    fs.mkdirSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') {
      mkdirp(path.dirname(dir));
      try { fs.mkdirSync(dir); } catch (err2) {
        if (err2.code !== 'EEXIST') throw err2;
      }
    } else if (err.code !== 'EEXIST') {
      throw err;
    }
  }
}

function canWrite(dir) {
  try {
    mkdirp(dir);
    var probe = path.join(dir, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch (err) {
    return false;
  }
}

function dataDir() {
  var home = '';
  try { home = os.homedir(); } catch (err) { home = ''; }
  var candidates = [
    process.env.QUARKTV_DATA,
    '/media/internal/quarktv-player',
    home ? path.join(home, '.quarktv-player') : '',
    path.join(os.tmpdir(), 'quarktv-player')
  ];
  for (var i = 0; i < candidates.length; i++) {
    if (candidates[i] && canWrite(candidates[i])) return candidates[i];
  }
  return os.tmpdir();
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return fallback;
  }
}

function writeJson(file, value) {
  mkdirp(path.dirname(file));
  var tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

function Store(dir) {
  this.dir = dir || dataDir();
  mkdirp(this.dir);
  this.sessionFile = path.join(this.dir, 'session.json');
  this.progressFile = path.join(this.dir, 'progress.json');
}

Store.prototype.loadSession = function () {
  return readJson(this.sessionFile, {});
};

Store.prototype.saveSession = function (session) {
  writeJson(this.sessionFile, session || {});
};

Store.prototype.clearSession = function () {
  try { fs.unlinkSync(this.sessionFile); } catch (err) {}
};

Store.prototype.loadProgress = function () {
  return readJson(this.progressFile, {});
};

Store.prototype.saveProgress = function (fid, position, duration) {
  var all = this.loadProgress();
  all[fid] = {
    position: position,
    duration: duration || 0,
    updatedAt: Date.now()
  };
  writeJson(this.progressFile, all);
  return all[fid];
};

Store.prototype.getProgress = function (fid) {
  var all = this.loadProgress();
  return all[fid] || null;
};

module.exports = {
  Store: Store,
  dataDir: dataDir
};
