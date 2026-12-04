/* Local-only facts about coupons claimed on Weee. Never publish these records. */
(function (root) {
  "use strict";

  const FOLLOW_BUY = /^\/(?:[a-z]{2,3}\/)?order\/share\/grocery\/follow-buy\/([a-z0-9]{8,64})\/?$/i;
  const CODE = /^[A-Z0-9]{8,40}$/;
  const FOLLOW_BUY_PAGE = "/order/share/grocery/follow-buy/[id]";
  const NEXT_DATA = /<script\b(?=[^>]*\bid=["']__NEXT_DATA__["'])[^>]*>([\s\S]*?)<\/script>/i;

  function shareId(pathname) {
    return pathname.match(FOLLOW_BUY)?.[1]?.toLowerCase() || null;
  }

  function normalize(record) {
    if (!record || !/^[a-z0-9]{8,64}$/.test(record.shareId) || !CODE.test(record.code) ||
        !Number.isSafeInteger(record.rate) || record.rate < 1 || record.rate > 100 ||
        !Number.isSafeInteger(record.expiresAt) || !Array.isArray(record.products) ||
        record.products.length < 1 || record.products.length > 100) return null;
    const products = [];
    const seen = new Set();
    // Weee may list an eligible product ID without showing that product on the page
    // (for example one no longer sold). Skip such entries instead of losing the coupon.
    for (const item of record.products) {
      const id = Number(item?.id);
      const name = String(item?.name || "").replace(/\s+/g, " ").trim();
      if (!Number.isSafeInteger(id) || id < 1 || name.length < 2 || name.length > 180) continue;
      if (!seen.has(id)) { seen.add(id); products.push({ id, name }); }
    }
    if (!products.length) return null;
    return { shareId: record.shareId, code: record.code, rate: record.rate,
      expiresAt: record.expiresAt, products };
  }

  function fromPage(pathname, page, now = Date.now()) {
    const id = shareId(pathname);
    const data = page?.props?.pageProps?.data;
    const coupon = data?.coupon;
    if (!id || data?.orderShare?.uuid?.toLowerCase() !== id || data.isCouponExpired ||
        data.isCouponUsed || coupon?.is_coupon_used || !coupon) return null;
    const expiresAt = coupon.expiration_timestamp * 1000;
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + 86_400_000) return null;
    const names = new Map();
    for (const product of [...(data.basicProducts || []), ...(data.perferenceProducts || [])]) {
      if (Number.isSafeInteger(product?.id) && typeof product.name === "string") names.set(product.id, product.name);
    }
    const products = (coupon.weeebates_ids || []).map(productId => ({ id: productId, name: names.get(productId) }));
    return normalize({ shareId: id, code: coupon.code, rate: coupon.percentage, expiresAt, products });
  }

  // Weee claims a coupon and then switches to the follow-buy page with a client-side
  // route change, so the document's #__NEXT_DATA__ still holds the landing page.
  function isFollowBuyPage(page, id) {
    return page?.page === FOLLOW_BUY_PAGE && page?.props?.pageProps?.data?.orderShare?.uuid?.toLowerCase() === id;
  }

  function pageFromHtml(html) {
    const script = typeof html === "string" ? html.match(NEXT_DATA)?.[1] : null;
    if (!script) return null;
    try { return JSON.parse(script); } catch { return null; }
  }

  // Server-rendered follow-buy data for a share the user already claimed. Returns null
  // when Weee sends the request anywhere else (for example back to the landing page).
  async function fetchFollowBuy(id, { lang = "zh", fetchPage = fetch } = {}) {
    if (!/^[a-z0-9]{8,64}$/.test(id || "") || !/^[a-z]{2,3}$/.test(lang)) return null;
    const response = await fetchPage(`/${lang}/order/share/grocery/follow-buy/${id}`,
      { credentials: "same-origin", headers: { accept: "text/html" } });
    if (!response.ok || !response.headers.get("content-type")?.toLowerCase().startsWith("text/html")) return null;
    const finalPath = response.url ? new URL(response.url, "https://www.weee.com").pathname : `/${lang}/order/share/grocery/follow-buy/${id}`;
    if (shareId(finalPath) !== id) return null;
    const page = pageFromHtml(await response.text());
    return isFollowBuyPage(page, id) ? { path: finalPath, page } : null;
  }

  function prune(records, now = Date.now()) {
    return (Array.isArray(records) ? records : []).map(normalize)
      .filter(record => record && record.expiresAt > now);
  }

  // The checkout drawer lists Weee's current coupons, including ones claimed
  // before this extension started recording their eligible product lists.
  // Coupons that cannot apply to this cart have no "Apply Coupon" option; Weee
  // shows its reason (for example "指定商品可用") instead.
  function checkoutVisible(document) {
    const prefix = "wid-checkout-coupon-drawer-coupons-valid-list-item";
    const byCode = new Map();
    for (const card of document.querySelectorAll(`[data-testid="${prefix}"][data-code]`)) {
      const code = card.getAttribute("data-code");
      if (!CODE.test(code || "")) continue;
      const usable = card.getAttribute("aria-label") === "Apply Coupon";
      const existing = byCode.get(code);
      if (existing) { existing.usable = existing.usable || usable; continue; }
      const rateText = card.querySelector(`[data-testid="${prefix}-discount"]`)?.textContent || "";
      const rate = Number(rateText.match(/(\d{1,3})\s*%/)?.[1]);
      if (!Number.isSafeInteger(rate) || rate < 1 || rate > 100) continue;
      const dateText = card.querySelector(`[data-testid="${prefix}-expire"]`)?.textContent || "";
      const date = dateText.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})/);
      const year = date && Number(date[3]) < 100 ? 2000 + Number(date[3]) : Number(date?.[3]);
      const expiresAt = date ? new Date(year, Number(date[1]) - 1, Number(date[2]), Number(date[4]), Number(date[5])).getTime() : null;
      const reason = card.querySelector(`[data-testid="${prefix}-invalid-message"]`)?.textContent.replace(/\s+/g, " ").trim().slice(0, 80) || "";
      byCode.set(code, { code, rate, expiresAt: Number.isFinite(expiresAt) ? expiresAt : null, usable, reason });
    }
    return [...byCode.values()].map(item => item.usable ? { ...item, reason: "" } : item);
  }

  // One Weee follow-buy coupon is selected per checkout; overlapping coupons do not stack.
  function estimate(records, cart, now = Date.now()) {
    return prune(records, now).map(record => {
      const ids = new Set(record.products.map(item => item.id));
      const names = new Set(record.products.map(item => item.name.normalize("NFKC").toLowerCase()));
      const matchedItems = [];
      for (const item of Array.isArray(cart) ? cart : []) {
        const count = item?.quantity;
        const price = item?.unitPriceCents;
        const lineTotal = item?.lineTotalCents ?? count * price;
        if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(lineTotal) || lineTotal < 0) continue;
        if (ids.has(item.productId) || names.has(String(item.name || "").normalize("NFKC").toLowerCase())) {
          matchedItems.push({ name: String(item.name || ""), quantity: count, lineTotalCents: lineTotal });
        }
      }
      const eligibleCents = matchedItems.reduce((sum, item) => sum + item.lineTotalCents, 0);
      return { shareId: record.shareId, code: record.code, savingsCents: Math.round(eligibleCents * record.rate / 100), matchedItems };
    }).sort((a, b) => b.savingsCents - a.savingsCents || a.code.localeCompare(b.code));
  }

  root.WeeeCoupons = { shareId, normalize, fromPage, prune, checkoutVisible, estimate, isFollowBuyPage, pageFromHtml, fetchFollowBuy };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WeeeCoupons;
})(typeof self !== "undefined" ? self : globalThis);
