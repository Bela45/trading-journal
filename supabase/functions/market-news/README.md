# Market News

Every day at **06:00 Germany time** this reads the BBC and CNN headlines from the last day and picks up to 12 that can move
forex, gold or US30. The **Market catalysts** section of the News tab shows them, with the last 7 days.

- Groups: war and geopolitics, gold, US30 and its 30 companies, forex and the economy.
- Each story has its source, a link to the article, the markets it can affect, the usual direction, and one sentence on why.
- The headline, link and time come straight from the feed. Claude only chooses, groups and explains, from headlines alone.
- BBC comes from its own RSS feeds. CNN stopped updating its RSS feeds in 2024, so CNN comes from the Google News feed
  limited to cnn.com, and its links open through Google News.
- There is one Claude call per run. Opening the tab only reads the saved news.
- A failed run is tried again at 06:20 and 06:40. If one source is still down on the third try, the page says which.

## Setup

1. Run `setup.sql` once (table, read access and the schedule).
2. Deploy `market-news` with **Verify JWT OFF**. It accepts only the cron token.
3. Publish `index.html`.

It uses the `ANTHROPIC_API_KEY` secret the other agents use. `MARKET_NEWS_MODEL` (optional) changes the model.
The list of Dow companies is in `rules.ts`. Update it when the index changes.

Test: `node --test supabase/functions/market-news/*.test.ts`
