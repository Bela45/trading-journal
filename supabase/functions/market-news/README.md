# Market News

A live feed of **war news and economic news that matters for forex**, from the BBC and CNN, at the top of the News tab. Every 30 minutes this reads the headlines,
finds the new ones on topic, and asks Claude which can move the markets. An open News tab picks up new stories by itself.

- Two groups: war and geopolitics, and forex and the economy. Company news is left out.
- Each story has its source, a link to the article, the markets it can affect (currencies, gold, US30), the usual direction, and why.
- The headline, link and time come straight from the feed. Claude only chooses, groups and explains, from headlines alone.
- BBC articles come from seven of its RSS feeds: world, business, economy, Middle East, Europe, US and Canada, and Asia.
- CNN comes from the feed of its official YouTube channel, so its stories are news videos. CNN stopped updating its own RSS
  feeds in 2024, and Google News refuses requests from Supabase and allows only personal feed readers.
- War news is picked up for 24 hours after it is published, economic news for 72 hours.
- Cost: Claude is called only when there are new headlines on topic, at most 40 times a day. Opening the tab costs nothing.
  Each day's row in `market_news` holds the number of calls (`attempts`) and the tokens used (`data.tokens`).
- If a check fails, the saved news stays and the next check tries again.

## Setup

1. Run `setup.sql` once (table, read access and the schedule).
2. Deploy `market-news` with **Verify JWT OFF**. It accepts only the cron token.
3. Publish `index.html`.

It uses the `ANTHROPIC_API_KEY` secret the other agents use. `MARKET_NEWS_MODEL` (optional) changes the model.

Test: `node --test supabase/functions/market-news/*.test.ts`
