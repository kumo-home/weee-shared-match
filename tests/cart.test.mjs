import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("../extension/lib/core.js");
const cart = require("../extension/lib/cart.js");

function card({ alt, title, tag } = {}) {
  return {
    querySelector(selector) {
      if (selector.startsWith("img")) return alt ? { getAttribute: () => alt } : null;
      if (selector.includes('goods-name')) return title ? {
        textContent: title,
        querySelector: () => tag ? { textContent: tag } : null
      } : null;
      return null;
    }
  };
}

test("reads current Weee cart goods cards from image alt names", () => {
  const cards = [
    card({ alt: "weee_维他 柠檬茶 250 毫升*6 盒" }),
    card({ alt: "weee_S&B 金牌咖喱即食包 中辣 8.1 盎司" }),
    card({ alt: "weee_吉野家 经典牛丼包 冷冻 170 克" })
  ];
  const document = {
    querySelectorAll(selector) {
      assert.match(selector, /wid-cart-section-/);
      return cards;
    }
  };
  assert.deepEqual(cart.items(document, "/zh/cart").map(item => item.card), cards);
  assert.deepEqual(cart.capture(document, "/zh/cart"), {
    names: ["维他 柠檬茶 250 毫升*6 盒", "S&B 金牌咖喱即食包 中辣 8.1 盎司", "吉野家 经典牛丼包 冷冻 170 克"],
    reason: null
  });
});

test("falls back to goods-name and strips SNAP tag", () => {
  const document = { querySelectorAll: () => [card({ title: "SNAP青江菜 2 磅", tag: "SNAP" })] };
  assert.deepEqual(cart.capture(document, "/en/cart").names, ["青江菜 2 磅"]);
  assert.equal(cart.capture(document, "/zh/category/vegetables").reason, "not_cart");
  assert.deepEqual(cart.items(document, "/zh/category/vegetables"), []);
});

test("reads expanded checkout lines and rejects an incomplete subtotal", () => {
  // Rows are found from their titles; Weee does not tag every row's image.
  function line(name, quantity, unit, total) {
    const title = { textContent: name };
    const row = {
      querySelector(selector) {
        if (selector.includes("product-title")) return title;
        if (selector.includes("product-quantity")) return { textContent: String(quantity) };
        if (selector.includes("product-price")) return { textContent: unit };
        return null;
      },
      querySelectorAll: selector => selector.includes("product-title") ? [title] : [{ textContent: unit }, { textContent: total }]
    };
    title.parentElement = { querySelector: () => null, parentElement: row };
    return title;
  }
  const panel = { querySelectorAll: () => [
    line("极上 猪绞肉 冷冻 1 磅", 2, "$6.29", "$12.58"),
    line("油麦菜 0.95-1.05 磅", 1, "$3.99", "$3.99")
  ] };
  let subtotal = "$16.57";
  const section = { textContent: "3 件商品总共", parentElement: {
    querySelector: () => ({ get textContent() { return subtotal; } })
  } };
  const document = { querySelectorAll(selector) {
    return selector.includes("product-panel") ? [panel] : [section];
  } };
  assert.deepEqual(cart.checkoutSnapshot(document, "/zh/order/checkout"), [
    { name: "极上 猪绞肉 冷冻 1 磅", quantity: 2, unitPriceCents: 629, lineTotalCents: 1258 },
    { name: "油麦菜 0.95-1.05 磅", quantity: 1, unitPriceCents: 399, lineTotalCents: 399 }
  ]);
  assert.deepEqual(cart.checkoutItems(document, "/zh/order/checkout").map(item => [item.kind, item.name]), [
    ["checkout", "极上 猪绞肉 冷冻 1 磅"], ["checkout", "油麦菜 0.95-1.05 磅"]
  ]);
  assert.deepEqual(cart.checkoutItems(document, "/zh/cart"), []);
  subtotal = "$16.58";
  assert.equal(cart.checkoutSnapshot(document, "/zh/order/checkout"), null);
  assert.equal(cart.checkoutItems(document, "/zh/order/checkout").length, 2);
});
