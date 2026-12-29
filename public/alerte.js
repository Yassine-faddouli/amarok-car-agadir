/* Amarok Car: shows the owner's phone alerts, also when the page is closed. It keeps nothing and touches no other page. */
const HOME = '/admin', NAME = 'Amarok Car', ICON = '/img/icon-192.png', BADGE = '/img/badge.png';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) { }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.t || NAME, { body: d.b || 'Nouvelle réservation. Touchez pour l’ouvrir.', icon: ICON, badge: BADGE, tag: d.g || 'amk', renotify: true, lang: 'fr' }),
    self.clients.matchAll({ type: 'window' }).then(l => l.forEach(c => c.postMessage('amk-new')))]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => { const c = l.find(c => new URL(c.url).pathname.replace(/\/$/, '') === HOME.replace(/\/$/, '')); return c ? c.focus() : self.clients.openWindow(HOME); }));
});
