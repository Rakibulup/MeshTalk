/* Shows a notification when the web page is closed. The push carries no message content. */
'use strict';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    if (list.some(function (c) { return c.visibilityState === 'visible'; })) return;
    return self.registration.showNotification('MeshTalk', {
      body: 'নতুন মেসেজ বা কল · New message or call', icon: 'icon-192.png', tag: 'meshtalk', renotify: true
    });
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    var chat = e.notification.data && e.notification.data.chat;
    if (!list.length) return self.clients.openWindow('./');
    if (chat) list[0].postMessage({ chat: chat });
    return list[0].focus();
  }));
});
