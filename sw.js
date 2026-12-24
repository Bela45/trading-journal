// Shows the phone alerts sent by the gold-alerts and marcus-alarms Edge Functions.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Trading Journal', {
    body: d.body || '', icon: 'icon-192.png', data: { url: d.url },
    vibrate: d.alarm ? [400, 150, 400, 150, 400] : [200],
    requireInteraction: !!d.alarm,
    // Same tag replaces the old message, and renotify makes the phone sound again.
    ...(d.tag ? { tag: d.tag, renotify: true } : {}),
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  // Only ever open this site, whatever the message says.
  let url = self.registration.scope;
  try { const u = new URL(e.notification.data.url, url); if (u.origin === self.location.origin) url = u.href; } catch (_) { /* keep the site */ }
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    if (open.length) {
      try {
        // Marcus alarms open the bell, where the same message is kept.
        if (url.endsWith('#bell')) open[0].postMessage({ bell: true });
        return await open[0].focus();
      } catch (_) { /* open a new window instead */ }
    }
    return self.clients.openWindow(url);
  })());
});
