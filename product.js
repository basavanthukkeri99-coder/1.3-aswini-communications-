/* ==========================================================================
   Product detail page — reads ?id= and renders from window.AC_PRODUCTS
   ========================================================================== */
(function () {
  "use strict";

  function dict() {
    var lang = document.documentElement.lang === "kn" ? "kn" : "en";
    return (window.AC_I18N && window.AC_I18N[lang]) || {};
  }
  function L(k, fb) {
    var v = dict()[k];
    return typeof v === "string" ? v : (fb || k);
  }
  function inr(n) {
    try { return "\u20b9" + Number(n).toLocaleString("en-IN"); }
    catch (e) { return "\u20b9" + n; }
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function stars(r) {
    var full = Math.round(r);
    var out = "";
    for (var i = 1; i <= 5; i++) out += i <= full ? "\u2605" : "\u2606";
    return out;
  }

  var GALS = ["gal0", "gal1", "gal2", "gal3", "gal4", "gal5"];
  var slideTimer = null;

  function tile(product) {
    var src = product.photo || "";
    if (!src) {
      return '<div class="pdp-tile gal0"><div class="pdp-phone"><span class="notch"></span></div>' +
        '<span class="initials pdp-initials">' + (product.brand || "").slice(0, 2).toUpperCase() + "</span></div>";
    }
    return '<div class="pdp-tile gal0"><img class="pdp-photo" src="' + src +
      '" alt="" decoding="async" onerror="this.remove()"></div>';
  }

  function render() {
    var root = document.getElementById("pdpRoot");
    if (!root) return;
    document.body.classList.remove("has-pdp-bar");

    var id = new URLSearchParams(location.search).get("id") || "";
    var all = window.AC_DATA || window.AC_PRODUCTS || [];
    var p = all.filter(function (x) { return x.id === id; })[0];

    if (!p) {
      root.innerHTML =
        '<div class="empty-state show" style="margin-top:1rem">' +
        '<h2 style="margin:0 0 .4rem">' + esc(L("pd.notfound", "Product not found")) + "</h2>" +
        '<a class="btn btn-primary" href="mobiles.html" style="margin-top:1rem">' +
        esc(L("pd.back", "Back to all phones")) + "</a></div>";
      return;
    }

    document.title = p.name + " | Ashwini Communications";
    document.body.classList.add("has-pdp-bar");
    var crumb = document.getElementById("pdpCrumb");
    if (crumb) crumb.textContent = p.name;

    var brandCount = all.filter(function (x) { return x.brand === p.brand; }).length;
    var off = p.mrp > p.price ? Math.round((p.mrp - p.price) * 100 / p.mrp) : 0;

    /* ---------- single photo ---------- */
    var mainTile = tile(p);

    /* ---------- variants ---------- */
    var variants = p.variants.map(function (v, i) {
      var lbl = v.ram ? (v.ram + " + " + v.storage) : L("pd.standard", "Standard");
      return '<button class="variant' + (i === 0 ? " active" : "") + '" type="button" data-variant="' + i +
        '"><span>' + esc(lbl) + "</span><strong>" + inr(v.price) + "</strong></button>";
    }).join("");

    /* ---------- colours ---------- */
    var colours = p.colors.map(function (c, i) {
      return '<button class="colour' + (i === 0 ? " active" : "") + '" type="button" data-colour="' + i +
        '" title="' + esc(c) + '"><span class="sw sw' + (i % 5) + '"></span>' + esc(c) + "</button>";
    }).join("");

    /* ---------- highlights ---------- */
    var highlights = [
      p.specs.display, p.specs.camera, p.specs.battery, p.specs.processor
    ].filter(function (h) { return h; }).map(function (h) {
      return '<li><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' + esc(h) + "</li>";
    }).join("");

    /* ---------- specs ---------- */
    var specRows = [
      ["spec.display", p.specs.display], ["spec.processor", p.specs.processor],
      ["spec.camera", p.specs.camera], ["spec.battery", p.specs.battery],
      ["spec.os", p.specs.os]
    ].filter(function (r) { return r[1]; }).map(function (r) {
      return "<tr><th>" + esc(L(r[0], r[0].split(".")[1])) + "</th><td>" + esc(r[1]) + "</td></tr>";
    }).join("");

    /* ---------- similar ---------- */
    var similar = all.filter(function (x) { return x.brand === p.brand && x.id !== p.id; }).slice(0, 4);
    if (similar.length < 4) {
      similar = similar.concat(all.filter(function (x) {
        return x.brand !== p.brand && x.band === p.band;
      }).slice(0, 4 - similar.length));
    }
    var simHtml = similar.map(function (s) {
      var offS = s.mrp > s.price ? Math.round((s.mrp - s.price) * 100 / s.mrp) : 0;
      return '<a class="product" href="product.html?id=' + s.id + '" style="text-decoration:none">' +
        '<div class="product-art"><div class="ph"></div><span class="initials">' +
        esc(s.brand.slice(0, 2).toUpperCase()) + "</span></div>" +
        '<div class="product-body"><div class="product-brand">' + esc(s.brand) + "</div>" +
        '<h3 class="product-name">' + esc(s.name) + "</h3>" +
        '<div class="price-row"><span class="p-now">' + inr(s.price) + "</span>" +
        (offS ? '<span class="p-off">' + offS + "% " + esc(L("pd.off", "off")) + "</span>" : "") +
        "</div></div></a>";
    }).join("");

    function waDetails(v) {
      var lines = ["Hello, I would like to order:"];
      lines.push(p.name + (v && v.ram ? " - " + v.ram + " + " + v.storage : "") +
        (v && v.price ? " = " + inr(v.price) : ""));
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
      return lines.join("\n");
    }
    var waText = waDetails(p.variants[0] || { price: p.price });

    root.innerHTML =
      '<div class="pdp">' +
        '<div class="pdp-gallery">' +
          '<div class="pdp-main" id="pdpMain">' + mainTile + "</div>" +
        "</div>" +
        '<div class="pdp-info">' +
          '<a class="pdp-brand" href="mobiles.html?brand=' + encodeURIComponent(p.brand) + '">' +
            esc(p.brand) + " \u00b7 " + brandCount + " " + esc(L("pd.models", "models")) + "</a>" +
          "<h1>" + esc(p.name) + "</h1>" +
          '<div class="pdp-price">' +
            (p.price > 0
              ? '<span class="now">' + inr(p.price) + "</span>" +
                (p.mrp > p.price ? '<span class="mrp">' + inr(p.mrp) + "</span>" : "") +
                (off ? '<span class="off">' + off + "% " + esc(L("pd.off", "off")) + "</span>" : "")
              : '<span class="now ask" data-i18n="price.ask">' + esc(L("price.ask", "Call for price")) + "</span>") +
            "</div>" +
          ((p.freeWith && p.freeWith.length) ? '<div class="pdp-block"><h3>Free with this phone</h3><p class="pdp-free">' + esc(p.freeWith.join(", ")) + '</p></div>' : '') +
          (p.stockQty === 0 ? '<p class="pdp-stock oos">Out of stock</p>' : (p.stockQty > 0 && p.stockQty <= 2 ? '<p class="pdp-stock low">Only ' + p.stockQty + ' left</p>' : '')) +
          (variants ? '<div class="pdp-block"><h3>' + esc(L("pd.variants", "Variants")) + '</h3><div class="variants">' + variants + "</div></div>" : "") +
          (colours ? '<div class="pdp-block"><h3>' + esc(L("pd.colours", "Colours")) + '</h3><div class="colours">' + colours + "</div></div>" : "") +
          (highlights ? '<div class="pdp-block"><h3>' + esc(L("pd.highlights", "Highlights")) + '</h3><ul class="highlights">' + highlights + "</ul></div>" : "") +
          '<div class="pdp-cta">' +
            '<a class="btn btn-wa btn-block" href="https://wa.me/' + window.AC.whatsapp + "?text=" + encodeURIComponent(waText) + '" target="_blank" rel="noopener" data-wa-link>' +
              esc(L("pd.waorder", "Order on WhatsApp")) + "</a>" +
            '<a class="btn btn-ghost btn-block" href="tel:' + window.AC.phoneRaw + '">' + esc(L("pd.callorder", "Call to order")) + " " + esc(window.AC.phoneDisplay) + "</a>" +
          "</div>" +
          '<ul class="pdp-trust"><li>' + esc(L("pd.trust1", "")) + "</li><li>" + esc(L("pd.trust2", "")) + "</li><li>" + esc(L("pd.trust3", "")) + "</li></ul>" +
        "</div>" +
      "</div>" +
      (specRows ? '<section class="pdp-specs"><h2>' + esc(L("pd.specs", "Specifications")) + "</h2><table>" + specRows + "</table></section>" : "") +
      (simHtml ? '<section class="pdp-similar"><h2>' + esc(L("pd.similar", "Similar products")) + '</h2><div class="grid g-4">' + simHtml + "</div></section>" : "") +
      '<div class="pdp-bar"><div><span class="bar-price">' + (p.price > 0 ? inr(p.price) : esc(L("price.ask", "Call for price"))) + "</span><small>" + esc(p.name) + "</small></div>" +
        '<button class="btn btn-cart" type="button" id="pdpAddCart">Add to cart</button>' +
        '<a class="btn btn-wa" href="https://wa.me/' + window.AC.whatsapp + "?text=" + encodeURIComponent(waText) + '" target="_blank" rel="noopener" data-wa-link>' +
        esc(L("pd.order", "Order")) + "</a></div>";

    root.querySelectorAll("[data-wa-link]").forEach(function (a) {
      a.addEventListener("click", function () {
        var act = root.querySelector(".variant.active");
        var vi = act ? +act.getAttribute("data-variant") : 0;
        var v = p.variants[vi] || { price: p.price };
        var now = new Date();
        var ord = {
          id: "AC" + now.getTime().toString().slice(-6),
          date: now.toLocaleDateString("en-IN") + " " + now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
          status: "Sent on WhatsApp",
          items: [{ name: p.name, ram: v.ram || "", storage: v.storage || "", qty: 1, price: v.price || p.price }],
          total: v.price || p.price
        };
        try {
          var list = JSON.parse(localStorage.getItem("ac_orders_v1") || "[]");
          list.unshift(ord);
          localStorage.setItem("ac_orders_v1", JSON.stringify(list.slice(0, 50)));
          document.dispatchEvent(new CustomEvent("ac:orders"));
        } catch (e) {}
      });
    });

    var addBtn = document.getElementById("pdpAddCart");
    if (addBtn && window.AC_CART) {
      addBtn.addEventListener("click", function () {
        var act = root.querySelector(".variant.active");
        var vi = act ? +act.getAttribute("data-variant") : 0;
        var v = p.variants[vi] || {};
        window.AC_CART.add({
          id: p.id, name: p.name, brand: p.brand,
          ram: v.ram || "", storage: v.storage || "",
          price: v.price || p.price, photo: p.photo || ""
        });
        addBtn.textContent = "Added";
        setTimeout(function () { addBtn.textContent = "Add to cart"; }, 1200);
      });
    }

    root.querySelectorAll("[data-variant]").forEach(function (b) {
      b.addEventListener("click", function () {
        root.querySelectorAll("[data-variant]").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        var v = p.variants[+b.getAttribute("data-variant")];
        if (!v || !v.price) return;
        var now = root.querySelector(".pdp-price .now");
        if (now) { now.textContent = inr(v.price); now.classList.remove("ask"); }
        var bar = root.querySelector(".bar-price");
        if (bar) bar.textContent = inr(v.price);
        var mrp = root.querySelector(".pdp-price .mrp");
        if (mrp && p.mrp > v.price) mrp.textContent = inr(p.mrp);
        root.querySelectorAll("[data-wa-link]").forEach(function (a) {
          a.setAttribute("href", "https://wa.me/" + window.AC.whatsapp + "?text=" + encodeURIComponent(waDetails(v)));
        });
      });
    });
    root.querySelectorAll("[data-colour]").forEach(function (b) {
      b.addEventListener("click", function () {
        root.querySelectorAll("[data-colour]").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
      });
    });
  }

  var started = false;
  function start() {
    if (started) return;
    started = true;
    if (window.AC_DATA) { render(); return; }
    fetch("/api/products", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("no api"); return r.json(); })
      .catch(function () {
        return fetch("products.json").then(function (r) { return r.json(); });
      })
      .then(function (d) {
        if (d && d.products && d.products.length) window.AC_DATA = d.products;
        render();
      })
      .catch(function () { render(); });
  }

  document.addEventListener("ac:lang", render);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
