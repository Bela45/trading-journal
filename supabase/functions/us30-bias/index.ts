// @ts-nocheck
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// ---------- pure maths ----------
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function ema(arr, n) { const k = 2 / (n + 1); let e = arr[0]; const out = [e]; for (let i = 1; i < arr.length; i++) { e = arr[i] * k + e * (1 - k); out.push(e); } return out; }
function rsi(c, n = 14) {
  if (c.length <= n) return 50;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
function atr(b, n = 14) {
  if (b.length < 2) return 0;
  const tr = []; for (let i = 1; i < b.length; i++) tr.push(Math.max(b[i].h - b[i].l, Math.abs(b[i].h - b[i - 1].c), Math.abs(b[i].l - b[i - 1].c)));
  const s = tr.slice(-n); return s.reduce((x, y) => x + y, 0) / s.length;
}
function agg4h(bars) {
  const out = []; let key = null;
  for (const b of bars) {
    const k = Math.floor(b.t / 14400);
    if (k !== key) { out.push({ t: k * 14400, o: b.o, h: b.h, l: b.l, c: b.c }); key = k; }
    else { const x = out[out.length - 1]; x.h = Math.max(x.h, b.h); x.l = Math.min(x.l, b.l); x.c = b.c; }
  }
  return out;
}
// candlestick patterns on the last 3 COMPLETED candles. Returns the most recent one found, or null.
function patterns(bars, a, nowSec, secs) {
  const done = bars.filter((x) => x.t + secs <= nowSec), n = done.length;
  if (n < 8 || !a) return null;
  const body = (x) => Math.abs(x.c - x.o), up = (x) => x.c > x.o, dn = (x) => x.c < x.o;
  for (let k = 0; k < 3; k++) {
    const i = n - 1 - k, c = done[i], p = done[i - 1], pp = done[i - 2], rng = c.h - c.l;
    if (!rng || rng < 0.5 * a) continue;
    const lower = Math.min(c.o, c.c) - c.l, upper = c.h - Math.max(c.o, c.c), b = body(c);
    const downCtx = done[i - 1].c < done[i - 5].c, upCtx = done[i - 1].c > done[i - 5].c;
    const hit = (name, d) => ({ n: name, d, ago: k });
    if (dn(p) && up(c) && c.o <= p.c && c.c >= p.o && b > body(p)) return hit("Bullish engulfing", "bull");
    if (up(p) && dn(c) && c.o >= p.c && c.c <= p.o && b > body(p)) return hit("Bearish engulfing", "bear");
    if (pp && dn(pp) && body(pp) >= 0.4 * a && body(p) <= 0.35 * body(pp) && up(c) && c.c > (pp.o + pp.c) / 2) return hit("Morning star", "bull");
    if (pp && up(pp) && body(pp) >= 0.4 * a && body(p) <= 0.35 * body(pp) && dn(c) && c.c < (pp.o + pp.c) / 2) return hit("Evening star", "bear");
    if (b >= 0.05 * rng && lower >= 2 * b && upper <= Math.max(0.3 * b, 0.1 * rng) && downCtx) return hit("Hammer", "bull");
    if (b >= 0.05 * rng && upper >= 2 * b && lower <= Math.max(0.3 * b, 0.1 * rng) && upCtx) return hit("Shooting star", "bear");
  }
  return null;
}
// score from -1 (bearish) to +1 (bullish)
function tf(b) {
  if (b.length < 60) return null;
  const c = b.map((x) => x.c), n = c.length - 1, e20 = ema(c, 20), e50 = ema(c, 50), e200 = b.length >= 200 ? ema(c, 200) : null;
  const px = c[n], r = rsi(c), a = atr(b), apct = a / px || 0.001;
  const trend = px > e50[n] && e20[n] > e50[n] ? 1 : px < e50[n] && e20[n] < e50[n] ? -1 : 0;
  const slow = e200 ? (e50[n] > e200[n] ? 1 : -1) : 0;
  const rs = clamp((r - 50) / 20, -1, 1);
  const roc = px / c[n - 10] - 1, mom = clamp(roc / (apct * 3), -1, 1);
  const score = 0.4 * trend + 0.2 * slow + 0.25 * rs + 0.15 * mom;
  const last = b.slice(-20), prev = b.slice(-40, -20);
  const sh = Math.max(...last.map((x) => x.h)), sl = Math.min(...last.map((x) => x.l));
  const hh = prev.length ? sh > Math.max(...prev.map((x) => x.h)) : false, ll = prev.length ? sl < Math.min(...prev.map((x) => x.l)) : false;
  return { score: +score.toFixed(3), trend: trend > 0 ? "bull" : trend < 0 ? "bear" : "flat", rsi: +r.toFixed(1), price: px, ema20: e20[n], ema50: e50[n], ema200: e200 ? e200[n] : null, atr: a, swingHigh: sh, swingLow: sl, structure: hh && !ll ? "higher highs" : ll && !hh ? "lower lows" : "range", overbought: r >= 70, oversold: r <= 30 };
}
function corr(a, b) {
  const n = Math.min(a.length, b.length); if (n < 20) return null;
  const x = a.slice(-n), y = b.slice(-n), mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
const r2 = (x) => Math.round(x * 100) / 100;

function analyse(dow, vix) {
  const d1 = tf(dow), d4 = tf(agg4h(dow));
  if (!d1 || !d4) throw new Error("not enough price history");
  const v1 = vix ? tf(vix) : null, v4 = vix ? tf(agg4h(vix)) : null, hasV = !!(v1 && v4);
  const nowSec = Math.floor(Date.now() / 1000);
  // how closely the Dow and the VIX (fear index) moved against each other over the last ~3 days of hourly bars
  let cr = null;
  if (hasV) {
    const vm = new Map(vix.map((b) => [b.t, b.c])), da = [], va = [];
    for (const b of dow.slice(-120)) if (vm.has(b.t)) { da.push(b.c); va.push(vm.get(b.t)); }
    const ret = (s) => s.slice(1).map((v, i) => v / s[i] - 1);
    cr = corr(ret(da), ret(va));
  }
  const wV = !hasV ? 0 : cr === null ? 0.2 : cr < -0.2 ? 0.3 : cr > 0.2 ? 0.08 : 0.2;
  const comb = (d, v) => +((1 - wV) * d.score - (v ? wV * v.score : 0)).toFixed(3);
  const c1 = comb(d1, v1), c4 = comb(d4, v4), overall = +(0.4 * c1 + 0.6 * c4).toFixed(3);
  const lab = (s) => (s > 0.2 ? "bullish" : s < -0.2 ? "bearish" : "neutral");
  const bias = lab(overall), aligned = lab(c1) === lab(c4) && lab(c1) !== "neutral";
  const conviction = Math.round(Math.min(95, (Math.abs(overall) / 0.6) * 100));
  const reasons = [];
  const T = (t) => (t === "bull" ? "above its 50 EMA, trend up" : t === "bear" ? "below its 50 EMA, trend down" : "no clean trend");
  reasons.push(`US30 4H is ${T(d4.trend)} (RSI ${d4.rsi}, ${d4.structure}).`);
  reasons.push(`US30 1H is ${T(d1.trend)} (RSI ${d1.rsi}).`);
  if (hasV) {
    const vt = (t) => (t === "bull" ? "rising" : t === "bear" ? "falling" : "flat");
    reasons.push(`VIX (fear index): 4H ${vt(v4.trend)}, 1H ${vt(v1.trend)}.` + (v4.trend === "bull" ? " Rising fear usually weighs on stocks." : v4.trend === "bear" ? " Falling fear usually helps stocks." : ""));
    if (cr !== null) reasons.push(cr < -0.2 ? `The Dow and the VIX are moving in opposite directions as usual (link ${cr.toFixed(2)}), so the VIX signal counts fully.` : cr > 0.2 ? `The Dow and the VIX are moving together right now (link ${cr.toFixed(2)}), so the VIX signal counts less.` : `The Dow and the VIX are not clearly linked right now (link ${cr.toFixed(2)}).`);
  } else reasons.push("VIX data is not available right now, so this reading uses the Dow chart only.");
  if (d4.overbought || d1.overbought) reasons.push("US30 is overbought (RSI 70 or higher). A pullback is possible even in an uptrend.");
  if (d4.oversold || d1.oversold) reasons.push("US30 is oversold (RSI 30 or lower). A bounce is possible even in a downtrend.");
  if (!aligned && lab(c1) !== lab(c4)) reasons.push("1H and 4H disagree, so the picture is mixed. The 4H counts more.");
  const px = d1.price, a4 = d4.atr;
  const levels = { price: r2(px), support: r2(d4.swingLow), resistance: r2(d4.swingHigh), atr4h: r2(a4), flip: bias === "bullish" ? r2(d4.swingLow) : bias === "bearish" ? r2(d4.swingHigh) : null, target: bias === "bullish" ? r2(px + 1.5 * a4) : bias === "bearish" ? r2(px - 1.5 * a4) : null };
  const sp = (s, k) => s.slice(-k).map((b) => b.c);
  const vt1 = v1 ? { trend: v1.trend, rsi: v1.rsi, score: v1.score } : null, vt4 = v4 ? { trend: v4.trend, rsi: v4.rsi, score: v4.score } : null;
  return {
    v: 1, bias, conviction, aligned, score: overall, wV, corr: cr === null ? null : +cr.toFixed(2),
    tf: {
      "1h": { bias: lab(c1), score: c1, dow: { trend: d1.trend, rsi: d1.rsi, score: d1.score }, vix: vt1 },
      "4h": { bias: lab(c4), score: c4, dow: { trend: d4.trend, rsi: d4.rsi, score: d4.score }, vix: vt4 },
    },
    candles: { "1h": patterns(dow, d1.atr, nowSec, 3600), "4h": patterns(agg4h(dow), d4.atr, nowSec, 14400) },
    vixLevel: hasV ? r2(v1.price) : null, levels, reasons,
    spark: { dow: sp(dow, 60).map(r2), vix: hasV ? sp(vix, 60).map(r2) : [] },
    lastBar: new Date(dow[dow.length - 1].t * 1000).toISOString(),
  };
}

// ---------- data ----------
async function yahoo(sym) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=60m&range=60d&includePrePost=false`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; journal/1.0)", Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${sym} ${r.status}`);
  const j = await r.json(), res = j?.chart?.result?.[0];
  if (!res?.timestamp) throw new Error(`${sym} no data`);
  const q = res.indicators.quote[0], out = [];
  res.timestamp.forEach((t, i) => { if (q.close[i] != null && q.high[i] != null && q.low[i] != null && q.open[i] != null) out.push({ t, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] }); });
  return out;
}
async function firstOf(syms) { let err; for (const s of syms) { try { const b = await yahoo(s); if (b.length >= 200) return { sym: s, bars: b }; err = new Error(s + " too little data"); } catch (e) { err = e; } } throw err; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: gb } = await admin.from("gold_bias").select("cron_token").eq("id", 1).maybeSingle();
  const { data: row } = await admin.from("us30_bias").select("*").eq("id", 1).maybeSingle();
  const ct = req.headers.get("x-cron-token");
  if (!(ct && gb?.cron_token && ct === gb.cron_token)) {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u?.user) return json({ error: "Sign in required." }, 401);
  }
  const now = Date.now(), shape = (r, x = {}) => ({ updated_at: r.updated_at, ...r.data, ...x });
  if (row?.data && row.updated_at && row.data.v === 1 && now - Date.parse(row.updated_at) < 15 * 60 * 1000) return json(shape(row));
  const cutoff = new Date(now - 2 * 60 * 1000).toISOString();
  const { data: claim } = await admin.from("us30_bias").update({ attempted_at: new Date().toISOString() }).eq("id", 1).or(`attempted_at.is.null,attempted_at.lt.${cutoff}`).select("id");
  if (!claim?.length) return row?.data ? json(shape(row, { stale: true })) : json({ error: "Data is being prepared. Try again in a minute." }, 503);
  try {
    const dj = await firstOf(["^DJI", "YM=F"]);
    let vx = null; try { vx = await firstOf(["^VIX"]); } catch (_) { /* VIX is optional */ }
    const data = { ...analyse(dj.bars, vx ? vx.bars : null), sources: { dow: dj.sym, vix: vx ? vx.sym : null } };
    const { data: cot } = await admin.from("cot_report").select("data").eq("id", 1).maybeSingle();
    const x = cot?.data?.items?.US30; if (x) data.cot = { bias: x.bias, idx: x.idx, date: x.date };
    const updated_at = new Date().toISOString();
    await admin.from("us30_bias").update({ updated_at, data }).eq("id", 1);
    return json({ updated_at, ...data });
  } catch (e) {
    console.error("us30-bias failed:", e.message);
    return row?.data ? json(shape(row, { stale: true })) : json({ error: "US30 prices are unavailable right now.", detail: String(e.message).slice(0, 200) }, 502);
  }
});
