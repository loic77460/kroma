// Kroma : notifications (rendez-vous, commandes, messages…) et pastille rouge sur l'icône
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
const NB = '/__kr_badge';
const getN = async () => { try { const r = await (await caches.open('kr-badge')).match(NB); return r ? +(await r.text()) || 0 : 0; } catch (e) { return 0; } };
const setN = async (n) => { try { await (await caches.open('kr-badge')).put(NB, new Response(String(n))); } catch (e) { /* */ } try { if (self.navigator.setAppBadge) await (n ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge()); } catch (e) { /* */ } };
self.addEventListener('push', (e) => e.waitUntil((async () => { let d = {}; try { d = e.data.json(); } catch (x) { /* */ }
  const ic = String(d.u || '').startsWith('/console') ? '/icon-console-192.png' : '/icon-pro-192.png';
  await self.registration.showNotification(d.t || 'Kroma', { body: d.b || 'Du nouveau dans votre espace.', icon: ic, badge: ic, tag: d.g || undefined, data: { u: d.u || '/pro' } });
  await setN((await getN()) + 1); })()));
self.addEventListener('message', (e) => { if (e.data === 'kr-vu') e.waitUntil(setN(0)); });
self.addEventListener('notificationclick', (e) => { e.notification.close(); const u = new URL((e.notification.data || {}).u || '/pro', self.location.origin);
  e.waitUntil((async () => { await setN(0); const L = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), re = u.pathname === '/console' ? /^\/console(\.html)?\/?$/ : /^\/(pro|espace)?\/?$/, c = L.find((x) => re.test(new URL(x.url).pathname));
    if (c) { try { await c.focus(); c.postMessage({ kr: 'aller', p: u.searchParams.get('aller') || '' }); return; } catch (x) { /* */ } } await self.clients.openWindow(u.pathname + u.search); })()); });
