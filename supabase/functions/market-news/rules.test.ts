// Run: node --test supabase/functions/market-news/rules.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { berlinDate, buildNews, FEEDS, MAX_PICKS, onTopic, parseFeed, safeLink, shortlist, storyKey } from "./rules.ts";

const NOW = Date.parse("2026-12-23T05:00:00Z");
const BBC = `<rss><channel><title>BBC News</title><item><title><![CDATA[Oil & gold jump after strike]]></title><description><![CDATA[Traders <b>rush</b> to safety.]]></description>
<link>https://www.bbc.com/news/articles/abc?at_medium=RSS&amp;at_campaign=rss</link><guid isPermaLink="false">x</guid><pubDate>Wed, 23 Dec 2026 03:00:00 GMT</pubDate></item>
<item><title>No date</title><link>https://www.bbc.com/news/articles/nodate</link></item></channel></rss>`;
const CNN = `<rss><channel><item><title>Boeing shares fall - CNN Business</title><link>https://news.google.com/rss/articles/CBMi?oc=5</link><pubDate>Tue, 22 Dec 2026 20:00:00 GMT</pubDate>
<description>&lt;a href="x"&gt;Boeing&lt;/a&gt;</description><source url="https://www.cnn.com">CNN</source></item>
<item><title>Other - Site</title><link>https://news.google.com/rss/articles/other</link><pubDate>Tue, 22 Dec 2026 20:00:00 GMT</pubDate><source url="https://notcnn.com">Site</source></item></channel></rss>`;
const story = (o = {}) => ({ source: "BBC" as const, title: "T", summary: "war", link: "https://www.bbc.com/a", published_at: new Date(NOW - 3600e3).toISOString(), ...o });
const pick = (id: number, o = {}) => ({ id, category: "war", impact: "medium", effects: [{ asset: "XAUUSD", direction: "up" }], why: "w", ...o });

test("reads a BBC item and removes tracking", () => {
  assert.deepEqual(parseFeed(BBC, "BBC"), [{ source: "BBC", title: "Oil & gold jump after strike", summary: "Traders rush to safety.", link: "https://www.bbc.com/news/articles/abc", published_at: "2026-12-23T03:00:00.000Z" }]);
});
test("reads a CNN item from Google News and drops other sites", () => {
  const r = parseFeed(CNN, "CNN");
  assert.equal(r.length, 1); assert.equal(r[0].title, "Boeing shares fall"); assert.equal(r[0].summary, "");
});
test("a web page instead of a feed gives nothing", () => assert.deepEqual(parseFeed("<html>Sign in</html>", "BBC"), []));
test("only publisher links pass", () => {
  for (const l of ["javascript:alert(1)", "https://evil.com/bbc.com", "https://bbc.com.evil.com/", "https://notbbc.com/", "https://news.google.com/x", ""]) assert.equal(safeLink(l, "BBC"), null, l);
  assert.equal(safeLink("http://www.bbc.co.uk/news/1", "BBC"), "https://www.bbc.co.uk/news/1");
});
test("drops old and repeated stories, newest first", () => {
  const r = shortlist([story({ title: "Old", link: "https://www.bbc.com/o", published_at: "2026-12-20T00:00:00Z" }), story(), story(), story({ title: "New", link: "https://www.bbc.com/n", published_at: new Date(NOW).toISOString() })], NOW);
  assert.deepEqual(r.map((s) => [s.id, s.title]), [[1, "New"], [2, "T"]]);
});
test("one source cannot crowd out the other", () => {
  const many = Array.from({ length: 200 }, (_, i) => story({ title: "B" + i, link: "https://www.bbc.com/" + i }));
  const r = shortlist([...many, story({ source: "CNN", title: "C", link: "https://www.cnn.com/c", published_at: new Date(NOW - 20 * 3600e3).toISOString() })], NOW);
  assert.equal(r.filter((s) => s.source === "CNN").length, 1);
});
test("skips headlines that were already checked", () => {
  const r = shortlist([story(), story({ title: "New", link: "https://www.bbc.com/n" })], NOW, [storyKey(story())]);
  assert.deepEqual(r.map((s) => s.title), ["New"]);
});
test("the topic filter keeps war and forex news and drops the rest", () => {
  const on = (title: string) => onTopic({ title, summary: "" });
  for (const t of ["Russia launches drones at Kyiv", "Fed holds interest rates", "Yen slides as BOJ waits", "Ceasefire talks resume", "UK inflation falls to 2%"]) assert.ok(on(t), t);
  for (const t of ["Singer wins award", "Football club names new coach", "Best cookies to bake"]) assert.ok(!on(t), t);
});
test("keeps only real, valid picks, with the feed's own headline and link", () => {
  const s = shortlist([story(), story({ title: "U", link: "https://www.bbc.com/u" })], NOW);
  const r = buildNews(s, { items: [pick(1, { title: "made up", link: "https://evil.com" }), pick(1), pick(99), pick(2, { category: "us30" }), pick(2, { effects: [{ asset: "BTC", direction: "up" }] }), pick(2, { impact: "high" })] }, NOW);
  assert.deepEqual(r.map((i) => [i.title, i.link, i.impact]), [["T", "https://www.bbc.com/a", "medium"], ["U", "https://www.bbc.com/u", "high"]]);
});
test("limits the picks and accepts none", () => {
  const s = shortlist(Array.from({ length: 30 }, (_, i) => story({ title: "B" + i, link: "https://www.bbc.com/" + i })), NOW);
  assert.equal(buildNews(s, { items: s.map((x) => pick(x.id)) }, NOW).length, MAX_PICKS);
  assert.deepEqual(buildNews(s, { items: [] }, NOW), []);
});
test("feeds and day are right", () => {
  assert.deepEqual([...new Set(FEEDS.map((f) => f.source))], ["BBC", "CNN"]);
  assert.equal(berlinDate(Date.parse("2026-12-22T23:30:00Z")), "2026-12-23");
});
