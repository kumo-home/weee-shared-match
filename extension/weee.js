/* Show local and community candidates beside cart items and on shopping pages. */
(() => {
  "use strict";
  const OFFER_ATTRIBUTE = "data-weee-shared-match-offers";
  const TILE_ATTRIBUTE = "data-weee-shared-match-tile";
  const TOOLTIP_ID = "weee-shared-match-tooltip";
  const ESTIMATE_ATTRIBUTE = "data-weee-follow-buy-estimate";
  const CART_SUMMARY_ID = "weee-follow-buy-cart-summary";
  const INLINE_LIMIT = 2;
  let lastSignature = "";
  let cachedMatches = [];
  let cachedCoupons = [];
  let requestVersion = 0;
  let timer;
  let tooltip;
  let activeTrigger;
  let hideTimer;
  let matchedProductCount = 0;
  let lastReportedCount = null;
  let observer;
  let stopped = false;

  function isContextInvalidated(error) {
    return /extension context invalidated/i.test(String(error));
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    requestVersion++;
    clearTimeout(timer);
    observer?.disconnect();
    document.removeEventListener("visibilitychange", onVisibilityChange);
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("click", onDocumentClick);
    window.removeEventListener("scroll", positionTooltip, true);
    window.removeEventListener("resize", positionTooltip);
    hideTooltip();
    for (const node of document.querySelectorAll("[" + OFFER_ATTRIBUTE + "],[" + TILE_ATTRIBUTE + "],[" + ESTIMATE_ATTRIBUTE + "]")) node.remove();
    document.getElementById(CART_SUMMARY_ID)?.remove();
    for (const card of document.querySelectorAll(".weee-shared-match-card")) card.classList.remove("weee-shared-match-card");
  }

  function reportMatchCount(count) {
    matchedProductCount = count;
    if (stopped || lastReportedCount === count) return;
    lastReportedCount = count;
    try {
      chrome.runtime.sendMessage({ type: "PAGE_MATCH_STATUS", count }).then(response => {
        if (!response?.ok) lastReportedCount = null;
      }).catch(error => {
        if (isContextInvalidated(error)) stop();
        else lastReportedCount = null;
      });
    } catch (error) {
      if (isContextInvalidated(error)) stop();
      else lastReportedCount = null;
    }
  }

  function el(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function signatureOf(bundles) {
    return bundles.map(bundle => bundle.id + ":" + (bundle.postedAt || "")).join("|");
  }

  function offersFor(matches, name) {
    return matches.filter(bundle =>
      WeeeCore.parseShareUrl(bundle.url) &&
      Array.isArray(bundle.matched) &&
      bundle.matched.some(matched => WeeeCore.nameMatches(matched, name))
    );
  }

  function candidateRow(bundle, index) {
    const row = el("div", "", "weee-shared-match-offers__row");
    const link = el("a", "打开候选链接 " + (index + 1));
    link.href = WeeeCore.parseShareUrl(bundle.url).url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    row.append(link);
    if (bundle.postedAt) {
      const date = new Date(bundle.postedAt);
      if (!Number.isNaN(date.getTime())) row.append(el("span", (date.getMonth() + 1) + "/" + date.getDate() + " 发布"));
    }
    const source = WeeeCore.parseForumPostUrl(bundle.sourcePost);
    if (source) {
      const post = el("a", "论坛原帖", "weee-shared-match-offers__source");
      post.href = source;
      post.target = "_blank";
      post.rel = "noopener noreferrer";
      row.append(post);
    }
    return row;
  }

  function offerBlock(bundles, managed = true) {
    const block = el("div", "", "weee-shared-match-offers");
    if (managed) {
      block.setAttribute(OFFER_ATTRIBUTE, "");
      block.dataset.signature = signatureOf(bundles);
    }
    block.append(el("strong", "疑似跟买优惠 · " + bundles.length + " 条候选链接"));
    bundles.slice(0, INLINE_LIMIT).forEach((bundle, index) => block.append(candidateRow(bundle, index)));
    if (bundles.length > INLINE_LIMIT) {
      const more = el("details", "", "weee-shared-match-offers__more");
      more.append(el("summary", "展开其余 " + (bundles.length - INLINE_LIMIT) + " 条"));
      bundles.slice(INLINE_LIMIT).forEach((bundle, index) => more.append(candidateRow(bundle, index + INLINE_LIMIT)));
      block.append(more);
    }
    block.append(el("small", "商品名可能被截断；折扣与有效性请在 Weee 确认。"));
    return block;
  }

  function hideTooltip() {
    clearTimeout(hideTimer);
    activeTrigger?.setAttribute("aria-expanded", "false");
    activeTrigger = null;
    tooltip?.remove();
    tooltip = null;
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideTooltip, 180);
  }

  function positionTooltip() {
    if (!tooltip || !activeTrigger) return;
    if (!document.contains(activeTrigger)) { hideTooltip(); return; }
    const rect = activeTrigger.getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = rect.bottom + 8;
    const top = below + height <= window.innerHeight - 8
      ? below : Math.max(8, rect.top - height - 8);
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
  }

  function showTooltip(trigger, bundles) {
    clearTimeout(hideTimer);
    if (activeTrigger === trigger && tooltip?.isConnected) { positionTooltip(); return; }
    activeTrigger?.setAttribute("aria-expanded", "false");
    tooltip?.remove();
    tooltip = el("div", "", "weee-shared-match-tooltip");
    tooltip.id = TOOLTIP_ID;
    tooltip.setAttribute("role", "dialog");
    tooltip.setAttribute("aria-label", "疑似跟买优惠详情");
    tooltip.append(offerBlock(bundles, false));
    tooltip.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    tooltip.addEventListener("mouseleave", scheduleHide);
    document.body.append(tooltip);
    activeTrigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    positionTooltip();
  }

  function tileOverlay(item, bundles) {
    const image = item.card.querySelector('[data-testid="wid-product-card-image"]');
    const compact = image && image.getBoundingClientRect().width < 110;
    const variant = item.kind === "checkout" ? " weee-shared-match-tile--inline" : compact ? " weee-shared-match-tile--compact" : "";
    const overlay = el(item.kind === "checkout" ? "span" : "div", "", "weee-shared-match-tile" + variant);
    overlay.setAttribute(TILE_ATTRIBUTE, "");
    overlay.dataset.signature = signatureOf(bundles);
    const trigger = el("a", "", "weee-shared-match-tile__trigger");
    trigger.href = WeeeCore.parseShareUrl(bundles[0].url).url;
    trigger.target = "_blank";
    trigger.rel = "noopener noreferrer";
    trigger.title = "悬浮查看候选，点击打开首条分享链接";
    trigger.setAttribute("aria-label", "查看" + item.name + "的疑似跟买优惠；点击打开首条候选分享链接");
    trigger.setAttribute("aria-controls", TOOLTIP_ID);
    trigger.setAttribute("aria-expanded", "false");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const outline = document.createElementNS("http://www.w3.org/2000/svg", "path");
    outline.setAttribute("d", "M3.5 11.5 11 4h8.5v8.5L12 20a2 2 0 0 1-2.8 0l-5.7-5.7a2 2 0 0 1 0-2.8Z");
    const hole = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    hole.setAttribute("cx", "16.5");
    hole.setAttribute("cy", "7.5");
    hole.setAttribute("r", "1.2");
    icon.append(outline, hole);
    trigger.append(icon);
    trigger.addEventListener("mouseenter", () => showTooltip(trigger, bundles));
    trigger.addEventListener("mouseleave", scheduleHide);
    trigger.addEventListener("focus", () => showTooltip(trigger, bundles));
    trigger.addEventListener("click", event => { event.stopPropagation(); hideTooltip(); });
    overlay.append(trigger);
    return overlay;
  }

  function renderInline(item, bundles) {
    const existing = item.card.querySelector("[" + OFFER_ATTRIBUTE + "]");
    if (!bundles.length) { existing?.remove(); return; }
    if (existing?.dataset.signature === signatureOf(bundles)) return;
    const block = offerBlock(bundles);
    if (existing) { existing.replaceWith(block); return; }
    if (item.kind === "detail") {
      const titleGroup = item.nameNode?.parentElement;
      if (titleGroup) titleGroup.insertAdjacentElement("afterend", block);
      else item.card.prepend(block);
    } else {
      const nameNode = item.card.querySelector('[data-testid$="-goods-name"]');
      if (nameNode) nameNode.insertAdjacentElement("afterend", block);
      else item.card.querySelector('[data-role="goods-info"]')?.prepend(block);
    }
  }

  function renderTile(item, bundles) {
    const existing = item.card.querySelector("[" + TILE_ATTRIBUTE + "]");
    if (!bundles.length) {
      existing?.remove();
      item.card.classList.remove("weee-shared-match-card");
      return;
    }
    item.card.classList.add("weee-shared-match-card");
    const image = item.card.querySelector('[data-testid="wid-product-card-image"]');
    const compact = Boolean(image && image.getBoundingClientRect().width < 110);
    if (existing?.dataset.signature === signatureOf(bundles) &&
        existing.classList.contains("weee-shared-match-tile--compact") === compact) return;
    const overlay = tileOverlay(item, bundles);
    if (existing) existing.replaceWith(overlay);
    else item.card.append(overlay);
  }

  // Checkout lines get the same ticket icon as product cards, placed after the title.
  function renderCheckoutIcon(item, bundles) {
    const existing = item.card.querySelector("[" + TILE_ATTRIBUTE + "]");
    if (!bundles.length) { existing?.remove(); return; }
    if (existing?.dataset.signature === signatureOf(bundles) && existing.previousElementSibling === item.nameNode) return;
    const icon = tileOverlay(item, bundles);
    existing?.remove();
    item.nameNode.insertAdjacentElement("afterend", icon);
  }

  function currentItems() {
    return [
      ...WeeeCart.items(document, location.pathname).map(item => ({ ...item, kind: "cart" })),
      ...WeeeCatalog.items(document, location.pathname),
      ...WeeeCart.checkoutItems(document, location.pathname)
    ];
  }

  function priceCents(value) {
    const match = String(value || "").match(/\$\s*([\d,]+)\.(\d{2})(?!\d)/);
    return match ? Number(match[1].replace(/,/g, "")) * 100 + Number(match[2]) : null;
  }

  function itemPrice(item) {
    if (item.kind === "cart") return priceCents(item.card.querySelector('[data-testid$="-goods-price"]')?.textContent);
    if (item.kind === "tile") return priceCents(item.card.querySelector('[data-testid="wid-product-card-price"]')?.textContent);
    const part = item.card.querySelector('[data-testid="wid-pdp-price-left-part"]');
    const dollars = Number(part?.children?.[1]?.textContent);
    const cents = Number(part?.children?.[2]?.children?.[0]?.textContent);
    return Number.isSafeInteger(dollars) && Number.isSafeInteger(cents) && cents >= 0 && cents < 100
      ? dollars * 100 + cents : null;
  }

  function renderEstimate(item) {
    const existing = item.card.querySelector("[" + ESTIMATE_ATTRIBUTE + "]");
    const price = itemPrice(item);
    if (price === null || !cachedCoupons.length) { existing?.remove(); return; }
    const productId = item.kind === "tile" ? Number(item.card.dataset.productId) :
      item.kind === "detail" ? Number(location.pathname.match(/\/product\/[^/]+\/(\d+)/)?.[1]) : null;
    const candidates = WeeeCoupons.estimate(cachedCoupons,
      [{ productId, name: item.name, quantity: 1, unitPriceCents: price }]);
    const saving = candidates[0]?.savingsCents || 0;
    if (!saving) { existing?.remove(); return; }
    const target = item.kind === "cart" ? item.card.querySelector('[data-testid$="-goods-price"]') :
      item.kind === "tile" ? item.card.querySelector('[data-testid="wid-product-card-price"]') :
        item.card.querySelector('[data-testid="wid-pdp-price-left-part"]');
    if (!target) { existing?.remove(); return; }
    const label = `（跟买预估 $${((price - saving) / 100).toFixed(2)}）`;
    if (existing?.textContent === label && existing.previousElementSibling === target) return;
    const hint = el("span", label, "weee-follow-buy-estimate");
    hint.setAttribute(ESTIMATE_ATTRIBUTE, "");
    hint.title = "单件估算；多张跟买券不能叠加，实际减免以 Weee 结算页为准";
    existing?.remove();
    target.insertAdjacentElement("afterend", hint);
  }

  function renderCartSummary(items) {
    const existing = document.getElementById(CART_SUMMARY_ID);
    const cartItems = items.filter(item => item.kind === "cart");
    if (!/\/(?:[a-z]{2,3}\/)?cart\/?$/i.test(location.pathname) || !cartItems.length || !cachedCoupons.length) {
      existing?.remove();
      return;
    }
    const cart = cartItems.map(item => ({
      name: item.name,
      quantity: Number(item.card.querySelector('[data-testid="btn-atc-quantity"]')?.textContent),
      unitPriceCents: itemPrice(item)
    }));
    if (cart.some(item => !Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
        !Number.isSafeInteger(item.unitPriceCents))) { existing?.remove(); return; }
    const best = WeeeCoupons.estimate(cachedCoupons, cart)[0];
    if (!best?.savingsCents) { existing?.remove(); return; }
    const record = cachedCoupons.find(item => item.code === best.code);
    const label = `已领跟买券：${record.rate}% 券（券码末四位 ${best.code.slice(-4)}）预计最多省 $${(best.savingsCents / 100).toFixed(2)}。结算只可选一张券；若 Weee 默认减免更低，请手动切换并核对实际金额。`;
    const banner = existing || el("div", "", "weee-follow-buy-cart-summary");
    banner.id = CART_SUMMARY_ID;
    if (banner.textContent !== label) banner.textContent = label;
    if (banner.nextElementSibling !== cartItems[0].card) cartItems[0].card.insertAdjacentElement("beforebegin", banner);
  }

  function render(items, matches) {
    const cards = new Set(items.map(item => item.card));
    const matchedProducts = new Set();
    for (const existing of document.querySelectorAll("[" + OFFER_ATTRIBUTE + "],[" + TILE_ATTRIBUTE + "],[" + ESTIMATE_ATTRIBUTE + "]")) {
      if (![...cards].some(card => card.contains(existing))) existing.remove();
    }
    for (const item of items) {
      const bundles = offersFor(matches, item.name);
      if (bundles.length) matchedProducts.add(WeeeCore.normalizeName(item.name));
      if (item.kind === "tile") renderTile(item, bundles);
      else if (item.kind === "checkout") renderCheckoutIcon(item, bundles);
      else renderInline(item, bundles);
      renderEstimate(item);
    }
    renderCartSummary(items);
    if (activeTrigger && !document.contains(activeTrigger)) hideTooltip();
    reportMatchCount(matchedProducts.size);
  }

  async function lookupMatches(names) {
    const unique = [...new Map(names.map(name => [WeeeCore.normalizeName(name), name])).values()];
    const groups = [];
    for (let index = 0; index < unique.length; index += 100) groups.push(unique.slice(index, index + 100));
    const responses = await Promise.all(groups.map(group => chrome.runtime.sendMessage({ type: "MATCH", names: group })));
    const merged = new Map();
    for (const response of responses) {
      if (!response?.ok || !Array.isArray(response.matches)) throw new Error(response?.error || "匹配失败");
      for (const bundle of response.matches) {
        const previous = merged.get(bundle.id);
        if (previous) previous.matched = [...new Set([...previous.matched, ...bundle.matched])];
        else merged.set(bundle.id, { ...bundle, matched: [...bundle.matched] });
      }
    }
    return [...merged.values()].sort((a, b) =>
      b.matched.length - a.matched.length || (b.postedAt || 0) - (a.postedAt || 0)
    );
  }

  async function refresh(force = false) {
    if (stopped) return;
    const items = currentItems();
    const signature = location.pathname + "|" + items.map(item =>
      item.kind + ":" + WeeeCore.normalizeName(item.name)
    ).join("|");
    if (!items.length) {
      requestVersion++;
      lastSignature = signature;
      cachedMatches = [];
      render(items, cachedMatches);
      return;
    }
    if (!force && signature === lastSignature) { render(items, cachedMatches); return; }
    lastSignature = signature;
    const version = ++requestVersion;
    try {
      const matches = await lookupMatches(items.map(item => item.name));
      if (stopped || version !== requestVersion) return;
      cachedMatches = matches;
      const coupons = await chrome.runtime.sendMessage({ type: "COUPON_LIST" });
      if (stopped || version !== requestVersion) return;
      cachedCoupons = coupons?.ok && Array.isArray(coupons.coupons) ? coupons.coupons : [];
    } catch (error) {
      if (stopped || version !== requestVersion) return;
      if (isContextInvalidated(error)) { stop(); return; }
      console.warn("[Weee 跟买匹配] 匹配请求失败", error);
      cachedMatches = [];
    }
    if (stopped) return;
    render(currentItems(), cachedMatches);
  }

  function onExtensionMessage(message, _sender, sendResponse) {
    if (stopped) return;
    if (message?.type === "CAPTURE_CART") sendResponse(WeeeCart.capture(document, location.pathname));
    if (message?.type === "GET_PAGE_MATCH_STATUS") sendResponse({ count: matchedProductCount });
    if (message?.type === "PUBLIC_UPDATED") refresh(true);
    if (message?.type === "COUPON_UPDATED") refresh(true);
  }

  function onVisibilityChange() { if (!document.hidden) refresh(true); }

  function onKeyDown(event) {
    if (event.key === "Escape" && tooltip) {
      const trigger = activeTrigger;
      hideTooltip();
      trigger?.focus();
    }
  }

  function onDocumentClick(event) {
    if (tooltip && !tooltip.contains(event.target) && !activeTrigger?.parentElement?.contains(event.target)) hideTooltip();
  }

  chrome.runtime.onMessage.addListener(onExtensionMessage);
  observer = new MutationObserver(() => {
    if (stopped) return;
    if (!timer) timer = setTimeout(() => {
      timer = null;
      refresh();
    }, 350);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", onVisibilityChange);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("click", onDocumentClick);
  window.addEventListener("scroll", positionTooltip, true);
  window.addEventListener("resize", positionTooltip);
  refresh();
})();
