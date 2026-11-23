/* Cart extraction and a small local-only match panel on Weee cart pages. */
(() => {
  "use strict";
  const PANEL_ID = "weee-local-match-panel";
  const ITEM_SELECTOR = '[data-testid*="cart-item"], [data-testid*="CartItem"], [class*="cart-item"], [class*="cartItem"], [class*="CartItem"], [class*="shopping-cart-item"]';
  let lastSignature = "";
  let timer;

  function isCart() { return /\/(?:cart|checkout)(?:\/|$)/i.test(location.pathname); }

  function itemName(node) {
    const link = node.querySelector('a[href*="/product/"]');
    const text = node.querySelector('[data-testid*="product-name"], [class*="productName"], [class*="product-name"], h3, h4')?.textContent || link?.textContent || "";
    return text.replace(/\s+/g, " ").trim();
  }

  function captureCart() {
    if (!isCart()) return { names: [], reason: "not_cart" };
    const names = [];
    for (const item of document.querySelectorAll(ITEM_SELECTOR)) {
      if (item.closest(`#${PANEL_ID}`)) continue;
      const name = itemName(item);
      if (name && name.length <= 180 && !names.some(x => WeeeCore.normalizeName(x) === WeeeCore.normalizeName(name))) names.push(name);
    }
    return { names, reason: names.length ? null : "not_found" };
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function render(matches, count) {
    document.getElementById(PANEL_ID)?.remove();
    if (!matches.length) return;
    const host = el("section");
    host.id = PANEL_ID;
    host.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483647;width:320px;max-height:55vh;overflow:auto;background:#fff;color:#222;border:1px solid #bbb;border-radius:12px;box-shadow:0 8px 30px #0003;padding:14px;font:14px system-ui,sans-serif";
    host.append(el("strong", `本地跟买匹配 · ${matches.length} 个链接 / ${count} 件商品`));
    const close = el("button", "×");
    close.setAttribute("aria-label", "关闭本地跟买匹配");
    close.style.cssText = "float:right;border:0;background:none;font-size:20px;cursor:pointer";
    close.addEventListener("click", () => host.remove());
    host.append(close);
    host.append(el("p", "来源为论坛预览，折扣需在 Weee 页面确认。"));
    for (const match of matches.slice(0, 5)) {
      const row = el("div");
      row.style.cssText = "border-top:1px solid #ddd;padding:8px 0";
      row.append(el("div", match.matched.join("、")));
      const link = el("a", "查看分享页");
      link.href = match.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      row.append(link);
      host.append(row);
    }
    document.body.append(host);
  }

  async function refresh(force = false) {
    const cart = captureCart();
    const signature = location.href + "|" + cart.names.join("|");
    if (!force && signature === lastSignature) return;
    lastSignature = signature;
    if (!cart.names.length) { document.getElementById(PANEL_ID)?.remove(); return; }
    try {
      const result = await chrome.runtime.sendMessage({ type: "MATCH", names: cart.names });
      if (result?.ok) render(result.matches, cart.names.length);
    } catch { /* Popup still offers manual matching. */ }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "CAPTURE_CART") sendResponse(captureCart());
  });
  new MutationObserver(mutations => {
    if (mutations.every(m => m.target.closest?.(`#${PANEL_ID}`))) return;
    clearTimeout(timer);
    timer = setTimeout(refresh, 350);
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(true); });
  refresh();
})();

