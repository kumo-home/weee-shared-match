import { createApp } from "./app.mjs";
import { createD1Repository } from "./d1.mjs";
import { importForumRss } from "./forum-import.mjs";

function page(siteKey) {
  const safeKey = /^[a-zA-Z0-9_-]+$/.test(siteKey || "") ? siteKey : "";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>分享 Weee 跟买链接</title><link rel="stylesheet" href="/share.css"></head><body><main><h1>分享 Weee 跟买链接</h1><p>提交后，链接和所选商品名会直接公开给其他扩展用户。请勿填写订单号、地址、姓名或其他个人信息；分享链接本身可能关联原订单。</p><p id="prefill-note" class="notice" hidden></p><form id="share-form"><label>Weee 跟买链接<input name="url" type="url" required placeholder="https://www.weee.com/.../weeebates/share/grocery/landing/..."></label><label>对应商品名（一行一件，最多 20 件）<textarea name="products" required rows="6" placeholder="请填写 Weee 页面上的完整商品名"></textarea></label><label class="confirm"><input name="consent" type="checkbox" required>我确认公开以上链接和商品名</label><div class="cf-turnstile" data-sitekey="${safeKey}"></div><button type="submit">立即分享到目录</button><p id="result" role="status"></p></form></main><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script><script src="/share.js" defer></script></body></html>`;
}

const shareJs = `const shareForm = document.querySelector("#share-form");
if (location.hash.startsWith("#draft=")) {
  try {
    const draft = JSON.parse(decodeURIComponent(location.hash.slice(7)));
    const url = new URL(draft.url);
    const valid = url.protocol === "https:" && ["weee.com", "www.weee.com", "sayweee.com", "www.sayweee.com"].includes(url.hostname) &&
      /^\\/(?:[a-z]{2,3}\\/)?weeebates\\/share\\/grocery\\/landing\\/[a-z0-9]{8,64}\\/?$/i.test(url.pathname);
    if (valid) {
      shareForm.elements.url.value = url.origin + url.pathname;
      const names = Array.isArray(draft.productNames) ? draft.productNames.filter(name => typeof name === "string" && name.length >= 2 && name.length <= 180).slice(0, 20) : [];
      shareForm.elements.products.value = names.join("\\n");
      const note = document.querySelector("#prefill-note");
      note.textContent = names.length ? "已从 Weee 预填链接和所选商品名。请核对后发布。" : "已从 Weee 预填链接。未能读取所选商品名，请手动填写后再发布。";
      note.hidden = false;
    }
  } catch {}
  history.replaceState(null, "", location.pathname + location.search);
}

shareForm.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const result = document.querySelector("#result");
  const button = form.querySelector("button");
  const names = form.elements.products.value.split(/\\r?\\n/).map(x => x.trim()).filter(Boolean);
  if (names.length < 1 || names.length > 20) { result.textContent = "请填写 1–20 个商品名。"; return; }
  const token = form.querySelector('[name="cf-turnstile-response"]')?.value;
  if (!token) { result.textContent = "请先完成人机验证。"; return; }
  button.disabled = true;
  result.textContent = "提交中…";
  try {
    const response = await fetch("/api/v1/shares", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: form.elements.url.value, productNames: names, turnstileToken: token })
    });
    const data = await response.json();
    result.textContent = response.ok ? (data.alreadyShared ? "这条链接已在共享目录中。" : "已分享到共享目录。") :
      data.error === "share_rejected" ? "这条链接已被管理员移除。" :
      data.error === "verification_failed" ? "验证失败，请重试。" : "提交失败，请检查链接和商品名。";
    if (response.ok) form.reset();
  } catch { result.textContent = "网络错误，请稍后重试。"; }
  finally { button.disabled = false; if (window.turnstile) window.turnstile.reset(); }
});`;

const shareCss = `:root{font-family:system-ui,-apple-system,"PingFang SC",sans-serif;color:#1d2731;background:#f7f9f7}*{box-sizing:border-box}body{margin:0}main{max-width:640px;margin:6vh auto;padding:26px;background:white;border:1px solid #dce3de;border-radius:12px}h1{font-size:24px;margin-top:0}p{line-height:1.6}.notice{padding:10px 12px;border:1px solid #bad8c6;border-radius:8px;background:#f1f8f3;color:#174b34}label{display:block;font-weight:600;margin:18px 0}input[type=url],input[type=password],textarea{display:block;width:100%;margin-top:6px;padding:10px;border:1px solid #a8b9ae;border-radius:7px;font:inherit}textarea{resize:vertical}.confirm{font-weight:400}.confirm input{margin-right:8px}button{padding:10px 18px;background:#176447;color:white;border:0;border-radius:7px;font:inherit;cursor:pointer}button:disabled{opacity:.55}#result{min-height:1.5em}`;

function staticResponse(body, contentType, status = 200) {
  return new Response(body, { status, headers: {
    "content-type": contentType, "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; connect-src 'self' https://challenges.cloudflare.com; img-src 'self' https://challenges.cloudflare.com data:; form-action 'self'; base-uri 'none'",
    "referrer-policy": "no-referrer", "cache-control": "no-store"
  } });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.method === "GET" && path === "/share") return staticResponse(page(env.TURNSTILE_SITE_KEY), "text/html; charset=utf-8");
    if (request.method === "GET" && path === "/share.js") return staticResponse(shareJs, "text/javascript; charset=utf-8");
    if (request.method === "GET" && path === "/share.css") return staticResponse(shareCss, "text/css; charset=utf-8");
    const verifyHuman = async token => {
      if (!env.TURNSTILE_SECRET) return false;
      const form = new FormData();
      form.set("secret", env.TURNSTILE_SECRET);
      form.set("response", token);
      const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
      if (!response.ok) return false;
      const result = await response.json();
      return result.success === true && result.hostname === new URL(request.url).hostname;
    };
    // Workers Rate Limiting binding (see wrangler.example.toml); without it, writes are not limited.
    // Cloudflare documents this limiter as permissive and eventually consistent; it may let bursts through.
    const allowSubmission = async incoming => {
      if (!env.SHARE_LIMITER) return true;
      const key = incoming.headers.get("cf-connecting-ip") || "unknown";
      return (await env.SHARE_LIMITER.limit({ key })).success;
    };
    return createApp({ repository: createD1Repository(env.DB), verifyHuman,
      adminKey: env.ADMIN_KEY, importKey: env.IMPORT_KEY, allowSubmission })(request);
  },
  async scheduled(_event, env) {
    const repository = createD1Repository(env.DB);
    await repository.prune(Date.now());
    try {
      const result = await importForumRss({ repository });
      console.log("forum_import", result);
      if (result.gap) console.warn("forum_import_feed_gap", { cursor: result.cursor });
    } catch (error) {
      console.error("forum_import_failed", String(error));
      throw error;
    }
  }
};
