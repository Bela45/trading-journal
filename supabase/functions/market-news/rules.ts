// Rules for the Market News agent: which feeds to read, how to read them, and what is allowed onto the page.
// CNN stopped updating its own RSS feeds in 2024, so CNN headlines come from the Google News feed limited to cnn.com.
const google = (words: string) =>
  "https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=" + encodeURIComponent(`site:cnn.com when:1d (${words})`);

export const FEEDS = [
  { source: "BBC", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { source: "BBC", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { source: "CNN", url: google("war OR military OR ceasefire OR missile OR troops OR sanctions OR oil") },
  { source: "CNN", url: google('dollar OR inflation OR "Federal Reserve" OR "central bank" OR "interest rates" OR tariffs OR economy OR jobs') },
];
export type Source = "BBC" | "CNN";
export const CATEGORIES = ["war", "forex"];
export const ASSETS = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD", "XAUUSD", "US30"];
export const MAX_PICKS = 12; // per check
export const MAX_ITEMS = 40; // per day
const MAX_AGE = 24 * 3600 * 1000;
const PER_SOURCE = 40;

// A cheap first filter, so headlines that are clearly about something else never cost a Claude call. It is wide on purpose.
const TOPIC = new RegExp("\\b(" + [
  "wars?|warfare|militar\\w*|army|navy|troops?|soldiers?|missiles?|drones?|strikes?|airstrikes?|attack\\w*|bomb\\w*|invasion|invade\\w*|ceasefire|truce|peace|nuclear|nato|hostages?|blockade|sanction\\w*|coup|houthis?|hamas|hezbollah",
  "iran\\w*|israel\\w*|gaza|ukrain\\w*|russia\\w*|putin|kremlin|zelensky\\w*|taiwan\\w*|china|chinese|north korea\\w*|syria\\w*|lebanon|yemen|venezuela\\w*|hormuz|red sea|oil|opec|crude|gas prices?|energy",
  "forex|currenc\\w*|dollar|euro|eurozone|pound|sterling|yen|franc|gold|bullion|treasur\\w*|bonds?|yields?|gilts?",
  "central banks?|federal reserve|fed|ecb|bank of (england|japan|canada)|boj|boe|rba|rbnz|snb|interest rates?|rate (cuts?|hikes?|rises?)|inflation|cpi|deflation|recession|gdp|econom\\w*|jobs?|unemployment|payrolls?|wages?|retail sales|tariffs?|trade (deal|war|talks)|exports?|imports?|budget|debt|deficit|shutdown|chancellor|election\\w*",
].join("|") + ")\\b", "i");
export const onTopic = (s: { title: string; summary: string }) => TOPIC.test(s.title + " " + s.summary);

// Remembers a story by its headline, because Google's links to the same story can change.
export const storyKey = (s: { source: string; title: string }) =>
  (s.source + s.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")).slice(0, 80);

export const berlinDate = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (m, e) => {
  if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
});
function field(xml: string, tag: string) {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  if (!m) return "";
  const cdata = m[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return (cdata ? cdata[1] : decode(m[1])).trim();
}
const plain = (s: string, n: number) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, n);

// Only links to the publisher, or to Google News for CNN, may reach the page.
export function safeLink(link: string, source: Source) {
  try {
    const u = new URL(link), on = (d: string) => u.hostname === d || u.hostname.endsWith("." + d);
    if (u.protocol === "http:") u.protocol = "https:";
    if (u.protocol !== "https:" || u.username || u.port) return null;
    const ok = source === "BBC" ? on("bbc.co.uk") || on("bbc.com") : on("cnn.com") || u.hostname === "news.google.com";
    if (!ok) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(at_|utm_)/.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch (_) { return null; }
}

export interface Story { id: number; source: Source; title: string; summary: string; link: string; published_at: string }

export function parseFeed(xml: string, source: Source): Omit<Story, "id">[] {
  const out: Omit<Story, "id">[] = [];
  for (const [item] of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    let title = plain(field(item, "title"), 250);
    if (source === "CNN") {
      const from = item.match(/<source[^>]*\surl="([^"]*)"/i)?.[1];
      if (from && !safeLink(from, "CNN")) continue;
      title = title.replace(/\s+[-|–]\s+CNN(\s+\w+)?$/i, "");
    }
    const link = safeLink(field(item, "link"), source), at = Date.parse(field(item, "pubDate"));
    if (!title || !link || !Number.isFinite(at)) continue;
    // Google's description only repeats the headline.
    out.push({ source, title, summary: source === "BBC" ? plain(field(item, "description"), 300) : "", link, published_at: new Date(at).toISOString() });
  }
  return out;
}

// Newest first and on topic, no old, repeated or already checked stories, and a limit per source so one cannot crowd out the other.
export function shortlist(stories: Omit<Story, "id">[], now: number, known: string[] = []): Story[] {
  const seen = new Set<string>(known), count: Record<string, number> = {};
  return stories
    .filter((s) => { if (!onTopic(s)) return false; const t = Date.parse(s.published_at); return t <= now + 3600 * 1000 && now - t <= MAX_AGE; })
    .sort((a, b) => b.published_at.localeCompare(a.published_at))
    .filter((s) => {
      const k = storyKey(s);
      if (seen.has(k) || seen.has(s.link) || (count[s.source] || 0) >= PER_SOURCE) return false;
      seen.add(k); seen.add(s.link); count[s.source] = (count[s.source] || 0) + 1;
      return true;
    })
    .map((s, i) => ({ id: i + 1, ...s }));
}

// Joins the agent's picks to the real stories. Headline, link and time always come from the feed, never from the agent.
export function buildNews(stories: Story[], answer: any, now: number) {
  const byId = new Map(stories.map((s) => [s.id, s])), used = new Set<number>(), items = [];
  for (const p of answer?.items || []) {
    const s = byId.get(p?.id);
    if (!s || used.has(s.id) || !CATEGORIES.includes(p.category) || items.length >= MAX_PICKS) continue;
    const named = new Set<string>();
    const effects = (Array.isArray(p.effects) ? p.effects : [])
      .filter((e: any) => ASSETS.includes(e?.asset) && ["up", "down", "unclear"].includes(e?.direction) && !named.has(e.asset) && named.add(e.asset))
      .slice(0, 4).map((e: any) => ({ asset: e.asset, direction: e.direction }));
    if (!effects.length) continue;
    used.add(s.id);
    items.push({
      source: s.source, title: s.title, link: s.link, published_at: s.published_at, category: p.category,
      impact: p.impact === "high" ? "high" : "medium", effects, why: String(p.why || "").slice(0, 300), added_at: new Date(now).toISOString(),
    });
  }
  return items;
}
