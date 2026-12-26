'use strict';
// Offline cache, persistent storage request and the iOS "Add to Home Screen" hint.
// Optional: the game works without any of this.
(() => {
  const secure = location.protocol === 'https:' || location.hostname === 'localhost';
  // 4.7: inside the Android/iOS app shell (Capacitor) the files are already local: no service worker, no second copy.
  // 5.1: window.CDNative is set by our own iOS app shell (ios/… GameView.swift).
  const nativeShell = !!window.CDNative || !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  if (nativeShell && 'serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(list => list.forEach(r => r.unregister())).catch(() => {});
  if ('serviceWorker' in navigator && secure && !nativeShell) {
    addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }
  // Ask the browser not to evict saved progress under storage pressure.
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then(done => done || navigator.storage.persist()).catch(() => {});
  }
  // Safari deletes website storage after 7 days without a visit; Home Screen apps are not affected.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
  const hint = document.querySelector('#installhint');
  if (hint && ios && !standalone && !nativeShell) hint.hidden = false;
})();
