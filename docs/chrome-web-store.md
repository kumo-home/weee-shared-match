# Chrome Web Store 提交材料

在 [Chrome Web Store 开发者后台](https://chrome.google.com/webstore/devconsole) 提交时，逐项复制本页内容。注册开发者账号（一次性 $5）、开启两步验证和点击提交都需要你本人完成。

## 1. 打包

```bash
yarn package:extension
```

会先跑测试，再生成 `dist/weee-shared-match-<版本号>.zip`（`manifest.json` 在 zip 根目录，不含 SVG 源文件）。每次重新提交前，先把 `extension/manifest.json` 的 `version` 调高。

## 2. 商品详情（Store listing）

| 字段 | 填写内容 |
| --- | --- |
| 名称 | 来自 manifest：`Weee 跟买匹配` |
| 摘要 | 来自 manifest：`非官方工具：同步社区跟买链接，在 Weee 页面提示疑似可跟买的商品，并在结算时比较已领的跟买券。` |
| 类别 | 购物（Shopping） |
| 语言 | 中文（简体） |
| 图标 | zip 内 `icons/active-128.png` |
| 截图 | `docs/store/screenshot-1-product-cards.png` 至 `docs/store/screenshot-4-popup.png`（1280×800） |
| 小型宣传图块 | `docs/store/promo-small-440x280.png` |
| 官方网址 / 支持网址 | `https://github.com/kumo-home/weee-shared-match` |

**详细说明**（直接粘贴）：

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

## 3. 隐私权规范（Privacy practices）

**单一用途说明**：

```text
帮助用户在 Weee 购物时发现并比较社区分享的跟买（Weeebates）优惠：匹配共享目录中的跟买链接，并估算已领跟买券在当前购物车中的减免。
```

**权限理由**：

| 权限 | 理由（直接粘贴） |
| --- | --- |
| `storage` | 在本机保存同步的公开跟买目录、已领跟买券的适用商品和有效期，以及用户设置。 |
| `alarms` | 在已领跟买券到期时自动删除本机记录。 |
| `activeTab` | 用户打开扩展弹窗时，读取当前 Weee 标签页的匹配商品数量，并在论坛帖页面执行用户点击的导入。 |
| 主机权限 `weee-shared-match.wolixinyi.workers.dev` | 扩展自己的共享服务：下载公开跟买目录；用户点击分享时提交跟买链接。 |
| 内容脚本 `www.weee.com`、`www.sayweee.com` | 读取页面上的商品名和价格以显示跟买匹配提示，读取 Weee 显示的优惠券信息以估算减免，并在订单分享页提供一键分享按钮。 |
| 内容脚本 `www.uscardforum.com/t/topic/382456*` | 用户点击导入时，读取该跟买帖已加载回复中的 Weee 跟买链接，保存为本机备用记录。 |

**是否使用远程代码**：否。所有 JavaScript 都包含在扩展包内。

**数据使用披露**：只勾选「网站内容」（Website content）。原因：用户主动分享时会上传所选商品名和跟买链接 ID。其他类别（个人身份信息、财务和付款信息、身份验证信息、个人通讯、位置、网络历史记录、用户活动、健康信息）都不勾。

勾选全部三项承诺：

- 不会出于获批用途之外的目的向第三方出售或传输用户数据；
- 不会出于与商品单一用途无关的目的使用或转移用户数据；
- 不会为了确定信用度或用于贷款而使用或转移用户数据。

**隐私权政策网址**：`docs/privacy-policy.md` 的公开地址，例如仓库公开后的 `https://github.com/kumo-home/weee-shared-match/blob/main/docs/privacy-policy.md`。仓库仍是私有时，这个地址审核员打不开，需要另找公开位置。

## 4. 分发（Distribution）

- 首次提交建议选「不公开」（Unlisted），只有拿到链接的人能安装。确认没问题后再改成「公开」。
- 地区：美国（Weee 的服务范围）。

## 5. 提交前检查

- [ ] 仓库已公开，或隐私政策另有公开网址
- [ ] 共享服务已部署限流：在 `server/wrangler.toml` 加上 `wrangler.example.toml` 里的 `[[ratelimits]]` 段，再运行 `yarn worker:deploy`
- [ ] 决定是否更换含个人邮箱前缀的 workers.dev 地址。更换后需要同时改 `extension/lib/config.js`、`manifest.json` 的 `host_permissions`、本页和隐私政策
- [ ] `yarn package:extension` 通过，zip 能在 `chrome://extensions` 加载
- [ ] 已理解 Weee 条款 §8.12 和商标风险：上架后若被投诉，扩展可能被下架
