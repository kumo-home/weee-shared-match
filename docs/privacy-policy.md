# 隐私政策 · Privacy Policy

适用于 Chrome 扩展「Weee 跟买匹配」（英文名 Weee Shared Match）及其共享服务。生效日期：2026 年 12 月 1 日。

本扩展是非官方工具，与 Weee!, Inc. 没有关联。

## 扩展读取哪些页面信息

扩展只在以下网站运行：`www.weee.com`、`www.sayweee.com`，以及美卡论坛的 Weee 跟买帖（`www.uscardforum.com/t/topic/382456`）。在这些页面上，它读取：

- 商品卡片、商品详情、购物车和结账页上显示的商品名、价格和数量，用来匹配跟买链接、估算优惠；
- 你领取跟买优惠后，Weee 跟买页里的券码、折扣比例、适用商品和到期时间；
- 结账页 Weee 优惠券列表里的券码、比例和有效期；
- 你打开扩展弹窗时，当前论坛帖已加载的回复（仅在你点击导入时）。

这些信息**只在你的浏览器里处理**，不会发送给本项目的服务器。

## 保存在本机的数据

以下数据保存在浏览器的扩展存储（`chrome.storage.local` 和 IndexedDB）中，不上传：

| 数据 | 保存期限 |
| --- | --- |
| 从共享服务同步的公开跟买目录 | 每次同步时替换 |
| 已领跟买券的券码、比例、适用商品和到期时间 | 券到期或用于下单后删除 |
| 你打开过的跟买页 ID（用于结算时补读券信息） | 24 小时 |
| 从论坛手动导入的私人备用记录 | 直到你在设置页清空 |
| 设置项和同步时间 | 直到卸载扩展 |

卸载扩展会删除以上所有本机数据。

## 发送到服务器的数据

扩展的共享服务部署在 Cloudflare Workers（`weee-shared-match.wolixinyi.workers.dev`）上。

- **同步目录**：扩展定期下载公开目录。请求不包含你的账号、购物车或浏览信息。
- **一键分享**：只有在你主动点击「一键分享到跟买目录」或提交分享表单时，扩展才会发送该跟买链接的 ID、你选择的商品名和链接有效期。这些内容会**公开**给所有扩展用户。服务器不保存链接原始的查询参数、订单号、收货信息或账号信息。
- 分享记录在发布 48 小时后到期，并在到期后约 6 小时内删除；需要人工审核的投稿最长保留 7 天。
- 为防止滥用，服务器按请求 IP 地址限制分享频率。IP 地址只用于当次限流判断，不写入数据库。Cloudflare 作为托管方会按其政策处理网络请求日志。
- 网页投稿表单使用 Cloudflare Turnstile 人机验证。

## 发送到 Weee 的请求

结账页需要补全某张券的适用商品时，扩展会以你当前的登录状态，重新打开**你已经领过券**的 Weee 跟买页并读取其中的数据。这些请求直接发往 Weee，与你自己打开该页面相同。扩展不会替你领取新券、选择优惠券或下单。

## 我们不做的事

- 不收集姓名、地址、电话、订单号、支付信息或登录凭据；
- 不记录上述网站以外的浏览历史；
- 不出售或转让数据，不用于广告、信用评估或与本扩展功能无关的用途；
- 不包含第三方统计或广告代码。

本扩展对用户数据的使用遵守 [Chrome Web Store 用户数据政策](https://developer.chrome.com/docs/webstore/program-policies/policies)，包括其中的「有限使用」要求。

## 删除与联系

- 本机数据：卸载扩展，或在设置页清空私人记录。
- 已公开的分享：会在到期后自动删除；如需提前删除，请在 [GitHub Issues](https://github.com/kumo-home/weee-shared-match/issues) 提交请求，附上链接 ID。

政策如有变更，会更新本页并修改生效日期。

---

## English summary

Weee Shared Match ("Weee 跟买匹配") is an unofficial extension, not affiliated with Weee!, Inc.

- **Pages read:** It runs only on www.weee.com, www.sayweee.com and one uscardforum.com thread. It reads product names, prices and quantities, coupon details shown by Weee, and follow-buy page data to match community buy-along links and estimate coupon savings. This happens locally in the browser.
- **Stored locally:** The synced public catalog, claimed coupon details (deleted at expiry or after checkout), follow-buy page IDs you opened (24 hours), optional private imports and settings. Uninstalling removes them.
- **Sent to our server (Cloudflare Workers):** Catalog downloads carry no user data. Only when you explicitly click "share", the link ID, the product names you selected and its expiry are published to all users. Shares expire after 48 hours and are deleted within about 6 hours after expiry. Client IP is used transiently for rate limiting and is not stored.
- **Requests to Weee:** At checkout, the extension may re-open follow-buy pages for coupons you already claimed, using your existing Weee session. It never claims coupons, selects coupons or places orders.
- **Not collected:** Names, addresses, phone numbers, order numbers, payment details, credentials or browsing history outside these sites. No data is sold or used for advertising, and no analytics are included. Use of data complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.
- **Contact:** [GitHub Issues](https://github.com/kumo-home/weee-shared-match/issues).
