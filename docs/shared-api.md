# 共享服务 API v1

扩展只依赖 HTTPS JSON API；Cloudflare Worker、AWS Lambda 和家用服务器都必须保持本文件的路径与字段语义。当前构建在 `extension/lib/config.js` 固定服务地址，开发者更换后端时也要更新 `extension/manifest.json` 的 `host_permissions`；服务端存储实现不进入扩展代码。

## 数据边界

- 公开数据仅包含规范化 Weee 跟买链接 ID、商品名、提交时间、到期时间和发布状态。商品名可来自用户主动分享，或美卡论坛公开跟买帖的 Weee 预览。原始 URL 的查询参数不会存储。
- 购物车、浏览记录、论坛原帖、论坛作者、订单号、价格、地址、登录凭据和扩展本地备份都不上传。定时导入只读取论坛公开 RSS，不使用用户浏览器或论坛账号。用户点击 Weee 分享详情页的一键分享入口时，扩展仅发送该次公开跟买链接、所选商品名及 Weee 显示的截止时间；手动填写页仍由用户确认并提交。
- 链接路径中的 ID 可能关联原订单，投稿页会明确提示该链接将公开。服务端不会保证折扣有效。
- Cloudflare D1 只保存共享记录；`extension/lib/db.js` 中的 `bundles` 是私人论坛导入，`publicBundles` 是可重新下载的公开缓存。清空私人数据不会上传或删除服务端内容。

## 公共目录

`GET /api/v1/catalog?after=<cursor>` 返回最多 100 条按 ID 升序排列的记录：

```json
{
  "version": 1,
  "items": [{
    "id": "<8–64 位字母数字>",
    "url": "https://www.weee.com/zh/weeebates/share/grocery/landing/<id>",
    "productNames": ["商品完整名称"],
    "postedAt": 1800000000000,
    "expiresAt": 1800604800000,
    "status": "unverified",
    "source": "community"
  }],
  "nextCursor": null
}
```

`nextCursor` 非空时继续请求下一页。目录只包含已发布且未到期的链接。扩展打开弹窗或在 Weee 页面匹配时会检查同步状态；有缓存时最多每 10 分钟同步一次，空缓存的页面匹配每分钟可重试一次，打开弹窗会立即重试空缓存。同步失败时弹窗显示错误并保留上次的公开缓存，但过期记录不会参与匹配。

## 一键发布

扩展后台在用户点击 Weee 页面按钮后发送 `POST /api/v1/shares`，请求体只含规范化链接、所选商品名和可选的 Weee 截止时间：

```json
{"url":"https://www.weee.com/zh/weeebates/share/grocery/landing/<id>","productNames":["商品完整名称"],"expiresAt":1800003600000}
```

请求带 `X-Weee-Match-Extension: 1`，从扩展后台发出；这是浏览器来源约束，不是防机器人身份认证。成功立即返回 HTTP 201 和 `{"id":"<id>","state":"active","alreadyShared":false}`，重复发布返回 HTTP 200 且 `alreadyShared:true`。仅保留 ID 和规范化商品名，最多 20 件；记录在 Weee 截止时间与发布后 48 小时两者中较早的时间到期。扩展随即重新同步公开目录。

## 手动投稿与管理

`GET /share` 是独立的手动投稿页。页面保留 Turnstile 和确认框，用户提交时发送 `POST /api/v1/shares`，成功后直接发布。服务端仅对同源手动投稿验证 Turnstile。

旧版预填页使用 `#draft=` URL 片段；片段不会随 HTTP 请求传给服务端，投稿页读取后立即从地址栏移除。当前扩展的一键分享不打开此页。

```json
{"url":"https://www.weee.com/zh/weeebates/share/grocery/landing/<id>","productNames":["商品完整名称"],"turnstileToken":"<token>"}
```

无效输入返回 400，验证失败返回 403。服务端验证 HTTPS/Weee 域名/路径。旧版 `POST /api/v1/submissions` 保持原来的待审核语义，以兼容已安装的旧客户端；新界面不再调用它。

管理接口需要服务端 `ADMIN_KEY`，以 `Authorization: Bearer <key>` 发送。`GET /api/v1/admin/submissions` 列出旧版待审核记录；`POST /api/v1/admin/submissions/<id>/approve` 可以发布旧记录，`/reject` 也可以移除已直接发布的记录。密钥只放在 Worker secret 中，不进入扩展和 Git。

## 迁移约束

`server/app.mjs` 实现协议与验证，`server/d1.mjs` 是 D1 存储适配器，`server/worker.mjs` 是 Cloudflare 入口。迁移时保留 `/api/v1` 和响应字段，只替换入口及存储适配器，并迁移 `shares`、`share_products` 的数据。扩展构建中的服务地址改指新后端，无须改变本地匹配逻辑。若将来破坏字段语义，新增 `/api/v2`，保留 v1 至旧扩展完成升级。

一键发布入口暂不做人机验证或人工审核；公开推广前应设置提交速率限制、失效举报与撤回流程。Cloudflare 免费额度不是服务质量保证，达到额度后同步或投稿可能暂时失败。

## 论坛定时导入

Worker 的 `scheduled()` 每 6 小时读取一次 [美卡论坛 Weee 跟买帖 RSS](https://www.uscardforum.com/t/topic/382456.rss)，解析新回复中的 Weee onebox 链接及可见商品名，并复用同一 D1 共享目录。只导入发布时间距本次运行不超过 48 小时的回复；到期时间从论坛发布时间算起。帖子 ID 进度保存在 `ingestion_state`，写入失败时不前进，下次会重试。重复链接按 Weee ID 去重。RSS 仅提供最近 25 条回复，因此 6 小时调度仍不能绝对保证在突发高流量或长时间停机后覆盖所有回复；出现可能漏读的间隔时会在 Worker 日志中输出 `forum_import_feed_gap`。

这一路径不调用公开投稿 HTTP 接口，也不使用 `ADMIN_KEY` 或 Turnstile。公共目录的 `source` 字段继续使用 `community`，以兼容已安装扩展。新的定时任务依赖 `0002_forum_import.sql`；先运行远端 D1 迁移，再部署 Worker。论坛 RSS 若对 Cloudflare 出口返回挑战页或 403，定时任务会报错且保留进度，需查看 Worker 日志；本机能读取 RSS 不代表 Cloudflare 出口一定可以。

## 批量导入

`POST /api/v1/import` 供受信任的服务端来源批量写入，使用独立的 `IMPORT_KEY` Secret（`Authorization: Bearer <key>`），不复用 `ADMIN_KEY`。请求体为 `{ "shares": [{ "url", "productNames", "postedAt"?, "expiresAt"? }] }`，每批 1–20 条，全部合法才写入。发布时间默认取导入时刻，指定时须在 48 小时内；有效期为发布时间后 48 小时，`expiresAt` 只能缩短。只存规范化 Weee ID、商品名及有效期，其余字段丢弃。格式示例见 README「批量导入」。
