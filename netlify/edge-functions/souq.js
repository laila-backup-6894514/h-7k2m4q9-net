/* سوق المحاصيل — API. المفتاح هنا على السيرفر بس. */
const TURSO_URL = "https://cropboard-abdo-exp.aws-us-west-2.turso.io";
const TURSO_TOKEN = "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3OTc2Mzk4MjEsImlkIjoiMDFhMjhiNzgtOWQwMS03MWUyLTkzN2EtZWY3MGIxMDMzYTc3Iiwia2lkIjoid3IxaXlYQjBpZkZYRHcwbEVIUzhwUTJhMnV3YU1RVng2bFpRVTVySU16NCIsInJpZCI6IjgyOWJlMWJkLTZmZWYtNDQ3Ni05OTc2LTdiYTI4ZWQ3YWEwNCJ9.Wzxkd18DfwyIEF6KiOyW-GP3z349IBvX8JB_qEzp29iWu9f7SDfs_BRrvPf1dXb6pdvyinSMT_2Lp7eVbwXCDA";
const PUBLIC_COLS =
  "id,created_at,kind,farmer_name,phone,crop,quantity,unit,price,governorate,place,notes,status,sold_price,sold_at,reports";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

async function db(requests) {
  const res = await fetch(TURSO_URL + "/v2/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + TURSO_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ requests: [...requests.map((r) => ({ type: "execute", stmt: r })), { type: "close" }] }),
  });
  const body = await res.json();
  if (body.error) throw new Error(String(body.error));
  return (body.results || []).map((r) => (r.type === "ok" ? r.response.result : null));
}

function rows(result) {
  if (!result) return [];
  const names = (result.cols || []).map((c) => c.name);
  return (result.rows || []).map((r) => {
    const o = {};
    for (let i = 0; i < names.length; i++) {
      const cell = r[i] || {};
      const t = cell.type;
      o[names[i]] = t === "null" ? null : t === "integer" ? parseInt(cell.value, 10)
        : t === "float" ? parseFloat(cell.value) : cell.value;
    }
    return o;
  });
}

const UNITS = ["كيلو", "قنطار", "طن", "شيكارة", "كرتونة"];
const PHONE = /^01[0125][0-9]{8}$/;
const UUID = /^[0-9a-fA-F-]{36}$/;

const postTimes = new Map();
const ipTimes = new Map();

function limited(key, map, max, windowMs) {
  const now = Date.now();
  const list = (map.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) { map.set(key, list); return true; }
  list.push(now);
  map.set(key, list);
  return false;
}

const clean = (v) => String(v ?? "").trim();
const num = (v) => ({ type: Number.isInteger(v) ? "integer" : "float", value: String(v) });
const t = (v) => ({ type: "text", value: v });
const bad = (field, message) => json({ error: "invalid", field, message }, 400);

export default async (request) => {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS });

  try {
    if (path === "/api/posts" && request.method === "GET") {
      const since = new Date(Date.now() - 90 * 86400000).toISOString();
      const res = await db([{
        sql: "SELECT " + PUBLIC_COLS +
          " FROM posts WHERE created_at >= ? AND status <> 'hidden' ORDER BY created_at DESC LIMIT 500",
        args: [t(since)],
      }]);
      return json({ posts: rows(res[0]) });
    }

    if (path === "/api/posts" && request.method === "POST") {
      const b = await request.json().catch(() => ({}));
      const ip = request.headers.get("x-nf-client-connection-ip") || request.headers.get("cf-connecting-ip") || "unknown";
      if (limited("ip:" + ip, ipTimes, 20, 3600000)) return json({ error: "too-many" }, 429);

      const name = clean(b.farmer_name);
      const phone = clean(b.phone).replace(/\D/g, "");
      const crop = clean(b.crop);
      const kind = b.kind === "want" ? "want" : "offer";
      const unit = clean(b.unit);
      const qty = Number(b.quantity);
      const price = b.price === null || b.price === "" || b.price === undefined ? null : Number(b.price);
      const id = clean(b.id);
      const key = clean(b.manage_key);

      if (name.length < 2 || name.length > 60) return bad("farmer_name", "اكتب اسمك");
      if (!PHONE.test(phone)) return bad("phone", "رقم الموبايل لازم 11 رقم ويبدأ بـ 01");
      if (crop.length < 2 || crop.length > 60) return bad("crop", "اكتب اسم المحصول");
      if (!isFinite(qty) || qty <= 0 || qty > 1000000) return bad("quantity", "اكتب الكمية");
      if (!UNITS.includes(unit)) return bad("unit", "اختار الوحدة");
      if (price !== null && (!isFinite(price) || price < 0 || price > 1000000)) return bad("price", "السعر غلط");
      if (!UUID.test(id) || !UUID.test(key)) return bad("id", "طلب غلط");
      if (clean(b.notes).length > 300) return bad("notes", "الكلام زيادة عن ٣٠٠ حرف");
      if (limited("phone:" + phone, postTimes, 3, 3600000)) return json({ error: "too-many" }, 429);

      await db([{
        sql: "INSERT INTO posts (id,created_at,kind,farmer_name,phone,crop,quantity,unit,price,governorate,place,notes,status,reports,manage_key) " +
          "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'open',0,?)",
        args: [t(id), t(new Date().toISOString()), t(kind), t(name), t(phone), t(crop), num(qty), t(unit),
          price === null ? { type: "null" } : num(price),
          clean(b.governorate) ? t(clean(b.governorate)) : { type: "null" },
          clean(b.place) ? t(clean(b.place)) : { type: "null" },
          clean(b.notes) ? t(clean(b.notes)) : { type: "null" },
          t(key)],
      }]);
      return json({ id }, 201);
    }

    if (path === "/api/sold" || path === "/api/reopen" || path === "/api/delete") {
      const b = await request.json().catch(() => ({}));
      const id = clean(b.id), key = clean(b.key);
      if (!UUID.test(id) || !UUID.test(key)) return json({ error: "bad-request" }, 400);

      if (path === "/api/delete") {
        const res = await db([{ sql: "DELETE FROM posts WHERE id=? AND manage_key=?", args: [t(id), t(key)] }]);
        if (!Number(res[0]?.affected_row_count || 0)) return json({ error: "not-yours" }, 403);
        return json({ ok: true });
      }
      if (path === "/api/reopen") {
        const res = await db([{
          sql: "UPDATE posts SET status='open', sold_price=NULL, sold_at=NULL WHERE id=? AND manage_key=?",
          args: [t(id), t(key)],
        }]);
        if (!Number(res[0]?.affected_row_count || 0)) return json({ error: "not-yours" }, 403);
        return json({ ok: true });
      }
      const price = Number(b.price);
      if (!isFinite(price) || price <= 0 || price > 1000000) return json({ error: "bad-price" }, 400);
      const res = await db([{
        sql: "UPDATE posts SET status='sold', sold_price=?, sold_at=? WHERE id=? AND manage_key=?",
        args: [num(price), t(new Date().toISOString()), t(id), t(key)],
      }]);
      if (!Number(res[0]?.affected_row_count || 0)) return json({ error: "not-yours" }, 403);
      return json({ ok: true });
    }

    if (path === "/api/report" && request.method === "POST") {
      const b = await request.json().catch(() => ({}));
      const id = clean(b.id), device = clean(b.device);
      if (!UUID.test(id) || !UUID.test(device)) return json({ error: "bad-request" }, 400);
      const ins = await db([{
        sql: "INSERT OR IGNORE INTO reports (post_id, device_id, created_at) VALUES (?,?,?)",
        args: [t(id), t(device), t(new Date().toISOString())],
      }]);
      if (!Number(ins[0]?.affected_row_count || 0)) return json({ added: 0 });
      await db([{
        sql: "UPDATE posts SET reports = reports + 1, status = CASE WHEN reports + 1 >= 3 THEN 'hidden' ELSE status END WHERE id = ?",
        args: [t(id)],
      }]);
      return json({ added: 1 });
    }

    return json({ error: "not-found" }, 404);
  } catch (e) {
    return json({ error: "server", message: String(e) }, 500);
  }
};

export const config = { path: "/api/*" };
