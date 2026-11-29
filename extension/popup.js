"use strict";
const $ = id => document.getElementById(id);
const send = async message => {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "操作失败");
  return response;
};

async function init() {
  const [shared, local] = await Promise.all([send({ type: "PUBLIC_STATUS" }), send({ type: "LIST" })]);
  $("share-link").onclick = () => chrome.tabs.create({ url: shared.publicApiOrigin + "/share" });
  $("status").textContent = `正在同步共享目录…本机缓存 ${shared.publicCount} 条链接。`;
  try {
    const result = await send({ type: "SYNC_PUBLIC", force: shared.publicCount === 0 });
    $("status").textContent = `共享目录已有 ${result.count} 条链接；本机备用 ${local.bundles.length} 条。`;
  } catch (error) {
    $("status").textContent = `共享目录同步失败：${error.message}。本机缓存 ${shared.publicCount} 条链接。`;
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

init().catch(error => { $("status").textContent = error.message; });
