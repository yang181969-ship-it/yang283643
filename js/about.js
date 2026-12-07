/* =============================================================
 * js/about.js —— About（系列介绍）与 Activity（网页动态）共用的页面控制器
 *
 * 状态全部来自 URL，由 main.js 的 _aboutUrl / _aboutParamsFromUrl 解析：
 *   overview  ?page=about                   html/about.html：整个网站系列的介绍、技术说明与声明
 *   activity  ?page=activity[&update=…]     html/activity.html：上方站点统计 + 下方更新时间线
 *   update=…  单条更新详情（在更新区内与列表切换，标识即 content/updates/<标识>.md）
 * 统计、更新不在 activity.html 里复制标记：首次进入时分别取 html/stats.html 与 html/update.html
 * 的原骨架挂载，交给 js/stats.js、js/update.js。
 *
 * 生命周期：main.js 每次把骨架放进 #main-content 后调用 initAboutPage()。
 * 所有监听都绑定在本次挂载的 DOM 上（委托），离开页面随 DOM 一起销毁，不会叠加。
 * 目标状态属于另一份骨架（About ↔ Activity）时交给 main.js 重新加载。
 * 异步结果晚到（已离开页面，或页面已被重新挂载）时直接丢弃。
 * ============================================================= */
(() => {
  "use strict";

  const TABS = ["overview", "activity"];
  const SOURCES = {
    stats: { file: "html/stats.html", selector: ".stats-page" },
    update: { file: "html/update.html", selector: ".update-page" },
  };
  const SOURCE_NAMES = { stats: "站点统计", update: "更新日志" };

  /* ---------- 挂载状态 ---------- */
  let root = null;
  let state = null;
  let mountId = 0;          // 每次挂载递增；异步回调据此判断结果是否过期
  let pending = {};         // 本次挂载中正在进行的分区挂载（tab → Promise）
  let overviewRendered = false;

  const isMounted = () => Boolean(root && root.isConnected);
  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];

  /* ---------- 小工具 ---------- */
  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function parseDate(value) {
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? { y: m[1], m: m[2], d: m[3], iso: m[0] } : null;
  }

  function normalize(raw = {}) {
    const tab = ["activity", "stats", "update"].includes(raw.tab) ? "activity" : "overview";
    const update = tab === "activity" && /^[\w.-]{1,120}$/.test(raw.update || "") ? raw.update : "";
    return update ? { tab, update } : { tab, update: "" };
  }

  function readUrl() {
    if (typeof window._aboutParamsFromUrl === "function") return window._aboutParamsFromUrl();
    const params = new URLSearchParams(window.location.search);
    return { tab: params.get("page") === "activity" ? "activity" : "overview", update: params.get("update") || "" };
  }

  function aboutUrl(s) {
    if (typeof window._aboutUrl === "function") return window._aboutUrl(s);
    if (s.tab !== "activity") return "index.html?page=about";
    const params = new URLSearchParams({ page: "activity" });
    if (s.update) params.set("update", s.update);
    return `index.html?${params}`;
  }

  /* =============================================================
   * 路由：go 写地址（与当前一致时不写历史），apply 把状态落到 DOM
   * ============================================================= */
  function go(raw, { push = true } = {}) {
    if (!isMounted()) return;
    const next = normalize(raw);
    if (!canShow(next.tab)) {
      window._loadPage?.(next.tab === "activity" ? "activity" : "about", push, { about: next });
      return;
    }
    const url = aboutUrl(next);
    if (`index.html${window.location.search}` !== url) {
      const about = next.update ? { tab: next.tab, update: next.update } : { tab: next.tab };
      // 从列表打开详情时记下来源：「返回更新列表」直接后退，不叠加历史
      if (push && next.update && state && state.tab === "activity" && !state.update) about.fromList = true;
      const historyState = { page: next.tab === "activity" ? "activity" : "about", about };
      // 新的历史记录 = 新的导航意图：作废 main.js 中尚未完成的跨页请求
      if (push) window._beginNavigation?.();
      if (push) history.pushState(historyState, "", url);
      else history.replaceState(historyState, "", url);
    }
    apply(next);
  }

  // 浏览器前进 / 后退：URL 是唯一状态来源（旧地址会被原位规范化）
  function syncFromUrl() {
    if (isMounted()) go(readUrl(), { push: false });
  }

  // 详情 → 列表。返回 false 表示当前不在详情，调用方可走默认行为（如 history.back）
  function closeUpdateDetail() {
    if (!isMounted() || !state || state.tab !== "activity" || !state.update) return false;
    if (history.state?.about?.fromList) history.back();
    else go({ tab: "activity" });
    return true;
  }

  function canShow(tab) {
    return isMounted() && Boolean(root.querySelector(`[data-about-panel="${tab}"]`));
  }

  function apply(next) {
    const prev = state;
    state = next;
    root.dataset.aboutCurrent = next.tab;
    if (typeof window._syncAboutTab === "function") window._syncAboutTab(next.tab);
    else document.documentElement.dataset.aboutSection = next.tab;

    if (next.tab === "overview") {
      renderOverview();
      return;
    }

    // 动态页：统计在上、更新在下，两块同时挂载；打开单条更新时只显示详情
    const detail = Boolean(next.update);
    root.toggleAttribute("data-update-open", detail);
    if (prev && prev.update && !detail) closeUpdateOverlays();

    mountPanel("stats").then((ok) => {
      if (!ok || !isMounted()) return;
      if (state.update) window.StatsPage?.pause();
      else window.StatsPage?.resume();
    });
    mountPanel("update").then((ok) => {
      if (!ok || !isMounted() || state.tab !== "activity") return;
      // 以完成时的最新状态为准（等待期间可能已切换详情或返回列表）
      if (state.update) window.openUpdateDetail?.(state.update);
      else window.closeUpdateDetail?.();
    });
  }

  // 离开更新分区时收起日历与筛选菜单（它们是浮层，留着会挡住其他分区）
  function closeUpdateOverlays() {
    const calendarTrigger = document.getElementById("update-calendar-trigger");
    if (calendarTrigger?.getAttribute("aria-expanded") === "true") calendarTrigger.click();
    const filter = document.getElementById("update-filter-toggle");
    if (filter?.getAttribute("aria-expanded") === "true") filter.click();
  }

  /* =============================================================
   * 统计 / 更新分区：按需取原页面骨架挂载（单一实现，不复制标记）
   * ============================================================= */
  const fragments = new Map(); // file → Promise<HTML>，跨挂载复用

  function loadFragment(file, selector) {
    if (!fragments.has(file)) {
      const fetchHtml = typeof window._fetchPageHtml === "function"
        ? window._fetchPageHtml(file)
        : Promise.reject(new Error("main.js 未就绪"));
      fragments.set(file, fetchHtml.then((html) => {
        const template = document.createElement("template");
        template.innerHTML = html;
        const node = template.content.querySelector(selector);
        if (!node) throw new Error(`${file} 中没有找到 ${selector}`);
        return node.outerHTML;
      }).catch((err) => {
        fragments.delete(file); // 失败不缓存，重试时重新请求
        throw err;
      }));
    }
    return fragments.get(file);
  }

  function mountPanel(tab) {
    const host = $(`[data-about-mount="${tab}"]`);
    if (!host) return Promise.resolve(false);
    if (pending[tab]) return pending[tab];
    if (host.dataset.mounted === "1") return Promise.resolve(true);

    const id = mountId;
    const { file, selector } = SOURCES[tab];
    host.setAttribute("aria-busy", "true");

    // 只有骨架挂上且组件初始化成功才算就绪（mounted="1"）；
    // 任何一步失败都留在「可重试」状态：显示重新加载按钮，下次进入该分区也会重新挂载
    pending[tab] = loadFragment(file, selector)
      .then(async (html) => {
        if (id !== mountId || !host.isConnected) return false;
        host.innerHTML = html;
        let ready = true;
        if (tab === "stats" && typeof window.initStatsPage === "function") {
          window.initStatsPage();
          // 骨架晚到时用户可能已经打开了单条更新：按此刻的状态决定动画
          if (state?.update) window.StatsPage?.pause();
        }
        if (tab === "update" && typeof window.initUpdatePage === "function") ready = await window.initUpdatePage();
        if (id !== mountId || !host.isConnected) return false;
        if (!ready) throw new Error(`${SOURCE_NAMES[tab]}初始化失败`);
        host.dataset.mounted = "1";
        host.removeAttribute("aria-busy");
        return true;
      })
      .catch((err) => {
        console.error(`About ${SOURCE_NAMES[tab]}加载失败：`, err);
        if (id !== mountId || !host.isConnected) return false;
        delete host.dataset.mounted;
        host.removeAttribute("aria-busy");
        host.innerHTML = `
          <div class="about-mount-state">
            <p>${esc(SOURCE_NAMES[tab])}加载失败，请检查网络后重试。</p>
            <button type="button" class="about-card__more" data-about-retry="${esc(tab)}">重新加载</button>
          </div>`;
        return false;
      })
      .finally(() => {
        if (id === mountId) delete pending[tab];
      });
    return pending[tab];
  }

  /* =============================================================
   * 概览：统计 / 更新两张入口卡（只放摘要，完整内容在各自分区）
   * ============================================================= */
  function renderOverview() {
    if (overviewRendered) return;
    overviewRendered = true;
    const id = mountId;
    const alive = () => id === mountId && isMounted();
    const slot = (name) => $(`[data-about-slot="${name}"]`);

    const loadMeta = typeof window.y181Json === "function"
      ? window.y181Json("data/site-meta.json")
      : fetch("data/site-meta.json", { cache: "no-cache" }).then((res) => res.json());
    const loadUpdates = typeof window.loadUpdatesIndex === "function"
      ? window.loadUpdatesIndex()
      : fetch("data/updates-index.json", { cache: "no-cache" }).then((res) => res.json());

    Promise.all([loadMeta.catch(() => null), loadUpdates.catch(() => null)]).then(([meta, updates]) => {
      if (!alive()) return;
      if (!meta || !Array.isArray(updates)) overviewRendered = false; // 有数据没取到：下次进入概览再试
      const list = Array.isArray(updates)
        ? [...updates].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
        : null;

      slot("stats").innerHTML = meta
        ? renderStatsEntry(meta, list)
        : `<p class="about-entry__empty">统计数据暂不可用，可以直接打开统计分区查看。</p>`;
      slot("update").innerHTML = list && list.length
        ? renderUpdateEntry(list)
        : `<p class="about-entry__empty">${list ? "还没有更新记录。" : "更新日志暂不可用，可以直接打开更新分区查看。"}</p>`;
    });
  }

  function renderStatsEntry(meta, updates) {
    // 与主页「站点速览」、统计分区共用 main.js 的 y181SiteDays(访客本地日历日)
    const days = (typeof window.y181SiteDays === "function" ? window.y181SiteDays(meta.siteBirthday) : null) ?? "--";
    const metrics = [
      ["笔记", meta.totals?.notes],
      ["内容总数", meta.totalContent],
      ["建站天数", days],
      ["累计更新", updates ? updates.length : meta.totals?.updates],
    ];
    return `
      <dl class="about-entry__metrics">
        ${metrics.map(([label, value]) => `
          <div><dt>${esc(label)}</dt><dd>${esc(value ?? "--")}</dd></div>`).join("")}
      </dl>`;
  }

  function renderUpdateEntry(list) {
    const latest = parseDate(list[0].date);
    const recent = list.slice(0, 2);
    const token = (item) => String(item.file || "").split("/").pop().replace(/\.md$/i, "");
    return `
      <p class="about-entry__lead">
        最近更新 <time datetime="${esc(latest?.iso || "")}">${esc(latest ? `${latest.y}.${latest.m}.${latest.d}` : "--")}</time>
        <span aria-hidden="true">·</span> 共 ${esc(list.length)} 条
      </p>
      <ul class="about-entry__list">
        ${recent.map((item) => {
          const date = parseDate(item.date);
          return `
            <li>
              <a href="${esc(aboutUrl({ tab: "activity", update: token(item) }))}">
                <time>${esc(date ? `${date.m}-${date.d}` : "--")}</time>
                <span>${esc(item.title || "未命名更新")}</span>
              </a>
            </li>`;
        }).join("")}
      </ul>`;
  }

  /* =============================================================
   * 事件（委托在本次挂载的根节点上）
   * ============================================================= */
  function bind() {
    root.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const retry = target.closest("[data-about-retry]");
      if (retry) {
        const host = retry.closest("[data-about-mount]");
        if (host) host.innerHTML = `<p class="about-mount-state">正在重新加载…</p>`;
        apply(state);
        return;
      }

      // 站内 About / 动态链接（概览入口卡、最近变化等）：原地切换；修饰键保持默认行为
      const link = target.closest('a[href^="index.html?page=about"], a[href^="index.html?page=activity"]');
      if (link && !event.defaultPrevented && event.button === 0
        && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        const params = new URLSearchParams(link.getAttribute("href").split("?")[1]);
        go({ tab: params.get("page") === "activity" ? "activity" : "overview", update: params.get("update") || "" });
      }
    });
  }

  function initAboutPage() {
    const next = document.querySelector("[data-about-root]");
    if (!next || next.dataset.aboutBound === "1") return;

    // 骨架不完整（例如开发服务器截断了文件）时明确报错，而不是留下空白页面
    if (!TABS.some((tab) => next.querySelector(`[data-about-panel="${tab}"]`))) {
      console.error("About / 动态页骨架不完整：没有找到 [data-about-panel]。请检查 html/about.html、html/activity.html 是否被完整加载。");
      return;
    }
    next.dataset.aboutBound = "1";
    root = next;
    state = null;
    mountId += 1;
    pending = {};
    overviewRendered = false;
    bind();
    go(readUrl(), { push: false });
  }

  window.initAboutPage = initAboutPage;
  // getState：供 update.js 在异步详情落地前核对「当前仍是这条更新」
  const getState = () => (isMounted() && state ? { ...state } : null);
  window.AboutPage = { isMounted, canShow, go, syncFromUrl, closeUpdateDetail, getState };
})();
