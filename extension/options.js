"use strict";
const $ = id => document.getElementById(id);
const send = async message => {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "操作失败");
  return response;
};
let bundles = [];

async function refresh() {
  ({ bundles } = await send({ type: "LIST" }));
  $("stats").textContent = `${bundles.length} 条链接，${bundles.filter(x => x.productNames?.length).length} 条有商品名，${bundles.filter(x => x.status === "expired").length} 条已标记失效。`;
  const list = $("records");
  list.replaceChildren();
  for (const bundle of bundles.sort((a, b) => (b.postedAt || 0) - (a.postedAt || 0)).slice(0, 30)) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = bundle.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = bundle.id;
    item.append(link, document.createTextNode(` · ${bundle.productNames.length} 件商品 · ${bundle.status} · ${bundle.postedAt ? new Date(bundle.postedAt).toLocaleDateString() : "日期未知"}`));
    const toggle = document.createElement("button");
    toggle.className = "secondary";
    toggle.textContent = bundle.status === "unverified" ? "标记失效" : "恢复待验证";
    toggle.addEventListener("click", async () => {
      try {
        await send({ type: "STATUS", id: bundle.id, status: bundle.status === "unverified" ? "expired" : "unverified" });
        await refresh();
      } catch (error) { $("message").textContent = error.message; }
    });
    item.append(toggle);
    list.append(item);
  }
}

$("save-age").addEventListener("click", async () => {
  const value = Number($("max-age").value);
  if (!Number.isInteger(value) || value < 1 || value > 30) { $("message").textContent = "请输入 1 到 30 天。"; return; }
  await chrome.storage.local.set({ maxAgeDays: value });
  $("message").textContent = `已保存：最近 ${value} 天。`;
});

$("export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), entries: bundles }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `weee-shared-match-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});

$("import-file").addEventListener("change", async event => {
  try {
    const file = event.target.files?.[0];
    if (!file || file.size > 5_000_000) throw new Error("请选择不超过 5 MB 的 JSON 文件。");
    const parsed = JSON.parse(await file.text());
    if (parsed.version !== 1 || !Array.isArray(parsed.entries)) throw new Error("备份格式不正确。");
    let added = 0;
    for (let i = 0; i < parsed.entries.length; i += 500) {
      const result = await send({ type: "IMPORT", entries: parsed.entries.slice(i, i + 500) });
      added += result.added;
    }
    $("message").textContent = `导入完成，新增 ${added} 条。`;
    await refresh();
  } catch (error) { $("message").textContent = error.message; }
  event.target.value = "";
});

$("clear").addEventListener("click", async () => {
  if (!confirm("确定清空本机私人导入记录吗？此操作不能撤销。")) return;
  try { await send({ type: "CLEAR" }); await refresh(); $("message").textContent = "私人导入记录已清空。"; }
  catch (error) { $("message").textContent = error.message; }
});

async function refreshPublic() {
  const status = await send({ type: "PUBLIC_STATUS" });
  $("public-api").textContent = status.publicApiOrigin;
  $("public-status").textContent = `已保存 ${status.publicCount} 条公开链接；${status.publicLastSyncAt ? "上次同步 " + new Date(status.publicLastSyncAt).toLocaleString() : "尚未同步"}。`;
}

$("sync-public").addEventListener("click", async () => {
  try {
    const result = await send({ type: "SYNC_PUBLIC" });
    $("public-status").textContent = `同步完成：${result.count} 条公开链接。`;
  } catch (error) { $("public-status").textContent = error.message; }
});

(async () => {
  const { maxAgeDays = 7 } = await chrome.storage.local.get("maxAgeDays");
  $("max-age").value = maxAgeDays;
  await refresh();
  await refreshPublic();
})().catch(error => { $("stats").textContent = error.message; });
