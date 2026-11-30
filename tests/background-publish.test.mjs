import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const projectFile = path => readFileSync(new URL("../extension/" + path, import.meta.url), "utf8");
const id = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const shareUrl = `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}`;

function fixture() {
  const requests = [];
  const actions = [];
  let listener;
  let onUpdated;
  const origin = "https://weee-shared-match.wolixinyi.workers.dev";
  const context = { self: null, URL, Date, Response, console,
    chrome: {
      runtime: { onMessage: { addListener: callback => { listener = callback; } } },
      storage: { local: { async get() { return { publicCacheOrigin: origin, publicLastSyncAt: 0 }; }, async set() {}, async remove() {} } },
      action: {
        async setIcon(value) { actions.push({ type: "icon", ...value }); },
        async setBadgeText(value) { actions.push({ type: "badge", ...value }); },
        async setBadgeBackgroundColor(value) { actions.push({ type: "badgeColor", ...value }); },
        async setTitle(value) { actions.push({ type: "title", ...value }); }
      },
      tabs: {
        async query() { return []; },
        onUpdated: { addListener(callback) { onUpdated = callback; } }
      }
    },
    fetch: async (url, options) => {
      requests.push({ url: String(url), options });
      return new Response(JSON.stringify(String(url).endsWith("/api/v1/shares")
        ? { id, state: "active", alreadyShared: false }
        : { version: 1, items: [], nextCursor: null }), { status: String(url).endsWith("/api/v1/shares") ? 201 : 200 });
    }
  };
  context.self = context;
  const vmContext = vm.createContext(context);
  context.importScripts = (...paths) => {
    for (const path of paths) {
      if (path === "lib/db.js") {
        context.WeeeDB = { async replacePublic() {}, async listPublic() { return []; } };
      } else vm.runInContext(projectFile(path), vmContext);
    }
  };
  vm.runInContext(projectFile("background.js"), vmContext);
  const send = (message, sender) => new Promise(resolve => listener(message, sender, resolve));
  return { send, requests, actions, onUpdated: (...args) => onUpdated(...args) };
}

test("background publishes only matching owner-view data and excludes order details", async () => {
  const { send, requests } = fixture();
  const expiresAt = Date.now() + 3_600_000;
  const message = { type: "PUBLISH_SHARE", url: shareUrl, productNames: ["青江菜 2 磅"], expiresAt, orderNumber: "private" };
  const sender = { url: `https://www.weee.com/zh/order/share/grocery/view/${id}` };
  const result = await send(message, sender);
  assert.equal(result.ok, true);
  const body = JSON.parse(requests[0].options.body);
  assert.deepEqual(body, { url: shareUrl, productNames: ["青江菜 2 磅"], expiresAt });

  const rejected = await send(message, { url: "https://www.weee.com/zh/account/my_orders" });
  assert.equal(rejected.ok, false);
  assert.equal(requests.filter(item => item.url.endsWith("/api/v1/shares")).length, 1);
});

test("toolbar icon tracks injected Weee pages and caps the product badge at 20+", async () => {
  const { send, actions, onUpdated } = fixture();
  const sender = { url: "https://www.weee.com/zh/category/fruit", tab: { id: 7 } };
  assert.equal((await send({ type: "PAGE_MATCH_STATUS", count: 3 }, sender)).ok, true);
  assert.equal(actions.findLast(item => item.type === "badge").text, "3");
  assert.equal(actions.findLast(item => item.type === "icon").path[16], "icons/active-16.png");
  assert.equal(actions.findLast(item => item.type === "badgeColor").color, "#001BA5");

  assert.equal((await send({ type: "PAGE_MATCH_STATUS", count: 21 }, sender)).ok, true);
  assert.equal(actions.findLast(item => item.type === "badge").text, "20+");

  const previous = actions.length;
  assert.equal((await send({ type: "PAGE_MATCH_STATUS", count: 9 },
    { url: "https://example.com/", tab: { id: 7 } })).ok, false);
  assert.equal(actions.length, previous);

  onUpdated(7, { status: "loading" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(actions.findLast(item => item.type === "icon").path[16], "icons/inactive-16.png");
  assert.equal(actions.findLast(item => item.type === "badge").text, "");

  assert.equal((await send({ type: "PAGE_MATCH_STATUS", count: 0 }, sender)).ok, true);
  assert.equal(actions.findLast(item => item.type === "icon").path[16], "icons/active-16.png");
  assert.equal(actions.findLast(item => item.type === "badge").text, "");
});
