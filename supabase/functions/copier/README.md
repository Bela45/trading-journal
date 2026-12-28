# Send signals to the Signal Copier

**Journal → Send signal to MT5** sends a trade to the user's own Signal Copier, which places it in MT5. The lot size and the
safety limits are set in the copier, not here.

- Each user connects their own copier. The key stays in `copier_links` and never goes back to the browser.
- Every signal has its own id. The copier acts on an id once, so sending it again after a lost answer cannot trade twice.

## Setup

1. Run `setup.sql` once.
2. Deploy `copier` with **Verify JWT OFF** (it checks the sign-in itself), then publish the site.
3. In the copier: **Connections → Your website → Create a key**, then make a workspace with **My website** as its source and turn it on.
4. On the site: **Journal → Send signal to MT5**, and enter the copier's address and key.

Test: `node --test supabase/functions/copier/*.test.ts`
