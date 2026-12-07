(() => {
  const loader = document.getElementById("site-loader");
  if (!loader) return;

  const MIN_SHOW_TIME = 450;
  const MAX_SHOW_TIME = 1800;
  const FADE_REMOVE_DELAY = 480;
  const startTime = Date.now();

  let hidden = false;

  function hideLoader() {
    if (hidden) return;
    hidden = true;

    const elapsed = Date.now() - startTime;
    const delay = Math.max(0, MIN_SHOW_TIME - elapsed);

    window.setTimeout(() => {
      loader.classList.add("is-hidden");

      window.setTimeout(() => {
        if (loader.parentNode) {
          loader.parentNode.removeChild(loader);
        }
      }, FADE_REMOVE_DELAY);
    }, delay);
  }

  if (document.readyState === "complete") {
    hideLoader();
  } else {
    window.addEventListener("load", hideLoader, { once: true });
  }

  window.setTimeout(hideLoader, MAX_SHOW_TIME);
})();

/* ===== 共享 JSON 读取：同一会话内同一地址只请求一次（About 概览 / 统计分区共用） ===== */
(() => {
  const cache = new Map();
  window.y181Json = function (url) {
    if (!cache.has(url)) {
      cache.set(url, fetch(url, { cache: "no-cache" })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`${url} ${res.status}`))))
        .catch((err) => {
          cache.delete(url); // 失败不缓存，下次再试
          throw err;
        }));
    }
    return cache.get(url);
  };
})();

/* ===== 建站天数：主页「站点速览」、About 概览、About 统计共用 =====
 * 口径：按访客本地日历日期，计算建站日到今天经过的自然日数（至少 1 天），数字在本地零点切换。
 * 两个日期都先折算成「本地年月日」的日序号再相减，不用毫秒差除以 86400000，
 * 夏令时切换日（23 / 25 小时）也不会多算或少算一天。 */
(() => {
  const dayNumber = (year, monthIndex, day) => Math.floor(Date.UTC(year, monthIndex, day) / 86400000);
  window.y181SiteDays = function (birthday, now = new Date()) {
    const match = String(birthday || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    const today = dayNumber(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(1, today - dayNumber(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  };
})();

document.addEventListener("DOMContentLoaded", () => {
  const main = document.getElementById("main-content");

  // 独立页面（notes-detail.html、stats.html）跳过 SPA 路由逻辑
  if (document.body.dataset.standalone === "true") return;

  if (!main) return;

  /* -----------------------------------------------------------
   * 主站只有三页：
   *   home      全屏门户（标记在 #main-content 之外的 [data-portal]，不随切页重建）
   *   about     系列介绍           index.html?page=about
   *   activity  网页动态（统计 + 更新） index.html?page=activity[&update=<标识>]
   * 旧地址（notes / life / anime / gallery / stats / update / about&tab=…）
   * 已由 index.html 头部脚本在其他脚本运行前规范化或跳转到子站。
   *
   * about 与 activity 共用 js/about.js 这一个页面控制器（AboutPage），
   * 状态 { tab: "overview" | "activity", update }：overview 对应 about，activity 对应 activity。
   * ----------------------------------------------------------- */
  let homeContent = null;          // 主页 #main-content 骨架（门户本身不在里面）
  let homeContentPromise = null;

  function stripInjectedDevServerScripts(html) {
    return html.replace(/<!-- Code injected by live-server -->\s*<script\b[\s\S]*?<\/script>/gi, "");
  }

  async function getHomeContent() {
    if (homeContent !== null) return homeContent;
    if (homeContentPromise) return homeContentPromise;

    homeContentPromise = fetch("index.html")
      .then(res => res.text())
      .then(html => {
        const doc = new DOMParser().parseFromString(stripInjectedDevServerScripts(html), "text/html");
        const originalMain = doc.querySelector("#main-content");
        homeContent = originalMain ? originalMain.innerHTML : "";
        return homeContent;
      })
      .catch(err => {
        console.error("加载主页骨架失败：", err);
        homeContent = "";
        return "";
      });

    return homeContentPromise;
  }

  // 片段缓存：按文件缓存 #main-content 的内容（动态页的统计 / 更新也从这里取原页面骨架）
  const pageCache = new Map();

  async function fetchPageHtml(file) {
    if (pageCache.has(file)) return pageCache.get(file);
    const res = await fetch(file);
    if (!res.ok) throw new Error(`无法加载 ${file}`);
    const html = stripInjectedDevServerScripts(await res.text());
    const doc = new DOMParser().parseFromString(html, "text/html");
    const newMain = doc.querySelector("#main-content");
    if (!newMain) throw new Error(`${file} 中没有找到 #main-content`);
    pageCache.set(file, newMain.innerHTML);
    return newMain.innerHTML;
  }
  window._fetchPageHtml = fetchPageHtml;

  const pageMap = {
    home: null,
    about: "html/about.html",
    activity: "html/activity.html",
  };
  const INFO_PAGES = ["about", "activity"];
  const isInfoPage = (page) => INFO_PAGES.includes(page);

  // 旧的统计 / 更新入口（站内残留调用，如 stats.js 的「最近变化」）一律落到动态页
  const legacyRoutes = { stats: "activity", update: "activity" };

  function canonicalPage(page) {
    if (Object.prototype.hasOwnProperty.call(legacyRoutes, page)) return legacyRoutes[page];
    return page;
  }

  /* ---------- about / activity 的状态与地址 ---------- */
  function normalizeAbout(raw = {}) {
    const tab = ["activity", "stats", "update"].includes(raw.tab) ? "activity" : "overview";
    const update = tab === "activity" && /^[\w.-]{1,120}$/.test(raw.update || "") ? raw.update : "";
    return update ? { tab, update } : { tab };
  }

  function aboutPageOf(about) {
    return normalizeAbout(about).tab === "activity" ? "activity" : "about";
  }

  function aboutParamsFrom(search) {
    const params = new URLSearchParams(search);
    const page = canonicalPage(params.get("page") || "home");
    return normalizeAbout({ tab: page === "activity" ? "activity" : "overview", update: params.get("update") || "" });
  }

  function aboutParamsFromUrl() {
    return aboutParamsFrom(window.location.search);
  }

  function aboutUrl(about = {}) {
    const next = normalizeAbout(about);
    if (next.tab === "overview") return "index.html?page=about";
    const params = new URLSearchParams({ page: "activity" });
    if (next.update) params.set("update", next.update);
    return `index.html?${params.toString()}`;
  }
  window._aboutUrl = aboutUrl;
  window._aboutParamsFromUrl = aboutParamsFromUrl;
  // 兼容 about.js 旧接口：分区切换时同步 data-about-section（CSS 读取）
  window._syncAboutTab = (tab) => {
    document.documentElement.dataset.aboutSection = normalizeAbout({ tab }).tab;
  };

  function getPageFromHref(href) {
    if (!href) return null;
    if (href === "index.html" || href === "./" || href === "/") return "home";
    if (href.startsWith("index.html?")) {
      return canonicalPage(new URLSearchParams(href.split("?")[1]).get("page") || "home");
    }
    return null;
  }

  function getCurrentPageFromUrl() {
    return canonicalPage(new URLSearchParams(window.location.search).get("page") || "home");
  }

  function syncCurrentPage(page) {
    const current = canonicalPage(page || getCurrentPageFromUrl());
    document.documentElement.dataset.page = current;
    if (document.body) document.body.dataset.page = current;
    window.dispatchEvent(new CustomEvent("y181:pagechange", {
      detail: { page: current }
    }));
  }

  function setUrl(page, push = true, options = {}) {
    let url = "index.html";
    let state = { page };
    if (isInfoPage(page)) {
      const about = normalizeAbout(options.about || (options.preserveAbout ? aboutParamsFromUrl() : { tab: page === "activity" ? "activity" : "overview" }));
      url = aboutUrl(about);
      state = { page, about };
    } else if (page !== "home") {
      url = `index.html?page=${page}`;
    }
    if (push) history.pushState(state, "", url);
    else history.replaceState(state, "", url);
  }

  function initAboutDeclarationModal() {
    const openBtn = document.querySelector("[data-open-declaration]");
    const modal = document.querySelector("[data-declaration-modal]");
    if (!openBtn || !modal || openBtn.dataset.declarationBound === "1") return;

    const closeBtns = modal.querySelectorAll("[data-close-declaration]");
    const closeBtn = modal.querySelector(".about-declaration-modal__close");
    let previousActiveElement = null;

    function openModal() {
      previousActiveElement = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
      modal.hidden = false;
      document.documentElement.classList.add("is-modal-open");
      requestAnimationFrame(() => closeBtn?.focus({ preventScroll: true }));
    }

    function closeModal() {
      if (modal.hidden) return;
      modal.hidden = true;
      document.documentElement.classList.remove("is-modal-open");

      if (previousActiveElement && document.contains(previousActiveElement)) {
        previousActiveElement.focus({ preventScroll: true });
      }
    }

    openBtn.dataset.declarationBound = "1";
    openBtn.addEventListener("click", openModal);
    closeBtns.forEach((btn) => {
      btn.addEventListener("click", closeModal);
    });

    if (!window.__aboutDeclarationEscBound) {
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        const activeModal = document.querySelector("[data-declaration-modal]");
        if (!activeModal || activeModal.hidden) return;
        activeModal.querySelector("[data-close-declaration]")?.click();
      });
      window.__aboutDeclarationEscBound = true;
    }
  }

  function runPageInit(page) {
    if (isInfoPage(page)) {
      initAboutDeclarationModal();
      if (typeof window.initAboutPage === "function") window.initAboutPage();
    }
  }

  function resetScroll() {
    document.querySelector(".page-card")?.scrollTo(0, 0);
    document.querySelector(".layout")?.scrollTo(0, 0);
  }

  function afterPageLoad(page, push, options = {}, request = routeRequest) {
    syncCurrentPage(page);
    setUrl(page, push, options);
    if (push) resetScroll();
    requestAnimationFrame(() => {
      // 下一帧前已有新的导航：不再初始化这个页面（否则它会按新地址改写 URL）
      if (request !== routeRequest) return;
      runPageInit(page);
    });
  }

  function setLoading(isLoading) {
    main.style.opacity = isLoading ? "0.4" : "1";
    main.style.pointerEvents = isLoading ? "none" : "";
  }

  /* -----------------------------------------------------------
   * 导航令牌：每个用户导航意图（链接点击、浏览器前进后退、
   * About / 动态页内部写入新历史记录）都会领取新令牌。
   * 尚未完成的跨页请求在落地前核对令牌，过期则直接丢弃。
   * ----------------------------------------------------------- */
  let routeRequest = 0;
  function beginNavigation() {
    routeRequest += 1;
    setLoading(false);
    return routeRequest;
  }
  window._beginNavigation = beginNavigation;

  async function loadPage(page, push = true, options = {}) {
    const request = beginNavigation();
    if (Object.prototype.hasOwnProperty.call(legacyRoutes, page)) {
      const update = page === "update" && options.preserveUpdate
        ? new URLSearchParams(window.location.search).get("update") || ""
        : "";
      options = { ...options, about: { tab: "activity", update } };
      page = "activity";
    }
    // about 与 activity 由同一份状态决定落到哪个骨架
    if (isInfoPage(page)) {
      const about = normalizeAbout(options.about || (options.preserveAbout ? aboutParamsFromUrl() : { tab: page === "activity" ? "activity" : "overview" }));
      options = { ...options, about };
      page = aboutPageOf(about);
      document.documentElement.dataset.aboutSection = about.tab;
      // 已挂载的就是这个骨架：只切换状态（动态页内打开 / 关闭单条更新），不重新加载
      if (window.AboutPage?.isMounted() && window.AboutPage.canShow?.(about.tab)) {
        syncCurrentPage(page);
        window.AboutPage.go(about, { push });
        return;
      }
    }
    // 未知或已退役的路由统一 replace 回主页，涵盖旧历史记录与站内调用。
    if (!Object.prototype.hasOwnProperty.call(pageMap, page)) {
      page = "home";
      push = false;
      options = {};
    }
    document.documentElement.classList.remove("is-modal-open");

    if (page === "home") {
      const html = await getHomeContent();
      if (request !== routeRequest) return;
      main.innerHTML = html;
      afterPageLoad("home", push, options, request);
      return;
    }

    const file = pageMap[page];
    if (pageCache.has(file)) {
      main.innerHTML = pageCache.get(file);
      afterPageLoad(page, push, options, request);
      return;
    }

    setLoading(true);

    try {
      const content = await fetchPageHtml(file);
      if (request !== routeRequest) return;
      main.innerHTML = content;
      afterPageLoad(page, push, options, request);
    } catch (err) {
      if (request !== routeRequest) return;
      console.error("页面切换失败：", err);
      main.innerHTML = `<div style="padding:40px;text-align:center;color:#ef4444;">
        <p>页面加载失败，请刷新后重试。</p>
      </div>`;
    } finally {
      if (request === routeRequest) setLoading(false);
    }
  }

  window._loadPage = loadPage;

  // 站内链接（门户、页面工具栏、About 正文……）统一走路由；修饰键、新窗口、已被处理的点击保持默认行为
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const href = link.getAttribute("href");
    const page = getPageFromHref(href);
    if (!page || !Object.prototype.hasOwnProperty.call(pageMap, page)) return;
    event.preventDefault();
    const options = isInfoPage(page) ? { about: aboutParamsFrom(href.split("?")[1] || "") } : {};
    // 已经在目标地址：不追加历史
    if (href === `index.html${window.location.search}` || (page === "home" && getCurrentPageFromUrl() === "home")) return;
    loadPage(page, true, options);
  });

  window.addEventListener("popstate", (e) => {
    const state = e.state || {};
    // 前进 / 后退本身就是新的导航意图：先作废尚未完成的跨页请求
    beginNavigation();

    const page = canonicalPage(state.page || getCurrentPageFromUrl());

    if (isInfoPage(page)) {
      const about = aboutParamsFromUrl();
      document.documentElement.dataset.aboutSection = about.tab;
      if (window.AboutPage?.isMounted() && window.AboutPage.canShow?.(about.tab)) {
        syncCurrentPage(page);
        window.AboutPage.syncFromUrl();
      } else {
        loadPage(page, false, { preserveAbout: true });
      }
      return;
    }

    loadPage(page, false);
  });

  const initialParams = new URLSearchParams(window.location.search);
  const initialPage = getCurrentPageFromUrl();
  if (isInfoPage(initialPage)) {
    document.documentElement.dataset.aboutSection = aboutParamsFromUrl().tab;
  }
  syncCurrentPage(initialPage);

  if (initialPage !== "home") {
    // 在替换 DOM 之前先把原始主页骨架缓存下来
    if (homeContent === null && main.querySelector(".home-page")) {
      homeContent = main.innerHTML;
    }
    loadPage(initialPage, false, {
      preserveUpdate: initialParams.has("update"),
      preserveAbout: isInfoPage(initialPage),
    });
  } else {
    if (homeContent === null) {
      homeContent = main.innerHTML;
    }
    // 门户自身的调试参数（如以后背景引擎的 ?debug=1）保留在地址里
    history.replaceState({ page: "home" }, "", `index.html${initialParams.has("page") ? "" : window.location.search}`);
  }
});

/* ===== 浮动按钮：返回顶部 + 返回上一页 ===== */
function initFloatingBtns() {
  const topBtn  = document.getElementById("back-to-top");
  const prevBtn = document.getElementById("back-to-prev");
  const mobileQuery = window.matchMedia("(max-width: 900px)");
  let scrollContainer = null;

  function getScrollContainer() {
    const layout = document.querySelector(".layout");
    const pageScroller = document.querySelector(".content-scroll, .page-card");

    // Mobile layout scrolls on .layout; desktop/detail views scroll in the page pane.
    if (mobileQuery.matches && layout) return layout;
    return pageScroller || layout || document.scrollingElement || document.documentElement;
  }

  function isHomePage() {
    if (document.body.dataset.standalone === "true") return false;
    return (new URLSearchParams(window.location.search).get("page") || "home") === "home";
  }

  function updateFloatingBtns() {
    if (!scrollContainer) return;
    const show = scrollContainer.scrollTop > 300;
    const hidePrev = isHomePage();

    topBtn?.classList.toggle("show", show);
    if (prevBtn) {
      prevBtn.hidden = hidePrev;
      prevBtn.classList.toggle("show", show && !hidePrev);
    }
  }

  function bindScrollContainer() {
    const nextContainer = getScrollContainer();
    if (!nextContainer) return;

    if (scrollContainer && scrollContainer !== nextContainer) {
      scrollContainer.removeEventListener("scroll", updateFloatingBtns);
    }

    if (scrollContainer !== nextContainer) {
      scrollContainer = nextContainer;
      scrollContainer.addEventListener("scroll", updateFloatingBtns, { passive: true });
    }

    updateFloatingBtns();
  }

  bindScrollContainer();
  window.addEventListener("resize", bindScrollContainer);
  window.addEventListener("popstate", () => requestAnimationFrame(updateFloatingBtns));
  if (typeof mobileQuery.addEventListener === "function") {
    mobileQuery.addEventListener("change", bindScrollContainer);
  } else if (typeof mobileQuery.addListener === "function") {
    mobileQuery.addListener(bindScrollContainer);
  }

  if (!window.__floatingBtnsHistoryPatched) {
    window.__floatingBtnsHistoryPatched = true;
    ["pushState", "replaceState"].forEach((method) => {
      const original = history[method];
      history[method] = function (...args) {
        const result = original.apply(this, args);
        window.dispatchEvent(new Event("locationchange"));
        return result;
      };
    });
  }
  window.addEventListener("locationchange", () => requestAnimationFrame(updateFloatingBtns));

  // 返回顶部（所有页面都要）
  topBtn?.addEventListener("click", () => {
    const target = scrollContainer || getScrollContainer();
    target?.scrollTo({ top: 0, behavior: "smooth" });
  });

  // 返回上一页：独立页面（notes-detail.html / stats.html）
  // 有自己的 inline script 绑定 history.back()，这里不重复绑定，
  // 否则会双重触发导致 history.back() 执行两次，跳过中间一级。
  if (document.body.dataset.standalone === "true") return;

  prevBtn?.addEventListener("click", () => {
    // 更新详情：回到日志列表（与详情页里的「返回更新列表」一致）
    if (window.AboutPage?.isMounted() && window.AboutPage.closeUpdateDetail()) return;

    history.back();
  });
}

document.addEventListener("DOMContentLoaded", initFloatingBtns);

/* ===== 导航按钮自动居中（移动端横向滚动时）===== */
function initNavAutoCenter() {
  const nav = document.querySelector(".site-nav");
  if (!nav) return;

  function centerActive() {
    // 仅在 nav 确实可横向滚动时执行（桌面端 flex-direction: column 不会触发）
    if (nav.scrollWidth <= nav.clientWidth + 1) return;

    const active = nav.querySelector("a.active");
    if (!active) return;

    // 计算目标滚动位置：让 active 按钮水平居中
    const navRect    = nav.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const offset     = (activeRect.left - navRect.left) + activeRect.width / 2 - nav.clientWidth / 2;
    const target     = nav.scrollLeft + offset;

    nav.scrollTo({ left: target, behavior: "smooth" });
    // 浏览器会自动把 target 夹到 [0, scrollWidth-clientWidth]，
    // 所以靠边缘的按钮不会强行居中，符合需求。
  }

  // 监听 class 变化：active 切换时重新居中
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === "attributes" && m.attributeName === "class") {
        centerActive();
        return;
      }
    }
  });
  nav.querySelectorAll("a").forEach(a => {
    observer.observe(a, { attributes: true, attributeFilter: ["class"] });
  });

  // 首次加载也执行一次（等布局稳定）
  requestAnimationFrame(() => setTimeout(centerActive, 60));
  // 窗口尺寸变化时也重新居中
  window.addEventListener("resize", () => setTimeout(centerActive, 60));
}

document.addEventListener("DOMContentLoaded", initNavAutoCenter);

/* ===== 搜索框折叠/展开（桌面端+手机端统一）===== */
// Search open/close is owned by js/search.js for the header capsule.

/* ===== 侧边栏卡片折叠（分类卡 + TOC 卡） ===== */
function initSidebarCollapse() {
  // 1. 处理已有 .is-collapsible 结构的卡片（如笔记分类卡——在 notes.html 里直接写好）
  function bindCollapseBtn(card) {
    const btn = card.querySelector(".notes-card-collapse");
    if (!btn || btn.dataset.collapseBound) return;
    btn.dataset.collapseBound = "1";
    btn.addEventListener("click", () => {
      const collapsed = card.classList.toggle("is-collapsed");
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    });
  }

  // 2. 自动把 .note-toc-card（JS 动态渲染出来的）包装成可折叠结构
  //    不需要修改 notes.js，也不影响桌面端视觉
  function wrapTocCard(card) {
    if (card.dataset.wrapped) return;
    card.dataset.wrapped = "1";

    const h2 = card.querySelector("h2");
    if (!h2) return;

    // 创建折叠按钮，把 h2 移进去，加 ▾
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "notes-card-collapse";
    btn.setAttribute("aria-label", "折叠目录");

    const arrow = document.createElement("span");
    arrow.className = "notes-card-arrow";
    arrow.textContent = "▾";

    // 把原 h2 包进 btn
    h2.parentNode.insertBefore(btn, h2);
    btn.appendChild(h2);
    btn.appendChild(arrow);

    // 剩下的所有内容塞进 .notes-card-body
    const body = document.createElement("div");
    body.className = "notes-card-body";
    while (btn.nextSibling) body.appendChild(btn.nextSibling);
    card.appendChild(body);

    card.classList.add("is-collapsible");

    // 手机端默认收起；桌面端默认展开
    const isMobile = window.matchMedia("(max-width: 900px)").matches;
    if (isMobile) {
      card.classList.add("is-collapsed");
      btn.setAttribute("aria-expanded", "false");
    } else {
      btn.setAttribute("aria-expanded", "true");
    }

    bindCollapseBtn(card);
  }

  // 初始绑定当前 DOM 里已有的卡片
  function scan() {
    document.querySelectorAll(".notes-sidebar-card.is-collapsible").forEach(bindCollapseBtn);
    document.querySelectorAll(".note-toc-card").forEach(wrapTocCard);

    // 手机端：笔记分类卡默认收起（notes.html 里没加 .is-collapsed，这里补上）
    if (window.matchMedia("(max-width: 900px)").matches) {
      document.querySelectorAll(".notes-sidebar-card.is-collapsible").forEach(card => {
        // 首次扫描时才自动收起；用户手动展开后不要覆盖
        if (!card.dataset.autoCollapsed) {
          card.classList.add("is-collapsed");
          card.dataset.autoCollapsed = "1";
          const btn = card.querySelector(".notes-card-collapse");
          btn?.setAttribute("aria-expanded", "false");
        }
      });
    }
  }

  scan();

  // 因为笔记详情页是动态渲染的，TOC 后出现——用 MutationObserver 监听
  const mo = new MutationObserver(() => scan());
  const root = document.getElementById("main-content");
  if (root) mo.observe(root, { childList: true, subtree: true });
}

document.addEventListener("DOMContentLoaded", initSidebarCollapse);

/* =========================================================
   可拖动色条 - 主题色相选择器
   将 .hue-picker-track 上的点击/拖动/键盘 → 同步到隐藏的 #hue-slider
   触发 'input' 事件，驱动 theme.js 原有逻辑（零侵入）
   反向：监听 #hue-slider 变化（预设按钮等外部改值），同步新 UI
   追加到 js/main.js 的末尾即可
   ========================================================= */
(function initHuePicker() {
  function setup() {
    var track = document.getElementById('hue-picker-track');
    var thumb = document.getElementById('hue-picker-thumb');
    var valueLabel = document.getElementById('hue-picker-value');
    var slider = document.getElementById('hue-slider');
    if (!track || !thumb || !valueLabel || !slider) return;

    // ---- 更新新 UI（滑块位置 + 气泡数字 + aria）----
    function render(hue) {
      var h = Math.max(0, Math.min(360, Math.round(Number(hue) || 0)));
      var percent = (h / 360) * 100;
      thumb.style.left = percent + '%';
      valueLabel.textContent = h;
      track.setAttribute('aria-valuenow', h);
    }

    // ---- 把新值写回隐藏 range 并派发 input 事件 ----
    function writeToSlider(hue) {
      var h = Math.max(0, Math.min(360, Math.round(hue)));
      if (Number(slider.value) === h) return; // 值没变就不派发，防递归
      slider.value = h;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // ---- 从坐标计算色相值 ----
    function hueFromClientX(clientX) {
      var rect = track.getBoundingClientRect();
      var x = clientX - rect.left;
      var ratio = Math.max(0, Math.min(1, x / rect.width));
      return Math.round(ratio * 360);
    }

    // ---- 拖动逻辑（鼠标 + 触摸统一用 pointer events）----
    var dragging = false;

    function onPointerDown(e) {
      dragging = true;
      track.setPointerCapture && track.setPointerCapture(e.pointerId);
      updateFromEvent(e);
      e.preventDefault();
    }
    function onPointerMove(e) {
      if (!dragging) return;
      updateFromEvent(e);
    }
    function onPointerUp(e) {
      if (!dragging) return;
      dragging = false;
      try { track.releasePointerCapture && track.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    function updateFromEvent(e) {
      var h = hueFromClientX(e.clientX);
      render(h);
      writeToSlider(h);
    }

    track.addEventListener('pointerdown', onPointerDown);
    track.addEventListener('pointermove', onPointerMove);
    track.addEventListener('pointerup', onPointerUp);
    track.addEventListener('pointercancel', onPointerUp);

    // ---- 键盘支持（← ↓ 减，→ ↑ 加，Home/End 两端，PageUp/PageDown ±10）----
    track.addEventListener('keydown', function (e) {
      var cur = Number(slider.value) || 0;
      var next = cur;
      switch (e.key) {
        case 'ArrowLeft':
        case 'ArrowDown': next = cur - 1; break;
        case 'ArrowRight':
        case 'ArrowUp':   next = cur + 1; break;
        case 'PageDown':  next = cur - 10; break;
        case 'PageUp':    next = cur + 10; break;
        case 'Home':      next = 0; break;
        case 'End':       next = 360; break;
        default: return;
      }
      e.preventDefault();
      next = Math.max(0, Math.min(360, next));
      render(next);
      writeToSlider(next);
    });

    // ---- 反向同步：外部（预设按钮、localStorage 恢复等）修改 #hue-slider 时更新 UI ----
    slider.addEventListener('input', function () { render(slider.value); });
    slider.addEventListener('change', function () { render(slider.value); });

    // ---- 初始化：用 slider 当前值渲染一次 ----
    render(slider.value);

    // ---- 保险：主题面板打开时再刷一次（有些逻辑可能在面板打开时才读值）----
    var themePanel = document.getElementById('theme-panel');
    if (themePanel) {
      var observer = new MutationObserver(function () {
        if (themePanel.classList.contains('show')) render(slider.value);
      });
      observer.observe(themePanel, { attributes: true, attributeFilter: ['class'] });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
