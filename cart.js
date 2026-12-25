/* Ashwini Communications - simple cart (localStorage, no server) */
(function () {
  var KEY = "ac_cart_v1";

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; }
  }
  function write(items) {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) {}
    paintCount();
    document.dispatchEvent(new CustomEvent("ac:cart"));
  }
  function key(it) { return it.id + "|" + (it.ram || "") + "|" + (it.storage || ""); }

  function count() {
    return read().reduce(function (n, it) { return n + (it.qty || 1); }, 0);
  }
  function paintCount() {
    var n = count();
    document.querySelectorAll("[data-cart-count]").forEach(function (el) {
      el.textContent = n > 0 ? n : "";
      el.style.display = n > 0 ? "" : "none";
    });
  }
  function add(item) {
    var items = read(), k = key(item), found = false;
    items.forEach(function (it) {
      if (key(it) === k) { it.qty = (it.qty || 1) + 1; found = true; }
    });
    if (!found) { item.qty = 1; items.push(item); }
    write(items);
    return count();
  }
  function remove(k) {
    write(read().filter(function (it) { return key(it) !== k; }));
  }
  function setQty(k, q) {
    var items = read();
    items.forEach(function (it) { if (key(it) === k) it.qty = Math.max(1, q); });
    write(items);
  }
  function clear() { write([]); }
  function inr(n) { return "\u20b9" + Number(n || 0).toLocaleString("en-IN"); }
  function total() { return read().reduce(function (s, it) { return s + (it.price || 0) * (it.qty || 1); }, 0); }

  function waLink() {
    var items = read();
    var num = (window.AC && window.AC.whatsapp) || "919945537853";
    var lines = ["Hello, I want to order:"];
    items.forEach(function (it, i) {
      lines.push((i + 1) + ") " + it.name + (it.ram ? " - " + it.ram + " + " + it.storage : "") +
        " x" + (it.qty || 1) + " = " + inr((it.price || 0) * (it.qty || 1)));
    });
    lines.push("Total: " + inr(total()));

    try {
      var pr = JSON.parse(localStorage.getItem("ac_profile_v1") || "null");
      if (pr && (pr.name || pr.phone)) {
        lines.push("");
        lines.push("Name: " + (pr.name || "-"));
        lines.push("Phone: " + (pr.phone || "-"));
      }
      var ad = JSON.parse(localStorage.getItem("ac_addresses_v1") || "[]");
      if (ad && ad.length) {
        var a = ad[0];
        lines.push("Address: " + [a.name, a.line, a.city, a.pin].filter(Boolean).join(", "));
        if (a.phone) lines.push("Address phone: " + a.phone);
      }
    } catch (e) {}

    return "https://wa.me/" + num + "?text=" + encodeURIComponent(lines.join("\n"));
  }

  function render(root) {
    var items = read();
    if (!items.length) {
      root.innerHTML = '<div class="cart-empty"><p>Your cart is empty.</p>' +
        '<a class="btn btn-primary" href="mobiles.html">Browse phones</a></div>';
      return;
    }
    root.innerHTML = '<div class="cart-list">' + items.map(function (it) {
      var k = key(it);
      return '<div class="cart-row" data-k="' + k + '">' +
        '<div class="cart-thumb">' + (it.photo ? '<img src="' + it.photo + '" alt="">' : "") + "</div>" +
        '<div class="cart-info"><b>' + it.name + "</b>" +
        (it.ram ? '<small>' + it.ram + " + " + it.storage + "</small>" : "") +
        '<span class="cart-price">' + inr(it.price) + "</span></div>" +
        '<div class="cart-qty"><button type="button" data-dec>-</button>' +
        "<span>" + (it.qty || 1) + "</span>" +
        '<button type="button" data-inc>+</button></div>' +
        '<button class="cart-del" type="button" data-del aria-label="Remove">&#10005;</button>' +
        "</div>";
    }).join("") + "</div>" +
      '<div class="cart-foot"><div class="cart-total">Total <b>' + inr(total()) + "</b></div>" +
      '<a class="btn btn-wa" id="cartWa" href="' + waLink() + '" target="_blank" rel="noopener">Order on WhatsApp</a>' +
      '<button class="btn btn-ghost" type="button" data-clear>Clear cart</button></div>';

    root.querySelectorAll(".cart-row").forEach(function (row) {
      var k = row.getAttribute("data-k");
      var it = items.filter(function (x) { return key(x) === k; })[0];
      row.querySelector("[data-inc]").onclick = function () { setQty(k, (it.qty || 1) + 1); render(root); };
      row.querySelector("[data-dec]").onclick = function () { setQty(k, (it.qty || 1) - 1); render(root); };
      row.querySelector("[data-del]").onclick = function () { remove(k); render(root); };
    });
    var c = root.querySelector("[data-clear]");
    if (c) c.onclick = function () { clear(); render(root); };

    var wa = root.querySelector("#cartWa");
    if (wa) wa.addEventListener("click", function () {
      var items = read();
      if (!items.length) return;
      var now = new Date();
      var ord = {
        id: "AC" + now.getTime().toString().slice(-6),
        date: now.toLocaleDateString("en-IN") + " " + now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        status: "Sent on WhatsApp",
        items: items.map(function (it) { return { name: it.name, ram: it.ram, storage: it.storage, qty: it.qty || 1, price: it.price || 0 }; }),
        total: total()
      };
      if (window.AC_ACCOUNT) window.AC_ACCOUNT.addOrder(ord);
      else {
        try {
          var list = JSON.parse(localStorage.getItem("ac_orders_v1") || "[]");
          list.unshift(ord);
          localStorage.setItem("ac_orders_v1", JSON.stringify(list.slice(0, 50)));
        } catch (e) {}
      }
      clear();
      document.dispatchEvent(new CustomEvent("ac:orders"));
    });
  }

  window.AC_CART = { add: add, remove: remove, setQty: setQty, clear: clear, count: count, items: read, total: total, waLink: waLink };

  document.addEventListener("DOMContentLoaded", function () {
    paintCount();
    var root = document.getElementById("cartRoot");
    if (root) render(root);
  });
  document.addEventListener("ac:cart", function () {
    var root = document.getElementById("cartRoot");
    if (root) render(root);
  });
})();
