import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../extension/popup.js", import.meta.url), "utf8");

async function openPopup(syncResponse, page = { count: 4 }) {
  const messages = [];
  const nodes = new Map(["status", "share-link", "import-forum", "page-count", "page-count-label", "page-hint"].map(id => [id, {
    textContent: "", addEventListener() {}
  }]));
  const context = {
    document: { getElementById: id => nodes.get(id) },
    chrome: { runtime: { async sendMessage(message) {
      messages.push(message);
      if (message.type === "PUBLIC_STATUS") return { ok: true, publicCount: 0, publicApiOrigin: "https://example.test" };
      if (message.type === "LIST") return { ok: true, bundles: [] };
      if (message.type === "SYNC_PUBLIC") return syncResponse;
      throw new Error("unexpected message");
    } }, tabs: {
      create() {},
      async query() { return [{ id: 17, url: page?.url || "https://www.weee.com/zh/category/fruit" }]; },
      async sendMessage(_tabId, message) {
        messages.push(message);
        if (page instanceof Error) throw page;
        return page;
      }
    } }
  };
  vm.runInNewContext(source, context);
  await new Promise(resolve => setImmediate(resolve));
  return { messages, status: nodes.get("status").textContent,
    pageCount: nodes.get("page-count").textContent, pageLabel: nodes.get("page-count-label").textContent };
}

test("opening the popup refreshes the shared count", async () => {
  const result = await openPopup({ ok: true, count: 24 });
  assert.equal(result.messages.some(message => message.type === "SYNC_PUBLIC" && message.force === true), true);
  assert.match(result.status, /共享目录 24 条/);
  assert.equal(result.messages.some(message => message.type === "GET_PAGE_MATCH_STATUS"), true);
  assert.equal(result.pageCount, "4");
  assert.match(result.pageLabel, /疑似有跟买优惠/);
});

test("popup reports synchronization failure instead of silently showing zero", async () => {
  const result = await openPopup({ ok: false, error: "网络不可用" });
  assert.match(result.status, /同步失败：网络不可用/);
  assert.match(result.status, /本机缓存 0 条/);
});

test("popup shows zero on a Weee page and a neutral state without a content script", async () => {
  const zero = await openPopup({ ok: true, count: 24 }, { count: 0 });
  assert.equal(zero.pageCount, "0");

  const unavailable = await openPopup({ ok: true, count: 24 }, new Error("no receiving end"));
  assert.equal(unavailable.pageCount, "—");
  assert.equal(unavailable.pageLabel, "等待页面启用");

  const otherSite = await openPopup({ ok: true, count: 24 }, { url: "https://example.com/" });
  assert.equal(otherSite.pageCount, "—");
  assert.equal(otherSite.pageLabel, "打开 Weee 页面查看");
});
