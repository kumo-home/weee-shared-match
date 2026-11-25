/* Extract only product cards inside the actual Weee cart, never recommendations. */
(function (root) {
  "use strict";
  const CART_CARD_SELECTOR = '[data-testid^="wid-cart-section-"][data-testid$="-goods"], [data-testid*="cart-item"], [data-testid*="CartItem"], [class*="cart-item"], [class*="cartItem"], [class*="CartItem"], [class*="shopping-cart-item"]';

  function isCartPath(pathname) {
    return /\/(?:cart|checkout)(?:\/|$)/i.test(pathname);
  }

  function itemName(card) {
    const image = card.querySelector('img[data-testid$="-goods-image"][alt^="weee_"], img[alt^="weee_"]');
    if (image) return image.getAttribute("alt").slice(5).trim();
    const node = card.querySelector('[data-testid$="-goods-name"], [data-testid*="product-name"], [class*="productName"], [class*="product-name"], h3, h4');
    if (node) {
      let name = node.textContent.trim();
      const tag = node.querySelector('[data-testid$="-goods-tag"]')?.textContent.trim();
      if (tag && name.startsWith(tag)) name = name.slice(tag.length).trim();
      return name;
    }
    return card.querySelector('a[href*="/product/"]')?.textContent.trim() || "";
  }

  function items(document, pathname) {
    if (!isCartPath(pathname)) return [];
    const result = [];
    const seen = new Set();
    for (const card of document.querySelectorAll(CART_CARD_SELECTOR)) {
      const name = itemName(card).replace(/\s+/g, " ").trim();
      const key = WeeeCore.normalizeName(name);
      if (name.length < 2 || name.length > 180 || seen.has(key)) continue;
      seen.add(key);
      result.push({ card, name });
    }
    return result;
  }

  function capture(document, pathname) {
    if (!isCartPath(pathname)) return { names: [], reason: "not_cart" };
    const names = items(document, pathname).map(item => item.name);
    return { names, reason: names.length ? null : "not_found" };
  }

  root.WeeeCart = { capture, isCartPath, itemName, items };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WeeeCart;
})(typeof self !== "undefined" ? self : globalThis);
