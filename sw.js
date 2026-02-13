const CACHE_NAME = 'ahorroapp-v3-optimized';
const DATA_CACHE_NAME = 'ahorroapp-data-v1';
const KEEP_ALIVE_INTERVAL = 30000; // 30 segundos
const MAX_IDLE_TIME = 300000; // 5 minutos

const urlsToCache = [
  '/',
  '/index.html',
  '/styles.css',
  '/script.js',
  '/manifest.json'
];

let lastActivity = Date.now();
let keepAliveTimer;

// Sistema de keep-alive para mantener el SW activo
function startKeepAlive() {
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  
  keepAliveTimer = setInterval(() => {
    const now = Date.now();
    if (now - lastActivity < MAX_IDLE_TIME) {
      // Enviar heartbeat a todos los clientes
      self.clients.matchAll().then(clients => {
        clients.forEach(client => {
          client.postMessage({
            type: 'HEARTBEAT',
            timestamp: now
          });
        });
      });
    }
  }, KEEP_ALIVE_INTERVAL);
}

// Instalar el service worker
self.addEventListener('install', (event) => {
  console.log('SW: Instalando versión optimizada');
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache)),
      caches.open(DATA_CACHE_NAME) // Cache separado para datos
    ])
  );
  self.skipWaiting();
});

// Activar el service worker
self.addEventListener('activate', (event) => {
  console.log('SW: Activando versión optimizada');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME && cacheName !== DATA_CACHE_NAME) {
            console.log('SW: Eliminando cache antiguo:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  
  // Iniciar sistema de keep-alive
  startKeepAlive();
  self.clients.claim();
});

// Estrategia de cache optimizada
self.addEventListener('fetch', (event) => {
  lastActivity = Date.now();
  
  const { request } = event;
  const url = new URL(request.url);
  
  // Estrategia diferente para archivos estáticos vs datos
  if (request.method === 'GET') {
    if (url.pathname.endsWith('.html') || 
        url.pathname.endsWith('.css') || 
        url.pathname.endsWith('.js') || 
        url.pathname.endsWith('.json')) {
      // Cache First para archivos estáticos
      event.respondWith(
        caches.match(request)
          .then(response => {
            if (response) {
              return response;
            }
            return fetch(request).then(fetchResponse => {
              if (fetchResponse && fetchResponse.status === 200) {
                const responseClone = fetchResponse.clone();
                caches.open(CACHE_NAME)
                  .then(cache => cache.put(request, responseClone));
              }
              return fetchResponse;
            });
          })
          .catch(() => caches.match('/index.html'))
      );
    } else {
      // Network First para otros recursos
      event.respondWith(
        fetch(request)
          .then(response => {
            if (response && response.status === 200) {
              const responseClone = response.clone();
              caches.open(DATA_CACHE_NAME)
                .then(cache => cache.put(request, responseClone));
            }
            return response;
          })
          .catch(() => caches.match(request))
      );
    }
  }
});

// Manejar mensajes del cliente
self.addEventListener('message', (event) => {
  lastActivity = Date.now();
  
  if (event.data) {
    switch (event.data.type) {
      case 'SKIP_WAITING':
        self.skipWaiting();
        break;
      case 'KEEP_ALIVE':
        // Responder al cliente para mantener conexión
        event.ports[0]?.postMessage({
          type: 'KEEP_ALIVE_RESPONSE',
          timestamp: Date.now()
        });
        break;
      case 'SAVE_DATA':
        // Guardar datos críticos en cache
        if (event.data.data) {
          caches.open(DATA_CACHE_NAME).then(cache => {
            const response = new Response(JSON.stringify(event.data.data));
            cache.put('/app-data-backup', response);
          });
        }
        break;
    }
  }
});

// Manejar cuando el SW está a punto de ser terminado
self.addEventListener('beforeunload', () => {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
  }
});