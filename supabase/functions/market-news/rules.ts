// Rules for the Market News agent: which feeds to read, how to read them, and what is allowed onto the page.
// CNN stopped updating its own RSS feeds in 2024, so CNN headlines come from the Google News feed limited to cnn.com.
const google = (words: string) =>
  "https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=" + encodeURIComponent(`site:cnn.com when:1d (${words})`);

export const FEEDS = [
  { source: "BBC", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { source: "BBC", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { source: "BBC", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
  { source: "CNN", url: google("war OR military OR ceasefire OR missile OR sanctions OR oil") },
  { source: "CNN", url: google('gold OR dollar OR inflation OR "Federal Reserve" OR "interest rates" OR tariffs OR economy') },
  { source: "CNN", url: google('Dow OR stocks OR earnings OR "Wall Street" OR shares') },
];
export type Source = "BBC" | "CNN";
export const CATEGORIES = ["war", "gold", "us30", "forex"];
export const ASSETS = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD", "XAUUSD", "US30"];
export const MAX_ITEMS = 12;
const MAX_AGE = 30 * 3600 * 1000;
const PER_SOURCE = 60;

// The 30 Dow members, checked December 2026 (Alphabet replaced Verizon on June 29, 2026).
export const DOW = "Goldman Sachs, Caterpillar, Amgen, Microsoft, Visa, Travelers, UnitedHealth, Apple, Sherwin-Williams, Home Depot, JPMorgan Chase, " +
  "American Express, Alphabet (Google), IBM, McDonald's, Amazon, Johnson & Johnson, Honeywell, Chevron, 3M, Procter & Gamble, Boeing, Salesforce, " +
  "Nvidia, Merck, Cisco, Disney, Walmart, Coca-Cola, Nike";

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

// Newest first, no old or repeated stories, and a limit per source so one cannot crowd out the other.
export function shortlist(stories: Omit<Story, "id">[], now: number): Story[] {
  const seen = new Set<string>(), count: Record<string, number> = {};
  return stories
    .filter((s) => { const t = Date.parse(s.published_at); return t <= now + 3600 * 1000 && now - t <= MAX_AGE; })
    .sort((a, b) => b.published_at.localeCompare(a.published_at))
    .filter((s) => {
      const k = s.source + s.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
      if (seen.has(k) || seen.has(s.link) || (count[s.source] || 0) >= PER_SOURCE) return false;
      seen.add(k); seen.add(s.link); count[s.source] = (count[s.source] || 0) + 1;
      return true;
    })
    .map((s, i) => ({ id: i + 1, ...s }));
}

// Joins the agent's picks to the real stories. Headline, link and time always come from the feed, never from the agent.
export function buildNews(stories: Story[], answer: any) {
  const byId = new Map(stories.map((s) => [s.id, s])), used = new Set<number>(), items = [];
  for (const p of answer?.items || []) {
    const s = byId.get(p?.id);
    if (!s || used.has(s.id) || !CATEGORIES.includes(p.category) || items.length >= MAX_ITEMS) continue;
    const named = new Set<string>();
    const effects = (Array.isArray(p.effects) ? p.effects : [])
      .filter((e: any) => ASSETS.includes(e?.asset) && ["up", "down", "unclear"].includes(e?.direction) && !named.has(e.asset) && named.add(e.asset))
      .slice(0, 4).map((e: any) => ({ asset: e.asset, direction: e.direction }));
    if (!effects.length) continue;
    used.add(s.id);
    items.push({
      source: s.source, title: s.title, link: s.link, published_at: s.published_at, category: p.category,
      impact: p.impact === "high" ? "high" : "medium", effects, why: String(p.why || "").slice(0, 300),
    });
  }
  items.sort((a, b) => Number(b.impact === "high") - Number(a.impact === "high"));
  return { summary: String(answer?.summary || "").slice(0, 700), items };
}
