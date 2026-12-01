/* Observe Weee's own claim and checkout results; keep coupon details on this device. */
(() => {
  "use strict";
  let lastClaim = "";
  let lastSelected = "";
  let lastCompletion = "";
  let timer;

  function send(message) {
    try { chrome.runtime.sendMessage(message).catch(() => {}); } catch { /* Extension reloaded. */ }
  }

  let lastSeen = "";
  let refetched = "";

  function handlePage(id, path, page) {
    const data = page?.props?.pageProps?.data;
    if (data?.isCouponUsed || data?.coupon?.is_coupon_used) {
      if (lastClaim !== id + ":used") { lastClaim = id + ":used"; send({ type: "COUPON_USED", shareId: id }); }
      return true;
    }
    const coupon = WeeeCoupons.fromPage(path, page);
    if (!coupon) return false;
    if (lastClaim !== id + ":" + coupon.code) {
      lastClaim = id + ":" + coupon.code;
      send({ type: "COUPON_CAPTURE", coupon });
    }
    return true;
  }

  // After "领取", Weee routes to follow-buy on the client, leaving the landing page's
  // #__NEXT_DATA__ in the document. Read the server-rendered page once instead.
  async function refetch(id) {
    if (refetched === id) return;
    refetched = id;
    const lang = location.pathname.match(/^\/([a-z]{2,3})\//i)?.[1]?.toLowerCase() || "zh";
    for (const delay of [0, 2000]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (WeeeCoupons.shareId(location.pathname) !== id) return;
      try {
        const result = await WeeeCoupons.fetchFollowBuy(id, { lang });
        if (result && handlePage(id, result.path, result.page)) return;
      } catch { /* Network error: the checkout page can retry later. */ }
    }
  }

  function scan() {
    const id = WeeeCoupons.shareId(location.pathname);
    if (id) {
      if (lastSeen !== id) { lastSeen = id; send({ type: "COUPON_SEEN", shareId: id }); }
      let page = null;
      try { page = JSON.parse(document.querySelector("#__NEXT_DATA__")?.textContent || "null"); } catch { /* Not loaded yet. */ }
      if (!(WeeeCoupons.isFollowBuyPage(page, id) && handlePage(id, location.pathname, page))) refetch(id);
      return;
    }
    lastSeen = "";

    if (/^\/(?:[a-z]{2,3}\/)?order\/checkout\/?$/i.test(location.pathname)) {
      const selected = document.querySelector('.An_HPa_couponOption.An_HPa_checked[data-code]')?.getAttribute("data-code");
      const cleared = document.querySelector('.An_HPa_couponOption.An_HPa_clearBtn.An_HPa_checked');
      const value = selected || (cleared ? "none" : "");
      if (value) lastSelected = value;
      return;
    }

    lastSelected = "";

    if (/^\/(?:[a-z]{2,3}\/)?order\/(?:share\/grocery\/create\/\d+|(?:success|complete|confirmation)\/?\d*)\/?$/i.test(location.pathname) &&
        lastCompletion !== location.pathname) {
      lastCompletion = location.pathname;
      send({ type: "COUPON_CHECKOUT_COMPLETE" });
    }
  }

  document.addEventListener("click", event => {
    if (!/^\/(?:[a-z]{2,3}\/)?order\/checkout\/?$/i.test(location.pathname)) return;
    const button = event.target.closest("button");
    if (button && button.textContent.trim() === "结算") {
      scan();
      const hasCouponDiscount = /优惠券折扣\s*\(\s*\$[\d.]+\s*off\s*\)/i.test(document.body.innerText);
      send({ type: "COUPON_CHECKOUT_STARTED", code: /^[A-Z0-9]{8,40}$/.test(lastSelected) ? lastSelected : null,
        hasCouponDiscount });
    }
  }, true);

  new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; scan(); }, 300);
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["class"] });
  scan();
})();
