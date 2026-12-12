self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'NS-ERP Alert';
  const options = {
    body: data.message || 'You have a new academic notification.',
    tag: data.tag,
    data: { url: data.action_url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  const targetUrl = new URL(url, self.location.origin).origin === self.location.origin ? url : '/';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
