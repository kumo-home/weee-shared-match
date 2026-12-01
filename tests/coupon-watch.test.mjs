import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = path => readFileSync(new URL("../extension/" + path, import.meta.url), "utf8");
const id = "f".repeat(32);
const expiresAt = Date.now() + 3_600_000;
const followBuy = { page: "/order/share/grocery/follow-buy/[id]", props: { pageProps: { data: {
  orderShare: { uuid: id },
  coupon: { code: "OSTESTAAAA0001", percentage: 8, expiration_timestamp: expiresAt / 1000, weeebates_ids: [30335] },
  basicProducts: [{ id: 30335, name: "极上 猪绞肉 冷冻 1 磅" }]
} } } };
const landing = { page: "/weeebates/share/grocery/landing/[id]", props: { pageProps: { data: { orderShare: { uuid: id } } } } };

async function run(documentPage) {
  const sent = [];
  const fetched = [];
  const document = {
    documentElement: {},
    body: { innerText: "" },
    querySelector: selector => selector === "#__NEXT_DATA__" ? { textContent: JSON.stringify(documentPage) } : null,
    addEventListener() {}
  };
  const context = {
    document, location: { pathname: `/zh/order/share/grocery/follow-buy/${id}` }, URL, Response,
    chrome: { runtime: { sendMessage: async message => { sent.push(message); return { ok: true }; } } },
    MutationObserver: class { observe() {} },
    setTimeout: (callback, ms) => setTimeout(callback, Math.min(ms, 5)),
    fetch: async (target, options) => {
      fetched.push({ target, options });
      const response = new Response(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(followBuy)}</script>`,
        { headers: { "content-type": "text/html" } });
      Object.defineProperty(response, "url", { value: "https://www.weee.com" + target });
      return response;
    }
  };
  context.self = context;
  vm.runInNewContext(source("lib/coupons.js") + "\n" + source("coupon-watch.js"), context);
  await new Promise(resolve => setTimeout(resolve, 20));
  return { sent, fetched };
}

test("claim captured after Weee's client-side route leaves landing data in the document", async () => {
  const { sent, fetched } = await run(landing);
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].target, `/zh/order/share/grocery/follow-buy/${id}`);
  assert.deepEqual(sent.map(message => message.type), ["COUPON_SEEN", "COUPON_CAPTURE"]);
  assert.equal(sent[1].coupon.code, "OSTESTAAAA0001");
  assert.equal(sent[1].coupon.rate, 8);
});

test("a full follow-buy page load is read directly without another request", async () => {
  const { sent, fetched } = await run(followBuy);
  assert.equal(fetched.length, 0);
  assert.deepEqual(sent.map(message => message.type), ["COUPON_SEEN", "COUPON_CAPTURE"]);
});
