/* =============================================================
 * js/portal.js —— 主页全屏门户
 *
 * - 时钟与日期：访客本地时间。中文浏览器显示「12月7日 星期一」，其他语言显示英文大写「MONDAY, DECEMBER 7」。
 *   只在门户可见（data-page="home" 且页面在前台）时走时，在整分钟对齐刷新，后台不耗电。
 * - 子站入口：链接与是否上线来自头部脚本的 window.y181Sites（唯一配置来源）。
 *   未上线的入口半透明，点击只提示「即将上线」，不跳转。
 * - 版权年份自动更新。
 * - 关于页、更新页是门户上的两层（[data-portal-panel]）：路由在 js/main.js，这里管焦点、关闭（×、Esc、点空白处）
 *   和关于页的子站链接；更新页的内容在 js/update.js。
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
    return root.dataset.page === "home" && !document.hidden;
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

  /* ---------- 关于页、更新页 ---------- */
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

  function syncPanel() {
    const show = root.dataset.panel || "";
    if (show === shown) return;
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
      || event.target.matches(".portal-about__board, .portal-about__left, .portal-about__right, .portal-about__sites");
    if (blank || event.target.closest("[data-panel-close]")) window._closePanel();
  }));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && shown && !event.defaultPrevented && !document.querySelector("dialog[open]")) window._closePanel();
  });
  window.addEventListener("y181:pagechange", syncPanel);

  tick();
})();
