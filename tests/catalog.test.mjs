import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../extension/lib/core.js");
const catalog = require("../extension/lib/catalog.js");

function tile(title) {
  return {
    querySelector(selector) {
      if (selector.includes("wid-product-card-title")) return { textContent: title };
      return null;
    }
  };
}

test("reads shopping tiles and the main product from a Weee detail page", () => {
  const featured = tile("  青江菜  2 磅 ");
  const related = tile("维他 柠檬茶 250 毫升*6 盒");
  const compactRelated = tile("味全 美加真味 水饺王 鲜虾豆苗 冷冻 595 克");
  const nameNode = { textContent: "青江菜 2 磅" };
  const detail = { querySelector: () => nameNode };
  const document = {
    querySelectorAll(selector) {
      assert.match(selector, /data-cms-product-card/);
      return [featured, related, compactRelated];
    },
    querySelector(selector) {
      return selector === '[data-testid="wid-pdp-right-column"]' ? detail : null;
    }
  };
  const items = catalog.items(document, "/zh/product/Shanghai-Bok-Choy/94800");
  assert.deepEqual(items.map(item => [item.kind, item.name]), [
    ["tile", "青江菜 2 磅"],
    ["tile", "维他 柠檬茶 250 毫升*6 盒"],
    ["tile", "味全 美加真味 水饺王 鲜虾豆苗 冷冻 595 克"],
    ["detail", "青江菜 2 磅"]
  ]);

  const now = Date.now();
  const candidate = {
    id: "abc12345", url: "https://www.weee.com/zh/weeebates/share/grocery/landing/abc12345",
    postedAt: now, productNames: ["青江菜 2 磅"], status: "unverified"
  };
  assert.equal(core.matchBundles([candidate], items.map(item => item.name), 7, now).length, 1);
});

test("reads the visible product detail dialog opened from a shopping page", () => {
  const nameNode = { textContent: "火锅猪肩肉片 冷冻 1 磅" };
  const card = {
    querySelector(selector) {
      return selector === '[data-testid="wid-pdp-product-name"]' ? nameNode : null;
    }
  };
  const dialog = {
    querySelector(selector) {
      return selector === '[data-testid="wid-pdp-dialog-right-column"]' ? card : null;
    }
  };
  const document = {
    querySelectorAll: () => [],
    querySelector(selector) {
      return selector === '[data-testid="wid-pdp-dialog-content"][aria-modal="true"]' ? dialog : null;
    }
  };

  assert.deepEqual(catalog.items(document, "/zh/cms/page/activity/sale-Crazy8"), [
    { card, name: "火锅猪肩肉片 冷冻 1 磅", nameNode, kind: "detail" }
  ]);
});

test("does not scan recommendations on cart and claim pages", () => {
  const document = { querySelectorAll: () => { throw new Error("must not scan"); } };
  assert.deepEqual(catalog.items(document, "/zh/cart"), []);
  assert.deepEqual(catalog.items(document, "/zh/weeebates/share/grocery/landing/abc12345"), []);
});
