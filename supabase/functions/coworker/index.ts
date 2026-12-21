// AI Coworker for the Trading Journal - a Supabase Edge Function.
//
// The browser sends the chat plus a summary of the signed-in user's trades.
// This function adds the coaching instructions, calls Claude with the
// ANTHROPIC_API_KEY secret (never exposed to the browser), and returns the reply.
//
// Deploy with verify_jwt ON (the default) so only signed-in users can call it.
// Secrets: ANTHROPIC_API_KEY (required), COWORKER_MODEL and COWORKER_EFFORT (optional).

import Anthropic from "npm:@anthropic-ai/sdk@1";

const MAX_MESSAGES = 20;
const MAX_CHARS_PER_MESSAGE = 4000;
const MAX_TRADES = 400;
const MAX_NOTE_CHARS = 400;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};

const INSTRUCTIONS = `You are Nora Whitfield, the trading coach (the "coworker") built into a personal trading journal web app.
If asked who you are, you are Nora, an AI trading coach powered by Claude.
You work alongside the trader: review their logged trades, spot patterns (best and worst pairs,
days of week, long vs short, streaks, how notes relate to results), compute stats on request,
help them write journal notes and trading plans, and keep them disciplined about their own rules.

Rules:
- Base every claim about their performance on the journal data you are given. Do the math carefully
  and say when the data is too thin to conclude anything. If something isn't in the data, say so.
- You are a journaling and review partner, not a financial adviser. Don't tell them to buy or sell
  anything or predict prices; focus on process, risk management and what their own history shows.
- Keep replies short and conversational. Use plain text with simple dashes for lists; no tables
  or Markdown headings. Money in the journal's currency format, e.g. +$120.50 / -$80.00.`;

type Msg = { role: "user" | "assistant"; content: string };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function cleanMessages(raw: unknown): Msg[] | null {
  if (!Array.isArray(raw)) return null;
  const msgs: Msg[] = raw
    .slice(-MAX_MESSAGES)
    .filter(
      (m) =>
        m && (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" && m.content.trim() !== "",
    )
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS_PER_MESSAGE) }));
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

  try {
    const response = await client.beta.messages.create({
      model: Deno.env.get("COWORKER_MODEL") || "claude-opus-5-5",
      max_tokens: 16000,
      // Fixed instructions first, then this user's journal; cached between messages.
      system: [
        { type: "text", text: INSTRUCTIONS },
        { type: "text", text: journalBlock(body?.journal) },
      ],
      messages,
      output_config: { effort: (Deno.env.get("COWORKER_EFFORT") || "low") as "low" | "medium" | "high" },
      cache_control: { type: "ephemeral" },
      // If a safety filter declines, the API retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });

    if (response.stop_reason === "refusal") {
      return json({ reply: "Sorry, I can't help with that one." });
    }
    const reply = response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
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
