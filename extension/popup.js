"use strict";
const $ = id => document.getElementById(id);
const send = async message => {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "操作失败");
  return response;
};

async function showPageMatches() {
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("no active tab");
    const result = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_MATCH_STATUS" });
    if (!Number.isSafeInteger(result?.count) || result.count < 0) throw new Error("invalid page status");
    $("page-count").textContent = String(result.count);
    $("page-count-label").textContent = "件商品疑似有跟买优惠";
    $("page-hint").textContent = result.count ? "候选链接已标在页面商品旁" : "当前页暂无疑似匹配商品";
  } catch {
    const weeeTab = /^https:\/\/www\.(?:weee|sayweee)\.com\//.test(tab?.url || "");
    $("page-count").textContent = "—";
    $("page-count-label").textContent = weeeTab ? "等待页面启用" : "打开 Weee 页面查看";
    $("page-hint").textContent = weeeTab ? "刷新当前 Weee 页面后再查看" : "只在 Weee 购物页面统计匹配";
  }
}

async function init() {
  const [shared, local] = await Promise.all([send({ type: "PUBLIC_STATUS" }), send({ type: "LIST" })]);
  $("share-link").onclick = () => chrome.tabs.create({ url: shared.publicApiOrigin + "/share" });
  $("status").textContent = `共享目录 ${shared.publicCount} 条 · 本地备用 ${local.bundles.length} 条 · 同步中…`;
  try {
    const result = await send({ type: "SYNC_PUBLIC", force: shared.publicCount === 0 });
    $("status").textContent = `共享目录 ${result.count} 条 · 本地备用 ${local.bundles.length} 条`;
  } catch (error) {
    $("status").textContent = `同步失败：${error.message} · 本机缓存 ${shared.publicCount} 条`;
  }
}

$("import-forum").addEventListener("click", async () => {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab?.id) throw new Error("没有可导入的论坛标签页");
    const captured = await chrome.tabs.sendMessage(activeTab.id, { type: "CAPTURE_FORUM" });
    if (!Array.isArray(captured?.entries)) throw new Error("当前页面不是已加载的跟买贴");
    const result = await send({ type: "IMPORT", entries: captured.entries });
    $("import-result").textContent = `本页已加载 ${captured.renderedPosts} 帖；新增 ${result.added} 条、更新 ${result.updated} 条，现有 ${result.total} 条。返回购物车即可查看商品旁的候选链接。`;
    await init();
  } catch {
    $("import-result").textContent = "请先打开跟买贴并刷新页面，再点击导入。";
  }
});

showPageMatches();
init().catch(error => { $("status").textContent = error.message; });
