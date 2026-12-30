importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js",
  "/firebase-config-public.js"
);

const CACHE_NAME = "aone-attendance-shell-v34";
const APP_SHELL = [
  "/",
  "/index.html",
  "/styles.css",
  "/styles-3d.css",
  "/src/app.js",
  "/src/firebase.js",
  "/src/scene3d.js",
  "/src/tilt3d.js",
  "/src/features.js",
  "/firebase-config.js",
  "/firebase-config-public.js",
  "/manifest.webmanifest",
  "/icons/aone-192.png",
  "/icons/aone-512.png"
];

let messaging;
try {
  firebase.initializeApp(globalThis.aoneFirebaseConfig);
  messaging = firebase.messaging();
  messaging.onBackgroundMessage((payload) => {
    const {
      title = "Aone Sharma Furniture",
      body = "You have an attendance update.",
      url = "/",
      notificationId = "aone-update"
    } = payload.data || {};
    self.registration.showNotification(title, {
      body,
      icon: "/icons/aone-192.png",
      badge: "/icons/aone-192.png",
      tag: notificationId,
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url }
    });
  });
} catch (error) {
  console.warn("Background push is not available in this browser.", error);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      existing.navigate(destination);
      return existing.focus();
    }
    return self.clients.openWindow(destination);
  }));
});

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(
      names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("/index.html")));
    return;
  }
  event.respondWith(
    fetch(event.request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request))
  );
});
