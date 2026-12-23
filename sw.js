// Avisos: solo muestra lo que manda el servidor y abre la web al tocarlo.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { /* aviso sin datos */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Falta uno', { body: d.body || '', icon: '/icon-192.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => (l[0] ? l[0].focus() : self.clients.openWindow('/'))));
});
