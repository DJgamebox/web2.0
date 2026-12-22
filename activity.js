(function () {
  'use strict';

  var REPORT_URL = 'https://api.djgamebox.com/api/activity/report';
  var ID_KEY = 'gamebox_activity_anonymous_id';
  var LAST_REPORT_KEY = 'gamebox_activity_last_report';
  var REPORT_INTERVAL = 6 * 60 * 60 * 1000;
  var CHECK_INTERVAL = 15 * 60 * 1000;
  var memoryId = null;
  var memoryLastReport = 0;
  var inFlight = false;

  function createAnonymousId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      var bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      var hex = Array.prototype.map.call(bytes, function (byte) {
        return byte.toString(16).padStart(2, '0');
      }).join('');
      return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    }
    return 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 18);
  }

  function getAnonymousId() {
    var id = null;
    try {
      id = window.localStorage.getItem(ID_KEY);
    } catch (error) {
      id = memoryId;
    }
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(id || '')) {
      id = createAnonymousId();
    }
    memoryId = id;
    try {
      window.localStorage.setItem(ID_KEY, id);
    } catch (error) {
      // 存储不可用时仅在当前页面生命周期内保持 ID，不影响网站使用。
    }
    return id;
  }

  function getLastReport() {
    try {
      return Number(window.localStorage.getItem(LAST_REPORT_KEY)) || 0;
    } catch (error) {
      return memoryLastReport;
    }
  }

  function setLastReport(timestamp) {
    memoryLastReport = timestamp;
    try {
      window.localStorage.setItem(LAST_REPORT_KEY, String(timestamp));
    } catch (error) {
      // 上报失败不阻断页面；存储不可用时使用内存时间。
    }
  }

  function reportActivity() {
    if (inFlight) return;
    var now = Date.now();
    if (now - getLastReport() < REPORT_INTERVAL) return;

    inFlight = true;
    window.fetch(REPORT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform: 'web',
        anonymousId: getAnonymousId()
      }),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      keepalive: true
    }).then(function (response) {
      if (!response.ok) return;
      setLastReport(now);
    }).catch(function () {
      // 网络或接口异常时静默跳过，下次页面显示时重试。
    }).finally(function () {
      inFlight = false;
    });
  }

  function reportWhenVisible() {
    if (document.visibilityState === 'visible') {
      reportActivity();
    }
  }

  reportWhenVisible();
  document.addEventListener('visibilitychange', reportWhenVisible);
  window.addEventListener('pageshow', reportWhenVisible);
  window.setInterval(reportWhenVisible, CHECK_INTERVAL);
})();
