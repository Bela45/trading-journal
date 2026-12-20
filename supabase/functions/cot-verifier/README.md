# COT signal verifier (AI worker)

A card on the **COT** tab, "🧠 AI signal verifier". Every COT signal (a pair where one currency is
strong and the other weak, score gap of 0.4 or more) is checked by Claude against the pair's chart:

- **Structure**: the 4H trend points the COT way and the 1H is not against it
- **Level**: price is at 4H support (Buy) or resistance (Sell)
- **Candle**: a confirming engulfing, hammer / shooting star or morning / evening star
- **Retest** (bonus): a broken level was retested and held

For each pair it gives a verdict (Confirmed, Developing, Not confirmed, Chart against COT), a short note per
condition, what to watch for, the price that would make the idea wrong, and warnings such as stretched RSI or
crowded positioning. It uses the same rules as the watcher bot and flags any pair where its reading of the chart
differs from the bot's.

**When it runs:** by itself when a new COT report arrives (Saturdays), again once a 4H candle has passed
(every 4 hours) while the COT tab is open, and whenever you press **Re-check**. The last result is kept in the browser.

## Setup

1. The `ANTHROPIC_API_KEY` secret is shared with the coworker chat. If you haven't added it yet, see the coworker
   README (Edge Functions → Secrets).
2. Deploy this function as `cot-verifier` with **Verify JWT ON** (`supabase functions deploy cot-verifier`, or paste
   `index.ts` into **Edge Functions → Deploy a new function → Via editor**).
3. Publish the updated `index.html`.

Optional secrets: `COT_VERIFIER_MODEL` (default `claude-opus-5-5`) and `COT_VERIFIER_EFFORT` (default `low`).

## Cost and privacy

One check sends up to 12 signals with their COT scores and chart numbers (no trades, notes or personal data) and
costs roughly 2 to 4 cents with the default model. At most about 7 checks a day while the tab is open.
