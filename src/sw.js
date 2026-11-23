const CACHE_NAME = 'onwaves-cache-v5';

// Основные файлы для прекеша (чтобы работало без интернета)
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/img/favicons/favicon.ico'
];

function isGiveawayPage(url) {
  return /^\/giveaways(?:\/|$)/.test(url.pathname);
}

async function removeCachedGiveaways() {
  const cache = await caches.open(CACHE_NAME);
  for (const request of await cache.keys()) {
    if (isGiveawayPage(new URL(request.url))) {
      await cache.delete(request);
      continue;
    }
    const response = await cache.match(request);
    if (!(response?.headers.get('content-type') || '').includes('text/html')) continue;
    const html = await response.text();
    if (html.includes('data-giveaway-phase="') || html.includes('"entriesCloseAt":')
        || html.includes('"path":"/giveaways/') || /class="[^"]*\bhs-card-offer--giveaway\b/.test(html)) {
      await cache.delete(request);
    }
  }
}

self.addEventListener('install', function(event) {
  self.skipWaiting(); // Форсируем установку нового воркера
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(PRECACHE_URLS);
    })
  );
});

self.addEventListener('activate', function(event) {
  // Очистка старых кешей при обновлении версии CACHE_NAME
  event.waitUntil(
    caches.keys().then(function(cacheNames) {
      return Promise.all(
        cacheNames.map(function(cacheName) {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(removeCachedGiveaways).then(function() {
      return self.clients.claim();
    })
  );
});

// === ЛОГИКА ОПТИМИЗАЦИИ И КЕШИРОВАНИЯ ===
self.addEventListener('fetch', function(event) {
  const request = event.request;
  const requestUrl = new URL(request.url);

  // Кешируем только базовые GET-запросы к нашему домену
  if (
    requestUrl.hostname === 'localhost' ||
    requestUrl.hostname === '127.0.0.1' ||
    requestUrl.hostname === '[::1]' ||
    request.method !== 'GET' ||
    !request.url.startsWith(self.location.origin)
  ) {
    return;
  }

  // Стратегия 1: Network First для HTML (чтобы Ангуляр всегда обновлялся)
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    var privatePage = /\/(page-user|profile-user|admin|ba-edit|profilebisacc|cabinet-ba)(\/|$)/.test(requestUrl.pathname)
      || /\/(choose-date|confirm-record2?)(\/|$)/.test(requestUrl.pathname);
    const giveawayPage = isGiveawayPage(requestUrl);
    event.respondWith(
      fetch(request)
        .then(function(networkResponse) {
          var contentType = networkResponse.headers.get('content-type') || '';
          if (!privatePage && !giveawayPage && !networkResponse.headers.has('X-OnWaves-Giveaway')
              && networkResponse.ok && contentType.includes('text/html')) {
            var responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then(function(cache) {
              cache.put(request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(function() {
          if (privatePage) {
            return new Response('<!doctype html><title>Нет сети</title><p>Страница личного кабинета недоступна без интернета.</p>', {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
            });
          }
          if (giveawayPage) return caches.match('/index.html');
          return caches.match(request).then(function(cachedResponse) {
            return cachedResponse || caches.match('/index.html');
          });
        })
    );
    return;
  }

  // Не кэшируем API и остальные динамические GET-запросы. В кэш попадают
  // только статические ресурсы приложения.
  const isStaticAsset =
    requestUrl.pathname.startsWith('/assets/') ||
    /\.(?:js|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|map)$/i.test(requestUrl.pathname);

  if (!isStaticAsset) {
    return;
  }

  function isExpectedStaticResponse(response) {
    if (!response || !response.ok) return false;

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const path = requestUrl.pathname.toLowerCase();

    if (/\.(?:js|mjs)$/.test(path)) {
      return contentType.includes('javascript') ||
        contentType.includes('ecmascript') ||
        contentType.includes('application/wasm');
    }

    if (/\.css$/.test(path)) {
      return contentType.includes('text/css');
    }

    // A SPA fallback is never a valid response for a static resource.
    return !contentType.includes('text/html');
  }

  function invalidStaticResponse(networkResponse) {
    const status = networkResponse && networkResponse.status >= 400
      ? networkResponse.status
      : 502;

    return new Response('Static asset is unavailable', {
      status: status,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  }

  // Стратегия 2: Stale-While-Revalidate для JS, CSS и картинок.
  // Ответы с HTML вместо статического файла не используем и не кешируем.
  event.respondWith(
    caches.match(request).then(function(cachedResponse) {
      const fetchPromise = fetch(request).then(function(networkResponse) {
        if (!isExpectedStaticResponse(networkResponse)) {
          return invalidStaticResponse(networkResponse);
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then(function(cache) {
          cache.put(request, responseToCache);
        });
        return networkResponse;
      }).catch(function(error) {
        // Заглушка, чтобы не падало, если нет ни сети, ни кеша
        console.warn('Fetch failed, no cache fallback for:', request.url);
        return new Response('Static asset is unavailable offline', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      });

      // Мгновенно отдаем кеш, а в фоне качаем свежую версию
      return isExpectedStaticResponse(cachedResponse) ? cachedResponse : fetchPromise;
    })
  );
});

// === ЛОГИКА PUSH-УВЕДОМЛЕНИЙ (Адаптирована для старых iOS) ===

// Заменили современный Object.fromEntries на старый добрый цикл
function compact(obj) {
  var result = {};
  for (var key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined) {
      result[key] = obj[key];
    }
  }
  return result;
}

function parsePushPayload(event) {
  var defaults = {
    title: 'OnWaves',
    body: '',
    options: {
      icon: '/assets/icons/icon-192x192.png',
      badge: '/assets/icons/maskable-192x192.png',
      data: {}
    }
  };

  if (!event.data) return defaults;

  try {
    var p = event.data.json();
    // Заменили "??" на безопасные проверки
    var n = (p.notification !== undefined && p.notification !== null) ? p.notification : p;

    var rootData = (p.data != null && typeof p.data === 'object' && !Array.isArray(p.data)) ? p.data : {};
    var nestedData = (n.data != null && typeof n.data === 'object' && !Array.isArray(n.data)) ? n.data : {};
    var mergedData = Object.assign({}, rootData, nestedData);

    var title = n.title || p.title || defaults.title;
    var body = n.body || p.body || '';

    var options = compact({
      body: body,
      icon: n.icon || p.icon || defaults.options.icon,
      badge: n.badge || p.badge || defaults.options.badge,
      image: n.image || p.image,
      tag: n.tag || p.tag,
      renotify: (n.renotify !== undefined) ? n.renotify : p.renotify,
      requireInteraction: (n.requireInteraction !== undefined) ? n.requireInteraction : p.requireInteraction,
      silent: (n.silent !== undefined) ? n.silent : p.silent,
      vibrate: n.vibrate || p.vibrate,
      timestamp: n.timestamp || p.timestamp,
      actions: n.actions || p.actions,
      lang: n.lang || p.lang,
      dir: n.dir || p.dir,
      data: mergedData
    });

    return { title: title, options: options };
  } catch (e) {
    var text = event.data.text();
    return {
      title: defaults.title,
      options: compact({
        body: text,
        icon: defaults.options.icon,
        badge: defaults.options.badge,
        data: {}
      })
    };
  }
}

self.addEventListener('push', function(event) {
  event.waitUntil(
    Promise.resolve().then(function() {
      var payload = parsePushPayload(event);
      return self.registration.showNotification(payload.title, payload.options);
    })
  );
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  var data = event.notification.data || {};
  var url = typeof data.url === 'string' ? data.url : '/';

  if (event.action && data.actionUrls && typeof data.actionUrls === 'object' && data.actionUrls[event.action]) {
    url = data.actionUrls[event.action];
  }

  var fullUrl = new URL(url, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clients) {
      var w = clients[0];
      if (w && 'navigate' in w) {
        return w.navigate(fullUrl).then(function() { return w.focus(); });
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullUrl);
      }
    })
  );
});
