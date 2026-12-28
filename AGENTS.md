# AGENTS.md

## 1. Project Overview

This is a personal website project (yang181969.com).

The site is a static front-end (HTML, CSS/SCSS, JavaScript, images, content and data files).
It is deployed with **Cloudflare Pages**; the **GitHub** repository is the source of truth and
the automatic deployment source (pushing to `main` triggers a Cloudflare Pages build).

yang181969.com is the **main site of a website series**: a full-screen portal that links to
independent sub-sites. Sub-sites are configured in one place, `window.y181Sites` in the head
script of `index.html` (`live: false` = shown dimmed as "coming soon", legacy redirects go home):

- **Ledger** `ledger.yang181969.com` (finance, live) · **Blog** `blog.yang181969.com` (notes, live)
- Health and Shelf were listed as "coming soon" until 2026-12-24; removed, no new sub-sites are planned for now.

`index.html` is a single-page shell with four pages, addressed with `?page=...`:

- **Home** (`index.html`): full-screen portal `[data-portal]` (`js/portal.js`):
  name, local clock and date, four sub-site buttons, © line (plain text), Email / GitHub (bottom left),
  Music / About (bottom right). Its background is a random picture with light motion (`js/portal-bg.js`, loaded
  asynchronously right after `[data-portal-scene]`): bright pictures 6:00-18:00 local time, dark ones otherwise; it changes
  only on reload (`?bg=<id>` forces one). Pictures live in `assets/backgrounds/` (`<id>.webp` landscape, `<id>-p.webp`
  portrait); author and licence are shown under the © line and must stay for CC BY / CC BY-SA pictures. Motion strength is the
  single constant `STRENGTH`. To add pictures, see the header of `js/portal-bg.js`.
  The former "Endless Valley" canvas scene was dropped for good, source included (2026-12-26); only its built `js/endless-valley.js`
  is left, in Git history (before 255c78a).
  There is no startup loader any more.
- **About** (`?page=about`), **Activity** (`?page=activity`) and **Stats** (`?page=stats`) are layers on top of the portal, not separate documents:
  `:root[data-panel="about|activity|stats"]` shows the matching `[data-portal-panel]` (markup in
  `index.html`). Open / close / focus and the sub-site links are in `js/portal.js`. Frosted-glass blocks use the
  `portal-glass` mixin; the shared shell is styled in `pages/_portal-about.scss`. The tabs (关于 / 更新 / 统计) are repeated in each panel.
- **Activity** is the update log: site filter on the left (with each site's current version), timeline on the right, an entry
  opens in place (`&update=...`). Content: `js/update.js`, styles: `pages/_portal-updates.scss`, entries:
  `content/updates/*.md` (fields in `scripts/README.md`). The 19 entries from the 1.0 era have no `@site`, are grouped as
  "1.0" and must be kept as they are. Ledger entries describe features only: no amounts, accounts, bank names, sign-in
  details or screenshots.
- **Stats** shows a site filter, the launch date and current versions on the left; numbers, a year calendar and commits per
  month on the right (`js/stats.js`, `pages/_portal-stats.scss`). Commits per day come from each site's public `activity.json`
  (Home: `data/activity.json`), article and word counts from Blog's `/meta.json`, AI usage from `data/ai-usage.json`. Every
  source may be missing: the rest still renders. Only dates, counts and monthly AI token totals are public, never commit
  messages, conversation titles or prompts; nothing from Ledger's financial data.

The music panel is a native dialog built by `js/music-player.js` and opened by `[data-music-open]`. `js/portal.js` loads the
script on the first click, or at once when music was playing on the previous page. Tracks and credits: `data/playlist.json`;
audio: `assets/music/` (every file must be approved in `scripts/17-check-music.mjs`, see `scripts/README.md`). The credit line
under the playlist must stay: CC BY requires it. Position and volume live in the cookie `y181_music` on `.yang181969.com`,
so playback continues between sites. **Blog uses the same player**: `js/music-player.js`, `components/_music-player.scss` and
`_music-trigger.scss` are shared, change them here first; only `_music-skin.scss` (the `--mp-*` values) belongs to this site.
The old player, the appearance settings (theme, paper styles, dark mode), the old page shell (`.layout`, `.site-bar`),
back-to-top and `templates/` were removed in 2026-12 (recover them from Git history).

Old URLs are only redirects (head script of `index.html`): `?page=about&tab=stats` → Stats; `?page=update`,
`?page=about&tab=update` → Activity; `?page=notes` → Blog; `?page=gallery|life|anime` → home.
Do not add new links to them. The old Notes / Life / Gallery / Anime pages, home cards, search, calendar and
focus timer were removed in 2026-12 (recover them from Git history if a sub-site needs them).
`html/notes-detail.html` only redirects to Blog.
The stats data pipeline (`scripts/7-aggregate-stats.mjs`, `data/stats.json`, `data/site-meta.json`, `data/notes-index.json`,
the note copies under `content/` and the monthly GitHub Action) was removed in 2026-12 as well; notes live in Blog,
and the stats page reads from the sub-sites.

The design direction is a calm, immersive portal with dark frosted-glass layers on top, and optimized page performance.

---

## 2. Important Project Rules

Before making any changes, follow these rules strictly:

1. Do not make large-scale rewrites unless explicitly requested.
2. Do not delete existing functionality.
3. Do not change the routing structure unless explicitly requested.
4. Do not modify unrelated files.
5. Do not scan or modify `node_modules/`.
6. Do not modify generated or temporary files unless explicitly requested.
7. Before editing multiple files, explain the intended plan first.
8. After editing, summarize every changed file and what changed.
9. Preserve the existing website style unless the user asks for a redesign.
10. Prefer small, safe, incremental changes.

---

## 3. Files and Directories

Common project directories:

```text
assets/      Static assets, images, decorations, gallery materials
content/     Markdown content (update logs)
css/         CSS and SCSS source files (edit css/scss/, then build css/style.css)
data/        JSON or data files
html/        Standalone redirect page for old note URLs
js/          JavaScript files
scripts/     Build, data-generation and browser-check scripts (see scripts/README.md)
```

Generated files: `css/style.css`, `css/critical.css`, the inlined critical CSS and `?v=` asset
versions in `index.html` and `404.html`, `data/updates-index.json`. Regenerate them with the
npm scripts (`npm run build`, `npm run build:critical`, `npm run inline:critical`, `npm run build:all`)
instead of editing them by hand.

---

## 4. Routing

All in-site navigation goes through the router in `js/main.js` (`window._loadPage(page, push, params)`, `window._closePanel()`).
It fires `y181:pagechange`; page scripts read the address again from there. Do not build a second router.

```text
Home      index.html
About     index.html?page=about
Activity  index.html?page=activity[&site=home|blog|ledger|series|v1][&update=<file name of content/updates/*.md without .md>]
Stats     index.html?page=stats
```

Page scripts must check that the address has not changed before applying asynchronous results.

Any other address gets `404.html` with status 404 (Cloudflare Pages does so because the file is in the root; without it
every address returns the home page with 200). It shares the portal styles and the random background with the home page and
has only a link home. Paths in it must work from any depth: keep `<base href="/">`.

**The Cloudflare Pages build command copies a fixed list of files into `dist`** (it is kept in the Pages project settings, not
in this repository). A new file or folder in the root is not deployed until it is added to that list.

## 5. 版本号

- 本站当前版本在根目录 `version.json` 的 `version` 字段（大版本.小版本，例如 2.8）。
  小版本 = N.0 那天之后改动过网站本身的天数，同一天提交多少次都只加一（2026-12-18 起，以前的号也照此重算）；只改 `ignore` 里路径的提交（更新日志和它的配图、自动生成的数据）不算，合并提交不算。
- **不要手改 version.json。** 每次 `git commit` 时 `.githooks/pre-commit` 会自动算好并一起提交
  （`npm install` 时会设置 `core.hooksPath`；新克隆没装依赖时手动运行 `node scripts/version.mjs --install`）。
  所以不要用 `--no-verify` 跳过钩子。
- 开新大版本由用户决定；用户说开时运行 `npm run release:major`，下一次提交就是 N.0。
- 合并冲突、`--amend` 或变基之后版本可能不对：运行 `node scripts/version.mjs --sync` 重算（不管它，下次提交也会自动纠正）。
- 页面上的版本：更新页左边的分类（`js/update.js`）和统计页左边（`js/stats.js`），读主站的 `data/version.json`
  （Cloudflare Pages 不部署根目录的 `version.json`，`.githooks/pre-commit` 每次提交时复制一份到 `data/`），
  和 `window.y181Sites` 里 `live: true` 子站的 `<url>/version.json`。新子站上线时要提供带
  `Access-Control-Allow-Origin` 的 `/version.json`，读不到时显示日志里写到的最新版本。
- 同一个钩子还会更新 `data/activity.json`（每天提交几次，只有日期和次数，见 `scripts/activity.mjs`），供统计页读取；不要手改。
  新子站上线时也要提供带跨域头的 `/activity.json`，并加进 `js/stats.js` 的 `SITES`。
- 同一个钩子还会更新 `data/ai-usage.json`（AI 用量每个月的总数，从本机的 Token Garden 只读取出，见 `scripts/ai-usage.mjs`）；不要手改。
  没有 Token Garden 的电脑上会跳过，保留原来的文件。只能放总数，不能放对话标题、提问、项目名。
- `package.json` 里的 `version` 不是网站版本，不用管。
- `scripts/version.mjs`、`scripts/activity.mjs` 在 Home、Blog、X-UI 三个仓库里各是同一份，改的时候三处一起改。
