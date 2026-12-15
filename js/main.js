document.addEventListener("DOMContentLoaded", () => {
  /* -----------------------------------------------------------
   * 主站的页面，都在全屏门户 [data-portal] 里（data-page 一直是 home）：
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
    root.dataset.page = "home";
    document.body.dataset.page = "home";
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

/* ===== 浮动按钮：返回顶部 ===== */
function initFloatingBtns() {
  const topBtn  = document.getElementById("back-to-top");
  const mobileQuery = window.matchMedia("(max-width: 900px)");
  let scrollContainer = null;

  function getScrollContainer() {
    const layout = document.querySelector(".layout");
    const pageScroller = document.querySelector(".page-card");

    // Mobile layout scrolls on .layout; desktop/detail views scroll in the page pane.
    if (mobileQuery.matches && layout) return layout;
    return pageScroller || layout || document.scrollingElement || document.documentElement;
  }

  function updateFloatingBtns() {
    if (!scrollContainer) return;
    topBtn?.classList.toggle("show", scrollContainer.scrollTop > 300);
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

  topBtn?.addEventListener("click", () => {
    const target = scrollContainer || getScrollContainer();
    target?.scrollTo({ top: 0, behavior: "smooth" });
  });
}

document.addEventListener("DOMContentLoaded", initFloatingBtns);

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
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
