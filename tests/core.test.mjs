import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("../extension/lib/core.js");

test("normalizes a real Weeebates link and removes tracking parameters", () => {
  assert.deepEqual(core.parseShareUrl("https://www.weee.com/zh/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90?lang=zh&utm_source=copyLink"), {
    id: "a1b2c3d4e5f60718293a4b5c6d7e8f90",
    url: "https://www.weee.com/zh/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90"
  });
  assert.equal(core.parseShareUrl("https://evil.example/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90"), null);
  assert.equal(core.parseShareUrl("http://www.weee.com/zh/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90"), null);
  assert.equal(core.parseShareUrl("https://www.weee.com/zht/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90")?.url,
    "https://www.weee.com/zh/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90");
});

test("forum preview retains the truncated last item and deduplicates products", () => {
  assert.deepEqual(core.productNamesFromPreview("青江菜 2 磅, 青葱 1 把, 青江菜 2 磅, 川知味 二荆条辣椒干 100 ..."),
    ["青江菜 2 磅", "青葱 1 把", "川知味 二荆条辣椒干 100 ..."]);
  assert.deepEqual(core.productNamesFromPreview("青江菜 2 磅, ..."), ["青江菜 2 磅"]);
});

test("truncated names match only sufficiently specific product prefixes", () => {
  assert.equal(core.nameMatches("川知味 二荆条辣椒干 100 ...", "川知味 二荆条辣椒干 100 克"), true);
  assert.equal(core.nameMatches("川知味...", "川知味 二荆条辣椒干 100 克"), false);
  assert.equal(core.nameMatches("川知味 二荆条辣椒干 100 ...", "川知味 二荆条辣椒干 200 克"), false);
});

test("only imports a share URL with the intended forum source", () => {
  const entry = { url: "https://www.weee.com/en/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90", sourcePost: "https://www.uscardforum.com/t/topic/382456/1234", postedAt: 1794851005153, productNames: ["青江菜 2 磅"] };
  assert.equal(core.normalizeEntry(entry).sourcePost, entry.sourcePost);
  assert.equal(core.normalizeEntry({ ...entry, sourcePost: "https://other.example/t/topic/382456/1234" }), null);
});

test("matches exact normalized product names, ranks coverage and excludes stale or failed links", () => {
  const now = Date.UTC(2026, 10, 22);
  const bundles = [
    { id: "a", productNames: ["青江菜 2 磅", "青葱 1 把"], postedAt: now - 86400000, status: "unverified" },
    { id: "b", productNames: ["青江菜 2 磅"], postedAt: now - 2 * 86400000, status: "unverified" },
    { id: "c", productNames: ["青江菜 2 磅"], postedAt: now - 8 * 86400000, status: "unverified" },
    { id: "d", productNames: ["青江菜 2 磅"], postedAt: now, status: "expired" },
    { id: "e", productNames: ["青江菜 2 磅"], postedAt: null, status: "unverified" }
  ];
  const matches = core.matchBundles(bundles, ["青江菜  2 磅", "青葱 1 把"], 7, now);
  assert.deepEqual(matches.map(x => x.id), ["a", "b"]);
  assert.equal(core.matchBundles(bundles, ["青江菜"], 7, now).length, 0);
});

