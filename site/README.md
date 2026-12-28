# webOS Player 官网

[中文](https://webos-player.calvino.top/) · [English](https://webos-player.calvino.top/en/)

`content.mjs` 保存中英文文案，`build.mjs` 读取仓库根目录的应用版本号和预览图片，生成两份静态 HTML、站点地图和 robots.txt。界面预览使用仓库中的示例截图。

在当前目录执行以下命令。部署前先确认相应版本的 IPK 已在 GitHub Releases 发布，并登录有权管理目标域名的 Cloudflare 账号。

```sh
node build.mjs
npx wrangler@4 deploy --dry-run
npx wrangler@4 deploy
```

构建会重新生成 `public/`，仅该目录下的静态文件会上传到 Worker。发布新版播放器后需要重新构建和部署官网。

## 搜索引擎抓取

网站根目录和 `/en/` 分别是中文和英文页面。两个页面通过 `hreflang` 相互关联，共用 `/sitemap.xml`。

Cloudflare 的域级托管规则会自动在 robots.txt 前加入禁止 Baiduspider 的指令。为保留其他子域名的配置，已在 Cloudflare 的 URL Rewrite Rules 中设置一条仅对本网站生效的内部路径重写。

- 匹配条件为 `(http.host eq "webos-player.calvino.top" and http.request.uri.path eq "/robots.txt")`
- 将路径静态改写为 `/crawler-policy.txt`，对外仍以 `/robots.txt` 返回 200。
- 构建时两个文件都从 `site/robots.txt` 复制。此文件保留了上线时其他爬虫的限制，允许 Googlebot 和 Baiduspider 抓取。域级规则后续变更不会自动同步。

该重写规则独立于 Worker。迁移域名或变更抓取策略后，应检查线上 `/robots.txt` 的完整内容。

另有一条仅匹配本子域名的 Cloudflare Single Redirect 规则，将 HTTP 请求以 301 跳转到 HTTPS，保留路径和查询参数。`/robots.txt` 在两种协议下都直接提供抓取规则。

## 自动续期教程

构建时从两个 README 的自动续期章节提取教程，并将 `tools/renew.py` 复制到下载目录。修改教程时同步更新两份 README，保留章节标题、五个三级标题和代码围栏。官网只提供静态说明与脚本下载，令牌保留在运行脚本的电脑上。

## 可选的 Google AdSense 横幅

普通部署继续使用 `wrangler.jsonc`，不加载广告脚本，也不预留广告空间。广告部署使用同一个 Worker 的另一份配置 `wrangler.ads.jsonc`。只有中英文主页在请求时插入广告和网站隐私说明。播放器、续期脚本和其他下载文件保持原样。

### 开通前

1. 在 [AdSense 网站管理](https://support.google.com/adsense/answer/12170421?hl=zh-Hans) 中检查 `calvino.top`。普通子域名由所属主域名管理。若未添加，先在主域名完成[验证和审核](https://support.google.com/adsense/answer/12169212?hl=zh-Hans)。该仓库只部署播放器子域名。
2. 核对主域名的 [ads.txt](https://support.google.com/adsense/answer/9785052?hl=zh-Hans)，将 AdSense 后台提供的授权行合并到已有记录中，保留其他卖方。确认 `https://calvino.top/ads.txt` 跟随重定向后能读到正确内容。
3. 创建自适应展示广告单元，取出代码中的 `data-ad-client` 和 `data-ad-slot`。为控制广告位置，在后台检查自动广告设置，避免自动插入额外广告。手动横幅位于自动续期和常见问题之间，远离下载按钮，参见[广告展示位置政策](https://support.google.com/adsense/answer/1346295?hl=zh-Hans)。
4. 按实际使用的服务核对[网站隐私披露](https://support.google.com/adsense/answer/1348695?hl=zh-Hans)。面向欧洲经济区、英国、瑞士等地区投放前，请检查[同意管理要求](https://support.google.com/adsense/answer/13554116?hl=zh-Hans)。可在 Google 隐私权和消息设置中配置并发布适用的同意消息，并测试同意和撤回流程。页面底部的隐私说明无法代替同意管理平台。

### 配置与验证

`wrangler.ads.jsonc` 中的三个变量控制手动广告位。只填写公开广告代码中的标识，不要放入账号密码、访问令牌或 Cookie。

| 变量 | 值 |
| --- | --- |
| ADSENSE_CLIENT | `ca-pub-` 加 16 位数字 |
| ADSENSE_SLOT | 展示广告单元的 10 位数字 ID，以字符串保存 |
| ADSENSE_ENABLED | 准备就绪后设置为字符串 `"true"` |

在 `site/` 中运行以下命令。测试使用本地模拟数据，不向 Google 发出广告请求。

```sh
node build.mjs
bun test adsense.test.mjs
npx wrangler@4 deploy --config wrangler.ads.jsonc --dry-run
```

上线用 `npx wrangler@4 deploy --config wrangler.ads.jsonc`。广告版本为每次 HTML 响应生成新的 [CSP nonce](https://support.google.com/adsense/answer/16283098)，禁止复用带 nonce 的页面缓存。上线后检查中英文页面、同意消息、脚本加载和广告填充状态，避免自行点击广告。重新部署默认静态配置 `npx wrangler@4 deploy --config wrangler.jsonc` 可停用广告。
