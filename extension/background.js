importScripts("lib/config.js", "lib/core.js", "lib/coupons.js", "lib/db.js");

const SYNC_INTERVAL = 10 * 60 * 1000;
const EMPTY_SYNC_INTERVAL = 60 * 1000;
const PUBLIC_API_ORIGIN = WeeeConfig.PUBLIC_API_ORIGIN;
const ACTIVE_ICONS = { 16: "icons/active-16.png", 32: "icons/active-32.png", 48: "icons/active-48.png", 128: "icons/active-128.png" };
const INACTIVE_ICONS = { 16: "icons/inactive-16.png", 32: "icons/inactive-32.png", 48: "icons/inactive-48.png", 128: "icons/inactive-128.png" };
const actionUpdates = new Map();
const COUPON_KEY = "claimedFollowBuyCoupons";
const COUPON_ALARM = "prune-follow-buy-coupons";
// Share IDs whose follow-buy page this browser opened, i.e. coupons the user claimed.
// Kept only on this device so checkout can re-read a page whose claim was missed.
const CLAIMED_SHARES_KEY = "claimedFollowBuyShares";
const CLAIMED_SHARE_TTL = 24 * 60 * 60 * 1000;
const CLAIMED_SHARE_LIMIT = 20;
const CHECKOUT_PATH = /^\/(?:[a-z]{2,3}\/)?order\/checkout\/?$/i;
let couponWrite = Promise.resolve();
let publicSync;
let sourceMigration;

// Content scripts receive only the data they request through messages, not direct storage access.
const storageAccess = chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
storageAccess?.catch(() => {});

function isWeeePage(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["www.weee.com", "www.sayweee.com"].includes(url.hostname);
  } catch { return false; }
}

function pagePath(sender) {
  if (!isWeeePage(sender?.url)) return "";
  return new URL(sender.url).pathname;
}

function couponMutation(change) {
  const pending = couponWrite.catch(() => {}).then(async () => {
    const stored = (await chrome.storage.local.get(COUPON_KEY))[COUPON_KEY];
    const current = WeeeCoupons.prune(stored);
    const next = await change(current);
    const changed = JSON.stringify(stored || []) !== JSON.stringify(next);
    if (changed) await chrome.storage.local.set({ [COUPON_KEY]: next });
    if (chrome.alarms) {
      await chrome.alarms.clear(COUPON_ALARM);
      if (next.length) await chrome.alarms.create(COUPON_ALARM, {
        when: Math.max(Date.now() + 30_000, Math.min(...next.map(item => item.expiresAt)))
      });
    }
    if (changed) {
      for (const tab of await chrome.tabs.query({})) {
        if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "COUPON_UPDATED" }).catch(() => {});
      }
    }
    return next;
  });
  couponWrite = pending;
  return pending;
}

function storeCoupon(record) {
  return couponMutation(records => [...records.filter(item => item.code !== record.code && item.shareId !== record.shareId), record]);
}

function validCouponRecord(value) {
  const record = WeeeCoupons.normalize(value);
  if (!record || record.expiresAt <= Date.now() || record.expiresAt > Date.now() + 86_400_000) throw new Error("跟买券信息无效");
  return record;
}

async function claimedShares() {
  const stored = (await chrome.storage.local.get(CLAIMED_SHARES_KEY))[CLAIMED_SHARES_KEY];
  const cutoff = Date.now() - CLAIMED_SHARE_TTL;
  return (Array.isArray(stored) ? stored : [])
    .filter(item => /^[a-z0-9]{8,64}$/.test(item?.shareId) && Number.isSafeInteger(item.seenAt) && item.seenAt > cutoff);
}

async function rememberClaimedShare(id) {
  const next = [...(await claimedShares()).filter(item => item.shareId !== id), { shareId: id, seenAt: Date.now() }]
    .slice(-CLAIMED_SHARE_LIMIT);
  await chrome.storage.local.set({ [CLAIMED_SHARES_KEY]: next });
}

async function captureCoupon(message, sender) {
  const id = WeeeCoupons.shareId(pagePath(sender));
  const record = validCouponRecord(message?.coupon);
  if (!id || record.shareId !== id) throw new Error("跟买券信息无效");
  await rememberClaimedShare(id);
  await storeCoupon(record);
  return {};
}

async function seenFollowBuy(message, sender) {
  const id = WeeeCoupons.shareId(pagePath(sender));
  if (!id || message?.shareId !== id) throw new Error("跟买券来源无效");
  await rememberClaimedShare(id);
  return {};
}

// Claimed shares with no stored coupon; the checkout page may re-read their follow-buy pages.
async function recoveryCandidates(sender) {
  if (!CHECKOUT_PATH.test(pagePath(sender))) throw new Error("结算页来源无效");
  const known = new Set((await couponMutation(items => items)).map(item => item.shareId));
  return { shareIds: (await claimedShares()).map(item => item.shareId).filter(id => !known.has(id)).reverse() };
}

async function recoveredCoupon(message, sender) {
  if (!CHECKOUT_PATH.test(pagePath(sender))) throw new Error("结算页来源无效");
  const record = validCouponRecord(message?.coupon);
  if (!(await claimedShares()).some(item => item.shareId === record.shareId)) throw new Error("跟买券来源无效");
  await storeCoupon(record);
  return {};
}

async function markCouponUsed(message, sender) {
  const id = WeeeCoupons.shareId(pagePath(sender));
  if (!id || message?.shareId !== id) throw new Error("跟买券来源无效");
  await couponMutation(records => records.filter(item => item.shareId !== id));
  return {};
}

async function checkoutStarted(message, sender) {
  if (!CHECKOUT_PATH.test(pagePath(sender))) throw new Error("结算页来源无效");
  if (message.hasCouponDiscount !== true) return {};
  const records = await couponMutation(items => items);
  const code = typeof message.code === "string" && records.some(item => item.code === message.code) ? message.code : null;
  if (code) {
    await chrome.storage.session.set({ pendingFollowBuyCheckout: { code, startedAt: Date.now(), tabId: sender.tab?.id } });
  }
  return {};
}

async function checkoutCompleted(sender) {
  const path = pagePath(sender);
  if (!/^\/(?:[a-z]{2,3}\/)?order\/(?:share\/grocery\/create\/\d+|(?:success|complete|confirmation)\/?\d*)\/?$/i.test(path)) {
    throw new Error("订单完成页来源无效");
  }
  const { pendingFollowBuyCheckout } = await chrome.storage.session.get("pendingFollowBuyCheckout");
  if (pendingFollowBuyCheckout?.tabId === sender.tab?.id ||
      pendingFollowBuyCheckout?.startedAt < Date.now() - 20 * 60_000) {
    await chrome.storage.session.remove("pendingFollowBuyCheckout");
  }
  if (pendingFollowBuyCheckout?.code && pendingFollowBuyCheckout.tabId === sender.tab?.id &&
      Date.now() - pendingFollowBuyCheckout.startedAt < 20 * 60_000) {
    await couponMutation(items => items.filter(item => item.code !== pendingFollowBuyCheckout.code));
  }
  return {};
}

chrome.alarms?.onAlarm.addListener(alarm => {
  if (alarm.name === COUPON_ALARM) couponMutation(items => items).catch(error => console.warn("跟买券过期清理失败", error));
});
chrome.runtime.onStartup?.addListener(() => { couponMutation(items => items).catch(() => {}); });
chrome.runtime.onInstalled?.addListener(() => { couponMutation(items => items).catch(() => {}); });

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
  if (!response.ok) throw new Error(data.error === "share_rejected" ? "这条链接已被管理员移除" :
    data.error === "rate_limited" ? "分享太频繁，请一分钟后再试" : `分享失败 (${response.status})`);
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
      case "COUPON_CAPTURE": return await captureCoupon(message, sender);
      case "COUPON_USED": return await markCouponUsed(message, sender);
      case "COUPON_SEEN": return await seenFollowBuy(message, sender);
      case "COUPON_RECOVERY_CANDIDATES": return await recoveryCandidates(sender);
      case "COUPON_RECOVERED": return await recoveredCoupon(message, sender);
      case "COUPON_LIST": return { coupons: await couponMutation(items => items) };
      case "COUPON_CHECKOUT_STARTED": return await checkoutStarted(message, sender);
      case "COUPON_CHECKOUT_COMPLETE": return await checkoutCompleted(sender);
      case "STATUS": await WeeeDB.setStatus(message.id, message.status); return {};
      case "CLEAR": await WeeeDB.clear(); return {};
      default: throw new Error("Unknown request");
    }
  })().then(data => sendResponse({ ok: true, ...data }), error => sendResponse({ ok: false, error: error.message || String(error) }));
  return true;
});
