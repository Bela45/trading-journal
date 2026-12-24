# TradingView webhook

Receives TradingView alerts through the private link from **Settings → Connect TradingView**.

- A normal alert is saved in the Journal tab and sent to the phone.
- The hourly message of the **Journal POC** indicator (`tradingview/journal-poc.pine`) is saved in `tv_poc`. Marcus, Elena and
  Adrian use it as the point of control (POC): the price where the most volume traded, for the last finished trading day and
  for the last 5 trading days. Only the owner's link may send it, because everyone's scans use the same values.

Spot forex has no central volume. For forex and US30 the indicator uses OANDA tick volume (how often the price changed). For
gold and Dow futures (`DOWFUT`, used by Marcus's US30 scan) it uses futures volume. If no message came in the last 3 trading hours, `chart-analyst` works the POC out from
Yahoo candles, and the site says so.

## Setup

1. Run `setup.sql` once, with the owner's sign-in email in it.
2. Deploy `tv-webhook` with **Verify JWT OFF** (it checks the link itself), then `chart-analyst`, `agent-report`,
   `gold-verifier` and `us30-verifier`.
3. On the site: **Connect TradingView → Create link**, and copy the link.
4. In TradingView, open an OANDA:EURUSD chart on 1 hour and add the **Journal POC** indicator.
5. Create an alert: condition **Journal POC**, **Any alert() function call**. Under Notifications tick **Webhook URL** and paste the link.

TradingView needs a paid plan and two-factor sign-in for webhooks. Alerts can expire on some plans, so renew it when TradingView says so.

Test: `node --test supabase/functions/tv-webhook/*.test.ts supabase/functions/chart-analyst/*.test.ts`
