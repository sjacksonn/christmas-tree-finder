// Status reports ("Sold out", "Trees in stock"...) and what people paid, per place.
// Shares the PINS KV namespace. Entries expire on their own.
const STATUS = ["still", "low", "sold", "up"];
const HEIGHTS = ["Tabletop", "4ft", "5ft", "6ft", "7ft", "8ft", "9ft+"];
const MAX_PER_IP_DAY = 40;
const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s, headers: { "content-type": "application/json", "cache-control": "no-store" }
});
async function hash(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map(x => x.toString(16).padStart(2, "0")).join("");
}
const validId = i => typeof i === "string" && /^((ldn|man|liv|edi|bri|nyc|la|chi)-[a-z0-9-]{1,70}|c[a-z0-9]{3,40})$/.test(i);

export async function onRequestGet({ env }) {
  const reports = [], paid = [];
  let cursor;
  do {
    const r = await env.PINS.list({ prefix: "fb:", cursor });
    r.keys.forEach(k => { const m = k.metadata; if (!m) return; (m.s ? reports : paid).push(m); });
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return json({ reports, paid });
}

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  if (!validId(b.i)) return json({ error: "Unknown place" }, 400);
  let meta, ttl;
  if (b.type === "r") {
    if (!STATUS.includes(b.s)) return json({ error: "Bad request" }, 400);
    meta = { i: b.i, s: b.s, t: Date.now() }; ttl = 5 * 86400;
  } else if (b.type === "p") {
    const p = Math.round(+b.p * 100) / 100;
    if (!HEIGHTS.includes(b.h) || !(p > 0 && p < 5000)) return json({ error: "Check the height and price" }, 400);
    meta = { i: b.i, h: b.h, p, t: Date.now() }; ttl = 60 * 86400;
  } else return json({ error: "Bad request" }, 400);

  const ip = await hash(request.headers.get("cf-connecting-ip") || "x");
  const rk = `rr:${ip}:${new Date().toISOString().slice(0, 10)}`;
  const used = +(await env.PINS.get(rk) || 0);
  if (used >= MAX_PER_IP_DAY) return json({ error: "That's plenty for today, thank you. Try again tomorrow." }, 429);
  const dk = `rd:${ip}:${b.i}:${b.type === "r" ? b.s : "p"}`;
  if (await env.PINS.get(dk)) return json({ error: "Thanks, you've already said that recently." }, 429);

  const key = `fb:${b.i}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await env.PINS.put(key, "", { metadata: meta, expirationTtl: ttl });
  await env.PINS.put(rk, String(used + 1), { expirationTtl: 90000 });
  await env.PINS.put(dk, "1", { expirationTtl: 600 });
  return json({ ok: true });
}
