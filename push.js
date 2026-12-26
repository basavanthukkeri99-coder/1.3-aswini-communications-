/* Ashwini Communications - push notification subscribe */
(function () {
  var VAPID = "BItHRqRT9FdDNAhEHKTqgG5i0bYAghtUOlAI5Sab34kxbZFRM6inPzAmWQnnVMc9XhWDAKk7gHRK5EMQVnjpKRk";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;

  function b64ToBytes(t) {
    t = t.replace(/-/g, "+").replace(/_/g, "/");
    while (t.length % 4) t += "=";
    var bin = atob(t), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function save(sub) {
    fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(sub)
    }).catch(function () {});
  }

  function subscribe() {
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (existing) {
        if (existing) { save(existing); return existing; }
        return reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToBytes(VAPID)
        }).then(function (sub) { save(sub); return sub; });
      });
    }).catch(function () {});
  }

  navigator.serviceWorker.register("sw.js").then(function (reg) {
    if (Notification.permission === "granted") { subscribe(); return; }
    if (Notification.permission === "denied") return;

    // chhota prompt box
    var box = document.createElement("div");
    box.className = "push-prompt";
    box.innerHTML =
      '<div class="push-prompt-in">' +
        '<div><b>Offers and new phone updates</b><small>Allow once and you will get a notification whenever a new offer is posted.</small></div>' +
        '<div class="push-prompt-btns">' +
          '<button type="button" class="btn btn-primary btn-sm" data-push-allow>Allow</button>' +
          '<button type="button" class="push-prompt-no" data-push-no>Not now</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(box);
    setTimeout(function () { box.classList.add("show"); }, 2500);

    box.querySelector("[data-push-allow]").addEventListener("click", function () {
      box.classList.remove("show");
      Notification.requestPermission().then(function (p) {
        if (p === "granted") subscribe();
      });
    });
    box.querySelector("[data-push-no]").addEventListener("click", function () {
      box.classList.remove("show");
      try { sessionStorage.setItem("ac_push_no", "1"); } catch (e) {}
    });
  }).catch(function () {});
})();
