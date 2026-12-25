/**
 * Ashwini Communications - Cloudflare Worker
 * Serves the static site + /api/products live from the Google Sheet.
 * Deploy: paste this in the Worker editor, and keep your static files
 * as the Worker's assets (binding name: ASSETS).
 */
const SHEET_ID = "1ONruSD9XQ9LbX0_bT2sDMDSGLCBaGp-D";
const BASE = "https://docs.google.com/spreadsheets/d/" + SHEET_ID + "/gviz/tq?tqx=out:csv&sheet=";

function parseCSV(text) {
  const rows = []; let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ""; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== '\r') field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(v => String(v).trim() !== ""));
}
function toObjects(rows) {
  if (!rows.length) return [];
  const head = rows[0].map(h => String(h).trim().toLowerCase());
  return rows.slice(1).map(r => {
    const o = {}; head.forEach((h, i) => { o[h] = r[i] !== undefined ? r[i] : ""; }); return o;
  });
}
const truthy = v => ["TRUE","1","YES","Y"].indexOf(String(v || "").trim().toUpperCase()) > -1;
const num = v => { const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return isNaN(n) ? 0 : n; };
const bandOf = p => !p ? "" : p < 8000 ? "b1" : p < 15000 ? "b2" : p < 25000 ? "b3" : "b4";

const BRAND_FIX = {
  "samsung": "Samsung", "vivo": "vivo", "realme": "Realme", "oppo": "OPPO", "redmi": "Redmi",
  "moto": "Moto", "apple": "Apple", "google": "Google", "xiaomi": "Xiaomi", "oneplus": "OnePlus",
  "infinix": "Infinix", "tecno": "Tecno", "poco": "POCO", "itel": "itel", "lava": "Lava",
  "nokia": "Nokia", "micromax": "Micromax", "nothing": "Nothing", "sony": "Sony", "ai+": "Ai+"
};
function normBrand(b) {
  const raw = (b || "").trim();
  if (!raw) return "";
  return BRAND_FIX[raw.toLowerCase()] || raw;
}
function normName(n, brand) {
  let name = (n || "").trim();
  if (!name) return "";
  const b = normBrand(brand);
  if (b && name.toLowerCase().startsWith(b.toLowerCase())) {
    name = b + name.slice(b.length);
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function mapMobile(o) {
  let price = num(o.price);
  const vlist = [];
  for (let i = 1; i <= 5; i++) {
    const ram = (o["v" + i + "_ram"] || "").trim();
    const sto = (o["v" + i + "_storage"] || "").trim();
    const pr = num(o["v" + i + "_price"]);
    const show = o["v" + i + "_show"];
    if (!ram && !sto && !pr) continue;
    if (show !== undefined && String(show).trim() !== "" && !truthy(show)) continue;
    vlist.push({ ram, storage: sto, price: pr || price });
  }
  if (!price) { for (let k = 1; k <= 5; k++) { const pp = num(o["v" + k + "_price"]); if (pp) { price = pp; break; } } }
  return {
    id: o.slug, name: normName(o.name, o.brand), brand: normBrand(o.brand), band: bandOf(price),
    price, mrp: num(o.mrp) || 0,
    colors: (o.colours || "").split("|").map(s => s.trim()).filter(Boolean),
    variants: vlist,
    photo: (function () {
      var p = (o.photo_url || "").trim();
      if (p && /^https?:/i.test(p)) {
        // Google Drive link -> direct image link
        var m = p.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || p.match(/[?&]id=([a-zA-Z0-9_-]+)/) || p.match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (m && /(drive|docs)\.google\.com/i.test(p)) return "https://lh3.googleusercontent.com/d/" + m[1];
        return p;
      }
      p = p.replace(/^\/?assets\/img\//, "").replace(/^\//, "");
      if (!p) p = o.slug ? o.slug + "-1.webp" : "";
      return p ? "/img/" + p : "";
    })(),
    specs: { display: o.display || "", processor: o.processor || "", camera: o.camera || "", battery: o.battery || "", os: o.os || "" },
    freeWith: (o.free_with || "").split("|").map(s => s.trim()).filter(Boolean),
    stockQty: num(o.stock_qty),
    popular: truthy(o.featured), inStock: truthy(o.in_stock)
  };
}
function mapOffer(o) {
  return {
    publish: truthy(o.publish),
    id: (o.id || "").trim(),
    title: (o.title || "").trim(),
    description: (o.description || "").trim(),
    badge: (o.badge || "").trim(),
    start: (o.start_date || "").trim(),
    end: (o.end_date || "").trim(),
    priority: num(o.priority),
    ctaText: (o.cta_text || "").trim(),
    ctaLink: "offers.html"
  };
}
function offerActive(o) {
  if (!o.publish) return false;
  const t = new Date();
  const day = t.toISOString().slice(0, 10);
  if (o.start && day < o.start) return false;
  if (o.end && day > o.end) return false;
  return true;
}
function mapAccessory(o) {
  return { id: o.slug, name: o.name, category: o.category || "", price: num(o.price), inStock: truthy(o.in_stock) };
}
function mapRepair(o) {
  return { id: o.slug, name: o.name, description: o.description || "", price: num(o.price_from), inStock: truthy(o.publish) };
}
async function grab(url) {
  try {
    const r = await fetch(url, { cf: { cacheTtl: 60 } });
    return r.ok ? await r.text() : "";
  } catch (e) { return ""; }
}
function hasColumn(csv, col) {
  if (!csv) return false;
  const first = csv.split("\n")[0].toLowerCase().replace(/"/g, "");
  return first.split(",").map(c => c.trim()).indexOf(col) > -1;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/products") {
      const [m, a, r, f] = await Promise.all([
        grab(BASE + "Mobiles"), grab(BASE + "Accessories"), grab(BASE + "Repairs"), grab(BASE + "Offers")
      ]);
      const data = {
        updated: new Date().toISOString(),
        products: toObjects(parseCSV(m)).filter(o => truthy(o.publish) && o.slug && o.name).map(mapMobile),
        accessories: hasColumn(a, "category") ? toObjects(parseCSV(a)).filter(o => truthy(o.publish) && o.slug && o.name).map(mapAccessory) : [],
        repairs: hasColumn(r, "description") ? toObjects(parseCSV(r)).filter(o => truthy(o.publish) && o.slug && o.name).map(mapRepair) : [],
        offers: hasColumn(f, "title")
          ? toObjects(parseCSV(f)).map(mapOffer).filter(o => o.id && o.title && offerActive(o))
              .sort((x, y) => (x.priority || 99) - (y.priority || 99))
          : []
      };
      return new Response(JSON.stringify(data), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=60",
          "access-control-allow-origin": "*"
        }
      });
    }

    // images go through /img/ so the worker always handles them
    if (url.pathname.startsWith("/img/")) {
      const file = url.pathname.slice(5);
      try {
        const gh = "https://raw.githubusercontent.com/basavanthukkeri99-coder/1.3-aswini-communications-/main/" + file;
        const r = await fetch(gh, { cf: { cacheTtl: 86400 } });
        if (r.ok) {
          return new Response(r.body, {
            headers: {
              "content-type": r.headers.get("content-type") || "image/webp",
              "cache-control": "public, max-age=86400"
            }
          });
        }
        return new Response("image not found", { status: 404 });
      } catch (e) {
        return new Response("image error", { status: 502 });
      }
    }

    // everything else: serve the uploaded static files
    if (env && env.ASSETS) {
      let res;
      try {
        res = await env.ASSETS.fetch(request);
      } catch (e) {
        res = new Response("asset error", { status: 404 });
      }
      if (res.status !== 404 && res.status !== 500) return res;

      // fallback: images come straight from the public GitHub repo
      if (/\.(webp|jpg|jpeg|png|gif|svg)$/i.test(url.pathname)) {
        try {
          const gh = "https://raw.githubusercontent.com/basavanthukkeri99-coder/1.3-aswini-communications-/main" + url.pathname;
          const r = await fetch(gh, { cf: { cacheTtl: 86400 } });
          if (r.ok) {
            return new Response(r.body, {
              headers: {
                "content-type": r.headers.get("content-type") || "image/webp",
                "cache-control": "public, max-age=86400"
              }
            });
          }
        } catch (e) {}
      }
      return res;
    }
    return new Response("Not found", { status: 404 });
  }
};
