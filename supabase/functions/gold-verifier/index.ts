// Gold bias verifier: an AI worker for the Gold bias terminal (Supabase Edge Function).
//
// The browser sends the gold bias reading it already shows on the Charts tab (1H and 4H trend,
// RSI, dollar index, COT bias for gold, 4H support and resistance, candle patterns) plus any
// gold price levels the user saved for alerts. This function decides the trade direction
// (the COT bias for gold, or the chart bias when COT is neutral), runs the user's conditions as
// rule checks, and asks Claude to verify each condition against the raw numbers and give a verdict.
//
// Deploy with verify_jwt ON (the default) so only signed-in users can call it.
// Secrets: ANTHROPIC_API_KEY (required), GOLD_VERIFIER_MODEL and GOLD_VERIFIER_EFFORT (optional).

import Anthropic from "npm:@anthropic-ai/sdk@1";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const word = (v: unknown, ok: string[]) => (typeof v === "string" && ok.includes(v) ? v : null);
const short = (v: unknown, n = 40) => String(v ?? "").replace(/[^\w .:\-]/g, "").slice(0, n);
const TREND = ["bull", "bear", "flat"];
const BIAS = ["bullish", "bearish", "neutral"];

function cleanPattern(p: any) {
  if (!p || typeof p !== "object") return null;
  const d = word(p.d, ["bull", "bear"]), ago = num(p.ago);
  return d && ago !== null ? { n: short(p.n), d, ago } : null;
}
function cleanTf(t: any) {
  if (!t || typeof t !== "object") return null;
  const gt = word(t.gold?.trend, TREND), dt = word(t.dxy?.trend, TREND);
  if (!gt || !dt) return null;
  return {
    bias: word(t.bias, BIAS), score: num(t.score),
    gold: { trend: gt, rsi: num(t.gold?.rsi) }, dxy: { trend: dt, rsi: num(t.dxy?.rsi) },
  };
}
function cleanGold(g: any) {
  if (!g || typeof g !== "object") return null;
  const L = g.levels || {}, t1 = cleanTf(g.tf?.["1h"]), t4 = cleanTf(g.tf?.["4h"]);
  const price = num(L.price), support = num(L.support), resistance = num(L.resistance), atr = num(L.atr4h);
  if (!t1 || !t4 || price === null || support === null || resistance === null) return null;
  const cot = g.cot && typeof g.cot === "object" ? { bias: word(g.cot.bias, BIAS), index_vs_year: num(g.cot.idx), date: short(g.cot.date, 10) || null } : null;
  return {
    bias: word(g.bias, BIAS) || "neutral", score: num(g.score), aligned: g.aligned === true, gold_dxy_link: num(g.corr),
    tf: { "1h": t1, "4h": t4 },
    candles: { "4h": cleanPattern(g.candles?.["4h"]), "1h": cleanPattern(g.candles?.["1h"]) },
    levels: { price, support, resistance, atr4h: atr, flip: num(L.flip), target: num(L.target) },
    dxy_level: num(g.dxyLevel), cot, last_bar: short(g.lastBar, 30) || null, updated_at: short(g.updated_at, 30) || null,
  };
}
// The point of control comes from the chart scan (chart-analyst, no Claude call), so Adrian and Marcus use the same value.
// It is extra information: without it the check still runs.
async function pointOfControl(auth: string | null, price: number) {
  try {
    const r = await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/chart-analyst", {
      method: "POST", headers: { "Content-Type": "application/json", authorization: auth || "" },
      body: JSON.stringify({ symbol: "XAUUSD", rules_only: true }), signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error("scan " + r.status);
    const s = await r.json();
    // The two prices are read minutes apart. A big gap means they are not the same market.
    return s.poc && Math.abs(s.price / price - 1) < 0.02 ? s.poc : null;
  } catch (e) { console.error("point of control:", String((e as Error)?.message || e).slice(0, 100)); return null; }
}
type Gold = NonNullable<ReturnType<typeof cleanGold>>;

// The user's conditions, using the same definitions as the app's alert bot and terminal.
function ruleChecks(buy: boolean, g: Gold) {
  const want = buy ? "bull" : "bear", opp = buy ? "bear" : "bull", L = g.levels, a = L.atr4h || 0;
  const t4 = g.tf["4h"], t1 = g.tf["1h"];
  const cotBias = g.cot?.bias || null;
  const cot = cotBias === (buy ? "bullish" : "bearish");
  const structure = t4.gold.trend === want && t1.gold.trend !== opp;
  const dollar = t4.dxy.trend === opp; // a falling dollar backs a gold Buy, a rising dollar backs a Sell
  const level = a > 0 && (buy
    ? L.price >= L.support - 0.25 * a && L.price <= L.support + 0.6 * a
    : L.price <= L.resistance + 0.25 * a && L.price >= L.resistance - 0.6 * a);
  const c4 = g.candles["4h"], c1 = g.candles["1h"];
  const candle = (c4?.d === want && c4.ago <= 1) || (c1?.d === want && c1.ago <= 2);
  const rsi4 = t4.gold.rsi;
  return {
    cot, structure, dollar, level, candle: !!candle,
    timeframes_agree: g.aligned,
    stretched: rsi4 !== null && (buy ? rsi4 >= 70 : rsi4 <= 30),
    chart_against: t4.gold.trend === opp,
  };
}

const INSTRUCTIONS = `You are the "Gold bias verifier", an AI worker inside a personal trading journal.
The journal's Gold bias terminal reads gold (XAUUSD) and the dollar index (DXY) on the 1-hour (1H) and 4-hour (4H) charts,
and shows the weekly COT (Commitments of Traders) positioning for gold. You are given one gold idea, Buy or Sell, and must verify it
against the user's own conditions, condition by condition, and say plainly what is still missing.

How the direction is chosen: the COT bias for gold sets it (bullish = Buy, bearish = Sell). If COT is neutral or missing, the terminal's
combined chart bias sets it instead, and the cot condition then fails.

The user's conditions, as the app defines them:
1. cot: the COT bias for gold points the same way as the idea.
2. structure: the 4H gold trend points the idea's way (bull for Buy, bear for Sell) and the 1H trend is not against it.
3. dollar: the 4H dollar index trend points the opposite way (falling DXY for a gold Buy, rising DXY for a Sell). Gold usually moves
   against the dollar; when "gold_dxy_link" is above 0.2 they are moving together and the dollar condition matters less, so say so.
4. level: price is at the right level. For a Buy, within -0.25 to +0.6 x atr4h of the 4H support (20-candle swing low). For a Sell,
   within -0.6 to +0.25 x atr4h of the 4H resistance (swing high). If the user saved their own price levels, mention any within 1 x atr4h of price.
5. candle: a confirming candle pattern in the idea's direction on the 4H (at most 1 candle ago) or 1H (at most 2 candles ago):
   bullish or bearish engulfing, hammer or shooting star, morning or evening star.
The point of control is extra information, not a condition: it never changes a condition or the verdict. It is the price where the most volume
traded, "day" for the last finished trading day and "week" for the last 5 trading days. "position" is where price is now, compared with "week".
Price often returns to it or stalls there. In poc_note, say in one sentence what it means for this idea. If it is null, return an empty poc_note.
Also note when the 4H gold RSI is stretched (70+ for a Buy, 30 or less for a Sell), when the 1H and 4H disagree, and when COT positioning is
extreme (index_vs_year near 0 or 100), since each raises reversal risk.

"rules" holds the app's own true/false result for each condition. Check them against the raw numbers. If your reading disagrees with a rule
result, say so in that condition's note and set rule_mismatch to true.

Verdicts:
- "confirmed": cot, structure, level and candle all hold (the dollar either backs it or is flat).
- "developing": cot and structure hold, but level or candle is still missing, or the dollar is pushing against it.
- "not_confirmed": structure does not hold (the 4H is flat or the 1H is against it), or the direction comes only from the chart.
- "conflict": the 4H gold trend points against the idea.

Rules for your writing: base every statement on the data given, quote actual prices and levels, keep each note to one short sentence,
and never promise an outcome. This is a review aid, not financial advice: describe what the data shows; don't tell the user to buy or sell.`;

const COND = { type: "object", additionalProperties: false, required: ["ok", "note"], properties: { ok: { type: "boolean" }, note: { type: "string" } } };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["verdict", "summary", "cot", "structure", "dollar", "level", "candle", "risk", "watch_for", "invalid_if", "poc_note", "rule_mismatch"],
  properties: {
    verdict: { type: "string", enum: ["confirmed", "developing", "not_confirmed", "conflict"] },
    summary: { type: "string", description: "Two sentences at most: does the gold chart back the idea right now, and why." },
    cot: COND, structure: COND, dollar: COND, level: COND, candle: COND,
    risk: { type: "string", description: "Stretched RSI, 1H/4H disagreement, extreme COT or other warning; empty string if none." },
    watch_for: { type: "string", description: "What still has to happen on the chart for the idea to be confirmed; empty if confirmed." },
    invalid_if: { type: "string", description: "The price move that would make the idea wrong." },
    poc_note: { type: "string", description: "What the point of control means for this idea; empty if there is none." },
    rule_mismatch: { type: "boolean" },
  },
};

// Reads the ANTHROPIC_API_KEY secret. Also accepts it when the secret's name was saved with
// stray characters around it (for example "ANTHROPIC_API_KEY." or " ANTHROPIC_API_KEY").
function anthropicKey(): string | undefined {
  const exact = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
  if (exact) return exact;
  const env = Deno.env.toObject();
  const name = Object.keys(env).find((k) => k.toUpperCase().replace(/[^A-Z_]/g, "") === "ANTHROPIC_API_KEY");
  const value = name ? env[name]?.trim() : undefined;
  if (value) console.warn(`Using the secret named "${name}". Rename it to ANTHROPIC_API_KEY.`);
  else console.error("ANTHROPIC_API_KEY is not set.");
  return value || undefined;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const apiKey = anthropicKey();
  if (!apiKey) return json({ error: "The gold verifier isn't set up yet (missing API key)." }, 500);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const gold = cleanGold(body?.gold);
  if (!gold) return json({ error: "Gold chart data is missing. Refresh the terminal and try again." }, 400);
  const myLevels = (Array.isArray(body?.levels) ? body.levels : []).map(num).filter((n: number | null) => n !== null && n >= 100 && n <= 100000).slice(0, 10);

  const checked_at = new Date().toISOString(), basis = { updated_at: gold.updated_at, price: gold.levels.price };
  const cotDir = gold.cot?.bias === "bullish" || gold.cot?.bias === "bearish" ? gold.cot.bias : null;
  const dirBias = cotDir || (gold.bias !== "neutral" ? gold.bias : null);
  if (!dirBias) {
    return json({
      ...basis, checked_at, action: null, source: null, verdict: "no_idea",
      summary: "COT positioning and the gold chart are both neutral, so there is no Buy or Sell idea to verify. Waiting for one of them to pick a side is a valid choice.",
    });
  }
  const buy = dirBias === "bullish", action = buy ? "Buy" : "Sell", source = cotDir ? "cot" : "chart";
  const rules = ruleChecks(buy, gold);

  const poc = await pointOfControl(req.headers.get("authorization"), gold.levels.price);
  const client = new Anthropic({ apiKey });
  try {
    const response = await client.beta.messages.create({
      model: Deno.env.get("GOLD_VERIFIER_MODEL") || "claude-opus-5-5",
      max_tokens: 16000,
      system: INSTRUCTIONS,
      messages: [{
        role: "user",
        content: `Idea to verify: ${action} gold (direction from ${source === "cot" ? "the COT bias" : "the chart bias, because COT is neutral"}).\n` +
          `Gold terminal data: ${JSON.stringify(gold)}\nApp rule results: ${JSON.stringify(rules)}\nPoint of control: ${JSON.stringify(poc)}\n` +
          `User's saved gold levels: ${myLevels.length ? myLevels.join(", ") : "none"}`,
      }],
      output_config: {
        effort: (Deno.env.get("GOLD_VERIFIER_EFFORT") || "low") as "low" | "medium" | "high",
        format: { type: "json_schema", schema: SCHEMA },
      },
      // If a safety filter declines, the API retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    } as any);

    if (response.stop_reason === "refusal") return json({ error: "The verifier couldn't check gold right now. Try again later." }, 502);
    if (response.stop_reason === "max_tokens") return json({ error: "The verifier's answer was cut off. Try again." }, 502);
    const text = response.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    let out: any;
    try { out = JSON.parse(text); } catch { return json({ error: "The verifier gave an unreadable answer. Try again." }, 502); }
    return json({ ...basis, checked_at, action, source, rules, poc, ...out });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error("Invalid ANTHROPIC_API_KEY");
      return json({ error: "The gold verifier isn't set up correctly (API key)." }, 500);
    } else if (err instanceof Anthropic.RateLimitError) {
      return json({ error: "Too many checks right now. Try again in a minute." }, 429);
    } else if (err instanceof Anthropic.APIError) {
      console.error(`Claude API error ${err.status}: ${err.message}`);
      return json({ error: "The gold verifier had a problem. Try again." }, 502);
    }
    console.error(err);
    return json({ error: "The gold verifier had a problem. Try again." }, 500);
  }
});
