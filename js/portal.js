/* =============================================================
 * js/portal.js —— 主页全屏门户
 *
 * - 时钟与日期：访客本地时间。中文浏览器显示「12月7日 星期一」，其他语言显示英文大写「MONDAY, DECEMBER 7」。
 *   只在页面在前台时走时，在整分钟对齐刷新，后台不耗电。
 * - 子站入口：链接与是否上线来自头部脚本的 window.y181Sites（唯一配置来源）。
 *   未上线的入口半透明，点击只提示「即将上线」，不跳转。
 * - 版权年份自动更新。
 * - 关于、更新、统计是门户上的三层（[data-portal-panel]）：路由在 js/main.js，这里管焦点、关闭（×、Esc、点空白处）
 *   和关于页的子站链接；更新页的内容在 js/update.js，统计页的在 js/stats.js，两页共用的 _siteFile、_alignPanel 在这里。
 * - 背景图在 js/portal-bg.js。
 * ============================================================= */
(() => {
  "use strict";

  const portal = document.querySelector("[data-portal]");
  if (!portal) return;

  const root = document.documentElement;
  const timeEl = portal.querySelector("[data-portal-time]");
  const dateEl = portal.querySelector("[data-portal-date]");
  const yearEl = portal.querySelector("[data-portal-year]");
  const toastEl = portal.querySelector("[data-portal-toast]");

  const isZh = /^zh\b/i.test(navigator.language || "");
  const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dateFormat = isZh
    ? new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" })
    : new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });

  /* ---------- 时钟 ---------- */
  let timer = 0;

  function formatDate(now) {
    if (!isZh) return dateFormat.format(now).toUpperCase();
    // zh-CN 的 formatToParts 顺序是「12月7日星期一」，在星期前补一个空格
    const parts = dateFormat.formatToParts(now);
    const weekday = parts.find((p) => p.type === "weekday")?.value || "";
    const rest = parts.filter((p) => p.type !== "weekday").map((p) => p.value).join("").trim();
    return `${rest} ${weekday}`.trim();
  }

  function render() {
    const now = new Date();
    timeEl.textContent = timeFormat.format(now);
    timeEl.dateTime = now.toISOString();
    dateEl.textContent = formatDate(now);
    if (yearEl) yearEl.textContent = String(now.getFullYear());
    return now;
  }

  function isVisible() {
    return !document.hidden;
  }

  function tick() {
    clearTimeout(timer);
    timer = 0;
    if (!isVisible()) return;
    const now = render();
    // 对齐到下一整分钟（多等 50ms，避免提前触发后显示旧分钟）
    timer = setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
  }

  document.addEventListener("visibilitychange", tick);
  window.addEventListener("pageshow", tick);
  window.addEventListener("y181:pagechange", tick);

  /* ---------- 子站入口 ---------- */
  const sites = window.y181Sites || {};
  let toastTimer = 0;

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-visible"), 2200);
  }

  portal.querySelectorAll("[data-site]").forEach((link) => {
    const site = sites[link.dataset.site];
    if (!site) return;
    link.href = site.url;
    link.setAttribute("aria-label", `${site.name} · ${site.label}${site.live ? "" : "（即将上线）"}`);
    if (site.live) return;
    link.classList.add("is-soon");
    link.setAttribute("aria-disabled", "true");
    link.addEventListener("click", (event) => {
      event.preventDefault();
      toast(isZh ? `${site.name} · ${site.label} 即将上线` : `${site.name} is coming soon`);
    });
  });

  /* ---------- 关于、更新、统计 ---------- */
  const ui = portal.querySelector(".portal-ui");
  const aboutOpen = portal.querySelector("[data-about-open]");
  const panels = [...portal.querySelectorAll("[data-portal-panel]")];
  let shown = "";

  // 图标取自主页入口，链接与是否上线取自 window.y181Sites
  portal.querySelectorAll("[data-about-site]").forEach((tile) => {
    const id = tile.dataset.aboutSite;
    const icon = portal.querySelector(`[data-site="${id}"] > svg`);
    if (icon) tile.prepend(icon.cloneNode(true));
    if (sites[id]?.live) tile.href = sites[id].url;
    else tile.classList.add("is-soon");
  });

  const panelStyle = document.getElementById("panel-style");
  function syncPanel() {
    const show = root.dataset.panel || "";
    if (show === shown) return;
    // 首次直达或慢网下立刻点开时，等样式生效再切换焦点，避免主页失去交互。
    if (show && panelStyle.media !== "all") {
      if (panelStyle.dataset.failed) toast(isZh ? "面板样式加载失败，请刷新" : "Styles failed to load. Please refresh.");
      return;
    }
    shown = show;
    ui.inert = Boolean(show); // 主页 UI 这时看不见，也不该被 Tab 到
    const panel = panels.find((p) => p.dataset.portalPanel === show);
    if (panel) {
      panel.scrollTop = 0;
      panel.focus({ preventScroll: true });
    } else {
      aboutOpen.focus({ preventScroll: true });
    }
  }

  panels.forEach((panel) => panel.addEventListener("click", (event) => {
    const blank = event.target === panel
      || event.target.matches(".portal-about__board, .portal-about__left, .portal-about__right, .portal-about__sites, .portal-stats__main");
    if (blank || event.target.closest("[data-panel-close]")) window._closePanel();
  }));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && shown && !event.defaultPrevented && !document.querySelector("dialog[open]")) window._closePanel();
  });
  window.addEventListener("y181:pagechange", syncPanel);

  /* ---------- 更新页、统计页共用 ---------- */
  // 各站公开的文件（version.json、activity.json、meta.json）：主站的在 data/ 下，子站的在它自己的根目录
  const files = new Map();
  window._siteFile = (id, name) => {
    const url = id === "home" ? `data/${name}` : `${sites[id].url}/${name}`;
    if (!files.has(url)) {
      files.set(url, fetch(url, { cache: "no-cache" }).then((res) => {
        if (!res.ok) throw new Error(`${url} ${res.status}`);
        return res.json();
      }).catch((error) => { files.delete(url); throw error; }));
    }
    return files.get(url);
  };

  // 左边的名字和标签跟关于页停在同一处，切标签时不跳；左边的内容变了要再叫一次
  window._alignPanel = () => {
    if (!shown || shown === "about") return;
    const panel = panels.find((p) => p.dataset.portalPanel === shown);
    const about = panels.find((p) => p.dataset.portalPanel === "about");
    const left = panel.querySelector(".portal-about__left");
    // 用 offsetTop：不受入场动画的位移影响
    about.style.cssText = "display:grid;visibility:hidden";
    const top = about.querySelector(".portal-about__name").offsetTop;
    about.style.cssText = "";
    left.style.setProperty("--left-top", "0px");
    const last = left.lastElementChild;
    const spare = left.clientHeight - (last.offsetTop + last.offsetHeight - left.firstElementChild.offsetTop);
    left.style.setProperty("--left-top", `${Math.max(0, Math.min(top - parseFloat(getComputedStyle(panel).paddingTop), spare))}px`);
  };
  window.addEventListener("resize", window._alignPanel);
  panelStyle.addEventListener("load", () => {
    syncPanel();
    window._alignPanel();
  }, { once: true });
  panelStyle.addEventListener("error", syncPanel, { once: true });

  // 首次进入才请求。下载中切换标签时，各脚本初始化会重新读取当前页面。
  const pending = new Map();
  const loadFailed = () => toast(isZh ? "加载失败，请重新打开" : "Loading failed. Please reopen.");
  function loadFeature(key, then) {
    const source = document.querySelector('[data-feature="' + key + '"]');
    if (!source || pending.has(key)) return;
    const script = document.createElement("script");
    pending.set(key, script);
    script.src = source.dataset.src;
    if (then) script.onload = then;
    script.onerror = () => {
      pending.delete(key);
      script.remove();
      loadFailed();
    };
    document.head.append(script);
  }
  window.addEventListener("y181:pagechange", () => loadFeature(root.dataset.panel));

  // 音乐：第一次点开时加载；刚才正在听的，进来就加载，好接着放
  const musicButton = document.querySelector("[data-music-open]");
  let musicLoaded = false;
  let musicWanted = false;
  const loadMusic = () => loadFeature("music", () => {
    musicLoaded = true;
    if (musicWanted) musicButton.click();
  });
  const resumeMusic = () => { if (/y181_music=[^;]*playing%22%3Atrue/.test(document.cookie)) loadMusic(); };
  musicButton.addEventListener("click", () => {
    if (musicLoaded) return;
    musicWanted = true;
    loadMusic();
  });
  resumeMusic();
  window.addEventListener("pageshow", (event) => { if (event.persisted) resumeMusic(); }); // 按「后退」回来
  window.addEventListener("music:error", loadFailed);

  tick();
})();
