/* IndexedDB belongs to the installed extension profile, never the source tree. */
(function (root) {
  "use strict";
  const DB_NAME = "weee-local-match";
  const VERSION = 1;
  const request = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  const done = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error("Transaction aborted")); });
  let connection;

  function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        const bundles = db.createObjectStore("bundles", { keyPath: "id" });
        bundles.createIndex("postedAt", "postedAt");
        const products = db.createObjectStore("bundleProducts", { keyPath: ["bundleId", "nameKey"] });
        products.createIndex("byName", "nameKey");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { connection = null; reject(req.error); };
    });
    return connection;
  }

  async function list() {
    const db = await open();
    return request(db.transaction("bundles", "readonly").objectStore("bundles").getAll());
  }

  async function importEntries(rawEntries) {
    const entries = rawEntries.map(WeeeCore.normalizeEntry).filter(Boolean);
    const existing = new Map((await list()).map(x => [x.id, x]));
    const db = await open();
    const tx = db.transaction(["bundles", "bundleProducts"], "readwrite");
    let added = 0, updated = 0;
    for (const entry of entries) {
      const previous = existing.get(entry.id);
      const productNames = [...new Map([...(previous?.productNames || []), ...entry.productNames].map(name => [WeeeCore.normalizeName(name), name])).values()];
      const record = { ...previous, ...entry, productNames, status: previous?.status || entry.status, importedAt: previous?.importedAt || Date.now() };
      if (previous?.postedAt && (!entry.postedAt || previous.postedAt > entry.postedAt)) record.postedAt = previous.postedAt;
      if (previous && previous.productNames.length === productNames.length) continue;
      tx.objectStore("bundles").put(record);
      for (const name of productNames) tx.objectStore("bundleProducts").put({ bundleId: entry.id, nameKey: WeeeCore.normalizeName(name) });
      existing.set(entry.id, record);
      if (previous) updated++; else added++;
    }
    await done(tx);
    return { added, updated, skipped: rawEntries.length - added - updated, total: existing.size };
  }

  async function setStatus(id, status) {
    if (!["unverified", "expired", "invalid"].includes(status)) throw new Error("Invalid status");
    const db = await open();
    const tx = db.transaction("bundles", "readwrite");
    const store = tx.objectStore("bundles");
    const record = await request(store.get(id));
    if (!record) throw new Error("Link not found");
    store.put({ ...record, status, statusAt: Date.now() });
    await done(tx);
  }

  async function clear() {
    const db = await open();
    const tx = db.transaction(["bundles", "bundleProducts"], "readwrite");
    tx.objectStore("bundles").clear();
    tx.objectStore("bundleProducts").clear();
    await done(tx);
  }

  root.WeeeDB = { list, importEntries, setStatus, clear };
})(self);
