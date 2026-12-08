/* =============================================================
 * js/about.js —— Activity（网页动态）的页面控制器（沿用 About 时期的文件名与 AboutPage 接口）
 *
 * 状态全部来自 URL，由 main.js 的 _aboutUrl / _aboutParamsFromUrl 解析：
 *   activity  ?page=activity[&update=…]     html/activity.html：更新时间线
 *   update=…  单条更新详情（在更新区内与列表切换，标识即 content/updates/<标识>.md）
 * 更新时间线不在 activity.html 里复制标记：首次进入时取 html/update.html 的原骨架挂载，交给 js/update.js。
 * （About 页与站点统计分区已于 2026-12 删除；统计等待重构。）
 *
 * 生命周期：main.js 每次把骨架放进 #main-content 后调用 initAboutPage()。
 * 所有监听都绑定在本次挂载的 DOM 上（委托），离开页面随 DOM 一起销毁，不会叠加。
 * 异步结果晚到（已离开页面，或页面已被重新挂载）时直接丢弃。
 * ============================================================= */
(() => {
  "use strict";

  const TABS = ["activity"];
  const SOURCES = {
    update: { file: "html/update.html", selector: ".update-page" },
  };
  const SOURCE_NAMES = { update: "更新日志" };

  /* ---------- 挂载状态 ---------- */
  let root = null;
  let state = null;
  let mountId = 0;          // 每次挂载递增；异步回调据此判断结果是否过期
  let pending = {};         // 本次挂载中正在进行的分区挂载（tab → Promise）

  const isMounted = () => Boolean(root && root.isConnected);
  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];

  /* ---------- 小工具 ---------- */
  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function normalize(raw = {}) {
    const update = /^[\w.-]{1,120}$/.test(raw.update || "") ? raw.update : "";
    return { tab: "activity", update };
  }

  // 地址的解析与生成只在 main.js 一处（它在本控制器之前加载）
  const readUrl = () => window._aboutParamsFromUrl();
  const aboutUrl = (s) => window._aboutUrl(s);

  /* =============================================================
   * 路由：go 写地址（与当前一致时不写历史），apply 把状态落到 DOM
   * ============================================================= */
  function go(raw, { push = true } = {}) {
    if (!isMounted()) return;
    const next = normalize(raw);
    if (!canShow(next.tab)) {
      window._loadPage?.("activity", push, { about: next });
      return;
    }
    const url = aboutUrl(next);
    if (`index.html${window.location.search}` !== url) {
      const about = next.update ? { tab: next.tab, update: next.update } : { tab: next.tab };
      // 从列表打开详情时记下来源：「返回更新列表」直接后退，不叠加历史
      if (push && next.update && state && state.tab === "activity" && !state.update) about.fromList = true;
      const historyState = { page: "activity", about };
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

    // 动态页：更新时间线；打开单条更新时在同一区域显示详情
    const detail = Boolean(next.update);
    root.toggleAttribute("data-update-open", detail);
    if (prev && prev.update && !detail) closeUpdateOverlays();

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
   * 更新分区：按需取原页面骨架挂载（不复制标记）
   * ============================================================= */
  const fragments = new Map(); // file → Promise<HTML>，跨挂载复用

  function loadFragment(file, selector) {
    if (!fragments.has(file)) {
      const fetchHtml = window._fetchPageHtml(file);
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

      // 站内动态链接（最近变化等）：原地切换；修饰键保持默认行为
      const link = target.closest('a[href^="index.html?page=activity"]');
      if (link && !event.defaultPrevented && event.button === 0
        && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        const params = new URLSearchParams(link.getAttribute("href").split("?")[1]);
        go({ tab: "activity", update: params.get("update") || "" });
      }
    });
  }

  function initAboutPage() {
    const next = document.querySelector("[data-about-root]");
    if (!next || next.dataset.aboutBound === "1") return;

    // 骨架不完整（例如开发服务器截断了文件）时明确报错，而不是留下空白页面
    if (!TABS.some((tab) => next.querySelector(`[data-about-panel="${tab}"]`))) {
      console.error("动态页骨架不完整：没有找到 [data-about-panel]。请检查 html/activity.html 是否被完整加载。");
      return;
    }
    next.dataset.aboutBound = "1";
    root = next;
    state = null;
    mountId += 1;
    pending = {};
    bind();
    go(readUrl(), { push: false });
  }

  window.initAboutPage = initAboutPage;
  // getState：供 update.js 在异步详情落地前核对「当前仍是这条更新」
  const getState = () => (isMounted() && state ? { ...state } : null);
  window.AboutPage = { isMounted, canShow, go, syncFromUrl, closeUpdateDetail, getState };
})();
