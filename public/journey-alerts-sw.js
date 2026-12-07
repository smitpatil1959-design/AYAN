self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        const existing = clients.find(
          (client) =>
            new URL(client.url).origin === self.location.origin &&
            new URL(client.url).pathname === "/app/journeys",
        );
        if (existing) return existing.focus();
        return self.clients.openWindow("/app/journeys");
      }),
  );
});
