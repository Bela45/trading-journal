# us30-bias

US30 bias terminal. Reads hourly Dow (^DJI, fallback YM=F) and the VIX (^VIX, optional), scores trend, RSI and momentum on 1H and 4H,
adds the US30 COT bias, candle patterns and 4H support/resistance. Result cached 15 minutes in table `us30_bias`.
Refreshed hourly on weekdays by pg_cron job `us30-bias-hourly`. Accepts a user JWT or the same cron token as gold-bias.
