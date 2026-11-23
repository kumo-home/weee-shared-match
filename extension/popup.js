"use strict";
const $ = id => document.getElementById(id);
const send = async message => {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "操作失败");
  return response;
};
let activeTab;
let lastNames = [];

async function init() {
  [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { bundles } = await send({ type: "LIST" });
  const withNames = bundles.filter(x => x.productNames?.length).length;
  $("status").textContent = `本地已存 ${bundles.length} 条分享链接，其中 ${withNames} 条带有商品名。`;
}

function make(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function showMatches(result, names) {
  lastNames = names;
  const holder = $("matches");
  holder.replaceChildren();
  $("match-note").textContent = result.totalMatches
    ? `找到 ${result.totalMatches} 条候选链接。仅按完整商品名匹配；折扣和有效性请在 Weee 确认。`
    : "没有找到完整商品名一致的近期链接。可滚动论坛贴继续导入，或在设置里调整时间范围。";
  for (const bundle of result.matches) {
    const card = make("div", "", "match");
    card.append(make("strong", `匹配 ${bundle.matched.length} 件：${bundle.matched.join("、")}`));
    const date = bundle.postedAt ? new Date(bundle.postedAt).toLocaleDateString() : "日期未知";
    card.append(make("p", `论坛发布：${date} · 状态：未经验证`, "meta"));
    const actions = make("div", "", "actions");
    const link = make("a", "打开 Weee 分享页");
    link.href = bundle.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    actions.append(link);
    const bad = make("button", "标记失效", "secondary");
    bad.addEventListener("click", async () => {
      try {
        await send({ type: "STATUS", id: bundle.id, status: "expired" });
        showMatches(await send({ type: "MATCH", names: lastNames }), lastNames);
      } catch (error) { $("match-note").textContent = error.message; }
    });
    actions.append(bad);
    card.append(actions);
    const source = make("a", "查看论坛原帖");
    source.href = bundle.sourcePost;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    card.append(source);
    holder.append(card);
  }
}

$("import-forum").addEventListener("click", async () => {
  try {
    const captured = await chrome.tabs.sendMessage(activeTab.id, { type: "CAPTURE_FORUM" });
    const result = await send({ type: "IMPORT", entries: captured.entries });
    $("import-result").textContent = `本页已加载 ${captured.renderedPosts} 帖；新增 ${result.added} 条、更新 ${result.updated} 条，现有 ${result.total} 条。`;
    await init();
  } catch { $("import-result").textContent = "请先打开跟买贴并刷新页面，再点击导入。"; }
});

$("read-cart").addEventListener("click", async () => {
  try {
    const cart = await chrome.tabs.sendMessage(activeTab.id, { type: "CAPTURE_CART" });
    if (!cart.names.length) throw new Error(cart.reason === "not_cart" ? "请先打开 Weee 购物车页面。" : "未识别到购物车商品，请在下方输入完整商品名。访问已打开的页面时可能需要刷新一次。 ");
    $("manual-products").value = cart.names.join("\n");
    showMatches(await send({ type: "MATCH", names: cart.names }), cart.names);
  } catch (error) { $("match-note").textContent = error.message || "无法读取页面，请刷新后重试。"; }
});

$("match-manual").addEventListener("click", async () => {
  const names = $("manual-products").value.split(/\n/).map(x => x.trim()).filter(Boolean);
  if (!names.length) { $("match-note").textContent = "请先输入至少一个商品名。"; return; }
  try { showMatches(await send({ type: "MATCH", names }), names); }
  catch (error) { $("match-note").textContent = error.message; }
});

init().catch(error => { $("status").textContent = error.message; });

