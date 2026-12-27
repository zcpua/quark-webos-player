'use strict';

var querystring = require('querystring');
var sign = require('./sign');
var http = require('./http');

var CONFIG = {
  api: 'https://open-api-drive.quark.cn',
  tokenApi: 'https://api.extscreen.com/quarkdrive',
  clientId: 'd3194e61504e493eb6222857bccfed94',
  signKey: 'kw2dvtd7p4t3pjl2d9ed9yc8yej8kw2d',
  appVer: '1.8.2.2',
  channel: 'GENERAL',
  userAgent: 'Mozilla/5.0 (Linux; U; Android 13; zh-cn; M2004J7AC Build/UKQ1.231108.001) AppleWebKit/533.1 (KHTML, like Gecko) Mobile Safari/533.1',
  deviceBrand: 'Xiaomi',
  platform: 'tv',
  deviceName: 'M2004J7AC',
  deviceModel: 'M2004J7AC',
  buildDevice: 'M2004J7AC',
  buildProduct: 'M2004J7AC',
  deviceGpu: 'Adreno (TM) 550',
  activityRect: '{}'
};

function QuarkClient(store, config) {
  this.store = store;
  this.config = config || CONFIG;
  this.session = store.loadSession() || {};
  if (!this.session.deviceId) {
    this.session.deviceId = sign.newDeviceId();
    store.saveSession(this.session);
  }
}

QuarkClient.prototype.deviceParams = function () {
  var c = this.config;
  return {
    app_ver: c.appVer,
    device_id: this.session.deviceId,
    device_brand: c.deviceBrand,
    platform: c.platform,
    device_name: c.deviceName,
    device_model: c.deviceModel,
    build_device: c.buildDevice,
    build_product: c.buildProduct,
    device_gpu: c.deviceGpu,
    activity_rect: c.activityRect,
    channel: c.channel
  };
};

QuarkClient.prototype.save = function () {
  this.store.saveSession(this.session);
};

QuarkClient.prototype.publicSession = function () {
  return {
    loggedIn: !!this.session.refreshToken,
    deviceId: this.session.deviceId,
    nickname: this.session.nickname || '',
    hasAccessToken: !!this.session.accessToken
  };
};

QuarkClient.prototype.apiGet = function (pathname, extra, allowRefresh) {
  var self = this;
  var signed = sign.signRequest('GET', pathname, this.config.signKey, this.session.deviceId);
  var params = this.deviceParams();
  params.req_id = signed.reqId;
  params.access_token = this.session.accessToken || '';
  if (extra) {
    Object.keys(extra).forEach(function (key) { params[key] = extra[key]; });
  }
  var url = this.config.api + pathname + '?' + querystring.stringify(params);
  return http.request({
    url: url,
    method: 'GET',
    headers: {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': this.config.userAgent,
      'x-pan-tm': signed.timestamp,
      'x-pan-token': signed.token,
      'x-pan-client-id': this.config.clientId
    }
  }).then(function (res) {
    var json = http.readJson(res);
    json._httpStatus = res.status;
    if (allowRefresh !== false && self.isTokenError(json) && self.session.refreshToken) {
      return self.refreshAccessToken().then(function () {
        return self.apiGet(pathname, extra, false);
      });
    }
    return json;
  });
};

QuarkClient.prototype.isTokenError = function (json) {
  if (!json) return false;
  var info = String(json.error_info || '').toLowerCase();
  if (json.status === -1 && (json.errno === 10001 || json.errno === 11001)) return true;
  if (info.indexOf('access token') >= 0 || info.indexOf('access_token') >= 0) return true;
  if (info.indexOf('token无效') >= 0 || info.indexOf('token 无效') >= 0) return true;
  return false;
};

QuarkClient.prototype.ensureAccess = function () {
  var self = this;
  if (this.session.accessToken) return Promise.resolve();
  if (!this.session.refreshToken) {
    var err = new Error('not logged in');
    err.code = 'NOT_LOGGED_IN';
    return Promise.reject(err);
  }
  return this.refreshAccessToken().then(function () {
    return self.session.accessToken;
  });
};

QuarkClient.prototype.startLogin = function () {
  var self = this;
  this.session.accessToken = '';
  this.session.queryToken = '';
  this.save();
  return this.apiGet('/oauth/authorize', {
    auth_type: 'code',
    client_id: this.config.clientId,
    scope: 'netdisk',
    qrcode: '1',
    qr_width: '460',
    qr_height: '460'
  }, false).then(function (json) {
    if (!json.query_token || !json.qr_data) {
      throw new Error(json.error_info || 'failed to create login qr');
    }
    self.session.queryToken = json.query_token;
    self.save();
    var raw = String(json.qr_data).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    var buf = Buffer.from(raw, 'base64');
    var mime = 'image/png';
    if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8) mime = 'image/jpeg';
    return {
      queryToken: json.query_token,
      mime: mime,
      imageBase64: raw,
      dataUrl: 'data:' + mime + ';base64,' + raw
    };
  });
};

QuarkClient.prototype.pollLogin = function () {
  var self = this;
  if (!this.session.queryToken) {
    return Promise.resolve({ state: 'idle' });
  }
  return this.apiGet('/oauth/code', {
    client_id: this.config.clientId,
    scope: 'netdisk',
    query_token: this.session.queryToken
  }, false).then(function (json) {
    if (json.code) {
      return self.exchangeCode(json.code).then(function () {
        return { state: 'confirmed' };
      });
    }
    if (json.errno === 11003) return { state: 'waiting', message: json.error_info || '' };
    var info = String(json.error_info || '');
    if (info.indexOf('过期') >= 0 || info.indexOf('失效') >= 0 || json.errno === 11004) {
      return { state: 'expired', message: info };
    }
    return { state: 'waiting', message: info, errno: json.errno || 0 };
  });
};

QuarkClient.prototype.exchangeCode = function (code) {
  return this.tokenRequest({ code: code });
};

QuarkClient.prototype.refreshAccessToken = function () {
  if (!this.session.refreshToken) {
    var err = new Error('missing refresh token');
    err.code = 'NOT_LOGGED_IN';
    return Promise.reject(err);
  }
  return this.tokenRequest({ refresh_token: this.session.refreshToken });
};

QuarkClient.prototype.tokenRequest = function (fields) {
  var self = this;
  var signed = sign.signRequest('POST', '/token', this.config.signKey, this.session.deviceId);
  var body = this.deviceParams();
  body.req_id = signed.reqId;
  Object.keys(fields).forEach(function (key) { body[key] = fields[key]; });
  var payload = JSON.stringify(body);
  return http.request({
    url: this.config.tokenApi + '/token',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
      Accept: 'application/json',
      'User-Agent': this.config.userAgent
    },
    body: payload
  }).then(function (res) {
    var json = http.readJson(res);
    var data = json.data || {};
    if (!data.refresh_token || !data.access_token) {
      var err = new Error(data.error_info || json.message || 'token exchange failed');
      err.code = 'TOKEN_FAILED';
      err.errno = data.errno || json.code;
      throw err;
    }
    self.session.refreshToken = data.refresh_token;
    self.session.accessToken = data.access_token;
    self.session.expiresIn = data.expires_in || 0;
    self.session.queryToken = '';
    self.save();
    return data;
  });
};

QuarkClient.prototype.userInfo = function () {
  var self = this;
  return this.ensureAccess().then(function () {
    return self.apiGet('/user', { method: 'user_info' });
  }).then(function (json) {
    if (json.status === -1 || (json.errno && json.errno !== 0)) {
      throw new Error(json.error_info || 'user info failed');
    }
    var data = json.data || json;
    self.session.nickname = data.nickname || data.username || data.name || self.session.nickname || '';
    self.save();
    return {
      nickname: self.session.nickname,
      raw: data
    };
  });
};

QuarkClient.prototype.listPage = function (parentFid, pageIndex, pageSize) {
  var self = this;
  return this.ensureAccess().then(function () {
    return self.apiGet('/file', {
      method: 'list',
      parent_fid: parentFid || '0',
      order_by: '3',
      desc: '1',
      category: '',
      source: '',
      ex_source: '',
      list_all: '0',
      page_size: String(pageSize || 100),
      page_index: String(pageIndex || 0)
    });
  }).then(function (json) {
    if (json.status === -1 || (json.errno && json.errno !== 0)) {
      throw new Error(json.error_info || 'list failed');
    }
    var data = json.data || {};
    return {
      total: data.total_count || 0,
      files: data.files || []
    };
  });
};

QuarkClient.prototype.listAll = function (parentFid) {
  var self = this;
  var pageSize = 100;
  var pageIndex = 0;
  var files = [];
  function next() {
    return self.listPage(parentFid, pageIndex, pageSize).then(function (page) {
      files = files.concat(page.files);
      if (!page.files.length || files.length >= page.total) return files;
      pageIndex += 1;
      if (pageIndex > 200) return files;
      return next();
    });
  }
  return next();
};

QuarkClient.prototype.downloadLink = function (fid) {
  var self = this;
  return this.ensureAccess().then(function () {
    return self.apiGet('/file', {
      method: 'download',
      group_by: 'source',
      fid: fid,
      resolution: 'low,normal,high,super,2k,4k',
      support: 'dolby_vision'
    });
  }).then(function (json) {
    if (json.status === -1 || (json.errno && json.errno !== 0)) {
      throw new Error(json.error_info || 'download link failed');
    }
    var data = json.data || {};
    if (!data.download_url) throw new Error('empty download url');
    return {
      fid: data.fid || fid,
      name: data.file_name || '',
      size: data.size || 0,
      url: data.download_url
    };
  });
};

QuarkClient.prototype.streamingLink = function (fid, resolution) {
  var self = this;
  return this.ensureAccess().then(function () {
    return self.apiGet('/file', {
      method: 'streaming',
      group_by: 'source',
      fid: fid,
      resolution: 'low,normal,high,super,2k,4k',
      support: 'dolby_vision'
    });
  }).then(function (json) {
    if (json.status === -1 || (json.errno && json.errno !== 0)) {
      throw new Error(json.error_info || 'streaming link failed');
    }
    var infos = ((json.data && json.data.video_info) || []).filter(function (item) {
      return item.url && item.accessable !== 0;
    });
    var chosen = resolution ? infos.filter(function (item) {
      return item.resolution === resolution;
    })[0] : infos[0];
    if (!chosen) throw new Error('no streaming url');
    return {
      url: chosen.url,
      size: chosen.size || 0,
      resolution: chosen.resolution || '',
      qualities: infos.map(function (item) {
        return { id: item.resolution, width: item.width || 0, height: item.height || 0 };
      })
    };
  });
};

QuarkClient.prototype.logout = function () {
  var deviceId = this.session.deviceId;
  this.session = { deviceId: deviceId };
  this.store.clearSession();
  this.save();
};

QuarkClient.CONFIG = CONFIG;
module.exports = QuarkClient;
