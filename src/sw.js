import {
  precacheAndRoute,
  cleanupOutdatedCaches,
  createHandlerBoundToURL
} from "workbox-precaching";

import {
  registerRoute,
  NavigationRoute
} from "workbox-routing";

import {
  CacheFirst,
  NetworkFirst,
  StaleWhileRevalidate
} from "workbox-strategies";

import { ExpirationPlugin } from "workbox-expiration";

const GOM_BUILD_ID = __GOM_BUILD_ID__;
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

const navigationHandler = createHandlerBoundToURL("/index.html");
registerRoute(
  new NavigationRoute(navigationHandler, {
    denylist: [
      /^\/(?:api|auth|admin|account|donation-result|login|forgot-password|reset-password)(?:\/|$)/
    ]
  })
);

registerRoute(
  ({ request, url }) =>
    request.destination === "image" &&
    url.origin === self.location.origin &&
    url.pathname.startsWith("/images/"),
  new CacheFirst({
    cacheName: "gom-public-images-v1",
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 })]
  })
);

registerRoute(
  ({ request, url }) =>
    url.origin === self.location.origin &&
    ["style", "script", "font"].includes(request.destination),
  new StaleWhileRevalidate({
    cacheName: "gom-public-assets-v1",
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 7 * 24 * 60 * 60 })]
  })
);

registerRoute(
  ({ request, url }) =>
    request.destination === "document" &&
    url.origin === self.location.origin &&
    !/^\/(?:api|auth|admin|account|donation-result|login|forgot-password|reset-password)(?:\/|$)/.test(url.pathname),
  new NetworkFirst({
    cacheName: "gom-public-documents-v1",
    networkTimeoutSeconds: 3,
    plugins: [new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 24 * 60 * 60 })]
  })
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "GET_BUILD_ID") {
    event.ports?.[0]?.postMessage({ buildId: GOM_BUILD_ID });
    return;
  }
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Garden of Mercy Foundation", body: "You have a new announcement." };
  }

  const title = data.title || "Garden of Mercy Foundation";
  const campaignId = typeof data.campaignId === "string" &&
    /^[0-9a-f-]{36}$/i.test(data.campaignId) ? data.campaignId : null;
  let analyticsUrl = null;

  // Accept only the foundation's HTTPS API click endpoint. Notification
  // payloads must never turn a click into an arbitrary cross-origin request.
  try {
    const candidate = new URL(data.analyticsUrl);
    if (
      candidate.protocol === "https:" &&
      candidate.hostname === "api.gardenofmercy.org" &&
      /^\/api\/push\/click\/[0-9a-f-]{36}$/i.test(candidate.pathname)
    ) analyticsUrl = candidate.href;
  } catch {
    analyticsUrl = null;
  }

  const options = {
    body: data.body || "You have a new update.",
    icon: "/images/garden_of_mercy_icon.png",
    badge: "/images/garden_of_mercy_icon.png",
    tag: data.tag || "gom-announcement",
    data: {
      url: typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/",
      campaignId,
      analyticsUrl
    },
    vibrate: [100, 50, 100]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const analyticsUrl = event.notification.data?.analyticsUrl;
  const campaignId = event.notification.data?.campaignId;
  const analyticsRequest = analyticsUrl && campaignId
    ? fetch(analyticsUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId }),
        keepalive: true
      }).catch(() => undefined)
    : Promise.resolve();

  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    await analyticsRequest;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target.href);
        return;
      }
    }
    await self.clients.openWindow(target.href);
  })());
});
