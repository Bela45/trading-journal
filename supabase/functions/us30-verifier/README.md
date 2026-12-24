# US30 bias verifier (Adrian Vale, US30 strategist)

A section inside the **US30 bias terminal** on the Charts tab, "🧠 Adrian Vale · US30 strategist". It takes the US30 idea
(Buy or Sell, set by the COT bias for US30, or by the chart bias when COT is neutral) and has Claude check it against
the same conditions as the gold check, with the VIX in place of the dollar:

- **COT bias**: big-trader positioning for US30 points the same way
- **4H structure**: the 4H US30 trend points that way and the 1H is not against it
- **VIX fear index**: the VIX 4H trend points the other way (falling VIX backs a Buy). Not counted when VIX data is missing
- **Support / resistance**: price is at the 4H support (Buy) or resistance (Sell), within the same ATR zone the alert bot uses
- **Candle**: a confirming engulfing, hammer / shooting star or morning / evening star on the 4H or 1H

It gives a verdict (Confirmed, Developing, Not confirmed, Chart against the idea), a short note per condition, what to
watch for, the price that would make the idea wrong, and warnings.

It also shows the **point of control** (the price with the most traded volume) from `chart-analyst`, with a note on what it means for the
idea. It is extra information and does not change the verdict.

**When it runs:** by itself when the US30 picture changes, at most every 15 minutes, and at least every 2 hours while the
Charts tab is open and the US market is open. **Re-check** runs it now. The last result is kept in the browser.

## Setup

1. It uses the same `ANTHROPIC_API_KEY` secret as the other AI workers, and the numbers from the `us30-bias` function.
2. Deploy this function as `us30-verifier` with **Verify JWT ON** (`supabase functions deploy us30-verifier`).
3. Publish the updated `index.html`.

Optional secrets: `US30_VERIFIER_MODEL` (default `claude-opus-5-5`) and `US30_VERIFIER_EFFORT` (default `low`).

Only the US30 terminal numbers are sent (no trades, notes or personal data). It is a review aid, not financial advice.
