(function () {
  'use strict';

  var REPORT_URL = 'https://api.djgamebox.com/api/activity/report';
  var ID_KEY = 'gamebox_activity_anonymous_id';
  var LAST_REPORT_KEY = 'gamebox_activity_last_report';
  var LAST_REPORT_DATE_KEY = 'gamebox_activity_last_report_date';
  var CHECK_INTERVAL = 15 * 60 * 1000;
  var BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
  var memoryId = null;
  var memoryLastReport = 0;
  var memoryLastReportDate = '';
  var inFlight = false;

  function isValidDateKey(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  function getBeijingDateKey(timestamp) {
    return new Date(Number(timestamp) + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
  }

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
      return Number(window.localStorage.getItem(LAST_REPORT_KEY)) || memoryLastReport || 0;
    } catch (error) {
      return memoryLastReport || 0;
    }
  }

  function getLastReportDate() {
    var stored = '';
    try {
      stored = window.localStorage.getItem(LAST_REPORT_DATE_KEY) || '';
    } catch (error) {
      stored = '';
    }
    if (isValidDateKey(stored)) {
      memoryLastReportDate = stored;
      return stored;
    }
    if (isValidDateKey(memoryLastReportDate)) return memoryLastReportDate;
    var lastReport = getLastReport();
    return lastReport > 0 ? getBeijingDateKey(lastReport) : '';
  }

  function setLastReport(timestamp, dateKey) {
    memoryLastReport = timestamp;
    memoryLastReportDate = dateKey;
    try {
      window.localStorage.setItem(LAST_REPORT_KEY, String(timestamp));
      window.localStorage.setItem(LAST_REPORT_DATE_KEY, dateKey);
    } catch (error) {
      // 存储不可用时使用内存状态；上报失败不会进入这里。
    }
  }

  function reportActivityLocked() {
    if (inFlight) return Promise.resolve();
    var now = Date.now();
    var today = getBeijingDateKey(now);
    if (getLastReportDate() === today) return Promise.resolve();

    inFlight = true;
    var httpOk = false;
    return Promise.resolve().then(function () {
      return window.fetch(REPORT_URL, {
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
      });
    }).then(function (response) {
      if (!response.ok) return null;
      httpOk = true;
      if (typeof response.json !== 'function') return null;
      return response.json().then(function (data) {
        return data;
      }, function () {
        return null;
      });
    }).then(function (data) {
      if (!httpOk) return;
      var completedAt = Date.now();
      var responseDate = data && isValidDateKey(data.activeDate) ? data.activeDate : '';
      setLastReport(completedAt, responseDate || getBeijingDateKey(completedAt));
    }).catch(function () {
      // 网络或接口异常时静默跳过，下次页面显示时重试。
    }).finally(function () {
      inFlight = false;
    });
  }

  function reportActivity() {
    try {
      var locks = window.navigator && window.navigator.locks;
      if (locks && typeof locks.request === 'function') {
        locks.request('djgamebox-activity-daily-report', { ifAvailable: true }, function (lock) {
          if (!lock) return null;
          return reportActivityLocked();
        }).catch(function () {
          return reportActivityLocked();
        });
        return;
      }
    } catch (error) {
      // 浏览器不支持 Web Locks 时退回单页面防重。
    }
    reportActivityLocked();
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
