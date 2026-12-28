// @ts-nocheck
// Sends a signal from the journal to the user's own Signal Copier. See README.md.
import { createClient } from "npm:@supabase/supabase-js@2";
import { cleanHost, cleanKey, cleanSignal, readAnswer } from "./rules.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

async function call(host, key, body) {
  const res = await fetch(`https://${host}/api/signals`, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(40000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: JSON.stringify(body),
  });
  const text = (await res.text()).slice(0, 50000);
  let answer = null; try { answer = JSON.parse(text); } catch (_) {}
  return { status: res.status, answer };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return json({ error: "Sign in required." }, 401);
  const uid = u.user.id;
  let body; try { const raw = await req.text(); if (raw.length > 5000) return json({ error: "Too large." }, 413); body = JSON.parse(raw); } catch (_) { return json({ error: "Bad request." }, 400); }

  if (body?.action === "connect") {
    const host = cleanHost(body.host), key = cleanKey(body.key);
    if (!host) return json({ error: "Enter the copier's web address, for example my-copier.zap.cloud." }, 400);
    if (!key) return json({ error: "That is not a copier key. It starts with sc_." }, 400);
    // An empty signal is refused by the copier after it has checked the key, so nothing can be traded here.
    let r; try { r = await call(host, key, {}); } catch (_) { return json({ error: "Could not reach the copier at that address." }, 502); }
    if (r.status === 401) return json({ error: "The copier did not accept this key. Create a new one and try again." }, 400);
    if (r.status !== 422) return json({ error: r.status === 429 ? "Too many wrong keys. Wait 15 minutes, then try again." : "There is no Signal Copier at that address." }, 400);
    const { error } = await admin.from("copier_links").upsert({ user_id: uid, host, key, created_at: new Date().toISOString(), last_used: null });
    return error ? json({ error: "Could not save the connection." }, 500) : json({ host });
  }
  if (body?.action === "disconnect") {
    const { error } = await admin.from("copier_links").delete().eq("user_id", uid);
    return error ? json({ error: "Could not disconnect." }, 500) : json({ ok: true });
  }

  const { data: link, error } = await admin.from("copier_links").select("host,key").eq("user_id", uid).maybeSingle();
  if (error) return json({ error: "Could not read the connection." }, 500);
  if (body?.action === "status") return json({ host: link?.host || null });
  if (body?.action !== "send") return json({ error: "Unknown action." }, 400);
  if (!link) return json({ error: "Connect your copier first." }, 400);
  let signal; try { signal = cleanSignal(body.signal); } catch (e) { return json({ error: e.message }, 400); }
  let r; try { r = await call(link.host, link.key, signal); } catch (_) {
    return json({ unknown: true, message: "No answer from the copier." });
  }
  if (r.status >= 500) return json({ unknown: true, message: "The copier did not finish answering." });
  await admin.from("copier_links").update({ last_used: new Date().toISOString() }).eq("user_id", uid);
  return json(readAnswer(r.status, r.answer));
});
