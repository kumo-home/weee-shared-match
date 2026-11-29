/* Publish only the owner's generated Weee share link and selected product names. */
(() => {
  "use strict";

  const VIEW_PATH = /^\/(?:[a-z]{2,3}\/)?order\/share\/grocery\/view\/([a-z0-9]{8,64})\/?$/i;
  const PAGE_BUTTON_ID = "weee-shared-match-share-button";
  const MENU_BUTTON_ID = "weee-shared-match-share-method";
  const STATUS_ID = "weee-shared-match-share-status";
  let currentDraft = null;
  let publishing = false;
  let timer;
  let statusTimer;
  const publishedIds = new Set();

  function viewPageDraft() {
    const match = location.pathname.match(VIEW_PATH);
    if (!match) return null;
    if (currentDraft?.viewPath === location.pathname) return currentDraft;
    try {
      const page = JSON.parse(document.querySelector("#__NEXT_DATA__")?.textContent || "null");
      const data = page?.props?.pageProps?.progressData;
      const id = match[1].toLowerCase();
      if (data?.isOwner !== true || data.orderShare?.uuid?.toLowerCase() !== id) return null;
      const links = data.share_infos?.share_content;
      const share = Array.isArray(links) && links.map(item => WeeeCore.parseShareUrl(item?.link_url))
        .find(item => item?.id === id);
      if (!share || !Array.isArray(data.orderShareProducts)) return null;
      const language = location.pathname.match(/^\/([a-z]{2,3})\//i)?.[1]?.toLowerCase();
      const titleField = language === "en" ? "title_en" : "title_zh";
      const names = new Map();
      for (const product of data.orderShareProducts) {
        const name = String(product?.[titleField] || product?.title_zh || product?.title_en || "").replace(/\s+/g, " ").trim();
        const key = WeeeCore.normalizeName(name);
        if (name.length >= 2 && name.length <= 180 && key) names.set(key, name);
      }
      if (!names.size || names.size > 20) return null;
      const expirySeconds = data.orderShare?.expirationTimestamp;
      const expiresAt = Number.isSafeInteger(expirySeconds) ? expirySeconds * 1000 : undefined;
      return { id, viewPath: location.pathname, url: share.url, productNames: [...names.values()], expiresAt };
    } catch { return null; }
  }

  function setStatus(message, kind) {
    let status = document.getElementById(STATUS_ID);
    if (!status) {
      status = document.createElement("div");
      status.id = STATUS_ID;
      status.setAttribute("role", "status");
      document.body.append(status);
    }
    status.dataset.kind = kind;
    status.textContent = message;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => status.remove(), kind === "error" ? 8000 : 5000);
  }

  function setText(node, value) {
    if (node && node.textContent !== value) node.textContent = value;
  }

  function updateButtons() {
    const shared = currentDraft && publishedIds.has(currentDraft.id);
    const page = document.getElementById(PAGE_BUTTON_ID);
    const menu = document.getElementById(MENU_BUTTON_ID);
    for (const button of [page, menu]) if (button) button.disabled = publishing || Boolean(shared);
    setText(page, shared ? "已分享到跟买目录" : publishing ? "分享中…" : "一键分享到跟买目录");
    setText(menu?.querySelector(".weee-shared-match-share-method__label"),
      shared ? "已分享" : publishing ? "分享中…" : "分享到跟买插件");
  }

  async function publish() {
    if (publishing || !currentDraft || publishedIds.has(currentDraft.id)) return;
    const draft = currentDraft;
    publishing = true;
    updateButtons();
    try {
      const response = await chrome.runtime.sendMessage({ type: "PUBLISH_SHARE", url: draft.url, productNames: draft.productNames, expiresAt: draft.expiresAt });
      if (!response?.ok) throw new Error(response?.error || "共享服务暂时不可用");
      publishedIds.add(draft.id);
      setStatus(response.alreadyShared ? "这条链接已在跟买目录中" : "已分享到跟买目录，其他用户现在可以使用", "success");
    } catch (error) {
      setStatus(error.message || "分享失败，请重试", "error");
    } finally {
      publishing = false;
      updateButtons();
    }
  }

  function pageButton() {
    const nativeButton = document.querySelector("#shareBtn button");
    let button = document.getElementById(PAGE_BUTTON_ID);
    if (!nativeButton) { button?.remove(); return; }
    if (!button) {
      button = document.createElement("button");
      button.id = PAGE_BUTTON_ID;
      button.type = "button";
      button.title = "点击即公开这条跟买链接和已选商品名";
      button.addEventListener("click", event => { event.stopPropagation(); return publish(); });
    }
    if (button.previousElementSibling !== nativeButton) nativeButton.insertAdjacentElement("afterend", button);
  }

  function menuButton() {
    const copyMethod = document.querySelector('[data-testid="btn-share-method-copyLink"]');
    let button = document.getElementById(MENU_BUTTON_ID);
    if (!copyMethod) { button?.remove(); return; }
    if (!button) {
      button = document.createElement("button");
      button.id = MENU_BUTTON_ID;
      button.type = "button";
      button.title = "点击即公开这条跟买链接和已选商品名";
      const icon = document.createElement("span");
      icon.className = "weee-shared-match-share-method__icon";
      icon.textContent = "↗";
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.className = "weee-shared-match-share-method__label";
      button.append(icon, label);
      button.addEventListener("click", event => { event.stopPropagation(); return publish(); });
    }
    if (button.previousElementSibling !== copyMethod) copyMethod.insertAdjacentElement("afterend", button);
  }

  function refresh() {
    currentDraft = viewPageDraft();
    if (!currentDraft) {
      document.getElementById(PAGE_BUTTON_ID)?.remove();
      document.getElementById(MENU_BUTTON_ID)?.remove();
      return;
    }
    pageButton();
    menuButton();
    updateButtons();
  }

  new MutationObserver(() => {
    if (!VIEW_PATH.test(location.pathname) && !document.getElementById(PAGE_BUTTON_ID)) return;
    if (timer) return;
    timer = setTimeout(() => { timer = null; refresh(); }, 350);
  }).observe(document.documentElement, { childList: true, subtree: true });
  refresh();
})();
