/* =============================================================
 * js/update.js —— 更新页（?page=activity），主页上的一层
 *
 * 左边按网站筛选，右边是时间线；点开一篇在同一处显示正文，返回时回到原来的滚动位置。
 * - 地址和历史在 js/main.js（_activityUrl / _activityParams / _loadPage），这里监听 y181:pagechange 按地址显示。
 * - 打开、关闭、焦点在 js/portal.js；样式在 pages/_portal-updates.scss。
 * - 列表数据 data/updates-index.json 由 npm run aggregate:updates 从 content/updates/*.md 生成，顺序也在那里排好。
 * - 各站当前版本读各自的 version.json，读不到就用日志里写到的最新版本。
 * ============================================================= */
(() => {
  "use strict";

  const portal = document.querySelector("[data-portal]");
  const panel = portal?.querySelector('[data-portal-panel="activity"]');
  if (!panel) return;

  const root = document.documentElement;
  const sitesEl = panel.querySelector("[data-updates-sites]");
  const main = panel.querySelector("[data-updates-main]");

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  const SITES = [
    { id: "", name: "全部" },
    { id: "home", name: "主站", src: "data/version.json" },
    { id: "blog", name: "Blog" },
    { id: "ledger", name: "Ledger" },
    { id: "series", name: "1.0 → 2.0" },
    { id: "v1", name: "1.0" },
  ];
  for (const s of SITES) if (window.y181Sites[s.id]) s.src = `${window.y181Sites[s.id].url}/version.json`;
  const nameOf = (id) => SITES.find((s) => s.id === id)?.name || "";
  const url = (site, update) => window._activityUrl({ site, update });
  const tokenOf = (item) => item.file.split("/").pop().replace(/\.md$/, "");

  let items = null, shown = false, request = 0, listKey = null, opened = "";
  const scrolls = new Map(); // 每个分类的列表滚动位置

  /* ---------- 左边：分类 ---------- */
  const shortDate = (d) => (d || "").slice(5);
  function renderSites(site) {
    const hadFocus = sitesEl.contains(document.activeElement);
    sitesEl.innerHTML = SITES.map((s) => {
      const count = s.id ? items.filter((i) => i.site === s.id).length : items.length;
      const now = s.version ? `<span class="portal-updates__now">${esc(s.version)}<small>${esc(shortDate(s.date))}</small></span>` : "<span></span>";
      return `<a href="${esc(url(s.id))}"${s.id === site ? ' aria-current="true"' : ""}><span>${esc(s.name)}</span>${now}<span class="portal-updates__count">${count}<i> 篇</i></span></a>`;
    }).join("");
    // 手机上分类是横着滑的，让选中的那个露出来
    const on = sitesEl.querySelector("[aria-current]");
    if (hadFocus) on?.focus({ preventScroll: true });
    if (on && sitesEl.scrollWidth > sitesEl.clientWidth) sitesEl.scrollLeft = on.offsetLeft - (sitesEl.clientWidth - on.offsetWidth) / 2;
  }

  // 当前版本：先用日志里写到的最新版本，再换成各站 version.json 里的
  function loadVersions() {
    for (const s of SITES) {
      const latest = items.find((i) => i.site === s.id && i.version);
      if (!latest) continue;
      s.version = latest.version.split("–").pop();
      s.date = latest.date;
      fetch(s.src, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((v) => {
        if (!v?.version) return;
        Object.assign(s, v);
        if (shown) renderSites(window._activityParams().site || "");
      }).catch(() => {});
    }
  }

  /* ---------- 右边：时间线 ---------- */
  // NEW 只给每个站 7 天内的最新一篇，不然刚上线时一整屏都是 NEW
  const NEW_DAYS = 7;
  const isNew = (item) => item.version
    && Date.now() - new Date(`${item.date}T00:00:00`) <= NEW_DAYS * 86400000
    && items.find((i) => i.site === item.site) === item;

  function listHtml(site) {
    let month = "", html = "";
    for (const item of items.filter((i) => !site || i.site === site)) {
      const [y, m, d] = item.date.split("-");
      if (month !== `${y}-${m}`) {
        if (month) html += "</ol>";
        month = `${y}-${m}`;
        html += `<h2 class="portal-updates__month">${y} 年 ${Number(m)} 月</h2><ol class="portal-updates__list">`;
      }
      const tag = item.site === "series" || item.site === "v1" ? nameOf(item.site) : `${nameOf(item.site)}<b>${esc(item.version)}</b>`;
      html += `<li><a class="portal-updates__item${item.site === "series" ? " is-milestone" : ""}" href="${esc(url(site, tokenOf(item)))}">
        <time datetime="${item.date}">${m}-${d}</time>
        <span class="portal-updates__text">
          <strong>${isNew(item) ? "<em>NEW</em>" : ""}${esc(item.title)}</strong>
          <span class="portal-updates__summary">${esc(item.summary)}</span>
        </span>
        <span class="portal-updates__tag">${tag}</span>
      </a></li>`;
    }
    return `${html}</ol>`;
  }

  /* ---------- 右边：正文 ---------- */
  const longDate = (d) => d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1 年 $2 月 $3 日");

  // 去掉标题和 @ 开头的字段，只留正文；同一篇只取一次
  const contents = new Map();
  function loadContent(file) {
    if (!contents.has(file)) {
      contents.set(file, fetch(file).then((res) => {
        if (!res.ok) throw new Error(`加载失败：${file}`);
        return res.text();
      }).then((md) => md.replace(/^\uFEFF?# .*$/m, "").replace(/^@\w+:.*$/gm, "").trim()).catch((error) => {
        contents.delete(file);
        throw error;
      }));
    }
    return contents.get(file);
  }

  const BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';

  async function renderDetail(token, site, mine) {
    const item = items.find((i) => tokenOf(i) === token);
    const back = `<a class="portal-updates__back" href="${esc(url(site))}" data-updates-back>${BACK}返回${site ? ` ${esc(nameOf(site))} ` : ""}更新列表</a>`;
    let body;
    if (!item) body = "<p>没有找到这篇更新，它可能改过名字。</p>";
    else {
      try {
        const content = await loadContent(item.file);
        const tag = [nameOf(item.site), item.version].filter(Boolean).join(" ");
        body = `<h2 class="portal-updates__title" tabindex="-1">${esc(item.title)}</h2>
          <p class="portal-updates__meta"><time datetime="${item.date}">${esc(longDate(item.date))}</time><span>${esc(tag)}</span></p>
          <div class="portal-updates__body">${renderMarkdown(content)}</div>`;
      } catch (error) {
        console.error(error);
        body = "<p>这篇更新没有加载出来，刷新再试一次。</p>";
      }
    }
    if (mine !== request) return;
    main.innerHTML = `<article class="portal-about__block portal-updates__article">${back}${body}</article>`;
    panel.scrollTop = 0;
    main.querySelector(".portal-updates__title")?.focus({ preventScroll: true });
  }

  /* ---------- 正文的 Markdown ----------
   * 支持：# ## ### 标题、段落、- 列表、---、代码块、表格、独占一行的图片、`代码`、**粗体**
   * ------------------------------------ */
  function renderMarkdown(md) {
    const text = String(md || "").replace(/\r\n?/g, "\n").trim();
    if (!text) return "";

    const lines = text.split("\n");
    const html = [];

    let paragraphBuffer = [];
    let listBuffer = [];
    let inCodeBlock = false;
    let codeBuffer = [];
    let tableBuffer = [];
    let inTable = false;

    function flushParagraph() {
      if (!paragraphBuffer.length) return;
      html.push(`<p>${paragraphBuffer.map(inlineFormat).join("<br>")}</p>`);
      paragraphBuffer = [];
    }
    function flushList() {
      if (!listBuffer.length) return;
      html.push(
        "<ul>" +
        listBuffer.map((i) => `<li>${inlineFormat(i)}</li>`).join("") +
        "</ul>"
      );
      listBuffer = [];
    }
    function flushCodeBlock() {
      if (!codeBuffer.length) return;
      html.push(`<pre><code>${esc(codeBuffer.join("\n"))}</code></pre>`);
      codeBuffer = [];
    }
    function flushTable() {
      if (!tableBuffer.length) return;
      const rows = tableBuffer
        .map((l) => l.trim().replace(/^\|/, "").replace(/\|$/, ""))
        .filter(Boolean);
      if (rows.length >= 2) {
        const headers = rows[0].split("|").map((c) => c.trim());
        const bodyRows = rows.slice(2).map((r) => r.split("|").map((c) => c.trim()));
        const thead =
          "<thead><tr>" +
          headers.map((h) => `<th>${inlineFormat(h)}</th>`).join("") +
          "</tr></thead>";
        const tbody =
          "<tbody>" +
          bodyRows
            .map((r) => "<tr>" + r.map((c) => `<td>${inlineFormat(c)}</td>`).join("") + "</tr>")
            .join("") +
          "</tbody>";
        html.push(`<div class="portal-updates__table"><table>${thead}${tbody}</table></div>`);
      }
      tableBuffer = [];
    }

    function renderStandaloneImage(raw) {
      const match = raw.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+["']([^"']*)["'])?\)$/);
      if (!match) return "";

      const alt = match[1].trim();
      const src = match[2].trim();
      const title = (match[3] || "").trim();
      if (!src) return "";

      const titleAttr = title ? ` title="${esc(title)}"` : "";
      const caption = alt ? `<figcaption>${inlineFormat(alt)}</figcaption>` : "";

      return `
        <figure>
          <button type="button" class="portal-updates__zoom" aria-label="放大图片：${esc(alt)}">
            <img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async"${titleAttr}>
          </button>
          ${caption}
        </figure>
      `;
    }

    function inlineFormat(raw) {
      let s = esc(raw);
      s = s.replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`);
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      return s;
    }

    for (const rawLine of lines) {
      const line = rawLine.trim();

      if (line.startsWith("```")) {
        flushParagraph();
        flushList();
        flushTable();
        inTable = false;
        inCodeBlock = inCodeBlock ? (flushCodeBlock(), false) : true;
        continue;
      }
      if (inCodeBlock) {
        codeBuffer.push(rawLine);
        continue;
      }

      if (line.startsWith("|")) {
        if (!inTable) {
          flushParagraph();
          flushList();
          inTable = true;
        }
        tableBuffer.push(line);
        continue;
      } else if (inTable) {
        flushTable();
        inTable = false;
      }

      if (!line) {
        flushParagraph();
        flushList();
        continue;
      }

      const standaloneImage = renderStandaloneImage(line);
      if (standaloneImage) {
        flushParagraph();
        flushList();
        html.push(standaloneImage);
        continue;
      }

      if (line.startsWith("### ")) { flushParagraph(); flushList(); html.push(`<h3>${inlineFormat(line.slice(4))}</h3>`); continue; }
      if (line.startsWith("## "))  { flushParagraph(); flushList(); html.push(`<h2>${inlineFormat(line.slice(3))}</h2>`); continue; }
      if (line.startsWith("# "))   { flushParagraph(); flushList(); html.push(`<h1>${inlineFormat(line.slice(2))}</h1>`); continue; }

      if (line === "---" || line === "***") {
        flushParagraph(); flushList();
        html.push(`<hr>`);
        continue;
      }

      if (line.startsWith("- ") || line.startsWith("* ")) {
        flushParagraph();
        listBuffer.push(line.slice(2));
        continue;
      }

      paragraphBuffer.push(rawLine);
    }

    flushParagraph();
    flushList();
    flushCodeBlock();
    flushTable();
    return html.join("\n");
  }

  /* ---------- 图片放大 ---------- */
  const viewer = document.createElement("dialog");
  viewer.className = "portal-updates__viewer";
  viewer.setAttribute("aria-label", "放大的图片");
  viewer.addEventListener("click", () => viewer.close());
  document.body.append(viewer);

  /* ---------- 左边的名字和标签跟关于页停在同一处，切标签时不跳 ---------- */
  const about = portal.querySelector('[data-portal-panel="about"]');
  function alignLeft() {
    if (!shown) return;
    const left = panel.querySelector(".portal-about__left");
    // 用 offsetTop：不受入场动画的位移影响
    about.style.cssText = "display:grid;visibility:hidden";
    const name = about.querySelector(".portal-about__name");
    const top = name.offsetTop;
    about.style.cssText = "";
    left.style.setProperty("--left-top", "0px");
    const last = left.lastElementChild;
    const start = left.firstElementChild.offsetTop;
    const spare = left.clientHeight - (last.offsetTop + last.offsetHeight - start);
    left.style.setProperty("--left-top", `${Math.max(0, Math.min(top - parseFloat(getComputedStyle(panel).paddingTop), spare))}px`);
  }
  window.addEventListener("resize", alignLeft);

  /* ---------- 按地址显示 ---------- */
  let indexPromise = null;
  function loadIndex() {
    indexPromise ||= fetch("data/updates-index.json", { cache: "no-cache" }).then((res) => {
      if (!res.ok) throw new Error(`更新日志索引加载失败：${res.status}`);
      return res.json();
    }).catch((error) => { indexPromise = null; throw error; });
    return indexPromise;
  }

  async function sync() {
    const show = root.dataset.panel === "activity";
    const mine = ++request;
    if (viewer.open) viewer.close();
    const entering = show && !shown;
    shown = show;
    if (!show) return;
    if (entering) { scrolls.clear(); listKey = null; }
    if (!items) {
      let list;
      try { list = await loadIndex(); } catch (error) {
        console.error(error);
        if (mine === request) main.innerHTML = '<div class="portal-about__block"><p>更新日志没有加载出来，刷新再试一次。</p></div>';
        return;
      }
      if (!items) { items = list; loadVersions(); }
      if (mine !== request) return;
    }
    const { update = "", site = "" } = window._activityParams();
    renderSites(site);
    alignLeft();
    if (update) { listKey = null; return renderDetail(update, site, mine); }
    if (listKey === site) return;
    main.innerHTML = listHtml(site);
    listKey = site;
    panel.scrollTop = scrolls.get(site) || 0;
    // 从正文回来，焦点落回刚才那一篇
    const last = opened ? main.querySelector(`[href$="update=${CSS.escape(opened)}"]`) : null;
    if (last) last.focus({ preventScroll: true });
    else if (document.activeElement === document.body) panel.focus({ preventScroll: true });
    opened = "";
  }

  main.addEventListener("click", (event) => {
    const item = event.target.closest(".portal-updates__item");
    if (item) { scrolls.set(window._activityParams().site || "", panel.scrollTop); opened = new URL(item.href).searchParams.get("update"); }
    const zoom = event.target.closest(".portal-updates__zoom");
    if (zoom) { viewer.replaceChildren(zoom.querySelector("img").cloneNode()); viewer.showModal(); }
  });
  sitesEl.addEventListener("click", () => scrolls.clear()); // 换分类从头看起

  function backToList() {
    if (history.state?.fromList) history.back();
    else window._loadPage("activity", true, { site: window._activityParams().site });
  }
  panel.addEventListener("click", (event) => {
    if (!event.target.closest("[data-updates-back]") || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    backToList();
  });
  // 看正文时 Esc 先回列表；在捕获阶段处理，赶在 js/portal.js 关闭整层之前
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !shown || document.querySelector("dialog[open]") || !window._activityParams().update) return;
    event.preventDefault();
    backToList();
  }, true);

  window.addEventListener("y181:pagechange", sync);
})();
