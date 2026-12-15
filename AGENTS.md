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
- **Health** `health.yang181969.com` · **Life** `life.yang181969.com` · **Shelf** `shelf.yang181969.com` (planned)

`index.html` is a single-page shell with three pages, addressed with `?page=...`:

- **Home** (`index.html`): full-screen portal `[data-portal]` (outside `#main-content`, `js/portal.js`):
  name, local clock and date, five sub-site buttons, © line (plain text), Email / GitHub (bottom left),
  Music / About (bottom right). Its background is a random picture with light motion (`js/portal-bg.js`, loaded
  synchronously right after `[data-portal-scene]`): bright pictures 6:00-18:00 local time, dark ones otherwise; it changes
  only on reload (`?bg=<id>` forces one). Pictures live in `assets/backgrounds/` (`<id>.webp` landscape, `<id>-p.webp`
  portrait); author and licence are shown under the © line and must stay for CC BY / CC BY-SA pictures. Motion strength is the
  single constant `STRENGTH`. To add pictures, see the header of `js/portal-bg.js`.
  The former "Endless Valley" canvas scene (`js/endless-valley.js`, source in `../endless-valley`) is kept but no longer loaded.
  There is no startup loader any more.
- **About** (`?page=about`): a layer on top of the portal, not a separate document: `data-page` stays `home` and
  `:root[data-panel="about"]` shows `[data-portal-about]` (markup in `index.html`, styles in `pages/_portal-about.scss`,
  open / close / focus and sub-site links in `js/portal.js`). Frosted-glass blocks; use `div`, not `section` / `footer`
  (old global styles give those a white background). Its "更新" tab links to Activity; add a "统计" tab once that page exists
  (and put "统计" back into the "能看" list).
- **Activity** (`?page=activity`): update timeline; update detail `&update=...`. The site stats section was removed
  in 2026-12 and is waiting for a rebuild (recover `html/stats.html`, `js/stats.js`, `_stats.scss` from Git history).

The old About page (`html/about.html`) was removed in 2026-12 and replaced by the layer above.
Activity is loaded into `#main-content` by `js/main.js`; its controller is still called `js/about.js` (`window.AboutPage`)
and its styles keep the `.about-*` class names in `pages/_about.scss`.
Its top bar (`templates/site-shell.html`, `.site-bar`) has "← Ethan Xu" plus Music and appearance settings.
There is no sidebar or bottom navigation any more.

Old URLs are only redirects (head script of `index.html`): `?page=stats|update`, `?page=about&tab=stats|update`
→ Activity; `?page=notes` → Blog; `?page=life|anime|gallery` → Life / Shelf once live, home until then.
Do not add new links to them. The old Notes / Life / Gallery / Anime pages, home cards, search, calendar and
focus timer were removed in 2026-12 (recover them from Git history if a sub-site needs them).
`html/update.html` is the fragment mounted by Activity; `html/notes-detail.html` only redirects to Blog.
The stats data pipeline (`scripts/7-aggregate-stats.mjs`, `data/stats.json`, `data/site-meta.json`, `data/notes-index.json`,
the note copies under `content/` and the monthly GitHub Action) was removed in 2026-12 as well; notes live in Blog,
and a future stats page should read from the sub-sites.

The design direction is a calm, immersive portal for the main site and a card-based paper style for
Activity, with theme-color support, dark mode, and optimized page performance.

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
html/        Page HTML fragments loaded into index.html, plus standalone detail pages
js/          JavaScript files
scripts/     Build, data-generation and browser-check scripts (see scripts/README.md)
templates/   Shared shell / tool markup synced into the HTML documents
```

Generated files: `css/style.css`, `css/critical.css`, the inlined critical CSS and `?v=` asset
versions in `index.html`, `data/updates-index.json`, `js/endless-valley.js` (built in
`../endless-valley` with `node scripts/build.mjs --to-site`). Regenerate them with the
npm scripts (`npm run build`, `npm run build:critical`, `npm run inline:critical`, `npm run build:all`)
instead of editing them by hand.

---

## 4. Routing

All in-site navigation goes through the router in `js/main.js` (`window._loadPage(page, push, options)`),
which also guards against stale asynchronous page loads. Do not build a second router.

```text
Home      index.html
About     index.html?page=about
Activity  index.html?page=activity[&update=<file name of content/updates/*.md without .md>]
```

Page scripts must check that their DOM is still mounted before applying asynchronous results.

## 5. 版本号

- 本站当前版本在根目录 `version.json` 的 `version` 字段（大版本.小版本，例如 2.8）。
  小版本 = 本大版本以来改动网站本身的提交数；只改 `ignore` 里路径的提交（更新日志）不算，合并提交不算。
- **不要手改 version.json。** 每次 `git commit` 时 `.githooks/pre-commit` 会自动算好并一起提交
  （`npm install` 时会设置 `core.hooksPath`；新克隆没装依赖时手动运行 `node scripts/version.mjs --install`）。
  所以不要用 `--no-verify` 跳过钩子。
- 开新大版本由用户决定；用户说开时运行 `npm run release:major`，下一次提交就是 N.0。
- 合并冲突或 `--amend` 之后版本可能差 1：运行 `node scripts/version.mjs --sync` 重算（不管它，下次提交也会自动纠正）。
- 页面上的版本：动态页顶部「各站版本」卡片（`html/activity.html` + `js/about.js`），读主站的 `data/version.json`
  （Cloudflare Pages 不部署根目录的 `version.json`，`.githooks/pre-commit` 每次提交时复制一份到 `data/`），
  和 `window.y181Sites` 里 `live: true` 子站的 `<url>/version.json`。新子站上线时要提供带
  `Access-Control-Allow-Origin` 的 `/version.json`，否则卡片显示「暂时读不到」。
- `package.json` 里的 `version` 不是网站版本，不用管。
- `scripts/version.mjs` 在 Home、Blog、X-UI 三个仓库里是同一份，改的时候三处一起改。
