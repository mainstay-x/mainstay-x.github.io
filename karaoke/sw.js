const GUARDA = 'karaoke-6';
const BASE = new URL('./', self.location).pathname;
const ARQUIVOS = ['', 'cedo.js', 'catalogo.js', 'app.js', 'canal.js', 'supabase.js', 'estilo.css', 'unbounded.woff2', 'instrument-sans.woff2', 'icone-192.png', 'logo-noite.jpg', 'logo-dia.jpg'].map(a => BASE + a);

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(GUARDA).then(c => c.addAll(ARQUIVOS)));
});

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const nome of await caches.keys()) if (nome.startsWith('karaoke-') && nome !== GUARDA) await caches.delete(nome);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  const chave = e.request.mode === 'navigate' ? BASE : url.pathname;
  e.respondWith((async () => {
    const guarda = await caches.open(GUARDA);
    try {
      const r = await fetch(e.request);
      if (r.ok && ARQUIVOS.includes(chave)) e.waitUntil(guarda.put(chave, r.clone()));
      return r;
    } catch (erro) {
      const salvo = await guarda.match(chave);
      if (salvo) return salvo;
      throw erro;
    }
  })());
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.titulo || 'Karaokê', {
    body: d.corpo || 'Abra para ver a fila.',
    tag: 'fila',
    renotify: true,
    requireInteraction: d.tipo === 'vez',
    vibrate: d.tipo === 'vez' ? [300, 120, 300, 120, 600] : [200, 100, 200],
    icon: BASE + 'icone-192.png',
    data: { sala: d.sala || '' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (abertas.length) return abertas[0].focus();
    return self.clients.openWindow(BASE + (e.notification.data.sala ? '?s=' + e.notification.data.sala : ''));
  })());
});
