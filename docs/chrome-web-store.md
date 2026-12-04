# Chrome Web Store 发布说明

本页记录把扩展发布到 Chrome Web Store 时使用的商品说明、权限理由和数据披露，供维护者在 [开发者后台](https://chrome.google.com/webstore/devconsole) 提交或更新版本时参考。发布者需要自己的 Chrome Web Store 开发者账号。

如果你发布的是 fork 或自建服务的版本，请把本页、`extension/lib/config.js`、`extension/manifest.json` 的 `host_permissions` 和隐私政策里的服务地址换成你自己的部署，并使用不同的扩展名称。

## 1. 打包

```bash
yarn package:extension
```

该命令先运行测试，再生成 `dist/weee-shared-match-<版本号>.zip`（`manifest.json` 在 zip 根目录，不含 SVG 源文件）。商店要求每次上传的版本号递增，提交前先调高 `extension/manifest.json` 的 `version`。

同一个 zip 也会发布到 GitHub Releases：调高版本号并提交后，推送 `v<版本号>` 标签，`.github/workflows/release.yml` 会自动测试、打包并创建 Release。

## 2. 商品详情（Store listing）

| 字段 | 填写内容 |
| --- | --- |
| 名称 | 来自 `extension/_locales`：英文 `Weee Shared Match`，简体中文 `Weee 跟买匹配` |
| 摘要 | 来自 `extension/_locales` 的 `extDescription`，按语言自动显示 |
| 类别 | 购物（Shopping） |
| 语言 | 默认英文（`default_locale: en`），另提供「中文（简体）」商品详情，分别使用下面的中英文详细说明 |
| 图标 | zip 内 `icons/active-128.png` |
| 全局截图（Global screenshots） | 英文版 `docs/store/screenshot-1-product-cards-en.png` 至 `screenshot-4-popup-en.png`（1280×800），未单独本地化的语言都显示这一套 |
| 本地化截图 · 中文（简体） | `docs/store/screenshot-1-product-cards.png` 至 `screenshot-4-popup.png`（1280×800） |
| 小型宣传图块（全局） | 英文版 `docs/store/promo-small-440x280-en.png`；中文版 `promo-small-440x280.png` 备用 |
| 官方网址 / 支持网址 | `https://github.com/kumo-home/weee-shared-match` |

**详细说明 · 中文（简体）**：

```text
Weee 跟买匹配是一个非官方的社区工具，与 Weee!, Inc. 没有关联。

它把社区分享的 Weee 跟买（Weeebates）链接整理成共享目录，在你浏览 Weee 时提示哪些商品可能有跟买优惠：

• 商品卡片、商品详情、购物车和结账页的商品旁显示票券图标，悬浮可查看候选跟买链接、发布时间和论坛原帖。
• 领取跟买优惠后，扩展在本机记录这张券的折扣比例和适用商品。
• 结账时打开 Weee 的优惠券列表，每张券下方直接显示它覆盖购物车里的哪些商品、预计减免多少，并标出预计最省的一张。
• 在 Weee 订单分享页一键把自己的跟买链接分享到共享目录。

商品名匹配只表示“疑似存在跟买优惠”，实际折扣、有效期和可用商品以 Weee 页面为准。扩展不会替你领券、选券或下单。

隐私：购物车、结账和优惠券信息只在你的浏览器内处理。只有你主动点击分享时，才会公开该跟买链接和你选择的商品名。详见隐私政策。
```

**Detailed description · English**:

```text
Weee Shared Match is an unofficial community tool. It is not affiliated with Weee!, Inc.

It collects buy-along (Weeebates) links shared by the community into a shared catalog and, while you shop on Weee, points out items that may have a buy-along discount:

• A ticket icon appears next to matching items on product cards, product pages, the cart and checkout. Hover it to see candidate links, when they were posted and the source forum post.
• After you claim a buy-along discount, the extension remembers that coupon's rate and eligible items on your device.
• At checkout, open Weee's coupon list: each coupon shows which items in your cart it covers, the estimated saving, and which coupon is expected to save the most.
• Share your own buy-along link to the catalog in one click from Weee's order share page.

A name match only means a discount may exist. The actual discount, validity and eligible items are whatever Weee shows. The extension never claims coupons, selects coupons or places orders for you.

Privacy: cart, checkout and coupon details are processed only in your browser. A link and the item names you choose become public only when you click share. See the privacy policy.
```

## 3. 隐私权规范（Privacy practices）

隐私权规范页只填一种语言，使用英文版；中文版供对照。

**单一用途说明 / Single purpose**：

```text
帮助用户在 Weee 购物时发现并比较社区分享的跟买（Weeebates）优惠：匹配共享目录中的跟买链接，并估算已领跟买券在当前购物车中的减免。
```

```text
Help shoppers on Weee find and compare community-shared buy-along (Weeebates) discounts: match items against a shared catalog of buy-along links, and estimate how much each claimed buy-along coupon saves on the current cart.
```

**权限理由**：

| 权限 | 理由 |
| --- | --- |
| `storage` | 在本机保存同步的公开跟买目录、已领跟买券的适用商品和有效期，以及用户设置。 |
| `alarms` | 在已领跟买券到期时自动删除本机记录。 |
| `activeTab` | 用户打开扩展弹窗时，读取当前 Weee 标签页的匹配商品数量，并在论坛帖页面执行用户点击的导入。 |
| 主机权限 `weee-shared-match.wolixinyi.workers.dev` | 扩展自己的共享服务：下载公开跟买目录；用户点击分享时提交跟买链接。 |
| 内容脚本 `www.weee.com`、`www.sayweee.com` | 读取页面上的商品名和价格以显示跟买匹配提示，读取 Weee 显示的优惠券信息以估算减免，并在订单分享页提供一键分享按钮。 |
| 内容脚本 `www.uscardforum.com/t/topic/382456*` | 用户点击导入时，读取该跟买帖已加载回复中的 Weee 跟买链接，保存为本机备用记录。 |

**Permission justifications (English)**:

| Permission | Justification |
| --- | --- |
| `storage` | Stores the synced public buy-along catalog, claimed coupons' eligible items and expiry, and user settings on the device. |
| `alarms` | Deletes a claimed coupon's local record automatically when it expires. |
| `activeTab` | When the user opens the popup, reads the match count for the current Weee tab, and runs the forum import the user clicks on the forum thread. |
| Host permission `weee-shared-match.wolixinyi.workers.dev` | The extension's own sharing service: downloads the public buy-along catalog, and submits a link when the user clicks share. |
| Content scripts on `www.weee.com`, `www.sayweee.com` | Read item names and prices on the page to show buy-along match hints, read coupon details shown by Weee to estimate savings, and add a one-click share button on order share pages. |
| Content script on `www.uscardforum.com/t/topic/382456*` | When the user clicks import, reads Weee buy-along links in the thread's loaded replies and saves them as a local backup. |

**是否使用远程代码 / Remote code**：否 / No. All JavaScript is included in the extension package.

**数据使用披露**：声明「网站内容」（Website content）和「位置」（Location）。网站内容：用户主动分享时会上传所选商品名和跟买链接 ID。位置：共享服务按请求 IP 地址做分享限流（不写入数据库），表单把 IP 地址归在此类，因此一并声明，与隐私政策一致。其他类别（个人身份信息、健康信息、财务和付款信息、身份验证信息、个人通讯、网络历史记录、用户活动）均不涉及：购物车、优惠券和浏览页面只在本机处理，不上传。

并确认全部三项承诺：

- 不会出于获批用途之外的目的向第三方出售或传输用户数据；
- 不会出于与商品单一用途无关的目的使用或转移用户数据；
- 不会为了确定信用度或用于贷款而使用或转移用户数据。

**隐私权政策网址**：`https://github.com/kumo-home/weee-shared-match/blob/main/docs/privacy-policy.md`（内容见 [privacy-policy.md](privacy-policy.md)）。隐私政策变更时，需要同步更新商店里的数据披露。

## 4. 分发（Distribution）

- 新版本或有较大改动时，可先以「不公开」（Unlisted）发布，只有持链接的人能安装，确认无误后再改为「公开」。
- 地区：美国（Weee 的服务范围）。

## 5. 发布前检查

- [ ] `yarn package:extension` 通过，生成的 zip 能在 `chrome://extensions` 以「加载已解压的扩展程序」方式正常运行
- [ ] `manifest.json` 的 `version` 已高于商店当前版本
- [ ] 新增或变更的权限已补充理由；数据处理有变化时，隐私政策和数据披露已同步更新
- [ ] 截图与当前界面一致（`docs/store/`），截图中不含券码全文、地址等个人信息
- [ ] 共享服务已部署，`wrangler.toml` 含 `[[ratelimits]]` 配置。注意 Cloudflare 的限流是宽松、最终一致的，不能替代其他防滥用措施
- [ ] 了解风险：本扩展为非官方工具，与 Weee!, Inc. 无关；若 Weee 依据其服务条款或商标提出投诉，扩展可能被下架
