// COT signal verifier: an AI worker for the Trading Journal (Supabase Edge Function).
//
// Each time the weekly COT report updates (or the user presses "Re-check"), the browser
// sends the COT scores and the latest pair chart data it already shows on the COT tab.
// This function builds the COT signals (one currency strong, the other weak), runs the
// same five chart checks as the watcher bot, and asks Claude to verify each signal
// against the chart: does the chart condition really back the COT bias, what is missing,
// and what would make the idea wrong. The reply is structured JSON for the COT tab.
//
// Deploy with verify_jwt ON (the default) so only signed-in users can call it.
// Secrets: ANTHROPIC_API_KEY (required), COT_VERIFIER_MODEL and COT_VERIFIER_EFFORT (optional).

import Anthropic from "npm:@anthropic-ai/sdk@1";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const CCY = ["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD"];
const PAIRS = ["EURUSD","GBPUSD","AUDUSD","NZDUSD","USDJPY","USDCAD","USDCHF","EURGBP","EURJPY","EURCHF","EURAUD","EURCAD","EURNZD","GBPJPY","GBPCHF","GBPAUD","GBPCAD","GBPNZD","AUDJPY","AUDCHF","AUDCAD","AUDNZD","NZDJPY","NZDCHF","NZDCAD","CADJPY","CADCHF","CHFJPY"];
const MIN_GAP = 0.4; // same threshold as the COT tab and the watcher bot
const MAX_SIGNALS = 12;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const word = (v: unknown, ok: string[]) => (typeof v === "string" && ok.includes(v) ? v : null);
const TREND = ["bull", "bear", "flat"];
const DIR = ["bull", "bear"];
const short = (v: unknown, n = 40) => String(v ?? "").replace(/[^\w .:\-]/g, "").slice(0, n);

function cleanPattern(p: any) {
  if (!p || typeof p !== "object") return null;
  const d = word(p.d, DIR), ago = num(p.ago);
  return d && ago !== null ? { n: short(p.n), d, ago } : null;
}
function cleanRetest(r: any) {
  const p = cleanPattern(r);
  return p && num(r.lvl) !== null ? { ...p, lvl: r.lvl as number } : null;
}
function cleanChart(d: any) {
  if (!d || typeof d !== "object") return null;
  const price = num(d.price), support = num(d.support), resistance = num(d.resistance), atr = num(d.atr);
  const t4 = word(d.t4, TREND), t1 = word(d.t1, TREND);
  if (price === null || support === null || resistance === null || atr === null || !t4 || !t1) return null;
  return {
    price, support, resistance, atr, t4, t1, rsi4: num(d.rsi4),
    pat4: cleanPattern(d.pat4), pat1: cleanPattern(d.pat1), rt4: cleanRetest(d.rt4), rt1: cleanRetest(d.rt1),
  };
}
type Chart = NonNullable<ReturnType<typeof cleanChart>>;

// The watcher bot's rule checks, so Claude verifies against the same definitions the app uses.
function ruleChecks(buy: boolean, d: Chart) {
  const want = buy ? "bull" : "bear", opp = buy ? "bear" : "bull", a = d.atr;
  const structure = d.t4 === want && d.t1 !== opp;
  const level = a > 0 && (buy
    ? d.price >= d.support - 0.25 * a && d.price <= d.support + 0.6 * a
    : d.price <= d.resistance + 0.25 * a && d.price >= d.resistance - 0.6 * a);
  const candle = (d.pat4?.d === want && d.pat4.ago <= 1) || (d.pat1?.d === want && d.pat1.ago <= 2);
  const retest = (d.rt4?.d === want && d.rt4.ago <= 24) || (d.rt1?.d === want && d.rt1.ago <= 36);
  return { structure, level, candle, retest: !!retest, stretched: d.rsi4 !== null && (buy ? d.rsi4 >= 70 : d.rsi4 <= 30) };
}

function buildSignals(body: any) {
  const items = body?.cot?.items || {}, charts = body?.charts?.pairs || {};
  const score: Record<string, number> = {};
  for (const c of CCY) { const s = num(items[c]?.score); if (s !== null) score[c] = Math.max(-1, Math.min(1, s)); }
  const out = [];
  for (const pair of PAIRS) {
    const b = pair.slice(0, 3), q = pair.slice(3);
    if (!(b in score) || !(q in score)) continue;
    const gap = score[b] - score[q];
    if (Math.abs(gap) < MIN_GAP) continue;
    const chart = cleanChart(charts[pair]);
    if (!chart) continue;
    const buy = gap > 0;
    const cot = (c: string) => ({
      score: score[c], bias: word(items[c]?.bias, ["bullish", "bearish", "neutral"]),
      index_vs_year: num(items[c]?.idx), weekly_change: num(items[c]?.chg), crowded: short(items[c]?.crowded, 30) || null,
    });
    out.push({ pair, action: buy ? "Buy" : "Sell", cot_gap: +Math.abs(gap).toFixed(2), base: cot(b), quote: cot(q), chart, rules: ruleChecks(buy, chart) });
  }
  return out.sort((x, y) => y.cot_gap - x.cot_gap).slice(0, MAX_SIGNALS);
}

const INSTRUCTIONS = `You are the "COT signal verifier", an AI worker inside a personal trading journal.
Every week the CFTC Commitments of Traders (COT) report gives each currency a positioning score from -1 (weak) to +1 (strong).
A COT signal is a pair where one currency is strong and the other weak (score gap of at least ${MIN_GAP}): Buy when the base is stronger, Sell when the quote is stronger.
Your job: for every signal you are given, verify whether the price chart backs it, condition by condition, and say plainly what is still missing.

Chart conditions, as the app defines them (4H = 4-hour chart, 1H = 1-hour chart):
1. structure: the 4H trend points the signal's way (bull for Buy, bear for Sell) and the 1H trend is not against it.
2. level: price is at the right level. For a Buy, within -0.25 to +0.6 ATR of the 4H support (20-candle swing low). For a Sell, within -0.6 to +0.25 ATR of the 4H resistance (swing high).
3. candle: a confirming candle pattern in the signal's direction on the 4H (at most 1 candle ago) or 1H (at most 2 candles ago).
4. retest (bonus): a broken swing level was retested and held in the signal's direction (4H within 24 candles, 1H within 36).
Also note when RSI(4H) is stretched (70+ for a Buy, 30 or less for a Sell) and when COT positioning is crowded, since both raise reversal risk.

Each signal includes "rules": the app's own true/false result for each condition. Check them against the raw numbers.
If your reading of the numbers disagrees with a rule result, say so in that condition's note and set rule_mismatch to true.

Verdicts:
- "confirmed": COT, structure, level and candle all hold.
- "developing": structure holds but level or candle is still missing.
- "not_confirmed": structure does not hold (the chart is flat or mixed).
- "conflict": the 4H trend points against the COT signal.

Rules for your writing: base every statement on the data given, quote actual prices and levels, keep each note to one short sentence,
and never promise an outcome. This is a review aid, not financial advice: describe what the data shows; don't tell the user to buy or sell.`;

const COND = { type: "object", additionalProperties: false, required: ["ok", "note"], properties: { ok: { type: "boolean" }, note: { type: "string" } } };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "signals"],
  properties: {
    summary: { type: "string", description: "Two sentences at most on this week's COT signals versus the charts." },
    signals: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["pair", "action", "verdict", "structure", "level", "candle", "retest", "risk", "watch_for", "invalid_if", "rule_mismatch"],
        properties: {
          pair: { type: "string" },
          action: { type: "string", enum: ["Buy", "Sell"] },
          verdict: { type: "string", enum: ["confirmed", "developing", "not_confirmed", "conflict"] },
          structure: COND, level: COND, candle: COND, retest: COND,
          risk: { type: "string", description: "Stretched RSI, crowded positioning or other warning; empty string if none." },
          watch_for: { type: "string", description: "What still has to happen on the chart for the signal to be confirmed." },
          invalid_if: { type: "string", description: "The price move that would make the idea wrong." },
          rule_mismatch: { type: "boolean" },
        },
      },
    },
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
  if (!apiKey) return json({ error: "The signal verifier isn't set up yet (missing API key)." }, 500);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const cotDate = short(body?.cot?.date, 10), chartsAt = short(body?.charts?.updated_at, 30);
  const signals = buildSignals(body);
  const checked_at = new Date().toISOString();
  if (!signals.length) {
    return json({ cot_date: cotDate, charts_at: chartsAt, checked_at, summary: "No pair has a clear COT gap between a strong and a weak currency this week, so there is nothing to verify.", signals: [] });
  }

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.beta.messages.create({
      model: Deno.env.get("COT_VERIFIER_MODEL") || "claude-opus-5-5",
      max_tokens: 16000,
      system: INSTRUCTIONS,
      messages: [{
        role: "user",
        content: `COT report date: ${cotDate || "unknown"}. Chart data as of: ${chartsAt || "unknown"}.\nVerify these ${signals.length} COT signals against their charts:\n${JSON.stringify(signals)}`,
      }],
      output_config: {
        effort: (Deno.env.get("COT_VERIFIER_EFFORT") || "low") as "low" | "medium" | "high",
        format: { type: "json_schema", schema: SCHEMA },
      },
      // If a safety filter declines, the API retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    } as any);

    if (response.stop_reason === "refusal") return json({ error: "The verifier couldn't check these signals. Try again later." }, 502);
    if (response.stop_reason === "max_tokens") return json({ error: "The verifier's answer was cut off. Try again." }, 502);
    const text = response.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    let out: any;
    try { out = JSON.parse(text); } catch { return json({ error: "The verifier gave an unreadable answer. Try again." }, 502); }

    // Keep only pairs we actually sent, in our order, and attach the app's rule results for display.
    const byPair = new Map((out.signals || []).map((s: any) => [s.pair, s]));
    const merged = signals.flatMap((s) => {
      const v: any = byPair.get(s.pair);
      return v ? [{ ...v, action: s.action, cot_gap: s.cot_gap, price: s.chart.price, rules: s.rules }] : [];
    });
    return json({ cot_date: cotDate, charts_at: chartsAt, checked_at, summary: String(out.summary || ""), signals: merged });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error("Invalid ANTHROPIC_API_KEY");
      return json({ error: "The signal verifier isn't set up correctly (API key)." }, 500);
    } else if (err instanceof Anthropic.RateLimitError) {
      return json({ error: "Too many checks right now. Try again in a minute." }, 429);
    } else if (err instanceof Anthropic.APIError) {
      console.error(`Claude API error ${err.status}: ${err.message}`);
      return json({ error: "The signal verifier had a problem. Try again." }, 502);
    }
    console.error(err);
    return json({ error: "The signal verifier had a problem. Try again." }, 500);
  }
});
