// Shows "your turn" alerts while the game is closed, and opens the game when one is tapped.
// The server only sends an alert to a player who isn't looking at the game.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {body: event.data ? event.data.text() : ""};
  }
  event.waitUntil(self.registration.showNotification(data.title || "Higher or Lower", {
    body: data.body || "",
    tag: data.tag || "higher-or-lower",
    renotify: true,
    icon: "/images/icons/icon-192.png",
    badge: "/images/icons/icon-192.png",
    data: {url: data.url || "/"}
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: "window", includeUncontrolled: true});
    // Reuse the open game if there is one, else open it
    const open = windows.find((client) => client.url === target) || windows[0];
    if (open) {
      if (open.url !== target && "navigate" in open) await open.navigate(target).catch(() => null);
      return open.focus();
    }
    return self.clients.openWindow(target);
  })());
});
