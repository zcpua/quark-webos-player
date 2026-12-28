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
