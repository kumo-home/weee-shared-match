# Weee 跟买匹配 · Weee Shared Match

[![从 Chrome Web Store 安装](https://img.shields.io/badge/Chrome%20Web%20Store-%E5%AE%89%E8%A3%85-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih)
[![Chrome Web Store 版本](https://img.shields.io/chrome-web-store/v/enmopfpgdenkngflgpekojpphfineiih?label=version&style=flat-square)](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih)
[![用户数](https://img.shields.io/chrome-web-store/users/enmopfpgdenkngflgpekojpphfineiih?label=users&style=flat-square)](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih)
[![评分](https://img.shields.io/chrome-web-store/rating/enmopfpgdenkngflgpekojpphfineiih?label=rating&style=flat-square)](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih)
[![最近更新](https://img.shields.io/chrome-web-store/last-updated/enmopfpgdenkngflgpekojpphfineiih?label=updated&style=flat-square)](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih)
[![GitHub Release](https://img.shields.io/github/v/release/kumo-home/weee-shared-match?style=flat-square&label=release)](https://github.com/kumo-home/weee-shared-match/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)

非官方 Chrome 扩展：在 Weee 购物时提示可跟买（Weeebates）的商品，结账时直接在优惠券上标出每张跟买券能省多少。与 Weee!, Inc. 无关。

**[➜ 从 Chrome Web Store 安装](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih)**　·　[或从 GitHub Release 下载安装包](https://github.com/kumo-home/weee-shared-match/releases/latest)

<table>
  <tr>
    <td><img src="docs/store/screenshot-1-product-cards.png" alt="浏览商品时，匹配跟买链接的商品图片上出现票券图标，悬浮查看候选链接" width="400"></td>
    <td><img src="docs/store/screenshot-3-coupon-notes.png" alt="结账时 Weee 优惠券列表里每张券下方显示覆盖的商品和预计减免，并标出最省的一张" width="400"></td>
  </tr>
  <tr>
    <td><img src="docs/store/screenshot-2-checkout-items.png" alt="结账页商品详情里，每件匹配商品旁同样有票券图标" width="400"></td>
    <td><img src="docs/store/screenshot-4-popup.png" alt="扩展弹窗显示当前页面匹配数和共享目录条数，可一键分享自己的链接" width="400"></td>
  </tr>
</table>

`weee-shared-match` 包含 Chrome 扩展和一个可自行部署的共享服务。服务端定时导入[美卡论坛 Weee 跟买贴](https://www.uscardforum.com/t/topic/382456)的公开分享链接；用户也可在 Weee 分享页一键发布自己的链接。扩展下载共享目录，在当前浏览器中匹配购物车和商品页，不上传购物车内容。

## 使用扩展

带弹窗截图和逐步说明的版本见 [使用指南](docs/user-guide.md)。

1. 安装（任选一种，只启用一种，否则页面上会出现两套提示）：
   - **Chrome Web Store（推荐）**：打开 [商店页面](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih) 点「添加至 Chrome」，之后会自动更新。
   - **GitHub Release 安装包**：在 [Releases](https://github.com/kumo-home/weee-shared-match/releases/latest) 下载 `weee-shared-match-<版本号>.zip` 并解压到一个固定的文件夹；在 `chrome://extensions` 开启「开发者模式」，点「加载已解压的扩展程序」，选择解压后的文件夹。这种方式不会自动更新，新版本需重新下载并替换文件夹，再在扩展页点「重新加载」。解压后的文件夹不要删除或移动。
   - **源码**：同上，直接选择本项目的 `extension/` 目录，适合开发者。

   安装后刷新已打开的 Weee 页面。
2. 扩展自动下载共享目录，有缓存时最多每 10 分钟同步一次；弹窗显示当前页面疑似匹配的商品数并检查目录更新，设置页可立即同步。购物车与商品详情页在匹配商品旁显示候选链接；商品卡片用单个票券图标显示提示，悬浮或键盘聚焦可查看详情。
3. 在 Weee「我的订单」生成跟买链接后，可在分享详情页或分享菜单点击一键分享。链接和所选商品名会立即公开到共享目录。扩展弹窗也保留手动填写入口。
4. 请在 Weee 页面确认实际商品、折扣与链接是否仍有效。商品名匹配只表示“疑似存在跟买优惠”。

工具栏图标在其他网站为灰色；Weee 页面完成扩展注入后变为 Weee 品牌蓝色。有候选链接时，徽章显示当前已加载页面中疑似匹配的不同商品数，超过 20 显示 `20+`。图标的 SVG 源文件和 16/32/48/128 像素 PNG 均在 `extension/icons/`，可用 `node scripts/generate-icons.mjs` 重新生成。

弹窗的「进阶设置」中保留了私人论坛导入入口，可在[跟买贴](https://www.uscardforum.com/t/topic/382456)打开时导入当前已加载的帖子。它仅用于个人备用，与服务端定时导入分开。

## 数据和隐私

- 源码仓库不保存购物车、浏览记录、论坛原帖、发帖人、登录凭据或私人导入记录。私人数据和可重新下载的公开缓存位于浏览器扩展 IndexedDB；设置位于 `chrome.storage.local`。设置页的 JSON 备份由用户自行保管。
- 共享服务仅保存规范化 Weee 链接 ID、商品名、发布时间、到期时间与发布状态。原始 URL 查询参数不会保存。跟买链接 ID 本身可能关联订单，因此一键分享前请确认愿意公开。
- 扩展内固定的服务地址位于 `extension/lib/config.js`；自行部署时同步修改 `extension/manifest.json` 的 `host_permissions`。D1 数据库 ID 与 Turnstile site key 属于公开配置，服务端 Secret 只应存于 Cloudflare。
- `server/wrangler.toml`、`data/`、`exports/`、数据库文件与开发环境变量均被 Git 忽略。请勿把导出的备份放进源码目录。

## 开发与部署

使用 Yarn：`yarn install`、`yarn test`。扩展代码位于 `extension/`；`server/app.mjs` 定义版本化 API，`server/d1.mjs` 负责持久化，`server/forum-import.mjs` 解析论坛 RSS，`server/worker.mjs` 是 Cloudflare 入口。接口和数据边界见 [共享 API 说明](docs/shared-api.md)。保持 `/api/v1` 协议，可在将来更换 D1 或 Worker。

1. 复制 `server/wrangler.example.toml` 为被忽略的 `server/wrangler.toml`，填入自己的 D1 database ID 与公开的 Turnstile site key。其中的 `[[ratelimits]]` 段为分享接口按 IP 限流（默认每分钟 10 次），公开服务前请保留。
2. 在 Cloudflare 为 Worker 设置 `TURNSTILE_SECRET` 和 `ADMIN_KEY` 两个 Secret。需要从其他服务批量导入时，另设独立的 `IMPORT_KEY`（见下文「批量导入」）。不要把密钥值放进扩展、配置文件或 Git。
3. 本地运行 `yarn db:migrate:local` 和 `yarn worker:dev`。远端先运行 `yarn db:migrate:remote`，再运行 `yarn worker:deploy`。Wrangler 配置的 Cron 每 6 小时执行一次论坛导入与过期记录清理。

论坛 RSS 只包含最近 25 条回复。首次运行只导入其中最近 48 小时内的链接；突发高流量或长时间停机可能造成漏读，Worker 会记录 `forum_import_feed_gap`。导入结果见 Worker 日志中的 `forum_import`。手动投稿页使用 Turnstile；扩展一键分享目前不要求人机验证或人工审核，适合小范围试用。

## 批量导入

公开 Worker 提供一个受密钥保护的批量导入接口，便于你用自己的脚本或另一个 Worker 补充共享目录。未设置 `IMPORT_KEY` 时接口返回 503。

```http
POST /api/v1/import
Authorization: Bearer <IMPORT_KEY>
Content-Type: application/json

{
  "shares": [
    {
      "url": "https://www.weee.com/zh/weeebates/share/grocery/landing/<ID>",
      "productNames": ["青江菜 2 磅", "莲藕 1 磅"],
      "postedAt": "2026-11-28T11:00:00Z",
      "expiresAt": 1796124800000
    }
  ]
}
```

- 每批 1–20 条；任意一条不合法则整批返回 400，不写入任何数据。
- `url` 与 `productNames`（1–20 个，每个 2–180 字符）必填；URL 查询参数会被去掉。
- `postedAt`（ISO 8601，可选）作为发布时间，须在过去 48 小时内；缺省为导入时刻。
- `expiresAt`（毫秒时间戳，可选）只能缩短有效期；有效期最长为发布时间后 48 小时。
- 返回 `{ created, duplicates, rejected, results: [{ id, state }] }`，重复的 Weee ID 不会重复写入。

另一个同账号的 Worker 调用时，请用 [服务绑定](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/) 指向 `weee-shared-match`，因为 workers.dev 上的 Worker 之间不能直接互相 fetch。

## 发布

- 打包：`yarn package:extension`，先跑测试，再生成 `dist/weee-shared-match-<版本号>.zip`。
- GitHub Release：把 `extension/manifest.json` 的 `version` 调高并提交后，推送同名标签（例如 `git tag v1.0.1 && git push origin v1.0.1`），[release 工作流](.github/workflows/release.yml) 会运行测试、打包，并把 zip 附到对应的 Release。标签和版本号不一致时工作流会失败。
- Chrome Web Store 的商品说明、权限理由、数据披露和发布前检查见 [Chrome Web Store 发布说明](docs/chrome-web-store.md)；隐私政策见 [docs/privacy-policy.md](docs/privacy-policy.md)。

## English

**Weee Shared Match** is an unofficial Chrome extension plus a self-hostable sharing service. It is not affiliated with Weee!, Inc.

- The service imports public buy-along (Weeebates) share links from the [USCardForum Weee thread](https://www.uscardforum.com/t/topic/382456) every 6 hours, and users can share their own links in one click from Weee's share page.
- The extension downloads that catalog and, on Weee pages, marks items that may have a buy-along discount: product cards, product pages, the cart and the checkout item list. It never uploads your cart.
- After you claim a buy-along coupon, it remembers the coupon's eligible items on your device, and at checkout annotates each coupon in Weee's coupon list with the items it covers and the estimated saving.
- The UI text is currently Chinese only; the extension name and description are localized (`extension/_locales`).

**Install** (enable only one copy, or matches show up twice):

- **Chrome Web Store (recommended):** add it from the [store page](https://chromewebstore.google.com/detail/weee-shared-match/enmopfpgdenkngflgpekojpphfineiih); it updates automatically.
- **GitHub Release zip:** download `weee-shared-match-<version>.zip` from [Releases](https://github.com/kumo-home/weee-shared-match/releases/latest) and unzip it to a folder you'll keep. Open `chrome://extensions`, enable Developer mode, click "Load unpacked" and choose that folder. It does not auto-update: download the new zip, replace the folder and click "Reload".
- **From source:** same as above, but choose the repo's `extension/` folder.

Refresh any open Weee tabs after installing.

**Develop:** `yarn install`, `yarn test`. `yarn package:extension` builds the store zip in `dist/`. To run your own service, copy `server/wrangler.example.toml` to `server/wrangler.toml`, fill in your D1 database ID and Turnstile site key, set the `TURNSTILE_SECRET` and `ADMIN_KEY` secrets (and `IMPORT_KEY` if you use the batch import API), then run `yarn db:migrate:remote` and `yarn worker:deploy`. Point `extension/lib/config.js` and the `host_permissions` in `extension/manifest.json` at your Worker.

See the [privacy policy](docs/privacy-policy.md) (Chinese and English) and the [API notes](docs/shared-api.md). Licensed under MIT.

