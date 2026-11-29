import { parseSubmission, normalizeName } from "./app.mjs";

export const FORUM_RSS_URL = "https://www.uscardforum.com/t/topic/382456.rss";
const SOURCE = "uscardforum-weee-382456";
const DAY = 86_400_000;
const MAX_FEED_BYTES = 2_000_000;

function decodeEntities(value) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…" };
  return value.replace(/&(#(?:x[0-9a-f]+|\d+)|[a-z]+);/gi, (whole, entity) => {
    if (entity[0] !== "#") return named[entity.toLowerCase()] ?? whole;
    const code = entity[1]?.toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : whole;
  });
}

function field(item, name) {
  const match = item.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))<\\/${name}>`, "i"));
  return match ? decodeEntities(match[1] ?? match[2] ?? "").trim() : "";
}

function productNames(preview) {
  const names = new Map();
  for (const raw of decodeEntities(preview.replace(/<[^>]*>/g, "")).split(/[,，]/)) {
    const name = raw.replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 180 || normalizeName(name).length < 2) continue;
    names.set(name.normalize("NFKC").toLowerCase(), name);
  }
  return [...names.values()].slice(0, 20);
}

function sharesFromDescription(description) {
  const found = new Map();
  for (const box of description.match(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi) || []) {
    const url = box.match(/\bdata-onebox-src\s*=\s*["']([^"']+)["']/i)?.[1];
    const preview = box.match(/<article\b[^>]*\bonebox-body\b[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1];
    if (!url || !preview) continue;
    const share = parseSubmission({ url: decodeEntities(url), productNames: productNames(preview) });
    if (share) found.set(share.id, share);
  }
  return [...found.values()];
}

export function parseForumRss(xml) {
  if (typeof xml !== "string" || xml.length > MAX_FEED_BYTES || !/<rss\b/i.test(xml) || !/<channel>/i.test(xml)) {
    throw new Error("invalid_forum_feed");
  }
  const items = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  if (!items.length) throw new Error("empty_forum_feed");
  return items.map(item => {
    const postNumber = Number(field(item, "link").match(/^https:\/\/www\.uscardforum\.com\/t\/topic\/382456\/(\d+)$/)?.[1]);
    const postedAt = Date.parse(field(item, "pubDate"));
    if (!Number.isSafeInteger(postNumber) || postNumber < 1 || !Number.isFinite(postedAt)) {
      throw new Error("invalid_forum_post");
    }
    return { postNumber, postedAt, shares: sharesFromDescription(field(item, "description")) };
  }).sort((a, b) => a.postNumber - b.postNumber);
}

export async function importForumRss({ repository, fetchFeed = fetch, now = Date.now }) {
  const response = await fetchFeed(FORUM_RSS_URL, { headers: { accept: "application/rss+xml, application/xml;q=0.9" } });
  if (!response.ok) throw new Error(`forum_feed_http_${response.status}`);
  const xml = await response.text();
  const posts = parseForumRss(xml);
  const currentTime = now();
  const previousCursor = await repository.getImportCursor(SOURCE);
  const newest = posts.at(-1).postNumber;
  const gap = previousCursor > 0 && previousCursor + 1 < posts[0].postNumber;
  let created = 0;
  let duplicates = 0;
  for (const post of posts) {
    if (post.postNumber <= previousCursor) continue;
    if (post.postedAt > currentTime + 300_000) throw new Error("forum_post_in_future");
    if (post.postedAt + 2 * DAY <= currentTime) continue;
    for (const share of post.shares) {
      const result = await repository.publish({
        ...share, submittedAt: post.postedAt, expiresAt: post.postedAt + 2 * DAY
      });
      if (result === "created" || result === "activated") created++;
      else if (result === "duplicate") duplicates++;
    }
  }
  await repository.saveImportCursor(SOURCE, Math.max(previousCursor, newest), currentTime);
  return { scanned: posts.length, created, duplicates, cursor: Math.max(previousCursor, newest), gap };
}
