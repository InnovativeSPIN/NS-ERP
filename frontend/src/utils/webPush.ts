// Registers this browser with the server for notifications that arrive while the app is closed
const toKey = (value: string) => {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
};

const authHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('authToken');
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

export const subscribeToPush = async (): Promise<boolean> => {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return false;
    if (!localStorage.getItem('authToken')) return false;
    const { publicKey } = await (await fetch('/api/v1/notifications/push/public-key', { headers: authHeaders() })).json();
    if (!publicKey) return false;
    await navigator.serviceWorker.register('/sw.js');
    const registration = await navigator.serviceWorker.ready;
    const subscription = (await registration.pushManager.getSubscription())
      ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }));
    const response = await fetch('/api/v1/notifications/push/subscribe', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(subscription.toJSON()),
    });
    return response.ok;
  } catch (error) {
    console.warn('Push notifications are not available:', error);
    return false;
  }
};
