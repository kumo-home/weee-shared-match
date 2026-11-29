import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../extension/popup.js", import.meta.url), "utf8");

async function openPopup(syncResponse) {
  const messages = [];
  const nodes = new Map(["status", "share-link", "import-forum"].map(id => [id, {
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
    } }, tabs: { create() {} } }
  };
  vm.runInNewContext(source, context);
  await new Promise(resolve => setImmediate(resolve));
  return { messages, status: nodes.get("status").textContent };
}

test("opening the popup refreshes the shared count", async () => {
  const result = await openPopup({ ok: true, count: 24 });
  assert.equal(result.messages.some(message => message.type === "SYNC_PUBLIC" && message.force === true), true);
  assert.match(result.status, /共享目录已有 24 条链接/);
});

test("popup reports synchronization failure instead of silently showing zero", async () => {
  const result = await openPopup({ ok: false, error: "网络不可用" });
  assert.match(result.status, /共享目录同步失败：网络不可用/);
  assert.match(result.status, /本机缓存 0 条链接/);
});
