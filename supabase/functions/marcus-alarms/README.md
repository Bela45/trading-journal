# Marcus alarms

Under Marcus's plan on the Charts tab, **🔔 Alarm me when this trade is ready** sets an alarm for that market.
Every 5 minutes the server scans the markets that have an alarm, with the same rules as Marcus's scan, and sends a
notification to every phone or computer where alerts are on:

- **Get ready**: price reached the level, but there is no confirming candle yet
- **Trade is ready**: price is at the level and a confirming candle is in, with entry, stop and target
- **Reminder**: once, about 10 minutes later, if the trade is still ready

Every alarm is also kept for 30 days under the **🔔 bell** at the top of the site, in the same words, even when no phone
is connected. A red number shows how many are new. Tapping the notification opens the bell.

After that the same side of the same market stays quiet for 4 hours. Nothing is sent when the market is closed.
It never places a trade. The checks do not call Claude, so they add nothing to the API bill.

The notification uses the phone's normal notification sound, so silent mode and Do Not Disturb mute it.
On iPhone the site must first be added to the Home Screen and opened from there.

## Text messages (optional, paid)

In the bell, users can also choose their country and type in their phone number. They get a 6-digit code by text, and the number is used only after they enter it.
Texts are sent for **Trade is ready** and the **Reminder**, not for **Get ready**. The limits are 12 alarm texts and
3 codes per user per day, and 100 texts per day for the whole site.

This needs a [Twilio](https://www.twilio.com) account, and Twilio bills each text to its owner. The number field stays
hidden until these secrets are saved in Supabase under Edge Functions, then Secrets: `TWILIO_ACCOUNT_SID`,
`TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (the Twilio number, like `+15551234567`, or a Messaging Service SID).
Numbers are stored in the `marcus_phones` table, which only the function can read.

## Setup

1. Run `setup.sql` once (tables, limits and the 5-minute job).
2. Deploy `chart-analyst` again (it gained `rules_only`), then `marcus-alarms`, both with **Verify JWT OFF**. Each checks the user itself.
3. Publish `index.html` together with `sw.js`, `manifest.json`, `icon-192.png` and `icon-512.png`, all in the same folder.

Test: `node --test supabase/functions/marcus-alarms/*.test.ts`
