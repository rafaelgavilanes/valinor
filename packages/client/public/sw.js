// Here only so that browsers that still ask for a service worker offer to install the game.
// It keeps nothing and answers nothing: every request goes to the network as before.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
