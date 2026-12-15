document.addEventListener("DOMContentLoaded", () => {
  /* -----------------------------------------------------------
   * 主站的页面，都在全屏门户 [data-portal] 里：
   *   home      主页                        index.html
   *   about     关于页，主页上的一层        index.html?page=about
   *   activity  更新页，主页上的一层        index.html?page=activity[&site=<分类>][&update=<日志文件名去掉 .md>]
   *   stats     统计页，主页上的一层        index.html?page=stats
   * 打开着的那一层标在 :root[data-panel]：开关和焦点在 js/portal.js，
   * 更新页的内容在 js/update.js，统计页的在 js/stats.js。
   * 旧地址（notes / life / update / about&tab=…）已由 index.html 头部脚本规范化或跳转。
   * ----------------------------------------------------------- */
  const root = document.documentElement;
  const PAGES = ["home", "about", "activity", "stats"];

  function pageFrom(search) {
    const page = new URLSearchParams(search).get("page") || "home";
    return PAGES.includes(page) ? page : "home";
  }

  /* ---------- 更新页的地址 ---------- */
  function activityParams(search = window.location.search) {
    const query = new URLSearchParams(search);
    const site = query.get("site") || "";
    const update = query.get("update") || "";
    return {
      site: /^(home|blog|ledger|series|v1)$/.test(site) ? site : "",
      update: /^[\w.-]{1,120}$/.test(update) ? update : "",
    };
  }

  function activityUrl({ site = "", update = "" } = {}) {
    const params = new URLSearchParams({ page: "activity" });
    if (site) params.set("site", site);
    if (update) params.set("update", update);
    return `index.html?${params}`;
  }
  window._activityParams = activityParams;
  window._activityUrl = activityUrl;

  /* ---------- 切换页面 ----------
   * history.state：
   *   depth     从主页点进来走了几步；关闭时一次退回主页，不叠加历史。0 表示不是从主页来的
   *   fromList  这篇日志是从列表点开的，返回列表时直接后退
   * ------------------------------ */
  function setUrl(page, push, params) {
    const url = page === "home" ? "index.html" : page === "activity" ? activityUrl(params) : `index.html?page=${page}`;
    const prev = history.state || {};
    const state = { page };
    if (page !== "home" && push) {
      const from = pageFrom(window.location.search);
      state.depth = from === "home" ? 1 : (prev.depth ? prev.depth + 1 : 0);
      state.fromList = Boolean(page === "activity" && params.update) && from === "activity" && !activityParams().update;
    } else if (page !== "home") {
      state.depth = prev.depth || 0;
      state.fromList = Boolean(prev.fromList);
    }
    if (push) history.pushState(state, "", url);
    else history.replaceState(state, "", url);
  }

  function syncPage(page) {
    if (page === "home") delete root.dataset.panel;
    else root.dataset.panel = page;
    window.dispatchEvent(new CustomEvent("y181:pagechange", { detail: { page } }));
  }

  function loadPage(page, push = true, params = {}) {
    if (!PAGES.includes(page)) { page = "home"; push = false; }
    setUrl(page, push, params);
    syncPage(page);
  }
  window._loadPage = loadPage;

  // 关掉打开着的那一层，回到主页
  window._closePanel = () => {
    if (history.state?.depth) history.go(-history.state.depth);
    else loadPage("home");
  };

  // 站内链接统一走路由；修饰键、新窗口、已被处理的点击保持默认行为
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const href = link.getAttribute("href");
    const inSite = ["index.html", "./", "/"].includes(href) || href.startsWith("index.html?");
    if (!inSite) return;
    event.preventDefault();
    const search = href.split("?")[1] || "";
    const page = pageFrom(search);
    // 已经在目标地址：不追加历史
    if (href === `index.html${window.location.search}` || (page === "home" && pageFrom(window.location.search) === "home")) return;
    loadPage(page, true, activityParams(search));
  });

  window.addEventListener("popstate", () => syncPage(pageFrom(window.location.search)));

  const initialPage = pageFrom(window.location.search);
  if (initialPage !== "home") {
    loadPage(initialPage, false, activityParams());
  } else {
    // 主页的调试参数（?bg=…）保留在地址里
    const known = new URLSearchParams(window.location.search).has("page");
    history.replaceState({ page: "home" }, "", `index.html${known ? "" : window.location.search}`);
    syncPage("home");
  }
});
