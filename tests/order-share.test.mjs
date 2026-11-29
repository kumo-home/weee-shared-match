import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const core = readFileSync(new URL("../extension/lib/core.js", import.meta.url), "utf8");
const share = readFileSync(new URL("../extension/order-share.js", import.meta.url), "utf8");
const id = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const shareUrl = `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}`;
const expirySeconds = Math.floor(Date.now() / 1000) + 3600;

function pageFixture(isOwner = true) {
  const elements = new Map();
  const nativeButton = { parentElement: {}, insertAdjacentElement(_where, node) { node.previousElementSibling = this; elements.set(node.id, node); } };
  const copyMethod = { parentElement: {}, insertAdjacentElement(_where, node) { node.previousElementSibling = this; elements.set(node.id, node); } };
  const pageData = { props: { pageProps: { progressData: {
    isOwner, orderShare: { uuid: id, expirationTimestamp: expirySeconds },
    share_infos: { share_content: [{ link_url: shareUrl + "?lang=zh" }] },
    orderShareProducts: [{ title_zh: "青江菜 2 磅" }, { title_zh: "莲藕 2 磅" }]
  } } } };
  function createElement(tagName) {
    return { tagName, dataset: {}, children: [], listeners: {}, textContent: "", previousElementSibling: null,
      setAttribute() {}, addEventListener(type, callback) { this.listeners[type] = callback; },
      append(...children) { this.children.push(...children); },
      querySelector(selector) { return this.children.find(child => selector === "." + child.className) || null; },
      remove() { elements.delete(this.id); }
    };
  }
  const document = {
    documentElement: {},
    body: { append(node) { elements.set(node.id, node); } },
    getElementById: id => elements.get(id) || null,
    querySelector: selector => selector === "#__NEXT_DATA__" ? { textContent: JSON.stringify(pageData) } :
      selector === "#shareBtn button" ? nativeButton :
      selector === '[data-testid="btn-share-method-copyLink"]' ? copyMethod : null,
    createElement
  };
  const sent = [];
  const context = { document, location: { pathname: `/zh/order/share/grocery/view/${id}` },
    chrome: { runtime: { async sendMessage(message) { sent.push(message); return { ok: true, id, alreadyShared: false }; } } },
    MutationObserver: class { observe() {} }, setTimeout: () => 1, clearTimeout() {}, URL, Date };
  context.self = context;
  vm.runInNewContext(core, context);
  vm.runInNewContext(share, context);
  return { elements, sent };
}

test("owner view has page and share-menu actions; one click publishes without another page", async () => {
  const { elements, sent } = pageFixture();
  const pageButton = elements.get("weee-shared-match-share-button");
  const menuButton = elements.get("weee-shared-match-share-method");
  assert.ok(pageButton);
  assert.ok(menuButton);
  assert.equal(menuButton.querySelector(".weee-shared-match-share-method__label").textContent, "分享到跟买插件");
  assert.equal(sent.length, 0);
  await menuButton.listeners.click({ stopPropagation() {} });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, "PUBLISH_SHARE");
  assert.equal(sent[0].url, shareUrl);
  assert.deepEqual(Array.from(sent[0].productNames), ["青江菜 2 磅", "莲藕 2 磅"]);
  assert.equal(sent[0].expiresAt, expirySeconds * 1000);
  assert.equal(pageButton.disabled, true);
  assert.equal(pageButton.textContent, "已分享到跟买目录");
});

test("non-owner share view does not show publishing actions", () => {
  const { elements } = pageFixture(false);
  assert.equal(elements.has("weee-shared-match-share-button"), false);
  assert.equal(elements.has("weee-shared-match-share-method"), false);
});
