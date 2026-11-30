importScripts("lib/config.js", "lib/core.js", "lib/db.js");

const SYNC_INTERVAL = 10 * 60 * 1000;
const EMPTY_SYNC_INTERVAL = 60 * 1000;
const PUBLIC_API_ORIGIN = WeeeConfig.PUBLIC_API_ORIGIN;
const ACTIVE_ICONS = { 16: "icons/active-16.png", 32: "icons/active-32.png", 48: "icons/active-48.png", 128: "icons/active-128.png" };
const INACTIVE_ICONS = { 16: "icons/inactive-16.png", 32: "icons/inactive-32.png", 48: "icons/inactive-48.png", 128: "icons/inactive-128.png" };
const actionUpdates = new Map();
let publicSync;
let sourceMigration;

function isWeeePage(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["www.weee.com", "www.sayweee.com"].includes(url.hostname);
  } catch { return false; }
}

async function applyAction(tabId, count) {
  const active = Number.isSafeInteger(count) && count >= 0;
  await Promise.all([
    chrome.action.setIcon({ tabId, path: active ? ACTIVE_ICONS : INACTIVE_ICONS }),
    chrome.action.setBadgeText({ tabId, text: active && count > 0 ? count > 20 ? "20+" : String(count) : "" }),
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#001BA5" }),
    chrome.action.setTitle({ tabId, title: active
      ? `Weee 跟买匹配 · 当前页 ${count} 件商品疑似有候选链接`
      : "Weee 跟买匹配 · 打开 Weee 后激活" })
  ]);
}

function updateAction(tabId, count) {
  const pending = (actionUpdates.get(tabId) || Promise.resolve()).catch(() => {})
    .then(() => applyAction(tabId, count));
  actionUpdates.set(tabId, pending);
  pending.finally(() => {
    if (actionUpdates.get(tabId) === pending) actionUpdates.delete(tabId);
  }).catch(() => {});
  return pending;
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading" || changeInfo.url) updateAction(tabId, null).catch(() => {});
});

async function ensurePublicSource() {
  if (sourceMigration) return sourceMigration;
  sourceMigration = (async () => {
    const { publicCacheOrigin } = await chrome.storage.local.get("publicCacheOrigin");
    if (publicCacheOrigin === PUBLIC_API_ORIGIN) return;
    await WeeeDB.replacePublic([]);
    await chrome.storage.local.set({ publicCacheOrigin: PUBLIC_API_ORIGIN, publicLastSyncAt: 0 });
    await chrome.storage.local.remove("publicApiOrigin");
    await notifyPublicUpdated();
  })();
  try { await sourceMigration; } finally { sourceMigration = null; }
}

function validatePublicItem(item) {
  const share = WeeeCore.parseShareUrl(item?.url);
  if (!share || item.id !== share.id || item.status !== "unverified" || item.source !== "community" ||
      !Array.isArray(item.productNames) || item.productNames.length < 1 || item.productNames.length > 20 ||
      !Number.isSafeInteger(item.postedAt) || !Number.isSafeInteger(item.expiresAt)) throw new Error("共享目录格式不正确");
  const productNames = item.productNames.map(name => {
    if (typeof name !== "string" || name.length < 2 || name.length > 180 || !WeeeCore.normalizeName(name)) throw new Error("共享商品名格式不正确");
    return name;
  });
  return { id: share.id, url: share.url, productNames, postedAt: item.postedAt, expiresAt: item.expiresAt, status: "unverified", source: "community" };
}

function validateOwnerShare(message, sender) {
  const source = new URL(sender?.url || sender?.tab?.url || "about:blank");
  if (source.protocol !== "https:" || !["www.weee.com", "www.sayweee.com"].includes(source.hostname)) throw new Error("只能从 Weee 分享详情页发布");
  const view = source.pathname.match(/^\/(?:[a-z]{2,3}\/)?order\/share\/grocery\/view\/([a-z0-9]{8,64})\/?$/i);
  const share = WeeeCore.parseShareUrl(message?.url);
  if (!view || !share || view[1].toLowerCase() !== share.id) throw new Error("跟买链接与当前分享页不一致");
  if (!Array.isArray(message.productNames) || message.productNames.length < 1 || message.productNames.length > 20) throw new Error("需要 1–20 个商品名");
  const names = new Map();
  for (const value of message.productNames) {
    if (typeof value !== "string") throw new Error("商品名格式不正确");
    const name = value.replace(/\s+/g, " ").trim();
    const key = WeeeCore.normalizeName(name);
    if (name.length < 2 || name.length > 180 || !key) throw new Error("商品名格式不正确");
    names.set(key, name);
  }
  const now = Date.now();
  const expiresAt = Number.isSafeInteger(message.expiresAt) && message.expiresAt > now && message.expiresAt <= now + 2 * 86_400_000 + 300_000
    ? message.expiresAt : undefined;
  return { url: share.url, productNames: [...names.values()], ...(expiresAt ? { expiresAt } : {}) };
}

async function publishShare(message, sender) {
  const payload = validateOwnerShare(message, sender);
  const response = await fetch(PUBLIC_API_ORIGIN + "/api/v1/shares", {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json", "x-weee-match-extension": "1" },
    body: JSON.stringify(payload), cache: "no-store", redirect: "error"
  });
  const raw = await response.text();
  if (raw.length > 8192) throw new Error("共享服务响应异常");
  const data = JSON.parse(raw);
  if (!response.ok) throw new Error(data.error === "share_rejected" ? "这条链接已被管理员移除" : `分享失败 (${response.status})`);
  if (data.id !== WeeeCore.parseShareUrl(payload.url).id || data.state !== "active") throw new Error("共享服务响应异常");
  syncPublic(true).catch(error => console.warn("分享成功，但目录同步失败", error));
  return { id: data.id, alreadyShared: data.alreadyShared === true };
}

async function notifyPublicUpdated() {
  for (const tab of await chrome.tabs.query({})) {
    if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "PUBLIC_UPDATED" }).catch(() => {});
  }
}

async function syncPublic(force = false) {
  if (publicSync) return publicSync;
  publicSync = (async () => {
    await ensurePublicSource();
    const { publicLastSyncAt = 0 } = await chrome.storage.local.get("publicLastSyncAt");
    const cachedCount = (await WeeeDB.listPublic()).length;
    const interval = cachedCount ? SYNC_INTERVAL : EMPTY_SYNC_INTERVAL;
    if (!force && Date.now() - publicLastSyncAt < interval) return { configured: true, count: cachedCount, lastSyncAt: publicLastSyncAt };
    const entries = [];
    let after = null;
    for (let page = 0; page < 100; page++) {
      const endpoint = new URL("/api/v1/catalog", PUBLIC_API_ORIGIN);
      if (after) endpoint.searchParams.set("after", after);
      const response = await fetch(endpoint, { headers: { accept: "application/json" }, cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error(`共享目录请求失败 (${response.status})`);
      const raw = await response.text();
      if (raw.length > 1_000_000) throw new Error("共享目录页面过大");
      const data = JSON.parse(raw);
      if (data.version !== 1 || !Array.isArray(data.items) || data.items.length > 100) throw new Error("共享目录版本不兼容");
      entries.push(...data.items.map(validatePublicItem));
      if (!data.nextCursor) {
        await WeeeDB.replacePublic(entries);
        const lastSyncAt = Date.now();
        await chrome.storage.local.set({ publicLastSyncAt: lastSyncAt });
        await notifyPublicUpdated();
        return { configured: true, count: entries.length, lastSyncAt };
      }
      if (!/^[a-z0-9]{8,64}$/.test(data.nextCursor) || (after && data.nextCursor <= after)) throw new Error("共享目录游标无效");
      after = data.nextCursor;
    }
    throw new Error("共享目录超过当前同步上限");
  })();
  try { return await publicSync; } finally { publicSync = null; }
}

async function matchSources(names, maxAgeDays) {
  const now = Date.now();
  const local = await WeeeDB.list();
  const publicEntries = (await WeeeDB.listPublic()).filter(entry => entry.expiresAt > now);
  const merged = new Map(publicEntries.map(entry => [entry.id, entry]));
  for (const entry of local) {
    const shared = merged.get(entry.id);
    merged.set(entry.id, shared && entry.status === "unverified"
      ? { ...entry, productNames: [...new Map([...entry.productNames, ...shared.productNames].map(name => [WeeeCore.normalizeName(name), name])).values()], postedAt: Math.max(entry.postedAt || 0, shared.postedAt) }
      : entry);
  }
  return WeeeCore.matchBundles([...merged.values()], names, maxAgeDays, now);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "IMPORT": {
        if (!Array.isArray(message.entries) || message.entries.length > 500) throw new Error("Too many entries");
        return await WeeeDB.importEntries(message.entries);
      }
      case "MATCH": {
        if (!Array.isArray(message.names) || message.names.length > 100) throw new Error("Too many products");
        const { maxAgeDays = 7 } = await chrome.storage.local.get("maxAgeDays");
        await ensurePublicSource();
        syncPublic().catch(error => console.warn("共享目录同步失败", error));
        const matches = await matchSources(message.names, maxAgeDays);
        return { matches, totalMatches: matches.length };
      }
      case "PAGE_MATCH_STATUS": {
        if (!sender.tab?.id || !isWeeePage(sender.url) || !Number.isSafeInteger(message.count) || message.count < 0) {
          throw new Error("Invalid page match status");
        }
        await updateAction(sender.tab.id, message.count);
        return {};
      }
      case "LIST": return { bundles: await WeeeDB.list() };
      case "PUBLIC_STATUS": {
        await ensurePublicSource();
        const { publicLastSyncAt = 0 } = await chrome.storage.local.get("publicLastSyncAt");
        return { publicApiOrigin: PUBLIC_API_ORIGIN, publicLastSyncAt, publicCount: (await WeeeDB.listPublic()).length };
      }
      case "SYNC_PUBLIC": return await syncPublic(message.force !== false);
      case "PUBLISH_SHARE": return await publishShare(message, sender);
      case "STATUS": await WeeeDB.setStatus(message.id, message.status); return {};
      case "CLEAR": await WeeeDB.clear(); return {};
      default: throw new Error("Unknown request");
    }
  })().then(data => sendResponse({ ok: true, ...data }), error => sendResponse({ ok: false, error: error.message || String(error) }));
  return true;
});
