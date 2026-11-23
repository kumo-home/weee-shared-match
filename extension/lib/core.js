/* Shared, dependency-free parsing and matching logic. */
(function (root) {
  "use strict";

  const SHARE_PATH = /^\/(?:[a-z]{2}\/)?weeebates\/share\/grocery\/landing\/([a-z0-9]{8,64})\/?$/i;
  const FORUM_PATH = /^\/t\/topic\/382456(?:\/(\d+))?\/?$/;

  function parseShareUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || !["www.weee.com", "www.sayweee.com", "weee.com", "sayweee.com"].includes(url.hostname)) return null;
      const match = url.pathname.match(SHARE_PATH);
      if (!match) return null;
      const id = match[1].toLowerCase();
      return { id, url: `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}` };
    } catch { return null; }
  }

  function normalizeName(value) {
    return String(value || "").normalize("NFKC").toLowerCase()
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/[，,，。.!！?？:：;；()（）\[\]{}]/g, " ")
      .replace(/\s+/g, " ").trim();
  }

  function productNamesFromPreview(value) {
    if (typeof value !== "string") return [];
    const chunks = value.split(/[,，]/).map(x => x.trim()).filter(Boolean);
    const names = [];
    for (const chunk of chunks) {
      if (/(?:\.{3}|…)$/.test(chunk)) continue; // The forum onebox cuts off the final product.
      if (chunk.length < 2 || chunk.length > 180) continue;
      if (!names.some(x => normalizeName(x) === normalizeName(chunk))) names.push(chunk);
    }
    return names.slice(0, 30);
  }

  function parseForumPostUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.hostname !== "www.uscardforum.com") return null;
      const match = url.pathname.match(FORUM_PATH);
      return match ? (match[1] ? `https://www.uscardforum.com/t/topic/382456/${match[1]}` : "https://www.uscardforum.com/t/topic/382456") : null;
    } catch { return null; }
  }

  function normalizeEntry(entry) {
    const share = parseShareUrl(entry?.url);
    if (!share) return null;
    const sourcePost = parseForumPostUrl(entry?.sourcePost);
    if (!sourcePost) return null;
    const postedAt = Number(entry.postedAt);
    return {
      id: share.id,
      url: share.url,
      sourcePost,
      postedAt: Number.isFinite(postedAt) && postedAt > 0 ? postedAt : null,
      productNames: productNamesFromPreview((Array.isArray(entry.productNames) ? entry.productNames : []).join(", ")),
      status: ["unverified", "expired", "invalid"].includes(entry.status) ? entry.status : "unverified"
    };
  }

  function matchBundles(bundles, names, maxAgeDays = 7, now = Date.now()) {
    const input = [...new Set(names.map(normalizeName).filter(Boolean))];
    const result = [];
    for (const bundle of bundles) {
      if (bundle.status === "expired" || bundle.status === "invalid") continue;
      if (!bundle.postedAt || now - bundle.postedAt > maxAgeDays * 86400000) continue;
      const matched = bundle.productNames.filter(name => input.includes(normalizeName(name)));
      if (matched.length) result.push({ ...bundle, matched });
    }
    return result.sort((a, b) => b.matched.length - a.matched.length || (b.postedAt || 0) - (a.postedAt || 0));
  }

  root.WeeeCore = { parseShareUrl, normalizeName, productNamesFromPreview, parseForumPostUrl, normalizeEntry, matchBundles };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WeeeCore;
})(typeof self !== "undefined" ? self : globalThis);

