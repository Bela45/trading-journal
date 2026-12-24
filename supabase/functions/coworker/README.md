# Helper: Nora, your senior forex market analyst

A chat panel ("Helper" button, bottom right, shown only when signed in). Nora is a Senior Forex Market
Analyst (institutional analysis, macro and fundamentals, currency strength, COT positioning, liquidity and
market structure, risk and portfolio management). She reads your logged trades and live market data, and
is powered by Claude.

## Chart photos

Press the 📎 button in the chat (or paste a screenshot) to attach up to 4 photos per message, such as a
TradingView or MT5 chart. Nora reads the symbol, timeframe, structure, levels, liquidity and candles from the
picture, checks them against your four conditions, and adds the live COT and chart data for that pair. Photos are
shrunk in the browser before sending, kept only in memory for the current chat, and the last 8 are sent with
each message so she can answer follow-up questions. A photo adds roughly 1 to 2 cents to a message.

## Which pair is best to trade?

Ask "Which pair is best to trade right now?" and Nora scans all 28 major and cross pairs against your
four conditions, the same ones the alert bot uses:

1. COT bias: one currency clearly stronger than the other in the weekly COT report (gap of 0.4 or more).
2. Structure: the 4H trend points the trade's way and the 1H is not against it.
3. Level: price is at 4H support (Buy) or resistance (Sell), measured in ATR.
4. Candle: a confirming candle on the 4H or 1H.

She also weighs the dollar index (for USD pairs), currency strength, break-and-retest, RSI and crowded
positioning, then recommends the pair that meets the most conditions with its entry area, where the idea
is wrong, a first target and the reward-to-risk.

The data comes from the app's own feeds (the `cot`, `pair-levels`, `fx-strength` and `gold-bias` functions),
called with your own sign-in, so it matches the Charts and COT tabs. It reads live hourly and 4H candles,
not a TradingView screenshot.

How it fits together:

- `index.html` has the chat panel. When you send a message it calls the `coworker`
  Edge Function with your Supabase sign-in token, the chat so far, and your trades
  (date, pair, side, P&L, notes; screenshots are never sent).
- `supabase/functions/coworker/index.ts` runs on Supabase. It holds your Claude API key as a
  secret, calls Claude, and sends the reply back. The key never reaches the browser.
- Only signed-in users can call it, because the function keeps "Verify JWT" switched on.

## Setup (about 10 minutes)

1. **Get a Claude API key.** Sign in at https://platform.claude.com, open **API keys**, create a key
   and copy it. Add a few dollars of credit under **Billing**, and set a monthly spend limit there
   so costs can never surprise you.
2. **Store the key in Supabase.** In the Supabase dashboard open your "trading journal" project,
   then **Edge Functions → Secrets**. Add a secret named `ANTHROPIC_API_KEY` with your key as the value.
3. **Deploy the function.** Either ask Claude to deploy it for you, or in the dashboard go to
   **Edge Functions → Deploy a new function → Via editor**, name it `coworker`, paste in the contents of
   `index.ts`, and keep **Verify JWT** switched ON. (With the Supabase CLI:
   `supabase functions deploy coworker`.)
4. **Publish the site.** Push the updated `index.html` to GitHub as you normally do.
5. **Try it.** Open your site, sign in, press **Coworker** and ask "Which pair is best to trade right now?"

## Optional settings (Edge Functions → Secrets)

| Secret | Default | What it does |
|---|---|---|
| `COWORKER_MODEL` | `claude-opus-5-5` | The Claude model. `claude-sonnet-5-5` costs about half as much; `claude-haiku-5-5` is cheapest. |
| `COWORKER_EFFORT` | `low` | How hard it thinks before answering: `low`, `medium` or `high`. Higher is slower and costs more. |

## Cost

A market scan adds roughly 1 to 3 cents to a message. Each message sends your recent trades (up to 400) plus the chat. With the default model, a question costs
under a cent for a small journal and around 5 cents with 400 trades; repeated questions in the same chat are cheaper because the
journal is cached for a few minutes.

## Privacy

Your trades and notes are sent to Anthropic's API to produce each answer. Screenshots are not sent.
The chat itself is kept only in your browser tab and is cleared when the tab closes.
