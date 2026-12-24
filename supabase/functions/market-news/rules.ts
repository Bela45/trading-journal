// Rules for the Market News agent: which feeds to read, how to read them, and what is allowed onto the page.
// BBC articles come from its RSS feeds. CNN stopped updating its own RSS feeds in 2024, and Google News refuses requests from
// Supabase, so CNN comes from the feed of its official YouTube channel: the latest 15 news videos.
const bbc = (section: string) => ({ source: "BBC", url: `https://feeds.bbci.co.uk/news/${section}/rss.xml` });
export const FEEDS = [
  ...["world", "business", "business/economy", "world/middle_east", "world/europe", "world/us_and_canada", "world/asia"].map(bbc),
  { source: "CNN", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCupvZG-5ko_eiXAupbDfxWw" },
];
export const CATEGORIES = ["war", "forex"];
export const ASSETS = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD", "XAUUSD", "US30"];
export const MAX_PICKS = 12; // per check
export const MAX_ITEMS = 40; // per day
const HOUR = 3600 * 1000;
const MAX_AGE = 24 * HOUR;
const MAX_AGE_ECONOMY = 72 * HOUR; // economic news matters for longer, and there is less of it
const MAX_STORIES = 60; // sent to Claude in one check

// A cheap first filter, so headlines that are clearly about something else never cost a Claude call. It is wide on purpose.
const words = (...w: string[]) => new RegExp("\\b(" + w.join("|") + ")\\b", "i");
const WAR = words(
  "wars?|warfare|militar\\w*|army|navy|troops?|soldiers?|missiles?|drones?|strikes?|airstrikes?|attack\\w*|bomb\\w*|invasion|invade\\w*|ceasefire|truce|peace|nuclear|nato|hostages?|blockade|sanction\\w*|coup|houthis?|hamas|hezbollah",
  "iran\\w*|israel\\w*|gaza|ukrain\\w*|russia\\w*|putin|kremlin|zelensky\\w*|taiwan\\w*|china|chinese|north korea\\w*|syria\\w*|lebanon|yemen|venezuela\\w*|hormuz|red sea|oil|opec|crude|gas prices?|energy",
);
const ECONOMY = words(
  "forex|currenc\\w*|dollar|euro|eurozone|pound|sterling|yen|franc|gold|bullion|treasur\\w*|bonds?|yields?|gilts?",
  "central banks?|federal reserve|fed|ecb|bank of (england|japan|canada)|boj|boe|rba|rbnz|snb|interest rates?|rate (cuts?|hikes?|rises?)|inflation|cpi|deflation|recession|gdp|econom\\w*|jobs?|unemployment|payrolls?|wages?|retail sales|tariffs?|trade (deal|war|talks)|exports?|imports?|budget|borrow\\w*|debt|deficit|pay growth|economists?|oecd|imf|shutdown|chancellor|election\\w*",
);
type Text = { title: string; summary: string };
const onEconomy = (s: Text) => ECONOMY.test(s.title + " " + s.summary);
export const onTopic = (s: Text) => onEconomy(s) || WAR.test(s.title + " " + s.summary);

// Remembers a story by its headline, so one that is in several feeds, or gets a new link, counts once.
export const storyKey = (s: { title: string }) =>
  s.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, 80);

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

// Only links to the BBC, or to a YouTube video for CNN, may reach the page.
export function safeLink(link: string, source: string) {
  try {
    const u = new URL(link), on = (d: string) => u.hostname === d || u.hostname.endsWith("." + d);
    if (u.protocol === "http:") u.protocol = "https:";
    if (u.protocol !== "https:" || u.username || u.port) return null;
    const ok = source === "BBC" ? on("bbc.co.uk") || on("bbc.com") : u.hostname === "www.youtube.com" && /^\/(watch$|shorts\/)/.test(u.pathname);
    if (!ok) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(at_|utm_)/.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch (_) { return null; }
}

export interface Story { id: number; source: string; title: string; summary: string; link: string; published_at: string }

export function parseFeed(xml: string, source: string): Omit<Story, "id">[] {
  const out: Omit<Story, "id">[] = [];
  // RSS has <item>, YouTube's Atom feed has <entry>.
  for (const [item] of xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)) {
    const href = item.match(/<link[^>]*\shref="([^"]*)"/i)?.[1];
    const title = plain(field(item, "title"), 250), link = safeLink(href ? decode(href) : field(item, "link"), source);
    const at = Date.parse(field(item, "pubDate") || field(item, "published"));
    if (!title || !link || !Number.isFinite(at)) continue;
    const summary = plain(field(item, "description") || field(item, "media:description"), 300);
    out.push({ source, title, summary, link, published_at: new Date(at).toISOString() });
  }
  return out;
}

// Newest first and on topic, no old, repeated or already checked stories.
export function shortlist(stories: Omit<Story, "id">[], now: number, known: string[] = []): Story[] {
  const seen = new Set<string>(known);
  return stories
    .filter((s) => {
      const age = now - Date.parse(s.published_at);
      return onTopic(s) && age >= -HOUR && age <= (onEconomy(s) ? MAX_AGE_ECONOMY : MAX_AGE);
    })
    .sort((a, b) => b.published_at.localeCompare(a.published_at))
    .filter((s) => {
      const k = storyKey(s);
      if (seen.has(k) || seen.has(s.link)) return false;
      seen.add(k); seen.add(s.link);
      return true;
    })
    .slice(0, MAX_STORIES)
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
