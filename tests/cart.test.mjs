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
