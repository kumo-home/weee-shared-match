/* Reads only posts currently rendered in the user's forum tab. No crawling. */
(() => {
  "use strict";
  function capture() {
    if (!WeeeCore.parseForumPostUrl(location.href)) return [];
    const results = [];
    for (const post of document.querySelectorAll('article[id^="post_"]')) {
      const number = post.id.match(/^post_(\d+)$/)?.[1];
      if (!number) continue;
      const sourcePost = `https://www.uscardforum.com/t/topic/382456/${number}`;
      const postedAt = Number(post.querySelector(".post-date [data-time]")?.getAttribute("data-time")) || null;
      const cooked = post.querySelector(".cooked");
      if (!cooked) continue;
      const candidates = new Map();
      for (const box of cooked.querySelectorAll("aside.onebox")) {
        const raw = box.getAttribute("data-onebox-src") || box.querySelector('a[href*="weeebates/share/grocery/landing/"]')?.href;
        const share = WeeeCore.parseShareUrl(raw);
        if (!share) continue;
        candidates.set(share.id, {
          url: share.url, sourcePost, postedAt,
          productNames: WeeeCore.productNamesFromPreview(box.querySelector(".onebox-body p")?.textContent || "")
        });
      }
      for (const anchor of cooked.querySelectorAll('a[href*="weeebates/share/grocery/landing/"]')) {
        const share = WeeeCore.parseShareUrl(anchor.href);
        if (share && !candidates.has(share.id)) candidates.set(share.id, { url: share.url, sourcePost, postedAt, productNames: [] });
      }
      results.push(...candidates.values());
    }
    return results;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "CAPTURE_FORUM") return;
    sendResponse({ entries: capture(), renderedPosts: document.querySelectorAll('article[id^="post_"]').length });
  });
})();

