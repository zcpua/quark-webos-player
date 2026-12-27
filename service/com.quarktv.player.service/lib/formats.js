'use strict';

// Keep file discovery, playback preference and proxy MIME types in sync.
// Recognition does not imply the hardware can decode the original stream.
var formats = Object.create(null);
function register(extensions, mime, streamFirst) {
  extensions.split(' ').forEach(function (ext) {
    formats[ext] = { mime: mime, streamFirst: !!streamFirst };
  });
}

register('mp4 m4v', 'video/mp4');
register('mov', 'video/quicktime');
register('3gp 3gpp', 'video/3gpp');
register('3g2 3gpp2', 'video/3gpp2');
register('ts trp tp mts m2ts m2t', 'video/mp2t');
register('mpg mpeg mpe m1v m2v vob dat', 'video/mpeg');
register('avi', 'video/x-msvideo', true);
register('wmv', 'video/x-ms-wmv', true);
register('asf', 'video/x-ms-asf', true);
register('mkv mk3d', 'video/x-matroska', true);
register('webm', 'video/webm', true);
register('flv', 'video/x-flv', true);
register('f4v mp4v', 'video/mp4', true);
register('rm rmvb', 'application/vnd.rn-realmedia', true);
register('ogv ogm', 'video/ogg', true);
register('divx xvid', 'video/x-msvideo', true);
register('mxf', 'application/mxf', true);
register('h264 264 avc', 'video/h264', true);
register('h265 265 hevc', 'video/h265', true);
register('iso', 'application/octet-stream', true);

function extension(name) {
  var match = /\.([a-z0-9]{1,8})$/i.exec(name || '');
  return match ? match[1].toLowerCase() : '';
}

function isVideo(name, category, mime) {
  var ext = extension(name);
  if (/^video\//i.test(mime || '')) return true;
  // Generic data files and disc images should not interrupt automatic playback.
  if (ext === 'dat') return Number(category) === 1 || /^avseq\d+\.dat$/i.test(name);
  return !!formats[ext];
}

function preferStream(name) {
  var format = formats[extension(name)];
  return !format || format.streamFirst;
}

function videoType(name, upstream) {
  var format = formats[extension(name)];
  return format ? format.mime : upstream || 'application/octet-stream';
}

module.exports = { extension: extension, isVideo: isVideo, preferStream: preferStream, videoType: videoType };
