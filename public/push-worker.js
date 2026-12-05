self.addEventListener('push', event => {
  let data = {};
  try { data = event.data?.json() ?? {}; } catch {}
  const view = data.target === 'opportunities' ? 'opportunities' : 'notifications';
  event.waitUntil(self.registration.showNotification('BaiSeri', {
    body: typeof data.body === 'string' ? data.body : 'Je hebt een nieuwe melding.',
    icon: '/icons/baiseri-192.png',
    tag: typeof data.tag === 'string' ? data.tag : 'baiseri',
    data: { view },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const view = event.notification.data?.view === 'opportunities' ? 'opportunities' : 'notifications';
  const target = new URL('/?view=' + view, self.location.origin).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(client => new URL(client.url).origin === self.location.origin);
    if (tab) {
      await tab.navigate(target);
      return tab.focus();
    }
    return self.clients.openWindow(target);
  })());
});
