import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Coupons = require("../extension/lib/coupons.js");
const now = 1_800_000_000_000;
const coupon = (shareId, code, rate, products) => ({ shareId, code, rate, products, expiresAt: now + 3_600_000 });
const udon = coupon("a".repeat(32), "OSTESTAAAA0001", 10, [
  { id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }, { id: 81402, name: "乌冬面" }
]);
const greens = coupon("b".repeat(32), "OSTESTBBBB0002", 15, [
  { id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }, { id: 25503, name: "油麦菜" }
]);

test("overlapping coupons each cover their own product set and never stack", () => {
  const cart = [
    { productId: 40709, name: "鸡蛋", quantity: 1, unitPriceCents: 1299 },
    { productId: 30335, name: "极上 猪绞肉 冷冻 1 磅", quantity: 1, unitPriceCents: 629 },
    { productId: 81402, name: "乌冬面", quantity: 1, unitPriceCents: 599 },
    { productId: 25503, name: "油麦菜", quantity: 1, unitPriceCents: 399 }
  ];
  assert.deepEqual(Coupons.estimate([udon, greens], cart, now).map(x => x.savingsCents), [154, 123]);
  assert.deepEqual(Coupons.estimate([udon, greens], cart, now)[0].matchedItems.map(x => x.name),
    ["极上 猪绞肉 冷冻 1 磅", "油麦菜"]);
  assert.deepEqual(Coupons.estimate([udon, greens], cart, now)[1].matchedItems.map(x => x.name),
    ["极上 猪绞肉 冷冻 1 磅", "乌冬面"]);
  cart[1].quantity = 2;
  assert.deepEqual(Coupons.estimate([udon, greens], cart, now).map(x => x.savingsCents), [249, 186]);
  assert.equal(Coupons.estimate([udon, greens], cart, now)[0].savingsCents, 249);
  assert.deepEqual(Coupons.estimate([udon, greens], cart, now + 3_600_000), []);
});

test("claim data is extracted from Weee's coupon, without account or order details", () => {
  const path = `/zh/order/share/grocery/follow-buy/${udon.shareId}`;
  const page = { props: { pageProps: { data: {
    orderShare: { uuid: udon.shareId, orderId: "private" },
    coupon: { code: udon.code, percentage: 10, expiration_timestamp: (now + 3_600_000) / 1000,
      weeebates_ids: [30335, 81402], user_id: 12345 },
    basicProducts: [{ id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }],
    perferenceProducts: [{ id: 81402, name: "乌冬面" }]
  } } } };
  assert.deepEqual(Coupons.fromPage(path, page, now), udon);
  assert.equal(Coupons.fromPage(path, { props: { pageProps: { data: {
    ...page.props.pageProps.data, isCouponUsed: true
  } } } }, now), null);
});

test("checkout estimate uses Weee's displayed line total and rounds once per coupon", () => {
  const checkout = [
    { name: "极上 猪绞肉 冷冻 1 磅", quantity: 2, unitPriceCents: 629, lineTotalCents: 1199 },
    { name: "油麦菜", quantity: 1, unitPriceCents: 399, lineTotalCents: 399 }
  ];
  const [best, other] = Coupons.estimate([udon, greens], checkout, now);
  assert.equal(best.code, greens.code);
  assert.equal(best.savingsCents, 240);
  assert.deepEqual(best.matchedItems.map(({ name, quantity, lineTotalCents }) => ({ name, quantity, lineTotalCents })), checkout.map(({ name, quantity, lineTotalCents }) => ({ name, quantity, lineTotalCents })));
  assert.equal(other.savingsCents, 120);
});

test("reads Weee checkout coupons, including ones this cart cannot use", () => {
  // Mirrors Weee's drawer: usable coupons appear as an "Apply Coupon" option and again as
  // an item; coupons limited to products not in the cart appear only as an item with a reason.
  function card(code, rate, expiry, { option = false, reason = "" } = {}) {
    const text = { "-discount": `${rate}%OFF`, "-expire": `使用期限至：${expiry}`, "-invalid-message": reason };
    return {
      getAttribute: name => name === "data-code" ? code : name === "aria-label" && option ? "Apply Coupon" : null,
      querySelector: selector => {
        const suffix = Object.keys(text).find(key => selector.endsWith(`${key}"]`));
        return suffix && text[suffix] ? { textContent: text[suffix] } : null;
      }
    };
  }
  const document = { querySelectorAll: () => [
    card("OSTESTCCCC0003", 10, "12/01/26 01:45", { option: true }),
    card("OSTESTCCCC0003", 10, "12/01/26 01:45"),
    card("OSTESTDDDD0004", 15, "12/01/26 01:46", { option: true }),
    card("OSTESTEEEE0005", 8, "12/01/26 02:04", { reason: "指定商品可用 (L097)" })
  ] };
  assert.deepEqual(Coupons.checkoutVisible(document), [
    { code: "OSTESTCCCC0003", rate: 10, expiresAt: new Date(2026, 11, 1, 1, 45).getTime(), usable: true, reason: "" },
    { code: "OSTESTDDDD0004", rate: 15, expiresAt: new Date(2026, 11, 1, 1, 46).getTime(), usable: true, reason: "" },
    { code: "OSTESTEEEE0005", rate: 8, expiresAt: new Date(2026, 11, 1, 2, 4).getTime(), usable: false, reason: "指定商品可用 (L097)" }
  ]);
  assert.deepEqual(Coupons.prune([]), []);
});

const followBuyPage = (id, data) => ({ page: "/order/share/grocery/follow-buy/[id]", props: { pageProps: { data: {
  orderShare: { uuid: id }, ...data } } } });
const html = page => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(page)}</script></html>`;

test("landing data left in the document after Weee's client-side claim route is not a follow-buy page", () => {
  const id = udon.shareId;
  const landing = { page: "/weeebates/share/grocery/landing/[id]", props: { pageProps: { data: { orderShare: { uuid: id } } } } };
  assert.equal(Coupons.isFollowBuyPage(landing, id), false);
  assert.equal(Coupons.isFollowBuyPage(followBuyPage(id, {}), id), true);
  assert.equal(Coupons.isFollowBuyPage(followBuyPage(id, {}), "c".repeat(32)), false);
  assert.deepEqual(Coupons.pageFromHtml(html(landing)), landing);
  assert.equal(Coupons.pageFromHtml("<html></html>"), null);
});

test("follow-buy re-read uses the server page and ignores redirects away from it", async () => {
  const id = udon.shareId;
  const page = followBuyPage(id, { coupon: { code: udon.code, percentage: 10,
    expiration_timestamp: (now + 3_600_000) / 1000, weeebates_ids: [30335] },
    basicProducts: [{ id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }] });
  const requests = [];
  const respond = (body, url) => async (target, options) => {
    requests.push({ target, options });
    const response = new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    Object.defineProperty(response, "url", { value: url });
    return response;
  };
  const found = await Coupons.fetchFollowBuy(id, { lang: "zh",
    fetchPage: respond(html(page), `https://www.weee.com/zh/order/share/grocery/follow-buy/${id}`) });
  assert.equal(requests[0].target, `/zh/order/share/grocery/follow-buy/${id}`);
  assert.equal(requests[0].options.credentials, "same-origin");
  assert.equal(Coupons.fromPage(found.path, found.page, now).code, udon.code);
  assert.equal(await Coupons.fetchFollowBuy(id, { fetchPage: respond(html(page),
    `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}`) }), null);
  assert.equal(await Coupons.fetchFollowBuy(id, { fetchPage: async () => new Response("x", { status: 500 }) }), null);
  assert.equal(await Coupons.fetchFollowBuy("../account", { fetchPage: () => assert.fail("must not fetch") }), null);
});

test("a coupon is kept when Weee lists an eligible product ID that the page does not show", () => {
  const path = `/zh/order/share/grocery/follow-buy/${udon.shareId}`;
  const page = (ids, basic) => ({ props: { pageProps: { data: {
    orderShare: { uuid: udon.shareId },
    coupon: { code: udon.code, percentage: 10, expiration_timestamp: (now + 3_600_000) / 1000, weeebates_ids: ids },
    basicProducts: basic, perferenceProducts: []
  } } } });
  // Real case: 15 eligible IDs, 14 products shown; ID 41088 was missing.
  const kept = Coupons.fromPage(path, page([30335, 41088, 81402],
    [{ id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }, { id: 81402, name: "乌冬面" }]), now);
  assert.deepEqual(kept.products.map(item => item.id), [30335, 81402]);
  assert.equal(Coupons.fromPage(path, page([41088], [{ id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }]), now), null);
  assert.equal(Coupons.normalize({ ...udon, products: [{ id: 1, name: "" }] }), null);
});
