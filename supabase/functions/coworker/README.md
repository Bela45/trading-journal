# Coworker: AI assistant for the Trading Journal

A chat panel ("Coworker" button, bottom right, shown only when signed in) that reads your
logged trades and helps you review them, spot patterns and write plans. It is powered by Claude.

How it fits together:

- `index.html` has the chat panel. When you send a message it calls the `coworker`
  Edge Function with your Supabase sign-in token, the chat so far, and your trades
  (date, pair, side, P&L, notes; screenshots are never sent).
- `supabase/functions/coworker/index.ts` runs on Supabase. It holds your Claude API key as a
  secret, calls Claude, and sends the reply back. The key never reaches the browser.
- Only signed-in users can call it, because the function keeps "Verify JWT" switched on.

## Setup (about 10 minutes)

1. **Get a Claude API key.** Sign in at https://platform.claude.com, open **API keys**, create a key
   and copy it. Add a few dollars of credit under **Billing**, and set a monthly spend limit there
   so costs can never surprise you.
2. **Store the key in Supabase.** In the Supabase dashboard open your "trading journal" project,
   then **Edge Functions → Secrets**. Add a secret named `ANTHROPIC_API_KEY` with your key as the value.
3. **Deploy the function.** Either ask Claude to deploy it for you, or in the dashboard go to
   **Edge Functions → Deploy a new function → Via editor**, name it `coworker`, paste in the contents of
   `index.ts`, and keep **Verify JWT** switched ON. (With the Supabase CLI:
   `supabase functions deploy coworker`.)
4. **Publish the site.** Push the updated `index.html` to GitHub as you normally do.
5. **Try it.** Open your site, sign in, press **Coworker** and ask "How did I do this month?"

## Optional settings (Edge Functions → Secrets)

| Secret | Default | What it does |
|---|---|---|
| `COWORKER_MODEL` | `claude-opus-5-5` | The Claude model. `claude-sonnet-5-5` costs about half as much; `claude-haiku-5-5` is cheapest. |
| `COWORKER_EFFORT` | `low` | How hard it thinks before answering: `low`, `medium` or `high`. Higher is slower and costs more. |

## Cost

Each message sends your recent trades (up to 400) plus the chat. With the default model, a question costs
under a cent for a small journal and around 5 cents with 400 trades; repeated questions in the same chat are cheaper because the
journal is cached for a few minutes.

## Privacy

Your trades and notes are sent to Anthropic's API to produce each answer. Screenshots are not sent.
The chat itself is kept only in your browser tab and is cleared when the tab closes.
