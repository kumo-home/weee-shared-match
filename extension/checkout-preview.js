/* Annotate Weee's own checkout coupon drawer: for each coupon, which cart items it
   covers and the estimated saving. Estimates need a locally saved product list. */
(() => {
  "use strict";
  const PATH = /^\/(?:[a-z]{2,3}\/)?order\/checkout\/?$/i;
  const CARD = '[data-testid="wid-checkout-coupon-drawer-coupons-valid-list-item"][data-code]';
  const NOTE = "data-weee-follow-buy-note";
  const SUMMARY = "weee-follow-buy-coupon-summary";
  let coupons = [];
  let loaded = false;
  let loadError = false;
  let fetching = false;
  let recovery = "idle";
  let requestedExpand = false;
  let lastCart = null;
  let timer;

  function money(cents) { return "$" + (cents / 100).toFixed(2); }

  function node(tag, value, className) {
    const element = document.createElement(tag);
    if (value) element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  // Weee nests the ticket inside its clickable option; both carry the same test id.
  function tickets() {
    return [...document.querySelectorAll(CARD)].filter(card => !card.querySelector(CARD));
  }

  function currentCart() {
    const cart = WeeeCart.checkoutSnapshot(document, location.pathname);
    if (cart) { lastCart = cart; return cart; }
    if (!requestedExpand) {
      const expand = document.querySelector('[data-testid="btn-checkout-review-order-card-product-panel-show-more"]');
      if (expand) { requestedExpand = true; expand.click(); }
    }
    return lastCart;
  }

  function followBuyUrl(shareId) {
    const lang = location.pathname.match(/^\/([a-z]{2,3})\//i)?.[1]?.toLowerCase() || "zh";
    return `https://www.weee.com/${lang}/order/share/grocery/follow-buy/${shareId}`;
  }

  function noteContent(coupon, stored, estimate, best, cart) {
    if (!stored) return [["p", recovery === "running" ? "读取适用商品中…" : "未记录适用商品"]];
    const link = ["link", "跟买链接", followBuyUrl(stored.shareId)];
    if (!cart) return [["p", "核对商品中…"], link];
    if (!estimate.matchedItems.length) return [["p", "购物车无适用商品"], link];
    const lines = estimate.matchedItems.map(item =>
      ["li", `${item.name} ×${item.quantity}`, `−${money(Math.round(item.lineTotalCents * coupon.rate / 100))}`]);
    lines.push(["total", `共 −${money(estimate.savingsCents)}`, best?.code === coupon.code ? "最省" : ""], link);
    return lines;
  }

  function renderNote(ticket, lines) {
    const signature = JSON.stringify(lines);
    let note = ticket.querySelector(`:scope > [${NOTE}]`);
    if (note?.getAttribute(NOTE) === signature) return;
    if (!note) {
      note = node("div", "", "weee-follow-buy-coupon-note");
      // The note sits inside Weee's clickable coupon; opening the link must not select it.
      note.addEventListener("click", event => { if (event.target.closest("a")) event.stopPropagation(); });
      ticket.append(note);
    }
    note.setAttribute(NOTE, signature);
    const list = node("ul");
    const children = [];
    let footer = null;
    for (const [kind, text, extra] of lines) {
      if (kind === "li") {
        const item = node("li");
        item.append(node("span", text), node("span", extra, "weee-follow-buy-coupon-note__minus"));
        list.append(item);
      } else if (kind === "link") {
        const anchor = node("a", text);
        anchor.href = extra;
        anchor.target = "_blank";
        anchor.rel = "noopener";
        (footer || (footer = node("div", "", "weee-follow-buy-coupon-note__total"))).append(anchor);
      } else {
        const line = node("div", "", kind === "total" ? "weee-follow-buy-coupon-note__total" : "");
        line.append(node("span", text));
        if (extra) line.append(node("strong", extra, "weee-follow-buy-coupon-note__best"));
        if (kind === "total") footer = line; else children.push(line);
      }
    }
    note.replaceChildren(...(list.children.length ? [list] : []), ...children, ...(footer ? [footer] : []));
  }

  function renderSummary(listElement, text) {
    let summary = document.getElementById(SUMMARY);
    if (!text) { summary?.remove(); return; }
    if (!summary) {
      summary = node("p", "", "weee-follow-buy-coupon-summary");
      summary.id = SUMMARY;
    }
    if (summary.nextElementSibling !== listElement) listElement.insertAdjacentElement("beforebegin", summary);
    if (summary.textContent !== text) summary.textContent = text;
  }

  function annotate() {
    const cards = tickets();
    if (!cards.length) { document.getElementById(SUMMARY)?.remove(); return; }
    const visible = WeeeCoupons.checkoutVisible(document);
    const local = WeeeCoupons.prune(coupons);
    const storedByCode = new Map(local.filter(item => visible.some(v => v.code === item.code && v.rate === item.rate))
      .map(item => [item.code, item]));
    const needsCart = storedByCode.size > 0;
    const cart = needsCart ? currentCart() : null;
    const estimates = new Map((cart ? WeeeCoupons.estimate([...storedByCode.values()], cart) : []).map(item => [item.code, item]));
    const usable = visible.filter(item => item.usable !== false && estimates.has(item.code));
    const best = usable.map(item => estimates.get(item.code)).sort((a, b) => b.savingsCents - a.savingsCents)[0];
    const byCode = new Map(visible.map(item => [item.code, item]));

    for (const ticket of cards) {
      const coupon = byCode.get(ticket.getAttribute("data-code"));
      if (!coupon) continue;
      const stored = storedByCode.get(coupon.code);
      renderNote(ticket, noteContent(coupon, stored, estimates.get(coupon.code), best?.savingsCents > 0 ? best : null, cart));
    }

    const unknown = visible.filter(item => item.usable !== false && !storedByCode.has(item.code)).length;
    let summary = "";
    if (loadError) summary = "扩展暂时无法读取本机券资料，请刷新页面。";
    else if (best?.savingsCents > 0) {
      const coupon = byCode.get(best.code);
      summary = `预估最省：${coupon.rate}% 券（${best.code.slice(-4)}）−${money(best.savingsCents)}` +
        (unknown ? `；${unknown} 张未记录，未比较` : "");
    } else if (storedByCode.size && !cart) summary = "核对商品中…";
    renderSummary(cards[0].closest(".An_HPa_couponsList") || cards[0].parentElement.parentElement, summary);
  }

  // Coupons claimed while the extension missed the follow-buy page (for example the
  // client-side route after "领取") are re-read from the follow-buy pages this browser opened.
  async function recoverMissing(visible) {
    recovery = "running";
    const missing = new Set(visible.map(item => item.code).filter(code => !coupons.some(stored => stored.code === code)));
    try {
      const response = await chrome.runtime.sendMessage({ type: "COUPON_RECOVERY_CANDIDATES" });
      const lang = location.pathname.match(/^\/([a-z]{2,3})\//i)?.[1]?.toLowerCase() || "zh";
      for (const id of (response?.ok && Array.isArray(response.shareIds) ? response.shareIds : []).slice(0, 10)) {
        if (!missing.size || !PATH.test(location.pathname)) break;
        const result = await WeeeCoupons.fetchFollowBuy(id, { lang }).catch(() => null);
        const coupon = result && WeeeCoupons.fromPage(result.path, result.page);
        if (!coupon) continue;
        const saved = await chrome.runtime.sendMessage({ type: "COUPON_RECOVERED", coupon }).catch(() => null);
        if (saved?.ok) missing.delete(coupon.code);
      }
    } catch { /* Keep Weee's list; those coupons stay without estimates. */ }
    recovery = "done";
    await loadCoupons();
  }

  function refresh() {
    if (!PATH.test(location.pathname)) {
      document.getElementById(SUMMARY)?.remove();
      loaded = false; requestedExpand = false; lastCart = null; recovery = "idle";
      return;
    }
    if (!loaded) { if (!fetching) loadCoupons(); return; }
    const visible = WeeeCoupons.checkoutVisible(document);
    if (!loadError && recovery === "idle" && visible.some(item => !coupons.some(stored => stored.code === item.code))) {
      recoverMissing(visible);
    }
    annotate();
  }

  async function loadCoupons() {
    if (fetching) return;
    fetching = true;
    try {
      const response = await chrome.runtime.sendMessage({ type: "COUPON_LIST" });
      if (!response?.ok || !Array.isArray(response.coupons)) throw new Error("coupon list unavailable");
      coupons = response.coupons;
      loadError = false;
    } catch { coupons = []; loadError = true; }
    fetching = false;
    loaded = true;
    refresh();
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "COUPON_UPDATED") loadCoupons();
  });
  new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; refresh(); }, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });
  refresh();
})();
