// Community pins for Christmas Tree Finder.
// Needs a KV namespace bound as PINS (Pages > Settings > Bindings).
const CITIES = {
  ldn: [51.25, 51.72, -0.56, 0.36], man: [53.30, 53.70, -2.75, -1.90], liv: [53.25, 53.62, -3.20, -2.65],
  edi: [55.82, 56.00, -3.50, -3.00], bri: [50.78, 50.98, -0.30, 0.08],
  nyc: [40.45, 40.95, -74.3, -73.65], la: [33.70, 34.35, -118.80, -117.95], chi: [41.64, 42.10, -87.95, -87.52]
};
const KINDS = ["Bodega / deli", "Street stand", "Shop / supermarket", "Other"];
const MAX_TOTAL = 3000, MAX_PER_IP_DAY = 15, MAX_PER_KEY = 12;

const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s, headers: { "content-type": "application/json", "cache-control": "no-store" }
});
const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
async function hash(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map(x => x.toString(16).padStart(2, "0")).join("");
}
async function listAll(kv) {
  const out = []; let cursor;
  do {
    const r = await kv.list({ prefix: "pin:", cursor });
    r.keys.forEach(k => k.metadata && out.push(k.metadata));
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out;
}

export async function onRequestGet({ env }) {
  const pins = (await listAll(env.PINS)).map(({ o, ...p }) => p);
  return json({ pins });
}

export async function onRequestPost({ request, env }) {
  let body; try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  const key = clean(body.key, 80), p = body.pin || {};
  if (key.length < 8) return json({ error: "Bad request" }, 400);
  const city = p.city in CITIES ? p.city : null, lat = +p.lat, lon = +p.lon;
  if (!city) return json({ error: "Unknown city" }, 400);
  const [a, b, c, d] = CITIES[city];
  if (!(lat > a && lat < b && lon > c && lon < d)) return json({ error: "That pin is outside the map" }, 400);
  const name = clean(p.name, 50);
  if (!name) return json({ error: "Give it a name" }, 400);

  const ip = request.headers.get("cf-connecting-ip") || "x";
  const rk = `rl:${await hash(ip)}:${new Date().toISOString().slice(0, 10)}`;
  const used = +(await env.PINS.get(rk) || 0);
  if (used >= MAX_PER_IP_DAY) return json({ error: "That's a lot of pins for one day. Try again tomorrow." }, 429);

  const all = await listAll(env.PINS), owner = await hash(key);
  if (all.length >= MAX_TOTAL) return json({ error: "The map is full for now" }, 503);
  if (all.filter(x => x.o === owner).length >= MAX_PER_KEY) return json({ error: "You've hit 12 pins. Remove one first." }, 429);

  const id = clean(p.id, 40).replace(/[^a-z0-9]/gi, "") || ("c" + Date.now().toString(36));
  const pin = {
    id, city, name, lat: +lat.toFixed(5), lon: +lon.toFixed(5),
    addr: clean(p.addr, 80), sub: KINDS.includes(p.sub) ? p.sub : "Other",
    price: clean(p.price, 30), note: clean(p.note, 90), t: Date.now(), o: owner
  };
  await env.PINS.put("pin:" + id, "", { metadata: pin });
  await env.PINS.put(rk, String(used + 1), { expirationTtl: 90000 });
  const { o, ...pub } = pin;
  return json({ pin: pub });
}

export async function onRequestDelete({ request, env }) {
  const u = new URL(request.url), id = clean(u.searchParams.get("id"), 40), key = clean(u.searchParams.get("key"), 80);
  const r = await env.PINS.list({ prefix: "pin:" + id, limit: 1 });
  const k = r.keys.find(k => k.name === "pin:" + id);
  if (!k) return json({ ok: true });
  if (k.metadata?.o !== await hash(key)) return json({ error: "Not your pin" }, 403);
  await env.PINS.delete("pin:" + id);
  return json({ ok: true });
}
