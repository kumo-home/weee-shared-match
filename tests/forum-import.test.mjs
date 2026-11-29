import test from "node:test";
import assert from "node:assert/strict";
import { importForumRss, parseForumRss, FORUM_RSS_URL } from "../server/forum-import.mjs";

const id = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const link = `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}?utm_source=copyLink`;
const now = Date.parse("2026-11-28T12:00:00Z");

function item(number, date, description = `<aside class="onebox" data-onebox-src="${link.replace(/&/g, "&amp;")}"><article class="onebox-body"><p>青江菜 2 磅, A&amp;B 豆腐 1 盒, 被截断的商...</p></article></aside>`) {
  return `<item><description><![CDATA[${description}]]></description><link>https://www.uscardforum.com/t/topic/382456/${number}</link><pubDate>${new Date(date).toUTCString()}</pubDate></item>`;
}

function feed(...items) {
  return `<?xml version="1.0"?><rss version="2.0"><channel>${items.join("")}</channel></rss>`;
}

function fixture(cursor = 0) {
  const published = [];
  const state = { cursor, saves: [] };
  return { published, state, repository: {
    async getImportCursor() { return state.cursor; },
    async saveImportCursor(source, value, checkedAt) { state.cursor = value; state.saves.push({ source, value, checkedAt }); },
    async publish(entry) { published.push(entry); return published.length === 1 ? "created" : "duplicate"; }
  } };
}

test("forum RSS preserves truncated product names from Weee oneboxes", () => {
  const posts = parseForumRss(feed(item(101, now - 3600_000)));
  assert.equal(posts[0].postNumber, 101);
  assert.equal(posts[0].shares[0].id, id);
  assert.deepEqual(posts[0].shares[0].products.map(p => p.displayName), ["青江菜 2 磅", "A&B 豆腐 1 盒", "被截断的商..."]);
  assert.equal(posts[0].shares[0].url, undefined);
  assert.deepEqual(parseForumRss(feed(item(102, now, '<p><a href="https://evil.example/">not a share</a></p>')))[0].shares, []);
  assert.throws(() => parseForumRss("<html>Just a moment...</html>"), /invalid_forum_feed/);
});

test("incremental import keeps the original post time and saves cursor after publishing", async () => {
  const { repository, published, state } = fixture(100);
  const xml = feed(item(103, now - 1800_000), item(102, now - 3 * 86_400_000), item(101, now - 3600_000));
  const result = await importForumRss({ repository, now: () => now, fetchFeed: async (url) => {
    assert.equal(url, FORUM_RSS_URL);
    return new Response(xml, { status: 200 });
  } });
  assert.deepEqual({ scanned: result.scanned, created: result.created, cursor: result.cursor, gap: result.gap },
    { scanned: 3, created: 1, cursor: 103, gap: false });
  assert.equal(published.length, 2);
  assert.equal(published[0].submittedAt, now - 3600_000);
  assert.equal(published[0].expiresAt, now - 3600_000 + 2 * 86_400_000);
  assert.equal(state.saves.length, 1);
  await importForumRss({ repository, now: () => now, fetchFeed: async () => new Response(xml) });
  assert.equal(published.length, 2);
});

test("failed fetch or publish does not advance the import cursor", async () => {
  const { repository, state } = fixture(100);
  await assert.rejects(importForumRss({ repository, now: () => now, fetchFeed: async () => new Response("blocked", { status: 403 }) }), /forum_feed_http_403/);
  assert.equal(state.cursor, 100);
  repository.publish = async () => { throw new Error("D1 failed"); };
  await assert.rejects(importForumRss({ repository, now: () => now, fetchFeed: async () => new Response(feed(item(101, now - 3600_000))) }), /D1 failed/);
  assert.equal(state.cursor, 100);
});
