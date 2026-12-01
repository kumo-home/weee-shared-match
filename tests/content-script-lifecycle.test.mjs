import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../extension/weee.js", import.meta.url), "utf8");

async function invalidatedPage(withProduct) {
  let mutation;
  let disconnects = 0;
  let scheduled = 0;
  let sends = 0;
  const warnings = [];
  const item = { name: "青江菜 2 磅", kind: "tile", card: {} };
  const document = {
    documentElement: {}, hidden: false,
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener() {}, removeEventListener() {}
  };
  const context = {
    document, location: { pathname: "/zh/" },
    window: { addEventListener() {}, removeEventListener() {} },
    WeeeCart: { items: () => [], checkoutItems: () => [] },
    WeeeCatalog: { items: () => withProduct ? [item] : [] },
    WeeeCore: { normalizeName: value => value },
    chrome: { runtime: {
      onMessage: { addListener() {} },
      sendMessage() {
        sends++;
        const error = new Error("Extension context invalidated.");
        if (withProduct) return Promise.reject(error);
        throw error;
      }
    } },
    MutationObserver: class {
      constructor(callback) { mutation = callback; }
      observe() {}
      disconnect() { disconnects++; }
    },
    setTimeout() { scheduled++; return scheduled; },
    clearTimeout() {},
    console: { warn: (...args) => warnings.push(args) }
  };
  vm.runInNewContext(source, context);
  await new Promise(resolve => setImmediate(resolve));
  mutation();
  return { disconnects, scheduled, sends, warnings };
}

test("stale Weee content script stops after extension reload, including on empty pages", async () => {
  for (const withProduct of [false, true]) {
    const result = await invalidatedPage(withProduct);
    assert.equal(result.disconnects, 1);
    assert.equal(result.sends, 1);
    assert.equal(result.scheduled, 0);
    assert.equal(result.warnings.length, 0);
  }
});
