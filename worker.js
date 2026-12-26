/**
 * Ashwini Communications - Cloudflare Worker
 * Serves the static site + /api/products live from the Google Sheet.
 * Deploy: paste this in the Worker editor, and keep your static files
 * as the Worker's assets (binding name: ASSETS).
 */
const SHEET_ID = "1ONruSD9XQ9LbX0_bT2sDMDSGLCBaGp-D";
const BASE = "https://docs.google.com/spreadsheets/d/" + SHEET_ID + "/gviz/tq?tqx=out:csv&sheet=";

const VAPID_PUBLIC = "BItHRqRT9FdDNAhEHKTqgG5i0bYAghtUOlAI5Sab34kxbZFRM6inPzAmWQnnVMc9XhWDAKk7gHRK5EMQVnjpKRk";
const VAPID_PRIVATE = "klqSwkfTyDxCWm3vn9FCayLhWxKb41Qzw1VjfcncZqg";
const VAPID_SUB = "https://ashwini-communications.digipresence.workers.dev";

function b64url(buf) {
  let s = "";
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlToBytes(t) {
  t = t.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function vapidKey() {
  const pub = b64urlToBytes(VAPID_PUBLIC);
  const x = b64url(pub.slice(1, 33));
  const y = b64url(pub.slice(33, 65));
  return crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x, y, d: VAPID_PRIVATE, ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false, ["sign"]
  );
}
async function vapidJwt(endpoint) {
  const key = await vapidKey();
  const header = b64url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: VAPID_SUB
  })));
  const data = new TextEncoder().encode(header + "." + payload);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, data);
  return header + "." + payload + "." + b64url(sig);
}
function cat() {
  let len = 0;
  for (let i = 0; i < arguments.length; i++) len += arguments[i].length;
  const out = new Uint8Array(len);
  let off = 0;
  for (let i = 0; i < arguments.length; i++) { out.set(arguments[i], off); off += arguments[i].length; }
  return out;
}
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8));
}
async function encryptPayload(sub, text) {
  const enc = new TextEncoder();
  const uaPub = b64urlToBytes(sub.keys.p256dh);
  const authSecret = b64urlToBytes(sub.keys.auth);
  const ecdh = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", ecdh.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaKey }, ecdh.privateKey, 256));

  const info = cat(enc.encode("WebPush: info\u0000"), uaPub, asPub);
  const ikm = await hkdf(authSecret, shared, info, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\u0000"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\u0000"), 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const plain = cat(enc.encode(text), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, plain));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  const body = cat(salt, rs, new Uint8Array([asPub.length]), asPub, cipher);
  return body;
}
async function sendPush(sub, msg, env) {
  try {
    const jwt = await vapidJwt(sub.endpoint);
    const headers = {
      "TTL": "86400",
      "Authorization": "vapid t=" + jwt + ", k=" + VAPID_PUBLIC
    };
    let body = null;
    if (msg && sub.keys && sub.keys.p256dh && sub.keys.auth) {
      body = await encryptPayload(sub, JSON.stringify(msg));
      headers["Content-Encoding"] = "aes128gcm";
      headers["Content-Type"] = "application/octet-stream";
    }
    const res = await fetch(sub.endpoint, { method: "POST", headers, body });
    return res.status;
  } catch (e) {
    return 0;
  }
}
async function runPush(env) {
  if (!env || !env.PUSH) return { ok: false, why: "no kv" };
  const csv = await grab(BASE + "Push");
  if (!csv) return { ok: false, why: "no sheet" };
  const rows = toObjects(parseCSV(csv)).filter(o => truthy(o.send) && (o.title || o.message));
  if (!rows.length) return { ok: true, sent: 0 };

  let sent = [];
  try { sent = JSON.parse((await env.PUSH.get("sent_ids")) || "[]"); } catch (e) {}
  const list = await env.PUSH.list({ prefix: "sub:" });
  let n = 0;

  for (const r of rows) {
    const id = (r.id || r.title || "").trim();
    if (!id || sent.indexOf(id) > -1) continue;

    const msg = {
      title: (r.title || "Ashwini Communications").trim(),
      message: (r.message || "").trim(),
      link: (r.link || "offers.html").trim()
    };
    await env.PUSH.put("latest", JSON.stringify(msg));

    for (const k of list.keys) {
      const raw = await env.PUSH.get(k.name);
      if (!raw) continue;
      let sub = null;
      try { sub = JSON.parse(raw); } catch (e) {}
      if (!sub || !sub.endpoint) continue;
      const st = await sendPush(sub, msg, env);
      if (st === 404 || st === 410) await env.PUSH.delete(k.name);
      else n++;
    }
    sent.push(id);
  }
  await env.PUSH.put("sent_ids", JSON.stringify(sent.slice(-300)));
  return { ok: true, sent: n };
}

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
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runPush(env));
  },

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

    // ---- push notifications ----
    if (url.pathname === "/api/push/subscribe" && request.method === "POST") {
      try {
        const sub = await request.json();
        if (!sub || !sub.endpoint) return new Response("bad", { status: 400 });
        const key = "sub:" + (sub.endpoint.split("/").pop() || "").slice(0, 60);
        await env.PUSH.put(key, JSON.stringify(sub));
        return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
      } catch (e) {
        return new Response("error", { status: 500 });
      }
    }
    if (url.pathname === "/api/push/latest") {
      let latest = {};
      try { latest = JSON.parse((await env.PUSH.get("latest")) || "{}"); } catch (e) {}
      return new Response(JSON.stringify(latest), {
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }
    if (url.pathname === "/api/push/test") {
      // latest message sab subscribers ko dobara bhejo (test ke liye)
      if (!env.PUSH) return new Response("no kv", { status: 500 });
      const list = await env.PUSH.list({ prefix: "sub:" });
      let n = 0, fail = 0;
      for (const k of list.keys) {
        const raw = await env.PUSH.get(k.name);
        if (!raw) continue;
        let sub = null;
        try { sub = JSON.parse(raw); } catch (e) {}
        if (!sub || !sub.endpoint) continue;
        let msg = { title: "Ashwini Communications", message: "Test notification", link: "offers.html" };
        try { msg = JSON.parse((await env.PUSH.get("latest")) || "null") || msg; } catch (e) {}
        const st = await sendPush(sub, msg, env);
        if (st === 404 || st === 410) await env.PUSH.delete(k.name);
        if (st >= 200 && st < 300) n++; else fail++;
      }
      return new Response(JSON.stringify({ ok: true, delivered: n, failed: fail, subs: list.keys.length }), {
        headers: { "content-type": "application/json" }
      });
    }
    if (url.pathname === "/api/push/run") {
      const r = await runPush(env);
      return new Response(JSON.stringify(r), { headers: { "content-type": "application/json" } });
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

export { encryptPayload };
