// Service worker for gold level alerts. Keep this file next to index.html on your site.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (_) { d = { title: 'Gold alert', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(String(d.title || 'Gold alert').slice(0, 120), {
    body: String(d.body || '').slice(0, 300),
    tag: String(d.tag || 'gold'),
    renotify: true,
    data: { url: typeof d.url === 'string' && d.url.startsWith(self.location.origin) ? d.url : self.location.origin + '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
