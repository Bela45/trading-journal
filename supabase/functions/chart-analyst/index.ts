// @ts-nocheck
// Chart analyst (Marcus Hale): scans a chart (a major pair, gold or US30) for the major support and resistance levels,
// reads the trend, adds the COT bias, and gives a plan (entry zone, stop, targets). The levels and the plan are
// calculated by fixed rules, so they always work. If the ANTHROPIC_API_KEY secret is set, Claude adds a short
// written read of the same numbers. Secrets (optional): ANTHROPIC_API_KEY, CHART_ANALYST_MODEL.
import { createClient } from "npm:@supabase/supabase-js@2";
import { findPoc, pocOnPlan } from "./poc.ts";
import { FRAMES, toCandles } from "./candles.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// ---- analysis ----
const CUR = ["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD"];
function symInfo(sym) {
  if (sym === "XAUUSD") return { name: "Gold (XAU/USD)", kind: "gold", yahoo: ["XAUUSD=X", "GC=F"], dg: 2 };
  if (sym === "US30") return { name: "US30 (Dow Jones)", kind: "index", yahoo: ["^DJI", "YM=F"], dg: 1 };
  if (/^[A-Z]{6}$/.test(sym) && CUR.includes(sym.slice(0, 3)) && CUR.includes(sym.slice(3)) && sym.slice(0, 3) !== sym.slice(3))
    return { name: sym.slice(0, 3) + "/" + sym.slice(3), kind: "fx", yahoo: [sym + "=X"], dg: sym.endsWith("JPY") ? 3 : 5 };
  return null;
}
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
function trendOf(b, fast, slow) {
  if (b.length < slow + 5) return { t: "flat", rsi: 50 };
  const c = b.map((x) => x.c), n = c.length - 1, ef = ema(c, fast)[n], es = ema(c, slow)[n], px = c[n];
  return { t: px > es && ef > es ? "bull" : px < es && ef < es ? "bear" : "flat", rsi: +rsi(c).toFixed(1) };
}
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
// swing highs and lows: a bar that is the highest (or lowest) of k bars on each side
function pivots(b, k) {
  const out = [];
  for (let i = k; i < b.length - k; i++) {
    let h = true, l = true;
    for (let j = 1; j <= k; j++) {
      if (!(b[i].h > b[i - j].h && b[i].h >= b[i + j].h)) h = false;
      if (!(b[i].l < b[i - j].l && b[i].l <= b[i + j].l)) l = false;
    }
    if (h) out.push({ p: b[i].h, i, len: b.length });
    if (l) out.push({ p: b[i].l, i, len: b.length });
  }
  return out;
}
// every swing point from the daily and 4H charts, grouped when they sit within a small distance of each other
function findLevels(d1, h4, aD) {
  const pts = [];
  const dd = d1.slice(-220);
  for (const v of pivots(dd, 3)) pts.push({ p: v.p, w: 2 + (v.i > v.len - 60 ? 1 : 0), tf: "D" });
  const hh = h4.slice(-160);
  for (const v of pivots(hh, 2)) pts.push({ p: v.p, w: 1, tf: "4H" });
  pts.sort((a, b) => a.p - b.p);
  const tol = 0.4 * aD, groups = [];
  for (const q of pts) {
    const g = groups[groups.length - 1];
    if (g && q.p - g.mean <= tol) { g.items.push(q); g.mean = g.items.reduce((s, x) => s + x.p, 0) / g.items.length; }
    else groups.push({ items: [q], mean: q.p });
  }
  return groups.map((g) => ({
    p: g.mean, n: g.items.length, score: g.items.reduce((s, x) => s + x.w, 0),
    daily: g.items.some((x) => x.tf === "D"),
  }));
}
const rd = (x, dg) => +x.toFixed(dg);

function analyse(sym, d1, h1, cot, nowSec) {
  const info = symInfo(sym);
  const h4 = agg4h(h1), a4 = atr(h4), aD = atr(d1);
  if (d1.length < 60 || h4.length < 55 || !a4 || !aD) return null;
  const price = h1[h1.length - 1].c, dg = info.dg;
  const lv = findLevels(d1, h4, aD);
  const near = lv.filter((x) => Math.abs(x.p - price) <= 8 * aD);
  const sup = near.filter((x) => x.p <= price + 0.15 * a4).sort((a, b) => b.p - a.p);
  const res = near.filter((x) => x.p > price + 0.15 * a4).sort((a, b) => a.p - b.p);
  const strongest = (arr) => arr.reduce((m, x) => (!m || x.score > m.score ? x : m), null);
  const label = (x) => (x.score >= 6 ? "Major" : x.score >= 3 ? "Medium" : "Minor");
  const shape = (arr, big) => arr.slice(0, 3).map((x) => ({ p: rd(x.p, dg), touches: x.n, strength: label(x), major: x === big, dist: rd(Math.abs(x.p - price), dg) }));
  const bigS = strongest(sup.slice(0, 5)), bigR = strongest(res.slice(0, 5));
  const supports = shape(sup, bigS), resistances = shape(res, bigR);
  const dT = trendOf(d1, 20, 50), hT = trendOf(h4, 20, 50), hh = trendOf(h1, 20, 50);
  const sc = 0.4 * (dT.t === "bull" ? 1 : dT.t === "bear" ? -1 : 0) + 0.6 * (hT.t === "bull" ? 1 : hT.t === "bear" ? -1 : 0);
  const bias = sc >= 0.4 ? "bullish" : sc <= -0.4 ? "bearish" : "sideways";
  const pat4 = patterns(h4, a4, nowSec, 14400), pat1 = patterns(h1, atr(h1), nowSec, 3600);

  // COT direction for this market, if there is one
  let cotDir = null, cotTxt = "COT is not available for this market.";
  if (cot) {
    if (info.kind === "fx") {
      const b = cot[sym.slice(0, 3)], q = cot[sym.slice(3)];
      if (b && q) { const gap = b.score - q.score; cotDir = gap >= 0.4 ? "bull" : gap <= -0.4 ? "bear" : "flat"; cotTxt = cotDir === "flat" ? "COT shows no clear strong or weak side for this pair." : `COT: ${cotDir === "bull" ? sym.slice(0, 3) + " is stronger than " + sym.slice(3) : sym.slice(3) + " is stronger than " + sym.slice(0, 3)}.`; }
    } else {
      const it = info.kind === "gold" ? cot.XAU : cot.US30;
      if (it) { cotDir = it.bias === "bullish" ? "bull" : it.bias === "bearish" ? "bear" : "flat"; cotTxt = `COT positioning for ${info.kind === "gold" ? "gold" : "US30"} is ${it.bias}.`; }
    }
  }
  // the side to plan: the chart bias, or a range reaction at the nearest level
  let side = bias === "bullish" ? "Buy" : bias === "bearish" ? "Sell" : null;
  const nS = sup[0] || null, nR = res[0] || null;
  const zoneBuy = (s) => s && price >= s.p - 0.25 * a4 && price <= s.p + 0.6 * a4;
  const zoneSell = (r) => r && price <= r.p + 0.25 * a4 && price >= r.p - 0.6 * a4;
  if (!side) { if (zoneBuy(nS) && cotDir !== "bear") side = "Buy"; else if (zoneSell(nR) && cotDir !== "bull") side = "Sell"; }
  let plan = { action: "Wait", status: "No clear direction. Price is between levels, so wait for it to reach one." };
  const reasons = [];
  if (side) {
    const buy = side === "Buy", want = buy ? "bull" : "bear", cand = (buy ? sup : res).slice(0, 3), lvl = cand.find((x) => x.score >= 3) || cand[0] || null;
    if (!lvl) {
      plan = { action: "Wait", status: `The chart leans ${buy ? "up" : "down"}, but no ${buy ? "support" : "resistance"} is close enough to plan from.` };
    } else {
      const atZone = buy ? zoneBuy(lvl) : zoneSell(lvl);
      const entry = atZone ? price : (buy ? lvl.p + 0.1 * a4 : lvl.p - 0.1 * a4);
      const risk = Math.max(Math.abs(entry - (buy ? lvl.p - 0.5 * a4 : lvl.p + 0.5 * a4)), 0.75 * a4);
      const stop = buy ? entry - risk : entry + risk;
      const far = (buy ? res : sup).filter((x) => Math.abs(x.p - entry) >= 1 * risk);
      const t1 = far[0] ? far[0].p : (buy ? entry + 2 * risk : entry - 2 * risk), t2 = far[1] ? far[1].p : (buy ? entry + 3 * risk : entry - 3 * risk);
      const cf = [];
      if (pat4 && pat4.d === want && pat4.ago <= 1) cf.push(`${pat4.n} on 4H`);
      if (pat1 && pat1.d === want && pat1.ago <= 2) cf.push(`${pat1.n} on 1H`);
      const status = atZone ? (cf.length ? "Ready: price is at the level and a confirming candle is in." : "At the level. Wait for a confirming candle before entering.") : `Wait for price to pull back to ${rd(lvl.p, dg)}.`;
      const rsiStretch = buy ? hT.rsi >= 70 : hT.rsi <= 30;
      const cotAgainst = cotDir && cotDir !== "flat" && cotDir !== want;
      plan = {
        action: side, status, ready: atZone && cf.length > 0, at_level: atZone, level: rd(lvl.p, dg),
        entry: rd(entry, dg), stop: rd(stop, dg), target1: rd(t1, dg), target2: rd(t2, dg),
        rr1: risk > 0 ? +(Math.abs(t1 - entry) / risk).toFixed(1) : null, target_is_level: !!far[0],
        candle: cf, warnings: [],
      };
      if (cotAgainst) plan.warnings.push("COT points the other way, so this is a counter-bias trade.");
      if (rsiStretch) plan.warnings.push("The 4H chart is already stretched (RSI " + hT.rsi + "). A pullback is a safer entry than chasing.");
      if (hh.t !== "flat" && hh.t !== want && hT.t === want) plan.warnings.push("The 1H chart is against the 4H trend right now.");
      if (dT.t !== "flat" && dT.t !== want) plan.warnings.push("The daily trend is the other way.");
      reasons.push(`Daily trend ${dT.t === "bull" ? "up" : dT.t === "bear" ? "down" : "flat"}, 4H trend ${hT.t === "bull" ? "up" : hT.t === "bear" ? "down" : "flat"}.`);
    }
  }
  return {
    symbol: sym, name: info.name, kind: info.kind, price: rd(price, dg), atr4h: rd(a4, dg + 1), atr_daily: rd(aD, dg + 1),
    trend: { daily: dT, h4: hT, h1: hh }, bias, cot: { dir: cotDir, text: cotTxt },
    candles: { "4h": pat4, "1h": pat1 }, supports, resistances, plan, reasons,
    last_bar: new Date(h1[h1.length - 1].t * 1000).toISOString(),
  };
}
// ---- end analysis ----

async function yahoo(sym, interval, range) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${interval}&range=${range}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; journal/1.0)" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(sym + " " + r.status);
  const res = (await r.json())?.chart?.result?.[0];
  if (!res?.timestamp) throw new Error(sym + " no data");
  const q = res.indicators.quote[0], out = [];
  res.timestamp.forEach((t, i) => { if (q.close[i] != null && q.high[i] != null && q.low[i] != null && q.open[i] != null) out.push({ t, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume?.[i] || 0 }); });
  return out;
}
async function series(info) {
  let err;
  for (const y of info.yahoo) {
    try {
      const [d1, h1] = await Promise.all([yahoo(y, "1d", "1y"), yahoo(y, "60m", "1mo")]);
      if (d1.length >= 60 && h1.length >= 220) return { d1, h1, src: y };
      err = new Error(y + " too little data");
    } catch (e) { err = e; }
  }
  throw err || new Error("no data");
}
function anthropicKey() {
  const exact = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
  if (exact) return exact;
  const env = Deno.env.toObject();
  const name = Object.keys(env).find((k) => k.toUpperCase().replace(/[^A-Z_]/g, "") === "ANTHROPIC_API_KEY");
  return name ? env[name]?.trim() || null : null;
}
const INSTR = `You are Marcus Hale, a chart analyst inside a personal trading journal. You get the results of a chart scan for one market:
the major support and resistance levels, the daily, 4H and 1H trend, the COT bias, candle patterns and a rule-based trade plan.
"poc" is the point of control, the price where the most volume traded: "day" for the last finished trading day, "week" for the last 5 trading days.
"position" is where price is now, compared with "week". Price often returns to it or stalls there. Mention it when it matters for the plan. "basis" says
what was measured: if it is "time at price", call it an estimate, because there was no volume data. If "poc" is null, do not mention it.
Write a short read of the SAME numbers. Quote actual prices. Do not invent levels that are not in the data. Never promise an outcome.
This is a review aid, not financial advice. Say what the chart shows and what the plan would be if the user chose to trade it.
Reply with JSON only, no other text: {"summary": "two sentences at most", "recommendation": "two sentences at most: what to do or wait for, with the levels", "risk": "one short sentence, or empty"}`;
async function aiRead(a) {
  const key = anthropicKey();
  if (!key) return { error: "no_key" };
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(25000),
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: Deno.env.get("CHART_ANALYST_MODEL") || "claude-sonnet-5-5", max_tokens: 700, system: INSTR, messages: [{ role: "user", content: "Chart scan:\n" + JSON.stringify(a) }] }),
    });
    if (!r.ok) { console.error("chart-analyst ai status", r.status); return { error: r.status === 401 ? "bad_key" : "api_" + r.status }; }
    const j = await r.json();
    const text = (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    const m = text.match(/\{[\s\S]*\}/);
    const o = m ? JSON.parse(m[0]) : null;
    if (!o) return { error: "unreadable" };
    const t = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    return { summary: t(o.summary, 400), recommendation: t(o.recommendation, 400), risk: t(o.risk, 200) };
  } catch (e) { console.error("chart-analyst ai failed", String(e?.message || e).slice(0, 100)); return { error: "failed" }; }
}

const cache = new Map(), candleCache = new Map();
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const ct = req.headers.get("x-cron-token");
  let ok = false;
  if (ct) { const { data: gb } = await admin.from("gold_bias").select("cron_token").eq("id", 1).maybeSingle(); ok = !!gb?.cron_token && gb.cron_token === ct; }
  if (!ok) {
    const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u, error: ue } = await admin.auth.getUser(bearer);
    if (ue || !u?.user) return json({ error: "Sign in required." }, 401);
  }
  let body = {}; try { body = await req.json(); } catch (_) { return json({ error: "Invalid request." }, 400); }
  const sym = String(body?.symbol || "").toUpperCase();
  const info = symInfo(sym);
  if (!info) return json({ error: "Unknown market." }, 400);
  // Marcus's chart: candles only, from the same source as the scan so that his levels line up with them.
  if (body.candles !== undefined) {
    const tf = String(body.candles), f = Object.hasOwn(FRAMES, tf) ? FRAMES[tf] : null;
    if (!f) return json({ error: "Unknown timeframe." }, 400);
    try {
      const src = info.yahoo.includes(body.source) ? body.source : info.yahoo.length === 1 ? info.yahoo[0] : (await series(info)).src;
      const id = src + "|" + tf, old = candleCache.get(id);
      if (old && Date.now() - old.t < 45 * 1000) return json(old.v);
      const v = { symbol: sym, timeframe: tf, secs: f.secs, digits: info.dg, source: src, bars: toCandles(await yahoo(src, f.interval, f.range), f.secs) };
      candleCache.set(id, { t: Date.now(), v });
      if (candleCache.size > 60) candleCache.delete(candleCache.keys().next().value);
      return json(v);
    } catch (e) { console.error("chart-analyst candles:", String(e?.message || e).slice(0, 100)); return json({ error: "Prices are not available right now. Try again in a minute." }, 502); }
  }
  const rulesOnly = body.rules_only === true; // marcus-alarms: levels and plan only, no Claude call
  const hit = cache.get(sym);
  if (hit && Date.now() - hit.t < 5 * 60 * 1000 && !body.fresh && !rulesOnly && body.poc_index !== true) return json({ ...hit.v, cached: true });
  const tvPoc = async () => (await admin.from("tv_poc").select("data,updated_at").eq("id", 1).maybeSingle()).data;
  // us30-verifier reads the Dow index, but this scan usually has to use Dow futures. Their prices differ, so it asks for the
  // point of control of the index itself.
  if (sym === "US30" && body.poc_index === true) {
    try {
      const h1 = await yahoo("^DJI", "60m", "1mo"), price = h1[h1.length - 1].c;
      return json({ symbol: sym, price, source: "^DJI", poc: findPoc({ sym, h1, price, atr: atr(agg4h(h1)), dg: info.dg, src: "^DJI", tv: await tvPoc() }) });
    } catch (e) { console.error("chart-analyst index:", String(e?.message || e).slice(0, 100)); return json({ error: "Prices are not available right now." }, 502); }
  }
  let s;
  try { s = await series(info); } catch (e) { console.error("chart-analyst data:", String(e?.message || e).slice(0, 100)); return json({ error: "Prices are not available right now. Try again in a minute." }, 502); }
  const { data: cotRow } = await admin.from("cot_report").select("data").eq("id", 1).maybeSingle();
  const a = analyse(sym, s.d1, s.h1, cotRow?.data?.items || null, Math.floor(Date.now() / 1000));
  if (!a) return json({ error: "Not enough price history to scan this chart." }, 502);
  a.poc = findPoc({ sym, h1: s.h1, price: a.price, atr: a.atr4h, dg: info.dg, src: s.src, tv: await tvPoc() });
  const pp = pocOnPlan(a.plan, a.poc, a.atr4h);
  if (pp.at_level) a.plan.poc_at_level = true;
  if (pp.warning) a.plan.warnings.push(pp.warning);
  a.source = s.src; a.checked_at = new Date().toISOString();
  a.analyst = "Marcus Hale";
  if (rulesOnly) return json(a);
  a.ai = await aiRead(a);
  cache.set(sym, { t: Date.now(), v: a });
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return json(a);
});
