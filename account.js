/* Ashwini Communications - account page (profile, orders, addresses) - localStorage */
(function () {
  var K_PROFILE = "ac_profile_v1", K_ADDR = "ac_addresses_v1", K_ORDERS = "ac_orders_v1";

  function read(k, def) { try { return JSON.parse(localStorage.getItem(k) || "null") || def; } catch (e) { return def; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function inr(n) { return "\u20b9" + Number(n || 0).toLocaleString("en-IN"); }

  function profile() { return read(K_PROFILE, { name: "", phone: "", email: "" }); }
  function addresses() { return read(K_ADDR, []); }
  function orders() { return read(K_ORDERS, []); }

  window.AC_ACCOUNT = {
    profile: profile,
    saveProfile: function (p) { write(K_PROFILE, p); },
    addresses: addresses,
    saveAddresses: function (a) { write(K_ADDR, a); },
    orders: orders,
    addOrder: function (o) {
      var list = orders();
      list.unshift(o);
      write(K_ORDERS, list.slice(0, 50));
    }
  };

  var tab = "profile";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }

  function renderProfile(root) {
    var p = profile();
    root.innerHTML =
      '<div class="acc-card"><h3>Your details</h3>' +
      '<p class="acc-hint">Saved only on this phone. Used for faster checkout.</p>' +
      '<label class="acc-field"><span>Name</span><input id="pfName" value="' + esc(p.name) + '" placeholder="Your name"></label>' +
      '<label class="acc-field"><span>Phone</span><input id="pfPhone" value="' + esc(p.phone) + '" inputmode="tel" placeholder="10 digit mobile"></label>' +
      '<label class="acc-field"><span>Email (optional)</span><input id="pfEmail" value="' + esc(p.email) + '" inputmode="email" placeholder="you@example.com"></label>' +
      '<button class="btn btn-primary" id="pfSave" type="button">Save profile</button>' +
      '<span class="acc-ok" id="pfOk"></span></div>';
    root.querySelector("#pfSave").onclick = function () {
      var n = root.querySelector("#pfName").value.trim();
      var ph = root.querySelector("#pfPhone").value.trim();
      if (!n || ph.length < 10) { alert("Name and a 10 digit phone number are needed."); return; }
      window.AC_ACCOUNT.saveProfile({ name: n, phone: ph, email: root.querySelector("#pfEmail").value.trim() });
      root.querySelector("#pfOk").textContent = "Saved";
      setTimeout(function () { root.querySelector("#pfOk").textContent = ""; }, 1500);
    };
  }

  function renderOrders(root) {
    var list = orders();
    if (!list.length) {
      root.innerHTML = '<div class="acc-card acc-empty"><h3>No orders yet</h3>' +
        '<p>When you send an order on WhatsApp, it will be saved here.</p>' +
        '<a class="btn btn-primary" href="mobiles.html">Browse phones</a></div>' +
        '<p class="acc-cod">ONLY CASH ON DELIVERY</p>';
      return;
    }
    root.innerHTML = list.map(function (o) {
      return '<div class="acc-card"><div class="acc-order-head"><b>Order ' + esc(o.id) + '</b>' +
        '<span class="acc-status">' + esc(o.status || "Sent on WhatsApp") + '</span></div>' +
        '<div class="acc-date">' + esc(o.date) + '</div>' +
        o.items.map(function (it) {
          return '<div class="acc-item"><span>' + esc(it.name) +
            (it.ram ? " - " + esc(it.ram) + " + " + esc(it.storage) : "") + ' x' + (it.qty || 1) + '</span><b>' +
            inr((it.price || 0) * (it.qty || 1)) + '</b></div>';
        }).join("") +
        '<div class="acc-total">Total <b>' + inr(o.total) + '</b></div></div>';
    }).join("") + '<p class="acc-cod">ONLY CASH ON DELIVERY</p>';
  }

  function renderAddress(root) {
    var list = addresses();
    var html = '<div class="acc-card"><h3>Saved addresses</h3>';
    if (!list.length) html += '<p class="acc-hint">No address saved yet.</p>';
    list.forEach(function (a, i) {
      html += '<div class="acc-addr"><div><b>' + esc(a.label || "Home") + '</b><br>' +
        esc(a.name) + '<br>' + esc(a.line) + ', ' + esc(a.city) + ' - ' + esc(a.pin) +
        '<br>Phone: ' + esc(a.phone) + '</div>' +
        '<button class="acc-del" data-del="' + i + '" type="button">Remove</button></div>';
    });
    html += '<hr class="acc-sep"><h4>Add / edit address</h4>' +
      '<label class="acc-field"><span>Label</span><input id="adLabel" placeholder="Home / Shop"></label>' +
      '<label class="acc-field"><span>Full name</span><input id="adName"></label>' +
      '<label class="acc-field"><span>Address</span><input id="adLine" placeholder="House, street, area"></label>' +
      '<label class="acc-field"><span>City</span><input id="adCity" value="Sankeshwar"></label>' +
      '<label class="acc-field"><span>PIN</span><input id="adPin" inputmode="numeric"></label>' +
      '<label class="acc-field"><span>Phone</span><input id="adPhone" inputmode="tel"></label>' +
      '<button class="btn btn-primary" id="adSave" type="button">Save address</button></div>';
    root.innerHTML = html;

    root.querySelectorAll("[data-del]").forEach(function (b) {
      b.onclick = function () {
        var i = +b.getAttribute("data-del");
        var l = addresses(); l.splice(i, 1); window.AC_ACCOUNT.saveAddresses(l); renderAddress(root);
      };
    });
    root.querySelector("#adSave").onclick = function () {
      var a = {
        label: root.querySelector("#adLabel").value.trim() || "Home",
        name: root.querySelector("#adName").value.trim(),
        line: root.querySelector("#adLine").value.trim(),
        city: root.querySelector("#adCity").value.trim(),
        pin: root.querySelector("#adPin").value.trim(),
        phone: root.querySelector("#adPhone").value.trim()
      };
      if (!a.name || !a.line || !a.pin || a.phone.length < 10) { alert("Please fill name, address, PIN and phone."); return; }
      var l = addresses(); l.push(a); window.AC_ACCOUNT.saveAddresses(l); renderAddress(root);
    };
  }

  function render() {
    var root = document.getElementById("accRoot");
    if (!root) return;
    document.querySelectorAll("[data-tab]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tab") === tab);
    });
    if (tab === "profile") renderProfile(root);
    else if (tab === "orders") renderOrders(root);
    else renderAddress(root);
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () { tab = b.getAttribute("data-tab"); render(); });
    });
    render();
  });
  document.addEventListener("ac:orders", function () { if (tab === "orders") render(); });
})();
