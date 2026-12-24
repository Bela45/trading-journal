# Agent Report

Elena Fischer, the forex strategist, scans the 28 major pairs and crosses at **05:00 Germany time, Monday to Friday**, and
saves one report for the day. The **Agent Report** tab shows it, with the last 10 reports.

- Each pair gets a direction and a bullish/bearish probability score.
- Up to 5 pairs get a full recommendation: entry zone, order type, stop, two targets, the reason, and what cancels the idea.
- The scores and trades are Elena's own judgment, not the user's conditions. The scores are estimates, not a measured win rate.
- The code drops a recommendation if its numbers do not add up (stop on the wrong side, reward below risk, entry far from price).
- Elena does not see news or the economic calendar.
- On holidays, when the candles are old, the day is marked closed and Claude is not called.

The prices, trends, levels and points of control come from `chart-analyst` (`rules_only`), plus the saved currency strength and COT data.
There is one Claude call per report. Opening the tab only reads the saved report.
A failed run is tried again at 05:20 and 05:40.

## Setup

1. Run `setup.sql` once (table, read access and the schedule).
2. Deploy `agent-report` with **Verify JWT OFF**. It accepts only the cron token.
3. Publish `index.html`.

It uses the `ANTHROPIC_API_KEY` secret the other agents use. `AGENT_REPORT_MODEL` (optional) changes the model.

Test: `node --test supabase/functions/agent-report/*.test.ts`
