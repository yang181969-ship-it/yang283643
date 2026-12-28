# 构建与维护脚本说明

所有命令默认在项目根目录运行。会上线的文件全在 `public/`,样式源码在 `styles/`。`scripts/` 里的脚本大多会修改项目文件,运行前建议先确认 `git status` 干净,方便回退和对比。

## 常用 npm scripts

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 监听 `styles/dev.scss`，合并入口与面板样式，实时编译到 `public/css/style.css` |
| `npm run build` | 编译并压缩面板样式到 `public/css/style.css` |
| `npm run build:critical` | 编译首屏关键样式到 `public/css/critical.css` |
| `npm run inline:critical` | 把 `public/css/critical.css` 内联到 `public/index.html` 和 `public/404.html` |
| `npm run build:all` | 依次执行音乐授权检查、更新索引、面板 CSS、critical CSS、critical 内联 |
| `npm run aggregate:updates` | 扫描更新日志 Markdown,生成更新页索引数据 |
| `npm run updates:test` | `aggregate:updates` 日期检查的测试(临时目录,不改动项目) |
| `npm run music:check` | 音乐版权闸门:扫描所有会发布的文件中的音频/歌词,并检查歌单授权元数据;未获人工批准即失败(`build:all` 第一步) |
| `npm run music:test` | `music:check` 的正反用例测试(临时 Git 仓库,不改动项目) |

## 音乐维护

播放器是 `public/js/music-player.js`,歌单是 `public/data/playlist.json`,音频在 `public/assets/music/`。`.gitignore` 忽略所有音频和歌词文件,
批准过的用 `git add -f` 单独添加。封面是按 `ratio` 画的 Lissajous 曲线,不用图片。不放歌词。

### 音乐版权闸门(check-music.mjs)

`npm run music:check` 做两件事,任一项不通过都会让 `build:all` 失败:

1. **扫描所有会发布的文件**,不限于 `public/assets/music/`。Cloudflare Pages 从 GitHub 克隆仓库后发布,所以发布范围 = Git 跟踪的文件 + 未被忽略的新文件(下一次 `git add -A` 会提交的文件)。`.local/` 等被忽略的本地文件不会进入克隆。按扩展名(大小写不敏感)和文件头(ID3 / fLaC / OggS / RIFF WAVE / M4A 等)识别音频,改了扩展名的音频也能识别;`.lrc` / `.krc` / `.qrc` 歌词同样拦截。Git 不可用时改为扫描整个目录(从严)。也可以用 `node scripts/check-music.mjs --dir public` 直接扫描硬盘上的文件夹。
2. **人工批准清单**:任何待发布的音频/歌词都必须登记在脚本顶部的 `APPROVED_MEDIA` 中,登记项绑定文件内容的 SHA-256,并写明 `reviewedBy`、`reviewedAt`、`evidence`(授权凭据存档位置)。文件被替换后批准自动失效。只在 `playlist.json` 里填写授权声明不会让任何文件通过。

每首进入 `public/data/playlist.json` 的歌曲还必须带完整的 `license`:

```json
{
  "id": "moonlight-sb",
  "title": "歌曲名称",
  "artist": "作者",
  "by": "演奏者,和作者是同一人时不写",
  "length": 254,
  "ratio": [5, 2],
  "src": "assets/music/moonlight-sb.mp3",
  "license": {
    "type": "CC BY 4.0",
    "sourceUrl": "https://原始来源页面",
    "basis": "https://creativecommons.org/licenses/by/4.0/",
    "allowPublicHosting": true,
    "attribution": "署名"
  }
}
```

面板底部的署名由 `by` / `artist`、`license.type`(链到 `license.basis`)和 `license.sourceUrl` 拼成。

检查规则:

- `id`、`title`、`artist`、`length`(秒)、`ratio`(两个正整数)、`src` 必填;`id`、`src` 不得重复。
- `src` 从 `public/` 算起,必须是 `assets/music/` 下真实存在的本地音频(不接入外部音频服务),且该文件已在 `APPROVED_MEDIA` 中批准。
- `license.type`、`license.basis` 必填,不能是「未知 / 待定 / TBD」之类占位词。
- `license.sourceUrl` 必须是原始来源的 http(s) 链接。
- `license.allowPublicHosting` 必须严格为 `true`;`false` 或缺失都不能进入公开歌单。
- `license.attribution` 必须是字符串;除 CC0 / Public Domain / 公有领域 / 原创外不能为空。

注意:这个检查只能防止遗漏授权信息,不能代替对许可证本身的法律审查。

授权核验通过后添加一首歌的流程:

1. 在作者或演奏者自己的页面上确认许可允许公开托管和网络传播。
2. 转成 192 kbps 的 MP3,响度调到约 −20 LUFS(和现有的一致),去掉元数据,放进 `public/assets/music/<id>.mp3`。换文件时换一个文件名,浏览器会缓存 30 天。
3. 在 `public/data/playlist.json` 写入完整条目;标题里 `Op.`、`No.` 和数字之间用不换行空格。
4. 用 `sha256sum <文件>` 算哈希,登记到 `APPROVED_MEDIA`。
5. 运行 `npm run music:check`,通过后用 `git add -f public/assets/music/<文件>` 添加。

## 图片优化脚本

> **2026-10 内容归零(Phase 6)**:原有动漫作品与画廊图片已从当前版本移除。
> **2026-12 主站清理**:笔记 / Life / 画廊 / 动漫 / 旧主页卡片 / 搜索 / 日历 / 专注计时器等不再加载的页面与组件已删除(代码在 Git 历史中),画廊、人像轮换、Life 数据、标签汇总、笔记拆分脚本与旧版浏览器回归检查一并移除。
> 只服务于旧动漫页面的 `1-rename-anime-images.js`(写死了旧作品文件名)、`3-update-html-references.js`(改写已删除的 `html/anime.html` / `js/anime-detail.js`)与其映射表 `rename-mapping.json` 已一并退役;对应的 `npm run optimize:animes` / `npm run update:refs` 已移除。

> **2026-12 About 页删除**:About 页及其人像 `assets/portrait/half/half-10.webp` 已删除,只为它服务的 `4-optimize-portraits.mjs`(`npm run optimize:portraits`)与 `sharp` 依赖一并移除(都在 Git 历史中)。

## CSS 与性能脚本

> 2026-12:旧页面外壳和外观设置删除后,`14-sync-shell.mjs`(把 `templates/` 写进 HTML)和 `appearance-slider-check.py` 一并移除。

> 2026-12:诊断用的 `8-purgecss.mjs`(`npm run purgecss`,输出从未被页面引用)已删除,`purgecss` 与 `glob` 依赖一并移除。

### inline-critical.mjs

命令:

```bash
npm run inline:critical
```

作用:

- 读取 `public/css/critical.css`。
- 内联到 `public/index.html` 和 `public/404.html`(`version-assets.mjs` 也处理这两个文档)。
- 把面板样式 `public/css/style.css` 改成异步加载。
- 已有内联块会刷新到当前 critical CSS；重复执行不会重复插入，也不生成 `.bak`。

通常由 `npm run build:all` 间接执行。

## 内容维护脚本

### aggregate-updates.mjs

命令:

```bash
npm run aggregate:updates
```

作用:

- 扫描 `public/content/updates/*.md`。
- 解析每篇日志的标题、`@date`、`@site`、`@version`、`@summary`,写入 `public/data/updates-index.json`,供更新页读取。
- 日期新的在前;同一天先按分类(1.0 → 2.0、主站、Blog、Ledger、1.0),再按版本号从新到旧。
- 缺标题、缺日期、日期不存在(如 2026-02-30)、`@site` 写错或该写版本没写,会直接报错并指出是哪个文件。

字段(写在标题下面,每行一个):

| 字段 | 说明 |
| --- | --- |
| `@site: blog` | 属于哪个站:`home`、`blog`、`ledger`;`series` 是 1.0 → 2.0 那篇。1.0 时期的日志没有这个字段,自动归为 `v1` |
| `@version: 2.10–2.11` | 对应的版本,一个或一段(中间用 –)。同一个站的各篇首尾相接,日期是最后一个版本那天。`home`、`blog`、`ledger` 必填 |
| `@date: YYYY-MM-DD` | 更新日期。不填时从文件名推断 |
| `@summary: 文本` | 列表上的两行摘要。不填时从正文自动截取 |

旧日志里的 `@category`、`@meta`、`@tags`、`@primary` 现在不用了,留着不影响。

新增或修改 `public/content/updates/` 里的日志后,重新运行一次这个命令即可刷新更新页索引。

## 数据文件

### updates-index.json

这是 `aggregate-updates.mjs` 生成的更新页索引数据。更新页用其中的 `file`、`title`、`date`、`site`、`version`、`summary` 渲染列表和筛选。

这个文件通常不手写维护。需要刷新时重新运行:

```bash
npm run aggregate:updates
```

## 常见工作流

### 新增更新日志

1. 每个站每天最多一篇:当天已经有了就扩写那篇,不另开。没有才在 `public/content/updates/` 新增一篇 `YYYY-MM-DD-<英文短名>.md`(文件名会出现在网址里,发布后不要改)。
2. 写标题和 `@site`、`@version`、`@date`、`@summary`,正文小标题用 `##`;支持的写法见 `public/js/update.js`。
3. 图片放 `public/assets/updates/`,用 webp,正文里写 `![说明](/assets/updates/文件名.webp)`,独占一行。
4. 运行 `npm run aggregate:updates`,检查更新页。

### 新增主页音乐

见上面「音乐版权闸门」里的流程。

### 更新页

- 更新页(`?page=activity`)是主页上的一层:外壳在 `public/index.html`,内容由 `public/js/update.js` 生成,样式在 `styles/pages/_portal-updates.scss`。
- 它读取 `public/data/updates-index.json`(`npm run aggregate:updates` 生成)。

### 统计页

- 统计页(`?page=stats`)也是主页上的一层:外壳在 `public/index.html`,内容由 `public/js/stats.js` 生成,样式在 `styles/pages/_portal-stats.scss`。
- 每天的次数读各站的 `activity.json`(主站是 `public/data/activity.json`),由 `.githooks/pre-commit` 调用 `scripts/activity.mjs` 在每次提交时写好;要手动重算就运行 `node scripts/activity.mjs public/data/activity.json`。
- 文章数和字数读博客的 `meta.json`。
- AI 用量读 `public/data/ai-usage.json`:只有每个月的 token 总数和按 API 价格折算的总价,由同一个钩子调用 `scripts/ai-usage.mjs`,从本机的 Token Garden 只读取出;要手动更新就运行 `node scripts/ai-usage.mjs`。文件缺失时这一块不显示。
- 1.0 时期的统计数据流水线(`7-aggregate-stats.mjs`、`npm run aggregate:stats`、`data/stats.json`、`data/site-meta.json`、`data/notes-index.json` 与 `content/` 下的笔记副本、每月快照的 GitHub Action)也已删除;笔记以 Blog 子站为准。

### 本地预览

- 本地预览:`python scripts/preview.py`(支持音频字节范围请求的静态服务器)。

### 重新构建样式与首屏 CSS

```bash
npm run build:all
```

这会先刷新 `public/data/updates-index.json`,再构建完整样式和首屏 CSS。已有 HTML 内联样式会同步刷新，不生成 `.bak` 文件。
