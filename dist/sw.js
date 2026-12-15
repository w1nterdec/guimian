/* 归眠 Service Worker
   目的只有一个：浏览器 PWA 断网也能打开。
   Android 壳内加载的是本地资源，本来就能离线，SW 注册失败无影响。

   策略：
   - 导航请求：网络优先，失败回退缓存（保证能拿到最新 index.html）
   - 静态资源：缓存优先，后台更新（stale-while-revalidate）
   - API 请求（/chat/completions）：完全不接管，直接走网络
*/

const VERSION = 'guimian-v3.7';
const PRECACHE = [
  './',
  'index.html',
  'style.css?v=302',
  'core.js?v=302',
  'app.js?v=302',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'vendor/dexie.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // AI 请求与任何跨域 POST 都不接管
  if (url.pathname.endsWith('/chat/completions')) return;
  if (url.origin !== location.origin) return;

  // 页面导航：网络优先，断网回退缓存
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('index.html', copy));
          return res;
        })
        .catch(() => caches.match('index.html').then((r) => r || Response.error()))
    );
    return;
  }

  // 静态资源：缓存优先 + 后台刷新
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});