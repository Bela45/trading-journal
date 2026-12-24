// @ts-nocheck
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { parsePoc } from "./poc.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const SITE = "https://trading-journal-rust-seven.vercel.app";
const txt = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

// TradingView sends whatever the alert message box holds: JSON or plain text
function parseAlert(raw) {
  let o = null;
  try { const j = JSON.parse(raw); if (j && typeof j === "object" && !Array.isArray(j)) o = j; } catch (_) {}
  if (!o) return { sym: "", price: "", tf: "", msg: txt(raw, 300) };
  const p = Number(o.price ?? o.close);
  return {
    sym: txt(o.symbol ?? o.sym ?? o.ticker, 30).toUpperCase().replace(/[^A-Z0-9:._!-]/g, ""),
    price: Number.isFinite(p) ? String(p) : txt(o.price ?? o.close, 20),
    tf: txt(o.timeframe ?? o.tf ?? o.interval, 10),
    msg: txt(o.message ?? o.msg ?? o.text ?? "", 300),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const url = new URL(req.url);
  let raw = "";
  try { raw = await req.text(); if (raw.length > 20000) return json({ error: "Too large." }, 413); } catch (_) { return json({ error: "Bad request." }, 400); }
  const k = url.searchParams.get("k");

  // ---- manage the key from the website (signed in user) ----
  if (!k) {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u?.user) return json({ error: "Sign in required." }, 401);
    const uid = u.user.id;
    let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch (_) {}
    if (body.action === "create") {
      const key = "tvk_" + hex(crypto.getRandomValues(new Uint8Array(24)).buffer);
      const { error } = await admin.from("tv_keys").upsert({ user_id: uid, key_hash: await sha(key), created_at: new Date().toISOString(), last_used: null, total: 0, win_start: null, win_count: 0 });
      if (error) return json({ error: "Could not create the link." }, 500);
      return json({ key });
    }
    if (body.action === "revoke") { await admin.from("tv_keys").delete().eq("user_id", uid); return json({ ok: true }); }
    const { data: r } = await admin.from("tv_keys").select("created_at,last_used,total").eq("user_id", uid).maybeSingle();
    return json({ has_key: !!r, ...(r || {}) });
  }

  // ---- TradingView posts an alert ----
  if (!/^tvk_[0-9a-f]{48}$/.test(k)) return json({ error: "Invalid link." }, 401);
  const { data: kr } = await admin.from("tv_keys").select("user_id,win_start,win_count").eq("key_hash", await sha(k)).maybeSingle();
  if (!kr) return json({ error: "Invalid link." }, 401);
  const uid = kr.user_id, now = Date.now();
  const fresh = kr.win_start && now - Date.parse(kr.win_start) < 3600 * 1000;
  if (fresh && kr.win_count >= 60) return json({ error: "Too many alerts this hour." }, 429);
  await admin.from("tv_keys").update({ win_start: fresh ? kr.win_start : new Date().toISOString(), win_count: fresh ? kr.win_count + 1 : 1, last_used: new Date().toISOString() }).eq("user_id", uid);

  // The hourly point of control values go to the scans, not to the journal or the phone. Everyone's scans use them, so only
  // the owner's link is accepted.
  const poc = parsePoc(raw);
  if (poc) {
    const n = Object.keys(poc).length;
    if (!n) return json({ error: "No usable values." }, 400);
    const { data: row, error } = await admin.from("tv_poc").update({ data: poc, updated_at: new Date(now).toISOString() }).eq("id", 1).eq("owner_id", uid).select("id");
    if (error) { console.error("tv poc:", error.message); return json({ error: "Could not save the values." }, 500); }
    return row.length ? json({ ok: true, markets: n }) : json({ error: "This link cannot send point of control values." }, 403);
  }

  const a = parseAlert(raw);
  if (!a.sym && !a.msg) return json({ error: "Empty alert." }, 400);
  const entry = { id: "tv-" + now + "-" + hex(crypto.getRandomValues(new Uint8Array(3)).buffer), t: new Date(now).toISOString(), sym: a.sym, price: a.price, tf: a.tf, msg: a.msg, upd: now };

  // save it in the journal (retry if the journal changed in the meantime)
  let saved = false;
  for (let attempt = 0; attempt < 4 && !saved; attempt++) {
    const { data: row } = await admin.from("journal").select("data,updated_at").eq("user_id", uid).maybeSingle();
    const data = row?.data && typeof row.data === "object" ? row.data : {};
    data.tvl = [...(Array.isArray(data.tvl) ? data.tvl : []), entry].slice(-200);
    const stamp = new Date().toISOString();
    if (row) {
      let uq = admin.from("journal").update({ data, updated_at: stamp }).eq("user_id", uid);
      uq = row.updated_at ? uq.eq("updated_at", row.updated_at) : uq.is("updated_at", null);
      const res = await uq.select("user_id");
      if (res.error) break;
      if (res.data?.length) saved = true;
    } else {
      const res = await admin.from("journal").insert({ user_id: uid, data, updated_at: stamp });
      if (!res.error) saved = true;
    }
  }
  const { data: kt } = await admin.from("tv_keys").select("total").eq("user_id", uid).maybeSingle();
  await admin.from("tv_keys").update({ total: (kt?.total || 0) + 1 }).eq("user_id", uid);

  // phone alert
  let pushed = 0;
  try {
    const { data: vap } = await admin.from("push_vapid").select("public_key,private_key").eq("id", 1).maybeSingle();
    const { data: subs } = await admin.from("push_subs").select("*").eq("user_id", uid);
    if (vap && subs?.length) {
      webpush.setVapidDetails(SITE, vap.public_key, vap.private_key);
      const title = "TradingView" + (a.sym ? ": " + a.sym : "");
      const body = [a.msg, a.price ? "Price " + a.price : "", a.tf ? a.tf : ""].filter(Boolean).join(" · ").slice(0, 200) || "Alert";
      for (const s of subs) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title, body, tag: entry.id, url: SITE }), { TTL: 3600, urgency: "high" }); pushed++; }
        catch (e) { if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("push_subs").delete().eq("id", s.id); }
      }
    }
  } catch (e) { console.error("tv push failed:", String(e?.message || e).slice(0, 120)); }
  return json({ ok: true, saved, pushed });
});
