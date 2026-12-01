import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = path => readFileSync(new URL("../extension/" + path, import.meta.url), "utf8");
const shareId = "a".repeat(32);
const secondId = "b".repeat(32);
const claimUrl = id => `https://www.weee.com/zh/order/share/grocery/follow-buy/${id}`;
const checkoutUrl = "https://www.weee.com/zh/order/checkout?cart_domain=grocery";

function fixture() {
  let now = 1_800_000_000_000;
  let listener;
  let alarmListener;
  const local = new Map();
  const session = new Map();
  const alarms = new Map();
  class Clock extends Date { static now() { return now; } }
  const storage = area => ({
    async get(key) { return { [key]: area.get(key) }; },
    async set(values) { for (const [key, value] of Object.entries(values)) area.set(key, value); },
    async remove(key) { area.delete(key); }
  });
  const context = { self: null, URL, Date: Clock, Response, console,
    chrome: {
      runtime: { onMessage: { addListener(callback) { listener = callback; } } },
      storage: { local: storage(local), session: storage(session) },
      alarms: { onAlarm: { addListener(callback) { alarmListener = callback; } },
        async clear(name) { alarms.delete(name); }, async create(name, value) { alarms.set(name, value); } },
      tabs: { onUpdated: { addListener() {} }, async query() { return []; } },
      action: { async setIcon() {}, async setBadgeText() {}, async setBadgeBackgroundColor() {}, async setTitle() {} }
    }
  };
  context.self = context;
  const sandbox = vm.createContext(context);
  context.importScripts = (...paths) => {
    for (const path of paths) {
      if (path === "lib/db.js") context.WeeeDB = {};
      else vm.runInContext(source(path), sandbox);
    }
  };
  vm.runInContext(source("background.js"), sandbox);
  return {
    send: (message, url, tabId = 9) => new Promise(resolve => listener(message, { url, tab: { id: tabId } }, resolve)),
    local, session, alarms,
    advance(ms) { now += ms; },
    alarm() { alarmListener({ name: "prune-follow-buy-coupons" }); },
    now: () => now
  };
}

test("claimed coupons stay private, expire, and only the checked-out coupon is removed", async () => {
  const app = fixture();
  const product = { id: 30335, name: "极上 猪绞肉 冷冻 1 磅" };
  const first = { shareId, code: "OSTESTAAAA0001", rate: 10, expiresAt: app.now() + 3_600_000, products: [product] };
  const second = { shareId: secondId, code: "OSTESTBBBB0002", rate: 15, expiresAt: app.now() + 7_200_000, products: [product] };
  assert.equal((await app.send({ type: "COUPON_CAPTURE", coupon: first }, claimUrl(shareId))).ok, true);
  assert.equal((await app.send({ type: "COUPON_CAPTURE", coupon: second }, claimUrl(secondId))).ok, true);
  assert.equal(app.local.get("claimedFollowBuyCoupons").length, 2);
  assert.equal(app.alarms.get("prune-follow-buy-coupons").when, first.expiresAt);

  assert.equal((await app.send({ type: "COUPON_CHECKOUT_STARTED", code: first.code, hasCouponDiscount: true }, checkoutUrl)).ok, true);
  assert.equal((await app.send({ type: "COUPON_CHECKOUT_COMPLETE" }, "https://www.weee.com/zh/account/my_orders")).ok, false);
  assert.equal((await app.send({ type: "COUPON_CHECKOUT_COMPLETE" }, "https://www.weee.com/zh/order/share/grocery/create/12345", 10)).ok, true);
  assert.equal(app.local.get("claimedFollowBuyCoupons").length, 2);
  assert.equal((await app.send({ type: "COUPON_CHECKOUT_COMPLETE" }, "https://www.weee.com/zh/order/share/grocery/create/12345")).ok, true);
  assert.deepEqual(Array.from(app.local.get("claimedFollowBuyCoupons"), x => x.code), [second.code]);

  app.advance(7_200_000);
  app.alarm();
  await app.send({ type: "COUPON_LIST" }, checkoutUrl);
  assert.equal(app.local.get("claimedFollowBuyCoupons").length, 0);
  assert.equal(app.alarms.size, 0);
});

test("a used coupon is removed from its own claim page", async () => {
  const app = fixture();
  const coupon = { shareId, code: "OSTESTAAAA0001", rate: 10, expiresAt: app.now() + 3_600_000,
    products: [{ id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }] };
  await app.send({ type: "COUPON_CAPTURE", coupon }, claimUrl(shareId));
  assert.equal((await app.send({ type: "COUPON_USED", shareId }, claimUrl(shareId))).ok, true);
  assert.equal(app.local.get("claimedFollowBuyCoupons").length, 0);
});

test("checkout can recover a missed claim only for follow-buy pages this browser opened", async () => {
  const app = fixture();
  const coupon = { shareId, code: "OSTESTAAAA0001", rate: 10, expiresAt: app.now() + 3_600_000,
    products: [{ id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }] };
  const other = { ...coupon, shareId: secondId, code: "OSTESTBBBB0002" };

  assert.equal((await app.send({ type: "COUPON_SEEN", shareId }, claimUrl(secondId))).ok, false);
  assert.equal((await app.send({ type: "COUPON_SEEN", shareId }, claimUrl(shareId))).ok, true);
  assert.equal((await app.send({ type: "COUPON_RECOVERY_CANDIDATES" }, claimUrl(shareId))).ok, false);
  assert.deepEqual(Array.from((await app.send({ type: "COUPON_RECOVERY_CANDIDATES" }, checkoutUrl)).shareIds), [shareId]);

  assert.equal((await app.send({ type: "COUPON_RECOVERED", coupon: other }, checkoutUrl)).ok, false);
  assert.equal((await app.send({ type: "COUPON_RECOVERED", coupon }, claimUrl(shareId))).ok, false);
  assert.equal((await app.send({ type: "COUPON_RECOVERED", coupon }, checkoutUrl)).ok, true);
  assert.deepEqual(Array.from(app.local.get("claimedFollowBuyCoupons"), x => x.code), [coupon.code]);
  assert.deepEqual(Array.from((await app.send({ type: "COUPON_RECOVERY_CANDIDATES" }, checkoutUrl)).shareIds), []);

  app.advance(24 * 3_600_000 + 1);
  assert.deepEqual(Array.from((await app.send({ type: "COUPON_RECOVERY_CANDIDATES" }, checkoutUrl)).shareIds), []);
});
