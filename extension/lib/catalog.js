/* Read product cards and the main product on normal Weee shopping pages. */
(function (root) {
  "use strict";

  function isCatalogPath(pathname) {
    return !/\/(?:cart|checkout|weeebates|order|account)(?:\/|$)/i.test(pathname);
  }

  function cleanName(value) {
    const name = String(value || "").replace(/\s+/g, " ").trim();
    return name.length >= 2 && name.length <= 180 ? name : "";
  }

  function items(document, pathname) {
    if (!isCatalogPath(pathname)) return [];
    const result = [];
    for (const card of document.querySelectorAll('[data-testid="wid-product-card-container"], [data-cms-product-card]')) {
      const title = card.querySelector('[data-testid="wid-product-card-title"], [data-role="product-title"]');
      const name = cleanName(title?.textContent || card.querySelector('[data-role="product-name"]')?.getAttribute("title"));
      if (name) result.push({ card, name, kind: "tile" });
    }
    const dialog = document.querySelector('[data-testid="wid-pdp-dialog-content"][aria-modal="true"]');
    const dialogCard = dialog?.querySelector('[data-testid="wid-pdp-dialog-right-column"]');
    const isProductPath = /\/(?:[a-z]{2,3}\/)?product\/[^/]+\/\d+(?:\/|$)/i.test(pathname);
    if (dialogCard || isProductPath) {
      const card = dialogCard || document.querySelector('[data-testid="wid-pdp-right-column"]');
      const nameNode = card?.querySelector('[data-testid="wid-pdp-product-name"]');
      const name = cleanName(nameNode?.textContent);
      if (card && name) result.push({ card, name, nameNode, kind: "detail" });
    }
    return result;
  }

  root.WeeeCatalog = { isCatalogPath, items };
  if (typeof module !== "undefined" && module.exports) module.exports = root.WeeeCatalog;
})(typeof self !== "undefined" ? self : globalThis);
