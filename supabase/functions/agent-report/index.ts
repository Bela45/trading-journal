// @ts-nocheck
// Agent Report: Elena Fischer, the forex strategist, scans all 28 major pairs and crosses at 05:00 Germany time,
// Monday to Friday, and saves one report for the day. The cron job in setup.sql starts it. The site only reads the
// saved report, so opening the tab never costs an API call. It never places a trade.
// Secrets: ANTHROPIC_API_KEY. Optional: AGENT_REPORT_MODEL.
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { berlinDate, brief, buildReport, marketClosed, MAX_SETUPS, PAIRS } from "./rules.ts";

const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const MAX_ATTEMPTS = 3;

function anthropicKey() {
  const env = Deno.env.toObject();
  const name = Object.keys(env).find((k) => k.toUpperCase().replace(/[^A-Z_]/g, "") === "ANTHROPIC_API_KEY");
  return name ? env[name]?.trim() || null : null;
}

const INSTRUCTIONS = `You are Elena Fischer, the senior forex strategist of a trading journal. Every weekday at 05:00 Germany time, before the London session,
you scan the major forex pairs and write the desk's morning report. The decision is yours: weigh the evidence with your own professional judgment.
You are not applying the user's personal checklist.

For each pair you get the price, daily and 4-hour ATR, the daily, 4H and 1H trend with RSI, the nearest supports and resistances, recent candle
patterns, COT positioning and the point of control. You also get currency strength (percent move against the other majors) and COT scores per currency.
point_of_control is the price where the most volume traded, yesterday and over the last 5 trading days. Price often returns to it or stalls there, so use it
as one more level: for entries, for targets, and as an obstacle on the way to a target. Its basis is tick volume or time at price, because spot forex has
no central volume. Treat it as supporting evidence, never as the only reason for a trade. When it is null, leave it out.
You do not get news or the economic calendar. Do not mention or assume specific events.

pairs: score every pair you were given, once. bullish_probability is your estimate, 0 to 100, that the pair trades higher rather than lower over the
next one to three trading days. 50 is no edge. Be calibrated: most pairs belong between 35 and 65, and above 75 or below 25 needs trend, level and
positioning to agree. 46 to 54 counts as neutral. Keep the scores consistent across pairs that share a currency. reason: one sentence, at most 25 words.

setups: the trades worth taking, best first, at most ${MAX_SETUPS}. Only pairs with a clear edge and a good location to enter. Fewer is better than weak ones, and an
empty list is right when nothing qualifies. Avoid several setups that are the same bet on one currency. For each one:
- the side follows your score: above 54 is a buy, below 46 is a sell
- entry_low and entry_high: a zone no wider than half the daily ATR, at a level in the data or at the current price
- stop: beyond the level that proves the idea wrong, outside normal noise
- target1 and target2: at real levels where possible, target1 at least 1.5 times the risk measured from the middle of the entry zone
- why: two or three sentences with the actual evidence. trigger: what to see before entering. invalid_if: what cancels the idea before entry. risk: the main risk.

market_view: two to four sentences on which currencies lead and lag, and what that means today.
Write plain, direct English for a trader. Use only prices from the data. Never promise an outcome.`;

const str = { type: "string" }, num = { type: "number" };
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const SCHEMA = obj({
  market_view: str,
  pairs: { type: "array", items: obj({ symbol: { type: "string", enum: PAIRS }, bullish_probability: { type: "integer" }, reason: str }) },
  setups: { type: "array", items: obj({ symbol: { type: "string", enum: PAIRS }, entry_low: num, entry_high: num, stop: num, target1: num, target2: num, why: str, trigger: str, invalid_if: str, risk: str }) },
});

// The chart scan already calculates trend, levels and candles for one market, so it is reused here (no Claude call).
async function scanAll(token) {
  const out = [], failed = [];
  const one = async (symbol) => {
    const r = await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/chart-analyst", {
      method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": token },
      body: JSON.stringify({ symbol, rules_only: true }), signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error("scan " + r.status);
    return await r.json();
  };
  let queue = [...PAIRS];
  for (let round = 0; round < 2 && queue.length; round++) {
    const again = [];
    for (let i = 0; i < queue.length; i += 7) {
      await Promise.all(queue.slice(i, i + 7).map(async (s) => { try { out.push(await one(s)); } catch (_) { again.push(s); } }));
    }
    queue = again;
  }
  failed.push(...queue);
  return { scans: out, failed };
}

async function decide(input, attempt) {
  const apiKey = anthropicKey();
  if (!apiKey) throw new Error("missing API key");
  // One try per run: the function has a time limit, and the cron job starts it again 20 minutes later if needed.
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 110_000 });
  const r = await client.messages.create({
    model: Deno.env.get("AGENT_REPORT_MODEL") || "claude-opus-5-6",
    max_tokens: 16000,
    system: INSTRUCTIONS,
    output_config: { effort: attempt > 1 ? "low" : "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: "This morning's scan:\n" + JSON.stringify(input) }],
  });
  if (r.stop_reason !== "end_turn") throw new Error("no usable answer: " + r.stop_reason);
  return { answer: JSON.parse(r.content.filter((b) => b.type === "text").at(-1).text), model: r.model };
}

async function run(admin, token, day, attempt) {
  const save = async (row) => {
    const { error } = await admin.from("agent_reports").update({ ...row, updated_at: new Date().toISOString() }).eq("report_date", day);
    if (error) console.error("agent-report save:", error.message);
  };
  try {
    const { scans, failed } = await scanAll(token);
    if (scans.length < 20) throw new Error(`only ${scans.length} pairs had prices`);
    if (marketClosed(scans, Date.now())) return await save({ status: "closed" });
    const [{ data: fx }, { data: cot }] = await Promise.all([
      admin.from("fx_strength").select("data").eq("id", 1).maybeSingle(),
      admin.from("cot_report").select("data").eq("id", 1).maybeSingle(),
    ]);
    const cotScores = Object.fromEntries(Object.entries(cot?.data?.items || {}).filter(([, v]) => v.kind === "fx").map(([k, v]) => [k, { bias: v.bias, score: v.score, crowded: v.crowded || undefined }]));
    const { answer, model } = await decide({ currency_strength: fx?.data?.windows || null, cot: { report_date: cot?.data?.date, currencies: cotScores }, pairs: scans.map(brief) }, attempt);
    const { rejected, ...report } = buildReport(scans, answer);
    if (rejected.length) console.warn("agent-report dropped setups:", rejected.join("; "));
    await save({ status: "ready", data: { ...report, analyst: "Elena Fischer", model, scanned: scans.length, failed, scanned_at: new Date().toISOString() } });
  } catch (e) {
    console.error("agent-report failed:", String(e?.message || e).slice(0, 300));
    const { data: row } = await admin.from("agent_reports").select("data").eq("report_date", day).maybeSingle();
    await save({ status: row?.data ? "ready" : "failed" });
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const token = req.headers.get("x-cron-token");
  const { data: gb } = await admin.from("gold_bias").select("cron_token").eq("id", 1).maybeSingle();
  if (!token || !gb?.cron_token || gb.cron_token !== token) return json({ error: "Not allowed." }, 401);
  let body = {}; try { body = await req.json(); } catch (_) { /* no body */ }

  const day = berlinDate(Date.now());
  const { data: row, error } = await admin.from("agent_reports").select("status,attempts,data").eq("report_date", day).maybeSingle();
  if (error) return json({ error: "Could not read the reports table." }, 500);
  if (row && body.force !== true && (row.status === "ready" || row.status === "closed" || row.attempts >= MAX_ATTEMPTS)) return json({ skipped: row.status, day });
  const attempt = (row?.attempts || 0) + 1;
  const { error: we } = await admin.from("agent_reports").upsert({ report_date: day, attempts: attempt, status: row?.data ? row.status : "running", updated_at: new Date().toISOString() }, { onConflict: "report_date" });
  if (we) return json({ error: "Could not start the report." }, 500);
  // Answer now and keep working, so the cron call does not have to wait for the whole scan.
  EdgeRuntime.waitUntil(run(admin, token, day, attempt));
  return json({ started: true, day, attempt }, 202);
});
