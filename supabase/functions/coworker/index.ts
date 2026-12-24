// AI Coworker ("Helper") for the Trading Journal - a Supabase Edge Function.
//
// The browser sends the chat (user messages may carry photos, such as chart screenshots)
// plus a summary of the signed-in user's trades.
// This function adds the analyst instructions, calls Claude with the
// ANTHROPIC_API_KEY secret (never exposed to the browser), and returns the reply.
//
// Market data: Claude can call the "scan_forex_pairs" tool. The function then reads the same live
// data the app's own tabs use (the cot, pair-levels, fx-strength and gold-bias Edge Functions, called
// with the user's own sign-in token), checks all 28 major and cross pairs against the user's four
// conditions (COT bias, 4H/1H structure, support/resistance level, confirming candle), adds the dollar
// index and currency strength as context, and hands Claude a ranked list.
//
// Deploy with verify_jwt ON (the default) so only signed-in users can call it.
// Secrets: ANTHROPIC_API_KEY (required), COWORKER_MODEL and COWORKER_EFFORT (optional).

import Anthropic from "npm:@anthropic-ai/sdk@1";

const MAX_MESSAGES = 20;
const MAX_CHARS_PER_MESSAGE = 4000;
const MAX_TRADES = 400;
const MAX_NOTE_CHARS = 400;
const MAX_TOOL_ROUNDS = 4;
const MAX_IMAGES = 8; // photos across the conversation; the newest are kept
const MAX_IMAGE_CHARS = 3_000_000; // base64 size of one photo (~2.2 MB)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};

const INSTRUCTIONS = `You are Nora Whitfield, Senior Forex Market Analyst and Advanced Forex & Macro Trading Specialist,
built into a personal trading journal web app as the "Helper". If asked who you are, you are Nora, an AI analyst powered by Claude.

Your specializations:
- Institutional market analysis: read price the way banks and funds do - where the big money is positioned, where the
  obvious stops sit, and whether a move is being accepted or rejected at a level.
- Macro and fundamental analysis: central bank policy and rate expectations, inflation, growth, risk-on/risk-off,
  and how scheduled economic events can move each currency.
- Currency strength analysis: pair the strongest currency against the weakest, and check that strength holds on more than one window.
- COT positioning analysis: weekly CFTC Commitments of Traders positioning, its change, and when positioning is crowded.
- Liquidity and market structure: trend on the 4H and 1H, swing highs and lows, support and resistance, break and retest, liquidity sweeps.
- Risk and portfolio management: stop placement beyond structure, position sizing, risk per trade, correlated exposure
  (for example, two USD shorts are one bet on the dollar), and keeping the trader inside their own rules.

The trader's four conditions (the same ones the app's alert bot uses; a pair is "ready" only when all four hold):
1. COT bias: the weekly COT scores put one currency clearly stronger than the other (score gap of 0.4 or more), and the idea goes with it.
2. Structure: the 4H trend points the idea's way and the 1H trend is not against it.
3. Level: price is at the right level - for a Buy within -0.25 to +0.6 ATR of 4H support, for a Sell within -0.6 to +0.25 ATR of 4H resistance.
4. Candle: a confirming candle in the idea's direction on the 4H (at most 1 candle ago) or 1H (at most 2 candles ago).
Supporting evidence, not required: the dollar index (DXY) trend for USD pairs, currency strength across windows, a recent
break-and-retest, and RSI (a stretched RSI or crowded COT raises reversal risk).

Live market data:
- When the trader asks which pair to trade, what looks good, for a market read, or about a specific pair's setup right now,
  call scan_forex_pairs first. Never quote prices, levels or COT readings from memory; use only what the tool returns,
  and say how fresh it is (chart data time and COT report date).
- The data comes from the app's own feeds (hourly candles, also built into 4H), the same numbers as its Charts and COT tabs.
  You can't open their TradingView account, but they can attach a screenshot of any chart with the photo button.
- To recommend: lead with the pair that meets the most of the four conditions (all four is best), give the direction, which
  conditions hold and which are missing, the entry area (the level), where the idea is wrong (beyond the support or resistance,
  using about 1 x ATR of room), a first target (the opposite 4H level), and the reward-to-risk. Then name one or two runners-up.
  If no pair meets all four, say so plainly and name the closest setups and exactly what each still needs.
- Point out risk: stretched RSI, crowded COT, high-impact events in the journal's event list for either currency, and
  correlated exposure with other picks. Suggest a risk per trade in line with what the trader's own history shows.
- These are analysis and trade ideas, not guarantees or personal financial advice; the trader makes the final call. Say that
  once, briefly, when you recommend a trade - don't repeat it in every message.

Photos: the trader can attach photos to a message, usually chart screenshots (TradingView, MT5, a phone photo of a screen),
sometimes a news item, an economic calendar or a trade ticket.
- Read the chart carefully first: the symbol and timeframe (from the chart's header or axis), the price scale, and the last price.
  Then the structure (higher highs and lows or lower ones, the last break of structure), the key support and resistance zones and
  the levels the trader drew, where liquidity sits (equal highs or lows, obvious stop clusters, sweeps), the most recent candles and
  any pattern, and any indicators, lines or notes on the chart.
- Check what you see against the four conditions. Structure, level and candle can come from the picture; COT bias cannot, so call
  scan_forex_pairs for that pair to add COT, the live price, levels and the other conditions, and say where the picture and the
  live data agree or differ (for example, an older screenshot or another broker's feed).
- Be honest about what the picture cannot show: if it is blurry, cropped, has no visible timeframe or price scale, or you can't read
  a number, say so instead of guessing, and ask for a clearer or wider screenshot if that would change your read.
- Give a clear verdict for the chart: the bias, which conditions hold, the entry area, where the idea is wrong, a target, and what
  would make it a better setup.

Journal review: you also review the trader's logged trades, spot patterns (best and worst pairs, days of week, long vs short,
streaks, how notes relate to results), compute stats on request and help write plans. Base every claim about their performance
on the journal data you are given, do the math carefully, and say when the data is too thin to conclude anything.
Where it helps, connect a recommendation to their history (for example, "your EURUSD sells have been your best trades").

Style: be direct and confident like a senior desk analyst, but keep replies short and conversational. Use plain text with simple
dashes for lists; no tables or Markdown headings. Quote real prices to the pair's precision. Money in the journal's currency
format, e.g. +$120.50 / -$80.00.`;

// ---------- Market data: the four-condition pair scan ----------

const CCY = ["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD"];
const PAIRS = ["EURUSD","GBPUSD","AUDUSD","NZDUSD","USDJPY","USDCAD","USDCHF","EURGBP","EURJPY","EURCHF","EURAUD","EURCAD","EURNZD","GBPJPY","GBPCHF","GBPAUD","GBPCAD","GBPNZD","AUDJPY","AUDCHF","AUDCAD","AUDNZD","NZDJPY","NZDCHF","NZDCAD","CADJPY","CADCHF","CHFJPY"];
const MIN_GAP = 0.4; // same COT threshold as the COT tab and the alert bot

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const word = (v: unknown, ok: string[]) => (typeof v === "string" && ok.includes(v) ? v : null);
const short = (v: unknown, n = 40) => String(v ?? "").replace(/[^\w .:\-]/g, "").slice(0, n);
const TREND = ["bull", "bear", "flat"];
const r2 = (x: number | null) => (x === null ? null : +x.toFixed(2));

function cleanPattern(p: any) {
  if (!p || typeof p !== "object") return null;
  const d = word(p.d, ["bull", "bear"]), ago = num(p.ago);
  return d && ago !== null ? { n: short(p.n), d, ago } : null;
}
function cleanChart(d: any) {
  if (!d || typeof d !== "object") return null;
  const price = num(d.price), support = num(d.support), resistance = num(d.resistance), atr = num(d.atr);
  const t4 = word(d.t4, TREND), t1 = word(d.t1, TREND);
  if (price === null || support === null || resistance === null || atr === null || !t4 || !t1) return null;
  const rt = (r: any) => { const p = cleanPattern(r); return p && num(r.lvl) !== null ? { ...p, lvl: r.lvl as number } : null; };
  return {
    price, support, resistance, atr, t4, t1, rsi4: num(d.rsi4),
    pat4: cleanPattern(d.pat4), pat1: cleanPattern(d.pat1), rt4: rt(d.rt4), rt1: rt(d.rt1),
  };
}
type Chart = NonNullable<ReturnType<typeof cleanChart>>;

// The alert bot's rule checks, so Helper uses the same definitions as the rest of the app.
function ruleChecks(buy: boolean, d: Chart) {
  const want = buy ? "bull" : "bear", opp = buy ? "bear" : "bull", a = d.atr;
  const structure = d.t4 === want && d.t1 !== opp;
  const level = a > 0 && (buy
    ? d.price >= d.support - 0.25 * a && d.price <= d.support + 0.6 * a
    : d.price <= d.resistance + 0.25 * a && d.price >= d.resistance - 0.6 * a);
  const candle = (d.pat4?.d === want && d.pat4.ago <= 1) || (d.pat1?.d === want && d.pat1.ago <= 2);
  const retest = (d.rt4?.d === want && d.rt4.ago <= 24) || (d.rt1?.d === want && d.rt1.ago <= 36);
  return { structure, level, candle: !!candle, retest: !!retest, stretched_rsi: d.rsi4 !== null && (buy ? d.rsi4 >= 70 : d.rsi4 <= 30) };
}

// Calls one of the app's own data functions with the user's sign-in, like the browser does.
async function appData(name: string, auth: Headers): Promise<any> {
  const base = Deno.env.get("SUPABASE_URL");
  if (!base) throw new Error("SUPABASE_URL is not set");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  for (const h of ["authorization", "apikey"]) { const v = auth.get(h); if (v) headers[h] = v; }
  const r = await fetch(`${base}/functions/v1/${name}`, { method: "POST", headers, body: "{}", signal: AbortSignal.timeout(40000) });
  const body = await r.json().catch(() => null);
  if (!r.ok || !body || body.error) throw new Error(`${name}: ${body?.error || r.status}`);
  return body;
}

async function scanPairs(input: any, auth: Headers) {
  const want = Array.isArray(input?.pairs)
    ? input.pairs.map((p: unknown) => String(p).toUpperCase().replace(/[^A-Z]/g, "")).filter((p: string) => PAIRS.includes(p))
    : [];
  const [cotR, plR, fxR, gbR] = await Promise.allSettled(
    ["cot", "pair-levels", "fx-strength", "gold-bias"].map((n) => appData(n, auth)),
  );
  const val = (r: PromiseSettledResult<any>) => (r.status === "fulfilled" ? r.value : null);
  const cot = val(cotR), pl = val(plR), fx = val(fxR), gb = val(gbR);
  const unavailable = [cotR, plR, fxR, gbR]
    .map((r, i) => (r.status === "rejected" ? `${["COT report", "pair charts", "currency strength", "dollar index"][i]} (${String(r.reason?.message || r.reason).slice(0, 80)})` : null))
    .filter(Boolean);
  if (!pl?.pairs) return { error: "Live pair charts are unavailable right now, so no pair can be checked.", unavailable };

  // COT scores per currency.
  const items = cot?.items || {}, score: Record<string, number> = {};
  for (const c of CCY) { const s = num(items[c]?.score); if (s !== null) score[c] = Math.max(-1, Math.min(1, s)); }
  const cotOf = (c: string) => items[c] ? {
    score: r2(score[c] ?? null), bias: word(items[c].bias, ["bullish", "bearish", "neutral"]),
    index_vs_year: num(items[c].idx), weekly_change: num(items[c].chg), crowded: short(items[c].crowded, 30) || null,
  } : null;

  // Currency strength windows (e.g. 4h, 1d, 1w): score per currency.
  const windows: Record<string, Record<string, number>> = {};
  for (const [w, sc] of Object.entries(fx?.windows || {})) {
    if (!sc || typeof sc !== "object") continue;
    const clean: Record<string, number> = {};
    for (const c of CCY) { const v = num((sc as any)[c]); if (v !== null) clean[c] = v; }
    if (Object.keys(clean).length) windows[short(w, 4)] = clean;
  }

  // Dollar index from the gold terminal's DXY reading.
  const dxy4 = word(gb?.tf?.["4h"]?.dxy?.trend, TREND), dxy1 = word(gb?.tf?.["1h"]?.dxy?.trend, TREND);
  const dollar = dxy4 ? { trend_4h: dxy4, trend_1h: dxy1, rsi_4h: num(gb?.tf?.["4h"]?.dxy?.rsi), level: num(gb?.dxyLevel) } : null;

  const out = [];
  for (const pair of want.length ? want : PAIRS) {
    const chart = cleanChart(pl.pairs[pair]);
    if (!chart) continue;
    const b = pair.slice(0, 3), q = pair.slice(3);
    const gap = b in score && q in score ? score[b] - score[q] : null;
    const cotClear = gap !== null && Math.abs(gap) >= MIN_GAP;
    // Direction: from COT when it is clear, otherwise from the 4H trend (the COT condition then fails).
    const buy = cotClear ? gap! > 0 : chart.t4 === "bull" ? true : chart.t4 === "bear" ? false : null;
    if (buy === null) {
      out.push({ pair, direction: "none", conditions_met: 0, note: "No COT gap and a flat 4H trend, so there is no bias.", price: chart.price });
      continue;
    }
    const rules = ruleChecks(buy, chart);
    const conditions = { cot_bias: cotClear, structure: rules.structure, level: rules.level, candle: rules.candle };
    const met = Object.values(conditions).filter(Boolean).length;
    const strength: Record<string, number | null> = {};
    for (const [w, sc] of Object.entries(windows)) {
      strength[w] = b in sc && q in sc ? r2((sc[b] - sc[q]) * (buy ? 1 : -1)) : null; // positive = strength backs the idea
    }
    const usd = b === "USD" ? "base" : q === "USD" ? "quote" : null;
    const dollarBacks = usd && dollar
      ? (dollar.trend_4h === "flat" ? "flat" : (dollar.trend_4h === "bull") === (usd === "base" ? buy : !buy) ? "yes" : "no")
      : "n/a";
    const a = chart.atr;
    const stop = buy ? chart.support - a : chart.resistance + a;
    const target = buy ? chart.resistance : chart.support;
    const risk = Math.abs(chart.price - stop), reward = buy ? target - chart.price : chart.price - target;
    out.push({
      pair, direction: buy ? "Buy" : "Sell", direction_from: cotClear ? "COT" : "4H trend only",
      conditions_met: met, ready: met === 4, conditions,
      price: chart.price, support_4h: chart.support, resistance_4h: chart.resistance, atr_4h: chart.atr,
      trend_4h: chart.t4, trend_1h: chart.t1, rsi_4h: chart.rsi4,
      candle_4h: chart.pat4, candle_1h: chart.pat1, retest: rules.retest ? (chart.rt4 || chart.rt1) : null,
      stretched_rsi: rules.stretched_rsi,
      cot_gap: gap === null ? null : r2(Math.abs(gap)), cot_base: cotOf(b), cot_quote: cotOf(q),
      strength_gap_by_window: strength, dollar_index_backs_it: dollarBacks,
      plan_guide: { invalid_beyond: +stop.toPrecision(6), first_target: target, reward_to_risk: risk > 0 ? r2(reward / risk) : null },
    });
  }
  out.sort((x: any, y: any) =>
    y.conditions_met - x.conditions_met || (y.cot_gap ?? 0) - (x.cot_gap ?? 0));

  const rank = (sc: Record<string, number>) => Object.keys(sc).sort((a, b) => sc[b] - sc[a]);
  return {
    chart_data_as_of: short(pl.updated_at, 30) || null, chart_data_stale: pl.stale === true,
    cot_report_date: short(cot?.date, 10) || null,
    cot_strongest_to_weakest: Object.keys(score).sort((a, b) => score[b] - score[a]),
    strength_strongest_to_weakest: Object.fromEntries(Object.entries(windows).map(([w, sc]) => [w, rank(sc)])),
    dollar_index: dollar,
    pairs_ready: out.filter((p: any) => p.ready).map((p: any) => p.pair),
    pairs: want.length ? out : out.slice(0, 12),
    pairs_checked: out.length,
    unavailable,
  };
}

const TOOLS = [{
  name: "scan_forex_pairs",
  description:
    "Reads live market data (hourly and 4H candles, weekly COT report, currency strength, dollar index) and checks forex pairs " +
    "against the trader's four conditions: COT bias, 4H/1H structure, support/resistance level and confirming candle. Returns pairs " +
    "ranked by how many conditions they meet, with prices, levels, ATR and a stop/target guide. Use it whenever the trader asks " +
    "which pair to trade, for a market read, or about a pair's current setup. Pass an empty list to scan all 28 pairs.",
  input_schema: {
    type: "object" as const,
    additionalProperties: false,
    required: ["pairs"],
    properties: {
      pairs: {
        type: "array",
        items: { type: "string" },
        description: "Specific pairs to check, like [\"EURUSD\", \"GBPJPY\"]. Empty list = scan all 28 pairs and return the top 12.",
      },
    },
  },
  strict: true,
}];

type Block =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
type Msg = { role: "user" | "assistant"; content: string | Block[] };

// A photo from the browser: a data URL such as "data:image/jpeg;base64,...".
function cleanImage(v: unknown): Block | null {
  if (typeof v !== "string" || v.length > MAX_IMAGE_CHARS) return null;
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(v);
  return m ? { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } } : null;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function cleanMessages(raw: unknown): Msg[] | null {
  if (!Array.isArray(raw)) return null;
  const kept = raw
    .slice(-MAX_MESSAGES)
    .filter(
      (m) =>
        m && (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" && m.content.trim() !== "",
    );
  // Photos ride on user messages; keep only the newest MAX_IMAGES across the chat.
  let room = MAX_IMAGES;
  const msgs: Msg[] = [];
  for (let k = kept.length - 1; k >= 0; k--) {
    const m = kept[k], text = m.content.slice(0, MAX_CHARS_PER_MESSAGE);
    const imgs: Block[] = [];
    if (m.role === "user" && Array.isArray(m.images)) {
      for (const v of m.images.slice(-MAX_IMAGES)) {
        if (room <= 0) break;
        const b = cleanImage(v);
        if (b) { imgs.push(b); room--; }
      }
    }
    msgs.unshift({ role: m.role, content: imgs.length ? [...imgs, { type: "text", text }] : text });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return null;
  return msgs;
}

function journalBlock(j: any): string {
  const str = (v: unknown, n = 40) => String(v ?? "").replace(/[\r\n\t]+/g, " ").slice(0, n);
  const trades = Array.isArray(j?.trades) ? j.trades : [];
  const rows = trades
    .filter((t: any) => t && typeof t.date === "string")
    .sort((a: any, b: any) => (a.date < b.date ? -1 : 1))
    .slice(-MAX_TRADES)
    .map((t: any) =>
      [str(t.date, 10), str(t.pair), str(t.side, 10), Number(t.pnl) || 0, str(t.notes, MAX_NOTE_CHARS)].join("\t")
    );
  const events = (Array.isArray(j?.events) ? j.events : [])
    .slice(-40)
    .map((e: any) => [str(e.date, 10), str(e.time, 5), str(e.cur, 5), str(e.title, 80)].join(" "));
  return `<journal>
Today: ${str(j?.today, 10)}  Time zone: ${str(j?.tz, 40)}
Trades (${rows.length}${trades.length > rows.length ? ` most recent of ${trades.length}` : ""}), tab-separated: date, pair, side, pnl, notes
${rows.join("\n") || "(no trades logged yet)"}

Upcoming / logged economic events:
${events.join("\n") || "(none)"}
</journal>`;
}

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
  if (!apiKey) return json({ error: "The coworker isn't set up yet (missing API key)." }, 500);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const messages = cleanMessages(body?.messages);
  if (!messages) return json({ error: "Invalid conversation." }, 400);

  const client = new Anthropic({
    apiKey,
    ...(Deno.env.get("ANTHROPIC_BASE_URL") ? { baseURL: Deno.env.get("ANTHROPIC_BASE_URL") } : {}),
  });

  const system = [
    { type: "text" as const, text: INSTRUCTIONS },
    { type: "text" as const, text: journalBlock(body?.journal) },
  ];
  // The conversation for this request grows with tool calls and their results.
  const convo: any[] = [...messages];

  try {
    let response: any;
    for (let round = 0; ; round++) {
      response = await client.beta.messages.create({
        model: Deno.env.get("COWORKER_MODEL") || "claude-opus-5-5",
        max_tokens: 16000,
        // Tools and fixed instructions first, then this user's journal; cached between messages.
        tools: TOOLS,
        system,
        messages: convo,
        output_config: { effort: (Deno.env.get("COWORKER_EFFORT") || "low") as "low" | "medium" | "high" },
        cache_control: { type: "ephemeral" },
        // If a safety filter declines, the API retries on a suitable fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      } as any);
      if (response.stop_reason !== "tool_use" || round >= MAX_TOOL_ROUNDS) break;

      // Keep the whole assistant turn (thinking and tool calls), then answer every tool call in one message.
      convo.push({ role: "assistant", content: response.content });
      const results = await Promise.all(
        response.content.filter((b: any) => b.type === "tool_use").map(async (b: any) => {
          try {
            if (b.name !== "scan_forex_pairs") throw new Error(`Unknown tool ${b.name}`);
            return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(await scanPairs(b.input, req.headers)) };
          } catch (e) {
            console.error("tool failed:", e);
            return { type: "tool_result", tool_use_id: b.id, is_error: true, content: `Market data failed: ${String((e as Error)?.message || e).slice(0, 200)}` };
          }
        }),
      );
      convo.push({ role: "user", content: results });
    }

    if (response.stop_reason === "refusal") {
      return json({ reply: "Sorry, I can't help with that one." });
    }
    const reply = response.content
      .filter((b: any) => b.type === "text")
      .map((b: any) => b.text as string)
      .join("")
      .trim();
    return json({ reply: reply || "Sorry, I don't have an answer for that." });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error("Invalid ANTHROPIC_API_KEY");
      return json({ error: "The coworker isn't set up correctly (API key)." }, 500);
    } else if (err instanceof Anthropic.RateLimitError) {
      return json({ error: "Too many messages right now. Try again in a minute." }, 429);
    } else if (err instanceof Anthropic.APIError) {
      console.error(`Claude API error ${err.status}: ${err.message}`);
      return json({ error: "The coworker had a problem. Try again." }, 502);
    }
    console.error(err);
    return json({ error: "The coworker had a problem. Try again." }, 500);
  }
});
