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

  function cents(value) {
    const match = String(value || "").match(/\$\s*([\d,]+)\.(\d{2})(?!\d)/);
    return match ? Number(match[1].replace(/,/g, "")) * 100 + Number(match[2]) : null;
  }

  const CHECKOUT_TITLE = '[data-testid="wid-checkout-review-order-card-product-title"]';

  // Each expanded checkout line, found from its title: not every row tags its image.
  function checkoutRows(document) {
    const rows = [];
    for (const panel of document.querySelectorAll('[data-testid="wid-checkout-review-order-card-product-panel"]')) {
      for (const title of panel.querySelectorAll(CHECKOUT_TITLE)) {
        let row = title.parentElement;
        while (row && row !== panel && !(row.querySelector('[data-testid="wid-checkout-review-order-card-product-quantity"]') &&
          row.querySelector('[data-testid="wid-checkout-review-order-card-product-price"]'))) row = row.parentElement;
        rows.push({ title, row: row && row !== panel && row.querySelectorAll(CHECKOUT_TITLE).length === 1 ? row : null });
      }
    }
    return rows;
  }

  // Checkout lines as match targets, like product cards on shopping pages.
  function checkoutItems(document, pathname) {
    if (!/\/(?:[a-z]{2,3}\/)?order\/checkout\/?$/i.test(pathname)) return [];
    return checkoutRows(document).filter(({ row }) => row).map(({ title, row }) => ({
      card: row, nameNode: title, name: title.textContent.replace(/\s+/g, " ").trim(), kind: "checkout"
    })).filter(item => item.name.length >= 2 && item.name.length <= 180);
  }

  // Weee renders line prices only after its own checkout product panel is expanded.
  function checkoutSnapshot(document, pathname) {
    if (!/\/(?:[a-z]{2,3}\/)?order\/checkout\/?$/i.test(pathname)) return null;
    const items = [];
    for (const { title, row } of checkoutRows(document)) {
      if (!row) return null;
      const name = title.textContent?.replace(/\s+/g, " ").trim();
      const quantity = Number(row.querySelector('[data-testid="wid-checkout-review-order-card-product-quantity"]')?.textContent?.trim());
      const prices = [...row.querySelectorAll('[data-testid="wid-checkout-review-order-card-product-price"]')];
      const unitPriceCents = cents(prices[0]?.textContent);
      const lineTotalCents = cents(prices.at(-1)?.textContent);
      if (!name || !Number.isSafeInteger(quantity) || quantity < 1 || unitPriceCents === null || lineTotalCents === null) return null;
      items.push({ name, quantity, unitPriceCents, lineTotalCents });
    }
    if (!items.length) return null;
    const sections = [...document.querySelectorAll('[data-testid="wid-checkout-review-order-card-sub-total-qty"]')];
    if (!sections.length) return null;
    let expectedQuantity = 0;
    let expectedCents = 0;
    for (const section of sections) {
      const quantity = Number(section.textContent.match(/\d+/)?.[0]);
      const total = cents(section.parentElement?.querySelector('[data-testid="wid-checkout-review-order-card-sub-total-price"]')?.textContent);
      if (!Number.isSafeInteger(quantity) || total === null) return null;
      expectedQuantity += quantity;
      expectedCents += total;
    }
    if (items.reduce((sum, item) => sum + item.quantity, 0) !== expectedQuantity ||
        items.reduce((sum, item) => sum + item.lineTotalCents, 0) !== expectedCents) return null;
    return items;
  }

  root.WeeeCart = { capture, isCartPath, itemName, items, checkoutSnapshot, checkoutItems };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WeeeCart;
})(typeof self !== "undefined" ? self : globalThis);
