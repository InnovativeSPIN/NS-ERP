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
  const target = new URL(url, self.location.origin);
  if (target.origin !== self.location.origin) target.href = self.location.origin;
  // the page marks it as read, so a reminder that was opened is not sent again
  const id = /^push-(\d+)$/.exec(event.notification.tag || '')?.[1];
  if (id) target.hash = `read-push=${id}`;
  const targetUrl = target.href;
  event.waitUntil(self.clients.openWindow(targetUrl));
});
