import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";

const base = "https://share.example.test";
const now = Date.parse("2026-11-28T12:00:00Z");
const id = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const shareUrl = `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}?utm_source=copyLink`;
const key = "test-import-only-key";

function fixture(importKey = key) {
  const records = new Map();
  const repository = {
    async publish(value) {
      if (records.has(value.id)) return "duplicate";
      records.set(value.id, value);
      return "created";
    }
  };
  return { records, handle: createApp({ repository, verifyHuman: async () => false,
    adminKey: "separate-admin-key", importKey, now: () => now }) };
}

function entry(overrides = {}) {
  return { url: shareUrl, productNames: ["青江菜 2 磅"], ...overrides };
}

function request(body, authorization = `Bearer ${key}`) {
  return new Request(base + "/api/v1/import", { method: "POST",
    headers: { authorization, "content-type": "application/json" }, body: JSON.stringify(body) });
}

test("import requires its own key and is off when unconfigured", async () => {
  const { handle, records } = fixture();
  assert.equal((await handle(request({ shares: [entry()] }, ""))).status, 401);
  assert.equal((await handle(request({ shares: [entry()] }, "Bearer separate-admin-key"))).status, 401);
  assert.equal((await handle(request({ shares: [entry()] }, "Bearer wrong"))).status, 401);
  assert.equal((await fixture("").handle(request({ shares: [entry()] }))).status, 503);
  assert.equal(records.size, 0);
});

test("import rejects the whole batch when any entry is invalid", async () => {
  const { handle, records } = fixture();
  const invalid = [
    { url: "https://evil.example/not-weee" },
    { productNames: ["..."] },
    { productNames: "青江菜" },
    { postedAt: "yesterday" },
    { postedAt: new Date(now - 49 * 3_600_000).toISOString() },
    { postedAt: new Date(now + 10 * 60_000).toISOString() },
    { expiresAt: now },
    { expiresAt: "tomorrow" }
  ];
  for (const change of invalid) {
    assert.equal((await handle(request({ shares: [entry(), entry(change)] }))).status, 400, JSON.stringify(change));
  }
  assert.equal((await handle(request({ shares: [] }))).status, 400);
  assert.equal((await handle(request({ shares: Array(21).fill(entry()) }))).status, 400);
  assert.equal(records.size, 0);
});

test("import stores normalized data with bounded expiry and deduplicates", async () => {
  const { handle, records } = fixture();
  const postedAt = now - 3_600_000;
  const first = await handle(request({ shares: [entry({ postedAt: new Date(postedAt).toISOString(), note: "ignored" })] }));
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { created: 1, duplicates: 0, rejected: 0, results: [{ id, state: "created" }] });
  const stored = records.get(id);
  assert.equal(stored.submittedAt, postedAt);
  assert.equal(stored.expiresAt, postedAt + 2 * 86_400_000);
  assert.deepEqual(stored.products.map(p => p.displayName), ["青江菜 2 磅"]);
  assert.equal(stored.note, undefined);
  assert.equal((await (await handle(request({ shares: [entry()] }))).json()).duplicates, 1);

  const other = "0f1e2d3c4b5a69788796a5b4c3d2e1f0";
  await handle(request({ shares: [entry({ url: shareUrl.replace(id, other), expiresAt: now + 3_600_000 })] }));
  assert.equal(records.get(other).submittedAt, now);
  assert.equal(records.get(other).expiresAt, now + 3_600_000);
});
