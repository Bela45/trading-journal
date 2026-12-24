# Gold bias verifier (AI worker)

A section inside the **Gold bias terminal** on the Charts tab, "🧠 AI check: your conditions". It takes the gold idea
(Buy or Sell, set by the COT bias for gold, or by the chart bias when COT is neutral) and has Claude check it against
your conditions, the same ones your gold and pair alerts use:

- **COT bias**: big-trader positioning for gold points the same way
- **4H structure**: the 4H gold trend points that way and the 1H is not against it
- **Dollar (DXY)**: the dollar index 4H trend points the other way (falling DXY backs a Buy)
- **Support / resistance**: price is at the 4H support (Buy) or resistance (Sell), within the same ATR zone the alert bot uses
- **Candle**: a confirming engulfing, hammer / shooting star or morning / evening star on the 4H or 1H

It gives a verdict (Confirmed, Developing, Not confirmed, Chart against the idea), a short note per condition, what to
watch for, the price that would make the idea wrong, and warnings such as stretched RSI or 1H/4H disagreement. It also
mentions any of your saved alert price levels near the current price, and flags when its reading differs from the app's rules.

It also shows the **point of control** (the price with the most traded volume) from `chart-analyst`, with a note on what it means for the
idea. It is extra information and does not change the verdict.

**When it runs:** by itself when the gold picture changes (bias, COT, trends, a new candle pattern, or price moving into a
support or resistance zone), at most every 15 minutes, and at least every 2 hours while the Charts tab is open and the
market is open. **Re-check** runs it now. The last result is kept in the browser.

## Setup

1. The `ANTHROPIC_API_KEY` secret is shared with the coworker chat and the COT verifier. If you haven't added it yet,
   add it under **Edge Functions → Secrets**.
2. Deploy this function as `gold-verifier` with **Verify JWT ON** (`supabase functions deploy gold-verifier`, or paste
   `index.ts` into **Edge Functions → Deploy a new function → Via editor**).
3. Publish the updated `index.html`.

Optional secrets: `GOLD_VERIFIER_MODEL` (default `claude-opus-5-5`) and `GOLD_VERIFIER_EFFORT` (default `low`).

## Cost and privacy

One check sends only the gold terminal numbers and your saved gold levels (no trades, notes or personal data) and costs
about 1 to 2 cents with the default model. With the Charts tab open all trading day, expect roughly 10 to 30 checks a day.
