/* Ashwini Communications - service worker for push notifications */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener("push", function (e) {
  e.waitUntil((async function () {
    var d = { title: "Ashwini Communications", message: "New offer is live. Tap to see.", link: "offers.html" };
    try {
      var r = await fetch("/api/push/latest", { cache: "no-store" });
      if (r.ok) {
        var j = await r.json();
        if (j && j.title) d = Object.assign(d, j);
      }
    } catch (err) {}
    await self.registration.showNotification(d.title || "Ashwini Communications", {
      body: d.message || "",
      icon: "favicon.svg",
      badge: "favicon.svg",
      data: { url: d.link || "offers.html" }
    });
  })());
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "offers.html";
  e.waitUntil(clients.openWindow(url));
});
