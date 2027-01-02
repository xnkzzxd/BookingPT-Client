/*
 * XNK — "pembungkus" untuk halaman statis yang berdiri sendiri (Phase AAA, GitHub Pages).
 *
 * Di versi lama aplikasi berjalan di iframe Apps Script dan halaman pembungkus (index.html) mengukur zona aman
 * dan keyboard iPhone, mengatur warna bar Safari, dan menjadi tuan rumah layar "Catat offline". Halaman statis
 * tidak punya iframe, jadi berkas ini menjawab protokol pesan yang SAMA dari dalam halaman itu sendiri:
 * aplikasi (App.html: hostBridge, hostPostTheme, hostSend) mengirim ke window.top, yang di sini adalah window itu
 * sendiri, dan berkas ini membalas. Hanya pesan dari halaman yang sama dan origin yang sama yang dilayani,
 * tanpa token dan tanpa nomor WA. Di dalam bingkai (pembungkus lama) berkas ini tidak melakukan apa pun.
 *
 * Dimuat oleh tools/build-static.js sebelum skrip aplikasi, hanya untuk situs "app". Satu sumber di XNK.
 */
(function () {
  'use strict';
  if (window.top !== window) return;       // di dalam bingkai: pembungkus yang menjawab
  window.XNKHostLocal = true;              // dibaca App.html: jembatan host aktif walau tanpa iframe

  var root = document.documentElement;
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // Layar tidak boleh "memantul" atau menarik-segarkan sendiri (pembungkus lama mengurung halaman di iframe tetap).
  var st = document.createElement('style');
  st.textContent = 'html,body{overscroll-behavior:none}';
  (document.head || root).appendChild(st);

  // Pengukur zona aman: padding dari env(); di level atas iOS memang memberi angka sungguhan.
  var probe = document.createElement('div');
  probe.id = 'sa-probe';
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  root.appendChild(probe);
  // Tinggi area position:fixed yang sebenarnya: di iPhone dari Layar Utama clientHeight tetap lebih pendek (T-3832).
  var area = document.createElement('div');
  area.id = 'fix-probe';
  area.setAttribute('aria-hidden', 'true');
  area.style.cssText = 'position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none';
  root.appendChild(area);

  function standalone() {
    return navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }
  function info() {
    var cs = getComputedStyle(probe), vv = window.visualViewport;
    // Keyboard = bagian halaman di bawah area yang terlihat (bukan saat dicubit-perbesar).
    var kb = vv && Math.abs(vv.scale - 1) < 0.01 ? (area.offsetHeight || root.clientHeight) - vv.height - vv.offsetTop : 0;
    return {
      xnk: 'host', v: 1, ios: ios, standalone: standalone(),
      share: false,   // di level atas navigator.share dan clipboard dipanggil langsung oleh kartu bagikan
      insets: { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 },
      kb: Math.max(0, Math.round(kb))
    };
  }

  var asked = false, raf = 0;
  function send() {
    raf = 0;
    var d = info();
    // iOS kadang membiarkan halaman bergeser setelah keyboard menutup: kembalikan.
    if (!d.kb && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
    if (asked) try { window.postMessage(d, location.origin); } catch (e) {}
  }
  function queue() { if (!raf) raf = requestAnimationFrame(send); }

  // ── "Catat offline": sama dengan offline-host.js, tanpa iframe ───────────────────────────────────
  var ready = false, off = null;
  function offlineHost() {
    off = window.XNKOffline;
    if (!off) return;
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      var sw = (window.XNK_CONFIG && window.XNK_CONFIG.sw) || '';
      if (sw) navigator.serviceWorker.register(sw).catch(function () {});
    }
    off.onReconnect = function () { if (navigator.onLine !== false) location.reload(); };
    // Tanpa sinyal saat dibuka: layar offline hanya bila aplikasi belum menyapa atau ada catatan yang menunggu. Aplikasi dari
    // salinan (service worker) bisa menyapa sebelum atau sesudah titik ini; hasilnya sama: aplikasi tampil, kecuali ada antrean.
    if (navigator.onLine === false && (!ready || off.pending())) off.show();
    else setTimeout(function () { if (!ready) off.offerButton(); }, 10000);
    window.addEventListener('offline', function () { if (!ready) off.show(); });
    window.addEventListener('online', function () { if (off.isOpen() && !ready) off.onReconnect(); });
  }
  function appReady() {
    ready = true;
    if (!off) return;
    off.hideOffer();
    if (off.isOpen() && !off.pending()) off.hide();
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window || e.origin !== location.origin || !e.data) return;   // hanya dari halaman ini sendiri
    var x = e.data.xnk;
    if (x === 'host?') { asked = true; send(); appReady(); }
    else if (typeof x === 'string' && x.indexOf('offline-') === 0) { if (window.XNKOffline) window.XNKOffline.message(e); }
    else if (x === 'theme' && /^#[0-9a-f]{6}$/i.test(e.data.color || '')) {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', e.data.color);
      // Hanya bilah status (meta) dan latar <html> (tarikan di tepi atas iOS). Body TIDAK diwarnai: di sini body adalah
      // halaman aplikasi itu sendiri (beda dengan pembungkus iframe). Dulu body ikut jadi warna band (#161616 gelap,
      // hitam di terang), sehingga bilah cari Klien yang memakai var(--bg) tampak sebagai kotak hitam.
      root.style.background = e.data.color;
    }
    else if (x === 'share' || x === 'copy') { try { window.postMessage({ xnk: x + '-done', ok: false }, location.origin); } catch (er) {} }
  });
  window.addEventListener('resize', queue);
  window.addEventListener('orientationchange', function () { setTimeout(queue, 300); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', queue);
    window.visualViewport.addEventListener('scroll', queue);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', offlineHost);
  else offlineHost();
})();

/*
 * "Versi baru siap" (T-3550). A page that stays open (desktop app in the tray, Home Screen app, Android app in the
 * background) keeps its old code until it is reloaded. When the person comes back to it, download this page again and
 * compare (at most every 10 minutes, about 20 KB; the live sites send no ETag, so the content is compared) and offer to
 * reload. Panel and portal: build-static.js ships it with host-local.js; XNK HQ: build-hq.js; XNK Konten: build-konten.js.
 */
(function () {
  'use strict';
  if (!window.fetch || !/^https?:$/.test(location.protocol)) return;
  var first = null, last = Date.now(), quietUntil = 0, box = null, wait = 0;

  function stamp() {
    return fetch(location.pathname, { cache: 'no-store' }).then(function (r) {
      return r.ok ? r.text() : '';
    }).then(function (t) {
      if (!t) return null;
      var h = 5381;
      for (var i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0;
      return t.length + ':' + h;
    }).catch(function () { return null; });
  }
  function button(label, solid, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'min-height:44px;padding:0 14px;border:0;border-radius:8px;cursor:pointer;font:inherit;' +
      (solid ? 'background:var(--bg,#fff);color:var(--fg,#111)' : 'background:transparent;color:inherit');
    b.addEventListener('click', onClick);
    return b;
  }
  function close() { if (box) box.remove(); box = null; }
  // A sheet, the workout logger or the booking screen is open: don't cover it, ask again when it is closed.
  function busy() {
    return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (el) {
      return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) : el.getClientRects().length > 0;
    });
  }
  function show() {
    if (box) return;
    if (busy()) { clearTimeout(wait); wait = setTimeout(show, 3000); return; }
    box = document.createElement('div');
    box.id = 'xnk-newver';
    box.setAttribute('role', 'status');
    var bar = document.querySelector('.tabbar'), r = bar && bar.getBoundingClientRect();
    box.style.cssText = 'position:fixed;left:12px;right:12px;max-width:420px;margin:0 auto;z-index:100000;display:flex;align-items:center;gap:4px;' +
      'padding:8px 8px 8px 14px;border-radius:12px;background:var(--fg,#111);color:var(--bg,#fff);box-shadow:0 8px 28px rgba(0,0,0,.3);font-size:.875rem;font-weight:600';
    box.style.bottom = r && r.height ? (window.innerHeight - r.top + 8) + 'px' : 'calc(12px + var(--sa-b, 0px))';
    var text = document.createElement('span');
    text.style.flex = '1';
    text.textContent = 'Versi baru siap.';
    box.appendChild(text);
    box.appendChild(button('Nanti', false, function () { quietUntil = Date.now() + 6 * 3600000; close(); }));
    box.appendChild(button('Perbarui', true, function () { location.reload(); }));
    document.body.appendChild(box);
  }
  function look() {
    if (document.hidden || box || Date.now() < quietUntil || Date.now() - last < 10 * 60000) return;
    last = Date.now();
    stamp().then(function (v) {
      if (!v) return;
      if (!first) first = v;
      else if (v !== first) show();
    });
  }
  stamp().then(function (v) { first = v; });
  document.addEventListener('visibilitychange', look);
  window.addEventListener('focus', look);
  setInterval(look, 30 * 60000);
})();
