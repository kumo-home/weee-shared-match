import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import worker from "../server/worker.mjs";

const shareUrl = "https://www.weee.com/zh/weeebates/share/grocery/landing/a1b2c3d4e5f60718293a4b5c6d7e8f90";

async function renderClient(draft) {
  const response = await worker.fetch(new Request("https://share.example.test/share.js"), {});
  const script = await response.text();
  const form = { elements: { url: { value: "" }, products: { value: "" }, consent: { checked: false } }, addEventListener() {} };
  const note = { textContent: "", hidden: true };
  const location = { hash: draft ? "#draft=" + encodeURIComponent(JSON.stringify(draft)) : "", pathname: "/share", search: "" };
  let replaced = "";
  vm.runInNewContext(script, {
    document: { querySelector: selector => selector === "#share-form" ? form : note },
    location,
    history: { replaceState: (_state, _title, path) => { replaced = path; } },
    URL,
    decodeURIComponent
  });
  return { form, note, replaced };
}

test("Weee draft prefills review form without consenting or submitting", async () => {
  const { form, note, replaced } = await renderClient({ url: shareUrl, productNames: ["青江菜 2 磅", "莲藕 2 磅"] });
  assert.equal(form.elements.url.value, shareUrl);
  assert.equal(form.elements.products.value, "青江菜 2 磅\n莲藕 2 磅");
  assert.equal(form.elements.consent.checked, false);
  assert.equal(note.hidden, false);
  assert.equal(replaced, "/share");
});

test("invalid draft does not fill the form", async () => {
  const { form, note } = await renderClient({ url: "https://evil.example/share", productNames: ["青江菜 2 磅"] });
  assert.equal(form.elements.url.value, "");
  assert.equal(form.elements.products.value, "");
  assert.equal(note.hidden, true);
});
