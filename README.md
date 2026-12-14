# 泰拉瑞亚离线维基

在游玩时按中文名、英文名和 Wiki 别名查找物品。可以沿着配方查看材料及制作站，在制作站条目里筛选产物，查找微光转化，按难度筛选 Boss 掉落，或从物品反查敌怪。收藏和最近查看保存在当前浏览器中。

## 离线打开

需要 Node.js 22 或更高版本。浏览和构建使用 Node 内置模块，无需联网或安装 npm 依赖。

```sh
npm start
```

打开 [本地维基](http://127.0.0.1:4173/)。第一次启动会从仓库数据生成本地索引。也可以运行 `npm run build`，然后在浏览器中直接打开 `web/index.html`。要复制到另一台电脑，带走完整的 `web/` 目录。收藏依赖浏览器的本地存储，换浏览器、地址或打开方式会使用另一份存储。

按 `/` 或 `Ctrl/Cmd+K` 可聚焦搜索。输入后按方向键选择建议，按 Enter 打开选中条目或查看搜索结果。

## 数据范围

- `data/current.json` 记录官方中文 Wiki 首页标注的电脑版版本、Sitemap 检查时间和已采集页面。版本号表示官网首页标注的当前电脑版版本，具体页面的日期和覆盖范围以条目来源为准。
- `data/cargo_tables/`、`data/raw_wikitext/` 和 `data/all_pages.json` 保存 2025 年 11 月 20 日入库的历史快照。旧配方和掉落在页面中单独标记，前代平台配方折叠显示。
- 已采集页面解析正文、属性表、配方、制作站及掉落。历史文章提取可离线呈现的正文、标题、列表及内部链接。复杂 Lua 模板、交互表格、媒体等内容的覆盖随页面结构变化。每个条目可打开 Wiki 原文。

## 更新 Wiki 数据

联网时在项目根目录执行以下命令。安装依赖只供联网采集使用。

```sh
npm ci
npm run wiki:update
```

| 命令 | 用途 |
| --- | --- |
| `npm run wiki:update -- --limit 120` | 更新最多 120 个页面并重建离线站 |
| `npm run wiki:update -- "泰拉刃" "克苏鲁之眼"` | 按名称重新采集指定页面，即使 Sitemap 日期相同 |
| `npm run wiki:update -- --all` | 处理 Sitemap 正文及指南中的全部待更新页面，首次运行可能耗时较长 |
| `npm run wiki:fetch` | 只采集，默认最多 30 页 |
| `npm run build` | 用当前文件重新解析历史数据、合并在线快照并生成离线站 |
| `npm test` | 验证 Sitemap、版本、配方、掉落和 Wikitext 的解析 |

更新器先检查 `robots.txt`，从中文 Sitemap 读取主命名空间及指南页面，优先处理常用条目，随后按 Sitemap 日期处理待更新页。检测到电脑版版本变化时，旧版采集的页面也会重新排队。脚本串行请求并处理 `Retry-After`。

每批只替换成功采集的条目。中途出现请求或解析错误时，`wiki:update` 会用本批已保存的结果重建离线站，并返回退出码 2 表示采集未全部成功。再次运行原命令可以继续更新。返回 HTTP 404 或 410 的页面会保留旧快照，同版本同日期只自动检查一次，也可指定条目名称重查。已有浏览器页面可在更新后刷新读取新索引。

## 项目结构

```text
pipeline/
  fetch.mjs        读取站点版本、Sitemap、正文和精灵图
  html.mjs         结构化解析已渲染 Wiki 页面
  wikitext.mjs     清洗历史 Wikitext 和 Cargo 字段
  build.mjs        合并来源及关联，生成检索索引和详情分片
  update.mjs       串联采集和构建
  serve.mjs        仅监听 127.0.0.1 的静态文件服务器
  legacy/          已归档的原始 Node.js Cargo / Wikitext 爬虫
data/
  current.json     本次联网采集的结构化快照
  cargo_tables/    历史 Cargo 快照
  raw_wikitext/    历史文章源码
  all_pages.json   历史页面标题列表
web/
  index.html       离线入口
  app.js           搜索、分类、条目与收藏
  style.css        界面样式
  assets/          本地字体、森林封面与精灵图
  library/         生成的网页索引及详情分片
```

归档爬虫保留了仓库原有代码，可用于了解历史数据的生成方式。日常更新入口是 `npm run wiki:update`。与最新版站点的访问规则、公开 Sitemap 和限流相关的逻辑都在 `pipeline/fetch.mjs`。

## 内容与素材

维基文字来自官方中文 Terraria Wiki，除另有说明外按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) 提供。离线转换会重排正文、建立索引和内链。游戏画面与精灵图的权利归其各自权利人。

- 封面 `web/assets/forest.webp` 由森林条目的游戏截图裁切并转换而来。[森林条目](https://terraria.wiki.gg/zh/wiki/%E6%A3%AE%E6%9E%97)
- 导航树和 Boss 图标取自官方中文 Wiki 首页。条目精灵图来自各页面的信息框。[官方中文 Wiki](https://terraria.wiki.gg/zh/)
- 自托管字体 Bricolage Grotesque 和 Noto Serif SC 使用 SIL Open Font License，授权文件随 `web/assets/` 提供。
