// @ts-nocheck
// Marcus alarms: the user asks for an alarm on a market. Every 5 minutes this scans those markets with the
// chart-analyst rules (no Claude call, so no API cost) and rings when the trade is ready: in the bell on the site, and on the phone.
// It never places a trade. Phones are registered by gold-alerts in push_subs, and both functions share them.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { decide } from "./rules.ts";
import { cleanPhone, maskPhone, sendSms, smsReady, smsText } from "./sms.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const SITE = "https://trading-journal-rust-seven.vercel.app";
const MAX_ALARMS = 10;

async function push(admin, sub, payload, retry = true) {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ ...payload, url: SITE + "/#bell" }), { TTL: 900, urgency: "high" });
    return true;
  } catch (e) {
    if (e?.statusCode === 404 || e?.statusCode === 410) { await admin.from("push_subs").delete().eq("id", sub.id); return false; }
    if (retry) return await push(admin, sub, payload, false);
    console.error("push failed:", e?.statusCode, String(e?.message || e).slice(0, 150));
    return false;
  }
}

const take = async (admin, uid, kind) => (await admin.rpc("marcus_sms_take", { p_user: uid, p_kind: kind })).data === true;
async function hash(uid, code) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid + ":" + code));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function sendCode(admin, uid, raw) {
  if (!smsReady()) return "Text messages are not switched on yet.";
  const phone = cleanPhone(raw);
  if (!phone) return "Enter the full number with the country code, like +49 151 2345678.";
  if (!await take(admin, uid, "code")) return "Too many codes today. Try again tomorrow.";
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const { error } = await admin.from("marcus_phones").update({ phone, verified: false, code_hash: await hash(uid, code), code_expires: new Date(Date.now() + 10 * 60000).toISOString(), code_tries: 0 }).eq("user_id", uid);
  if (error) return "Could not save the number.";
  return await sendSms(phone, `Trading Journal code: ${code}. It works for 10 minutes.`) ? null : "The text could not be sent. Check the number and try again.";
}

async function scan(symbol, token) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/chart-analyst", {
    method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": token },
    body: JSON.stringify({ symbol, rules_only: true }), signal: AbortSignal.timeout(35000),
  });
  if (!r.ok) throw new Error(symbol + " scan " + r.status);
  return await r.json();
}

async function run(admin, token) {
  const { data: alarms, error } = await admin.from("marcus_alarms").select("user_id,symbol,state");
  if (error) throw new Error("alarms: " + error.message);
  if (!alarms.length) return { alarms: 0 };
  const { data: subs, error: se } = await admin.from("push_subs").select("id,user_id,endpoint,p256dh,auth").in("user_id", [...new Set(alarms.map((a) => a.user_id))]);
  if (se) throw new Error("subs: " + se.message);
  const phones = {};
  if (smsReady()) {
    const { data: ph } = await admin.from("marcus_phones").select("user_id,phone").eq("verified", true).not("phone", "is", null);
    for (const x of ph || []) phones[x.user_id] = x.phone;
  }
  const symbols = [...new Set(alarms.map((a) => a.symbol))], scans = {}, out = { alarms: alarms.length, scanned: 0, failed: [], rung: 0, phones: 0 };
  for (let i = 0; i < symbols.length; i += 5) {
    await Promise.all(symbols.slice(i, i + 5).map(async (s) => {
      try { scans[s] = await scan(s, token); out.scanned++; } catch (e) { console.error("scan failed:", String(e?.message || e).slice(0, 120)); out.failed.push(s); }
    }));
  }
  for (const a of alarms) {
    const { alarm, next } = decide(scans[a.symbol], a.state || {}, Date.now());
    if (!alarm) continue;
    // Saved first, so a problem later on can never make the same alarm ring every 5 minutes.
    const { error: ue } = await admin.from("marcus_alarms").update({ state: next, last_sent: new Date().toISOString() }).eq("user_id", a.user_id).eq("symbol", a.symbol);
    if (ue) { console.error("state:", ue.message); continue; }
    // The bell on the site keeps the same words that go to the phone.
    const { error: be } = await admin.from("marcus_alerts").insert({ user_id: a.user_id, symbol: a.symbol, kind: alarm.kind, title: alarm.title, body: alarm.body });
    if (be) console.error("bell:", be.message);
    out.rung++;
    const res = await Promise.all(subs.filter((s) => s.user_id === a.user_id).map((s) =>
      push(admin, s, { title: alarm.title, body: alarm.body, tag: "marcus-" + a.symbol, alarm: alarm.kind !== "level" })));
    // Texts cost money, so they are only for a trade that is ready, not for the heads-up.
    const phone = phones[a.user_id];
    if (phone && alarm.kind !== "level" && await take(admin, a.user_id, "alarm")) res.push(await sendSms(phone, smsText(alarm.title, alarm.body)));
    out.phones += res.filter(Boolean).length;
  }
  await admin.from("marcus_alerts").delete().lt("created_at", new Date(Date.now() - 30 * 86400000).toISOString());
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

  const ct = req.headers.get("x-cron-token");
  if (ct) {
    const { data: gb } = await admin.from("gold_bias").select("cron_token").eq("id", 1).maybeSingle();
    if (!gb?.cron_token || gb.cron_token !== ct) return json({ error: "Not allowed." }, 401);
    const { data: vap } = await admin.from("push_vapid").select("public_key,private_key").eq("id", 1).maybeSingle();
    if (!vap) return json({ error: "Alerts are not set up on the server." }, 500);
    webpush.setVapidDetails(SITE, vap.public_key, vap.private_key);
    try { return json(await run(admin, ct)); } catch (e) { console.error(String(e?.message || e)); return json({ error: "Run failed." }, 500); }
  }

  const { data: u, error: ue } = await admin.auth.getUser((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
  if (ue || !u?.user) return json({ error: "Sign in required." }, 401);
  const uid = u.user.id;
  let body = {}; try { body = await req.json(); } catch (_) { return json({ error: "Bad request." }, 400); }
  const symbol = String(body?.symbol || "");

  if (body.action === "set" || body.action === "off") {
    if (!/^([A-Z]{6}|US30)$/.test(symbol)) return json({ error: "Unknown market." }, 400);
    if (body.action === "off") {
      const { error } = await admin.from("marcus_alarms").delete().eq("user_id", uid).eq("symbol", symbol);
      if (error) return json({ error: "Could not turn the alarm off." }, 500);
    } else {
      const { count } = await admin.from("marcus_alarms").select("symbol", { count: "exact", head: true }).eq("user_id", uid).neq("symbol", symbol);
      if ((count || 0) >= MAX_ALARMS) return json({ error: `You can have ${MAX_ALARMS} alarms at once. Turn one off first.` }, 400);
      const { error } = await admin.from("marcus_alarms").upsert({ user_id: uid, symbol, state: {} }, { onConflict: "user_id,symbol" });
      if (error) return json({ error: "Could not set the alarm." }, 500);
    }
  } else if (body.action === "read") {
    if (!Number.isSafeInteger(body.upto)) return json({ error: "Bad request." }, 400);
    await admin.from("marcus_alerts").update({ read: true }).eq("user_id", uid).eq("read", false).lte("id", body.upto);
  } else if (body.action === "phone") {
    const err = await sendCode(admin, uid, body.phone);
    if (err) return json({ error: err }, 400);
  } else if (body.action === "code") {
    const { data: ok } = await admin.rpc("marcus_code_check", { p_user: uid, p_hash: await hash(uid, String(body.code || "").replace(/\D/g, "")) });
    if (ok !== true) return json({ error: "That code is wrong or has expired." }, 400);
  } else if (body.action === "phone_off") {
    // The row stays, so removing and adding a number does not reset the daily limits.
    const { error } = await admin.from("marcus_phones").update({ phone: null, verified: false, code_hash: null, code_expires: null }).eq("user_id", uid);
    if (error) return json({ error: "Could not remove the number." }, 500);
  } else if (body.action !== "list") return json({ error: "Unknown action." }, 400);

  const { data: rows, error } = await admin.from("marcus_alarms").select("symbol").eq("user_id", uid).order("created_at");
  if (error) return json({ error: "Could not load your alarms." }, 500);
  const { count: devices } = await admin.from("push_subs").select("id", { count: "exact", head: true }).eq("user_id", uid);
  const { data: alerts } = await admin.from("marcus_alerts").select("id,symbol,kind,title,body,read,created_at").eq("user_id", uid).order("id", { ascending: false }).limit(30);
  const { data: ph } = await admin.from("marcus_phones").select("phone,verified").eq("user_id", uid).maybeSingle();
  return json({ alarms: rows.map((r) => r.symbol), devices: devices || 0, alerts: alerts || [], sms: smsReady(), phone: maskPhone(ph?.phone), verified: !!ph?.verified });
});
