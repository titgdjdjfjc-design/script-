// ==UserScript==
// @name         Thiên Tai Tù Tội Loader
// @namespace    http://tampermonkey.net/
// @version      2.3
// @description  Tự kiểm tra OLM.user.js trên GitHub mỗi 20 giây; phát hiện bản mới là reload một lần, sau đó không reload lại
// @match        *://olm.vn/*
// @match        *://*.olm.vn/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        unsafeWindow
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net
// @connect      fast.jsdelivr.net
// @connect      modgame.vercel.app
// @connect      *
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  /* ================= CẤU HÌNH ================= */
  const CONFIG = {
    SOURCES: [
      'https://raw.githubusercontent.com/titgdjdjfjc-design/OLMLoader/refs/heads/main/OLM.user.js',
      'https://cdn.jsdelivr.net/gh/titgdjdjfjc-design/OLMLoader@main/OLM.user.js',
      'https://fast.jsdelivr.net/gh/titgdjdjfjc-design/OLMLoader@main/OLM.user.js'
    ],
    SERVER_WARMUP: 'https://modgame.vercel.app/warmup',
    CHECK_INTERVAL: 20 * 1000,
    REQUEST_TIMEOUT: 20 * 1000,
    RELOAD_DELAY: 1400,
    RELOAD_COOLDOWN: 45 * 1000,
    RELOAD_ON_UPDATE: true,
    DEBUG: true,
    PREFIX: 'OLM_LOADER_'
  };

  const root = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const log = (...a) => { if (CONFIG.DEBUG) console.log('[OLM-Loader]', ...a); };
  const warn = (...a) => console.warn('[OLM-Loader]', ...a);

  const HAS_GM = typeof GM_getValue === 'function' &&
                 typeof GM_setValue === 'function' &&
                 typeof GM_deleteValue === 'function';

  const store = {
    async get(k) {
      try {
        const v = HAS_GM ? await GM_getValue(CONFIG.PREFIX + k) : localStorage.getItem(CONFIG.PREFIX + k);
        return v === undefined || v === null ? null : v;
      } catch (e) { return null; }
    },
    async set(k, v) {
      if (HAS_GM) await GM_setValue(CONFIG.PREFIX + k, v);
      else try { localStorage.setItem(CONFIG.PREFIX + k, v); } catch (_) {}
    },
    async del(k) {
      try {
        if (HAS_GM) await GM_deleteValue(CONFIG.PREFIX + k);
        else localStorage.removeItem(CONFIG.PREFIX + k);
      } catch (e) { /* bỏ qua */ }
    }
  };

  function codeFingerprint(code) {
    const s = String(code || '');
    let h = 5381;
    for (let i = 0; i < s.length; i += 1) h = (((h << 5) + h) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + ':' + s.length;
  }

  /* ================= TOAST: News Coder / Cache chỉ hiện một lần ================= */
  const pendingToasts = [];
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function mountToastHost() {
    let host = document.getElementById('olm-loader-toast-host');
    if (host) return host;
    host = document.createElement('div');
    host.id = 'olm-loader-toast-host';
    host.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none;width:max-content;max-width:94vw;';
    (document.body || document.documentElement).appendChild(host);
    return host;
  }
  function toast(title, sub, kind) {
    pendingToasts.push({ title, sub, kind: kind || 'info' });
    flushToasts();
  }
  function flushToasts() {
    if (!document || !(document.body || document.documentElement)) return;
    while (pendingToasts.length) {
      const item = pendingToasts.shift();
      try {
        const host = mountToastHost();
        const el = document.createElement('div');
        const border = item.kind === 'fresh' ? 'rgba(80,220,150,.55)' : item.kind === 'cache' ? 'rgba(251,191,36,.55)' : item.kind === 'error' ? 'rgba(248,113,113,.65)' : 'rgba(124,108,240,.5)';
        el.style.cssText = 'padding:7px 13px;border-radius:11px;font:600 12px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#fff;background:rgba(18,20,30,.90);border:1px solid ' + border + ';box-shadow:0 8px 24px rgba(0,0,0,.28);text-align:center;max-width:94vw;';
        const titleColor = item.kind === 'fresh' ? '#7bf0b6' : item.kind === 'cache' ? '#ffd166' : item.kind === 'error' ? '#fca5a5' : '#9ecbff';
        el.innerHTML = '<div style="font-weight:800;color:' + titleColor + ';letter-spacing:.2px;">' + escapeHtml(item.title) + '</div>' +
          (item.sub ? '<div style="font-size:11px;opacity:.86;margin-top:1px;">' + escapeHtml(item.sub) + '</div>' : '');
        host.appendChild(el);
        setTimeout(function () {
          el.style.transition = 'opacity .45s ease';
          el.style.opacity = '0';
          setTimeout(function () { try { el.remove(); } catch (_) {} }, 500);
        }, 5600);
      } catch (e) { warn('toast lỗi', e); }
    }
  }
  try { document.addEventListener('DOMContentLoaded', flushToasts, true); } catch (_) {}

  async function noticeMap() {
    try { return JSON.parse(await store.get('NOTICES') || '{}'); } catch (e) { return {}; }
  }
  async function noticeShown(kind, key) {
    try { const v = await noticeMap(); return v[kind + '_' + (key || 'initial')] === 1; } catch (e) { return false; }
  }
  async function markNotice(kind, key) {
    try {
      const v = await noticeMap();
      v[kind + '_' + (key || 'initial')] = 1;
      await store.set('NOTICES', JSON.stringify(v));
    } catch (e) { /* không chặn luồng chính */ }
  }
  async function oneTimeNotice(kind, title, sub) {
    const key = (state.ver || 'initial') + '#' + codeFingerprint(state.code || '');
    if (await noticeShown(kind, key)) return;
    toast(title, sub, kind);
    await markNotice(kind, key);
  }

  /* ================= Gọi ấm server trước khi tải loader ================= */
  function warmServer() {
    try {
      if (typeof fetch !== 'function') return;
      fetch(CONFIG.SERVER_WARMUP, { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).catch(function () {});
    } catch (_) {}
  }

  /* ================= HTTP: GM trước, fetch fallback, mirror không cache ================= */
  function httpGetOnce(url) {
    return new Promise(function (resolve, reject) {
      let done = false;
      let timer = null;
      const finish = function (fn, val) { if (done) return; done = true; if (timer) clearTimeout(timer); fn(val); };
      timer = setTimeout(function () { finish(reject, new Error('timeout ' + url)); }, CONFIG.REQUEST_TIMEOUT);

      function fetchFallback() {
        try {
          let ac = null, tmo = timer;
          if (typeof AbortController !== 'undefined') {
            ac = new AbortController();
            tmo = setTimeout(function () { try { ac.abort(); } catch (_) {} finish(reject, new Error('timeout fetch')); }, CONFIG.REQUEST_TIMEOUT);
          }
          fetch(url, { method: 'GET', cache: 'no-store', credentials: 'omit', signal: ac ? ac.signal : undefined })
            .then(function (r) { return r.text().then(function (text) { finish(resolve, { status: r.status, text: text, source: url }); }); })
            .catch(function (e) { finish(reject, new Error((e && e.message) || 'network error')); });
        } catch (e) { finish(reject, e); }
      }

      if (typeof GM_xmlhttpRequest === 'function') {
        try {
          GM_xmlhttpRequest({
            method: 'GET',
            url: url,
            headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
            timeout: CONFIG.REQUEST_TIMEOUT,
            onload: function (r) { finish(resolve, { status: r.status, text: r.responseText || '', source: url }); },
            onerror: function () { fetchFallback(); },
            ontimeout: function () { fetchFallback(); },
            onabort: function () { fetchFallback(); }
          });
          return;
        } catch (_) {}
      }
      fetchFallback();
    });
  }

  function friendlyLoaderError(e) {
    const raw = String((e && (e.message || e)) || e || 'Không rõ lỗi');
    if (/invalid regexp|invalid regular expression|syntax error|unexpected token/i.test(raw)) return 'Bản tải về không tương thích trình duyệt; đang giữ bản lưu an toàn.';
    if (/timeout/i.test(raw)) return 'Mạng chậm quá ' + Math.round(CONFIG.REQUEST_TIMEOUT / 1000) + 's; đang dùng bản lưu nếu có.';
    if (/404|not found/i.test(raw)) return 'Nguồn tải trả 404: GitHub/CDN hoặc bản deploy chưa sẵn sàng.';
    if (/failed to fetch|networkerror|load failed|network error/i.test(raw)) return 'Mất kết nối tới GitHub/CDN/server; kiểm tra WiFi/4G rồi F5.';
    return raw;
  }

  async function fetchLatest() {
    let lastErr = null;
    for (let i = 0; i < CONFIG.SOURCES.length; i++) {
      try {
        const res = await httpGetOnce(CONFIG.SOURCES[i] + '?_=' + Date.now());
        if (isValidSource(res)) return res;
        lastErr = new Error('Nguồn #' + (i + 1) + ' trả dữ liệu không hợp lệ (HTTP ' + res.status + ')');
      } catch (e) { lastErr = e; }
      await new Promise(function (r) { setTimeout(r, 350 * (i + 1)); });
    }
    throw lastErr || new Error('Không tải được bản cập nhật');
  }

  function isValidSource(res) {
    if (!res || res.status !== 200 || typeof res.text !== 'string') return false;
    if (res.text.length < 200) return false;
    const head = res.text.slice(0, 500).replace(/^\s+/, '').toLowerCase();
    if (head.indexOf('<!doctype') === 0 || head.indexOf('<html') === 0) return false;
    if (head.indexOf('404:') === 0 || head.indexOf('not found') === 0) return false;
    return head.indexOf('userscript') !== -1 || head.indexOf('thien tai') !== -1 || head.indexOf('olm') !== -1;
  }

  function parseVer(c) {
    const m = /^\s*\/\/\s*@version\s+(\S+)/m.exec(c || '');
    return m ? m[1] : '?';
  }
  function cmpVer(a, b) {
    const pa = String(a || '0').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    const pb = String(b || '0').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  /* ================= Chạy code đã tải ================= */
  function execute(code) {
    try {
      const fn = new Function(
        'GM_xmlhttpRequest', 'GM_setValue', 'GM_getValue', 'GM_deleteValue', 'GM_info', 'unsafeWindow',
        code + '\n//# sourceURL=OLM.remote.user.js'
      );
      fn.call(
        window,
        typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : undefined,
        typeof GM_setValue === 'function' ? GM_setValue : undefined,
        typeof GM_getValue === 'function' ? GM_getValue : undefined,
        typeof GM_deleteValue === 'function' ? GM_deleteValue : undefined,
        typeof GM_info !== 'undefined' ? GM_info : undefined,
        root
      );
      return true;
    } catch (e) {
      warn('Lỗi khi chạy code:', e);
      try {
        const s = document.createElement('script');
        s.textContent = code;
        (document.head || document.documentElement).appendChild(s);
        s.remove();
        return true;
      } catch (e2) { warn('Chèn <script> thất bại:', e2); return false; }
    }
  }

  /* ================= Lưu A/B chống mất dữ liệu giữa chừng ================= */
  const state = {
    slot: null,
    code: null,
    ver: null,
    busy: false,
    executedCached: false,
    appliedKey: null,
    reloadPending: false
  };

  async function loadStored() {
    let meta = null;
    try { meta = JSON.parse(await store.get('META')); } catch (e) {}
    if (!meta || (meta.slot !== 'A' && meta.slot !== 'B')) return null;
    const code = await store.get('CODE_' + meta.slot);
    if (typeof code !== 'string' || !code) return null;
    state.slot = meta.slot;
    state.code = code;
    state.ver = meta.ver || parseVer(code);
    state.appliedKey = state.ver + '#' + codeFingerprint(code);
    await store.del('CODE_' + (meta.slot === 'A' ? 'B' : 'A'));
    return code;
  }

  async function saveStored(code) {
    const oldSlot = state.slot;
    const newSlot = oldSlot === 'A' ? 'B' : 'A';
    const ver = parseVer(code);
    await store.set('CODE_' + newSlot, code);
    await store.set('META', JSON.stringify({ slot: newSlot, ver: ver, len: code.length, time: Date.now() }));
    if (oldSlot) await store.del('CODE_' + oldSlot);
    state.slot = newSlot;
    state.code = code;
    state.ver = ver;
    state.appliedKey = ver + '#' + codeFingerprint(code);
  }

  function latestKey(ver, code) {
    return ver + '#' + codeFingerprint(code);
  }

  async function scheduleReload(key) {
    if (!CONFIG.RELOAD_ON_UPDATE || state.reloadPending) return;
    const pending = await store.get('PENDING_APPLIED_KEY');
    const last = Number(await store.get('LAST_RELOAD_AT') || 0);
    const now = Date.now();
    if (!pending && last && now - last < CONFIG.RELOAD_COOLDOWN) {
      log('Reload đang trong cooldown, giữ bản mới trong cache:', key);
      return;
    }
    state.reloadPending = true;
    await store.set('LAST_RELOAD_AT', String(now));
    await store.set('PENDING_APPLIED_KEY', key);
    log('Sẽ reload sau', CONFIG.RELOAD_DELAY, 'ms để lấy bản mới:', key);
    setTimeout(function () {
      try { location.reload(); } catch (_) { state.reloadPending = false; }
    }, CONFIG.RELOAD_DELAY);
  }

  /* ================= Kiểm tra bản mới trên GitHub mỗi 20 giây ================= */
  async function checkForUpdate() {
    if (state.busy) return;
    state.busy = true;
    try {
      const latest = await fetchLatest();
      const newVer = parseVer(latest.text);
      const newKey = latestKey(newVer, latest.text);

      if (!state.code) {
        await saveStored(latest.text);
        state.executedCached = false;
        state.appliedKey = newKey;
        await store.set('APPLIED_KEY', newKey);
        await store.del('PENDING_APPLIED_KEY');
        await oneTimeNotice('fresh', 'News Coder', 'Đã tải bản mới nhất v' + state.ver);
        const ok = execute(latest.text);
        if (!ok) await scheduleReload(newKey);
        return;
      }

      const newer = cmpVer(newVer, state.ver) > 0;
      const changed = latest.text !== state.code;
      const appliedBefore = (await store.get('APPLIED_KEY')) || state.appliedKey;

      if ((newer || changed) && appliedBefore !== newKey) {
        const oldVer = state.ver;
        await saveStored(latest.text);
        await oneTimeNotice('fresh', 'News Coder', 'Cập nhật v' + state.ver + (newer ? ' (thay vì v' + oldVer + ')' : ''));
        await scheduleReload(newKey);
      } else {
        const pending = await store.get('PENDING_APPLIED_KEY');
        state.appliedKey = appliedBefore === newKey ? appliedBefore : newKey;
        if (!pending) await store.set('APPLIED_KEY', state.appliedKey);
        log('Đang giữ bản v' + state.ver + '; không reload lại', state.appliedKey);
      }
    } catch (e) {
      warn('Không kiểm tra được bản mới:', e && e.message ? e.message : e);
      if (!state.code) await oneTimeNotice('error', 'Không tải được loader', friendlyLoaderError(e));
    } finally {
      state.busy = false;
    }
  }

  /* ================= Khởi động ================= */
  (async function main() {
    const IS_TOP = (function () { try { return window.top === window.self; } catch (e) { return false; } })();

    warmServer();

    const cached = await loadStored();
    if (cached) {
      state.executedCached = true;
      const pendingKey = await store.get('PENDING_APPLIED_KEY');
      if (pendingKey === state.appliedKey) {
        await store.del('PENDING_APPLIED_KEY');
        await store.set('APPLIED_KEY', state.appliedKey);
      } else if (!pendingKey) {
        await store.set('APPLIED_KEY', state.appliedKey);
      }
      const ok = execute(cached);
      if (ok) await oneTimeNotice('cache', 'Cache', 'Đang chạy bản lưu v' + state.ver);
      else await oneTimeNotice('error', 'Lỗi khởi động', 'Trình duyệt chặn đoạn mã hoặc cú pháp không hợp lệ; F5 lại hoặc dùng Firefox Focus.');
    } else {
      log('Chưa có bản lưu, đang tải lần đầu...');
    }

    if (IS_TOP) {
      if (root.__olmLoaderTimer) clearInterval(root.__olmLoaderTimer);
      root.__olmLoaderTimer = setInterval(function () { warmServer(); checkForUpdate(); }, CONFIG.CHECK_INTERVAL);
    }

    await checkForUpdate();
    if (!IS_TOP) {
      // iframe không đặt timer riêng, tránh nhiều luồng reload chồng nhau.
    }
  })();
})();
