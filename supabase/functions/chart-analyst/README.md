# Chart analyst (Marcus Hale)

A button on the **Charts tab**, under the live chart: **🔍 Analyst: scan this chart**. Pick a major pair, gold or US30 in the
chart menu, tap the button, and the analyst scans that chart.

It gives you:

- the **major support and resistance** levels (swing highs and lows from the daily and 4H charts, grouped; each is Major, Medium or Minor with the number of touches)
- the **trend** on the daily, 4H and 1H charts, and the **COT bias** for that market
- the **point of control** (the price with the most traded volume), for the last finished trading day and the last 5 trading days. It comes from TradingView through `tv-webhook`, or from Yahoo candles when TradingView has not sent it. The plan says when it lines up with the level, or stands between the entry and target 1
- a **plan**: Buy, Sell or Wait, with the level it is based on, entry, stop, two targets, reward to risk, whether a confirming candle is in, and warnings (stretched RSI, COT against, 1H against the 4H trend)
- **Marcus's read**: a short written summary and recommendation from Claude, based only on those numbers

The levels and the plan are calculated by fixed rules, so they work even without an API key. Marcus's written read needs the
`ANTHROPIC_API_KEY` secret (the same one the other AI workers use). Without it the card says so and still shows the levels and plan.

Prices come from Yahoo Finance (gold falls back to GC=F futures and US30 to ^DJI or YM=F futures), so levels can differ a little from your broker.
Results are cached for 5 minutes per market. **Scan again** forces a new scan. It is a review aid, not financial advice.

## Setup

1. Deploy this function as `chart-analyst` with **Verify JWT OFF** (the function checks the signed-in user itself).
2. Optional secrets: `ANTHROPIC_API_KEY` (for the written read), `CHART_ANALYST_MODEL` (default `claude-sonnet-5-5`).
3. Publish the updated `index.html`.
