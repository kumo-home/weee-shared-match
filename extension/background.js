importScripts("lib/core.js", "lib/db.js");

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "IMPORT": {
        if (!Array.isArray(message.entries) || message.entries.length > 500) throw new Error("Too many entries");
        return await WeeeDB.importEntries(message.entries);
      }
      case "MATCH": {
        if (!Array.isArray(message.names) || message.names.length > 100) throw new Error("Too many products");
        const { maxAgeDays = 7 } = await chrome.storage.local.get("maxAgeDays");
        const matches = WeeeCore.matchBundles(await WeeeDB.list(), message.names, maxAgeDays);
        return { matches: matches.slice(0, 20), totalMatches: matches.length };
      }
      case "LIST": return { bundles: await WeeeDB.list() };
      case "STATUS": await WeeeDB.setStatus(message.id, message.status); return {};
      case "CLEAR": await WeeeDB.clear(); return {};
      default: throw new Error("Unknown request");
    }
  })().then(data => sendResponse({ ok: true, ...data }), error => sendResponse({ ok: false, error: error.message || String(error) }));
  return true;
});
