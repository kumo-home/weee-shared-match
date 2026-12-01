import test from "node:test";
import assert from "node:assert/strict";
import { createApp, parseSubmission } from "../server/app.mjs";

const base = "https://share.example.test";
const id = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const shareUrl = `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}?utm_source=private`;

function fixture() {
  const records = new Map();
  const repository = {
    async submit(value) {
      if (records.has(value.id)) return "duplicate";
      records.set(value.id, { ...value, state: "pending" });
      return "created";
    },
    async publish(value) {
      const existing = records.get(value.id);
      if (existing?.state === "rejected") return "rejected";
      if (existing?.state === "active") {
        existing.expiresAt = Math.min(existing.expiresAt, value.expiresAt);
        return "duplicate";
      }
      if (existing?.state === "pending") {
        Object.assign(existing, { state: "active", expiresAt: value.expiresAt });
        return "activated";
      }
      records.set(value.id, { ...value, state: "active" });
      return "created";
    },
    async pending(now) {
      return [...records.values()].filter(x => x.state === "pending" && x.expiresAt > now).map(x => ({ id: x.id, productNames: x.products.map(p => p.displayName) }));
    },
    async review(recordId, state, now) {
      const value = records.get(recordId);
      if (!value || !["pending", "active"].includes(value.state) || value.expiresAt <= now) return false;
      value.state = state;
      return true;
    },
    async catalog(after, now) {
      return { items: [...records.values()].filter(x => x.state === "active" && x.expiresAt > now && x.id > after).map(x => ({
        id: x.id, url: `https://www.weee.com/zh/weeebates/share/grocery/landing/${x.id}`,
        productNames: x.products.map(p => p.displayName), postedAt: x.submittedAt,
        expiresAt: x.expiresAt, status: "unverified", source: "community"
      })), nextCursor: null };
    }
  };
  const now = () => 1_800_000_000_000;
  return { records, handle: createApp({ repository, verifyHuman: async token => token === "valid", adminKey: "test-admin-key", now }) };
}

function post(path, value, headers = {}) {
  return new Request(base + path, { method: "POST", headers: { origin: base, "content-type": "application/json", ...headers }, body: JSON.stringify(value) });
}

test("submission accepts only canonical Weee links and selected product names", () => {
  const parsed = parseSubmission({ url: shareUrl, productNames: ["青江菜 2 磅", "青江菜  2 磅"] });
  assert.equal(parsed.id, id);
  assert.deepEqual(parsed.products, [{ nameKey: "青江菜 2 磅", displayName: "青江菜 2 磅" }]);
  assert.equal(parseSubmission({ url: "https://evil.example/" + id, productNames: ["青江菜 2 磅"] }), null);
  assert.equal(parseSubmission({ url: shareUrl, productNames: ["青江菜 2 磅", "\u0000"] }), null);
});

test("one-click extension share is immediately public and idempotent", async () => {
  const { handle, records } = fixture();
  const expiresAt = 1_800_000_000_000 + 3_600_000;
  const payload = { url: shareUrl, productNames: ["青江菜 2 磅"], expiresAt, orderNumber: "private-order" };
  const headers = { origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "x-weee-match-extension": "1" };
  const first = await handle(post("/api/v1/shares", payload, headers));
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), { id, state: "active", alreadyShared: false });
  assert.equal(records.get(id).orderNumber, undefined);
  const catalog = await (await handle(new Request(base + "/api/v1/catalog"))).json();
  assert.deepEqual(catalog.items[0].productNames, ["青江菜 2 磅"]);
  assert.equal(records.get(id).expiresAt, expiresAt);
  const again = await handle(post("/api/v1/shares", payload, headers));
  assert.equal(again.status, 200);
  assert.equal((await again.json()).alreadyShared, true);
  assert.equal(records.size, 1);
  assert.equal((await handle(post("/api/v1/shares", { ...payload, expiresAt: 1_800_000_000_000 - 1 }, headers))).status, 400);
});

test("manual direct share still requires Turnstile; unrelated origins are rejected", async () => {
  const { handle } = fixture();
  const payload = { url: shareUrl, productNames: ["青江菜 2 磅"] };
  assert.equal((await handle(post("/api/v1/shares", payload))).status, 403);
  assert.equal((await handle(post("/api/v1/shares", payload, { origin: "https://other.example" }))).status, 403);
  assert.equal((await handle(post("/api/v1/shares", { ...payload, turnstileToken: "valid" }))).status, 201);
});

test("pending submission stays private until review and never stores order fields", async () => {
  const { handle, records } = fixture();
  const body = { url: shareUrl, productNames: ["青江菜 2 磅"], turnstileToken: "valid", orderNumber: "private-order", address: "private-address" };
  const created = await handle(post("/api/v1/submissions", body));
  assert.equal(created.status, 202);
  assert.equal(JSON.parse(await created.text()).state, "pending");
  assert.equal(records.get(id).orderNumber, undefined);
  assert.equal(records.get(id).address, undefined);
  assert.equal(records.get(id).url, undefined);
  assert.deepEqual((await (await handle(new Request(base + "/api/v1/catalog"))).json()).items, []);

  const pending = await handle(new Request(base + "/api/v1/admin/submissions", { headers: { authorization: "Bearer test-admin-key" } }));
  assert.equal((await pending.json()).items[0].id, id);
  const approved = await handle(post(`/api/v1/admin/submissions/${id}/approve`, {}, { authorization: "Bearer test-admin-key" }));
  assert.equal(approved.status, 200);
  const catalog = await (await handle(new Request(base + "/api/v1/catalog"))).json();
  assert.equal(catalog.version, 1);
  assert.deepEqual(catalog.items[0].productNames, ["青江菜 2 磅"]);
  assert.equal(catalog.items[0].url.includes("utm_"), false);
});

test("submission requires same origin and verification; duplicate remains unchanged", async () => {
  const { handle, records } = fixture();
  const body = { url: shareUrl, productNames: ["青江菜 2 磅"], turnstileToken: "valid" };
  assert.equal((await handle(post("/api/v1/submissions", body, { origin: "https://other.example" }))).status, 403);
  assert.equal((await handle(post("/api/v1/submissions", { ...body, turnstileToken: "bad" }))).status, 403);
  assert.equal(records.size, 0);
  assert.equal((await handle(post("/api/v1/submissions", body))).status, 202);
  assert.equal((await handle(post("/api/v1/submissions", body))).status, 409);
  assert.equal(records.size, 1);
  assert.equal((await handle(new Request(base + "/api/v1/admin/submissions"))).status, 401);
});

test("public write endpoints reject clients over the rate limit before reading the body", async () => {
  const { records } = fixture();
  const seen = [];
  const handle = createApp({ repository: { async publish() { throw new Error("must not write"); },
    async submit() { throw new Error("must not write"); } },
    verifyHuman: async () => true, adminKey: "k", now: () => 1_800_000_000_000,
    allowSubmission: async request => { seen.push(new URL(request.url).pathname); return false; } });
  const share = await handle(post("/api/v1/shares", { url: shareUrl, productNames: ["青江菜 2 磅"] }));
  assert.equal(share.status, 429);
  assert.equal(share.headers.get("retry-after"), "60");
  assert.deepEqual(await share.json(), { error: "rate_limited" });
  assert.equal((await handle(post("/api/v1/submissions", { url: shareUrl, productNames: ["青江菜 2 磅"], turnstileToken: "valid" }))).status, 429);
  assert.equal((await handle(post("/api/v1/shares", {}, { origin: "https://evil.example" }))).status, 403);
  assert.deepEqual(seen, ["/api/v1/shares", "/api/v1/submissions"]);
  assert.equal(records.size, 0);
});
