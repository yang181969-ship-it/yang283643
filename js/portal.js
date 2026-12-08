/* =============================================================
 * js/portal.js —— 主页全屏门户
 *
 * - 时钟与日期：访客本地时间。中文浏览器显示「12月7日 星期一」，其他语言显示英文大写「MONDAY, DECEMBER 7」。
 *   只在门户可见（data-page="home" 且页面在前台）时走时，在整分钟对齐刷新，后台不耗电。
 * - 子站入口：链接与是否上线来自头部脚本的 window.y181Sites（唯一配置来源）。
 *   未上线的入口半透明，点击只提示「即将上线」，不跳转。
 * - 版权年份自动更新。
 * - 背景：Endless Valley 场景引擎（js/endless-valley.js）挂载到 [data-portal-scene]。
 *   第一次显示主页时才创建（About / Activity 直接打开时不花这份开销），离开主页时停用、回来时按当前时间重画。
 *   画出第一帧后给容器加 .is-live，占位 SVG 淡出；引擎不可用时保留占位插画。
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

  /* ---------- 背景场景 ---------- */
  const sceneEl = portal.querySelector("[data-portal-scene]");
  let scene = null;

  function syncScene() {
    const home = root.dataset.page === "home";
    if (scene) {
      scene.setActive(home);
      return;
    }
    if (!home || !sceneEl || !window.EndlessValley || !window.ResizeObserver) return;
    try {
      sceneEl.addEventListener("scene:render", () => sceneEl.classList.add("is-live"), { once: true });
      scene = new window.EndlessValley.SceneEngine({ container: sceneEl, seed: "endless-valley", quality: "auto" });
      scene.start();
    } catch (error) {
      // 场景出错时保留占位插画，门户其余部分照常
      console.warn("[portal] Endless Valley 场景未能启动", error);
      scene?.destroy?.();
      scene = null;
      sceneEl.classList.remove("is-live");
    }
  }

  window.addEventListener("y181:pagechange", syncScene);
  syncScene();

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

  tick();
})();
