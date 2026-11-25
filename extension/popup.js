"use strict";
const $ = id => document.getElementById(id);
const send = async message => {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "操作失败");
  return response;
};

async function init() {
  const { bundles } = await send({ type: "LIST" });
  const withNames = bundles.filter(bundle => bundle.productNames?.length).length;
  $("status").textContent = `本地已存 ${bundles.length} 条分享链接，其中 ${withNames} 条带有商品名。`;
}

$("import-forum").addEventListener("click", async () => {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const captured = await chrome.tabs.sendMessage(activeTab.id, { type: "CAPTURE_FORUM" });
    const result = await send({ type: "IMPORT", entries: captured.entries });
    $("import-result").textContent = `本页已加载 ${captured.renderedPosts} 帖；新增 ${result.added} 条、更新 ${result.updated} 条，现有 ${result.total} 条。返回购物车即可查看商品旁的候选链接。`;
    await init();
  } catch {
    $("import-result").textContent = "请先打开跟买贴并刷新页面，再点击导入。";
  }
});

init().catch(error => { $("status").textContent = error.message; });
