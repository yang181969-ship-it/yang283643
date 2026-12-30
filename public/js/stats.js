/* =============================================================
 * js/stats.js —— 统计页（?page=stats），主页上的一层
 *
 * 左边按网站筛选，下面是建站日期和各站版本号；右边是几个数字、全年更新日历、每个站每个月的次数、AI 用量。
 * - 每天的次数读各站自己公开的 activity.json（提交时由钩子数好，见 scripts/activity.mjs），
 *   文章数和字数读博客的 meta.json，日志读 data/updates-index.json。哪个站读不到就先不算它，其余照常显示。
 * - AI 用量读 data/ai-usage.json（每个月的总数，见 scripts/ai-usage.mjs），读不到就不显示这一块。
 * - 日历宽屏是一列一周的长条，手机（≤640px）是一个月一小块。
 * - 路由在 js/main.js；开关、焦点、_siteFile、_alignPanel 在 js/portal.js；样式在 pages/_portal-stats.scss。
 * ============================================================= */
(() => {
  "use strict";

  const portal = document.querySelector("[data-portal]");
  const panel = portal?.querySelector('[data-portal-panel="stats"]');
  if (!panel) return;
  const root = document.documentElement;
  const $ = (s) => panel.querySelector(s);
  const sitesEl = $("[data-stats-sites]"), tilesEl = $("[data-stats-tiles]"), calEl = $("[data-stats-calendar]"), monthsEl = $("[data-stats-months]"), aiEl = $("[data-stats-ai]"), versionsEl = $("[data-stats-versions]");

  const BORN = "2026-04-13"; // 建站那天
  const SITES = [["home", "主站"], ["blog", "Blog"], ["ledger", "Ledger"]];
  const NAMES = Object.fromEntries(SITES);
  const LEVELS = [[11, 4], [6, 3], [3, 2], [1, 1]]; // 几次算第几档；换网站筛选时不变
  const WEEK = "一二三四五六日";

  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const weekday = (d) => (d.getDay() + 6) % 7; // 周一是 0
  const level = (n) => LEVELS.find(([min]) => n >= min)?.[1] || 0;
  const num = (n) => Number(n).toLocaleString("en-US");
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  // 次数：data[id] 没有 = 还在读，null = 没读到
  const data = {}, versions = {};
  let logs = null, blog = null, ai = null, started = false, ready = false, site = "", year = 0, picked = "", touched = false, shown = false;

  const countOn = (day, id = site) => (id ? data[id]?.[day] || 0 : sum(SITES.map(([s]) => data[s]?.[day] || 0)));
  const allDays = (id = "") => [...new Set((id ? [id] : SITES.map(([s]) => s)).flatMap((s) => Object.keys(data[s] || {})))].sort();
  const logsOn = (day) => (logs || []).filter((l) => l.date === day && (!site || (site === "home" ? ["home", "series", "v1"].includes(l.site) : l.site === site)));
  const today = () => iso(new Date());
  // 这一年里要画的日子：建站那年从建站那天开始，今年画到今天
  const range = () => [`${year}-01-01` < BORN ? BORN : `${year}-01-01`, `${year}-12-31` > today() ? today() : `${year}-12-31`];
  const lastActive = () => { const [a, b] = range(); return allDays(site).filter((d) => d >= a && d <= b).at(-1) || b; };

  /* ---------- 左边 ---------- */
  function renderSites() {
    sitesEl.innerHTML = [["", "全部"], ...SITES].map(([id, name]) => {
      const days = allDays(id);
      const nums = id && !data[id]
        ? `<span>${data[id] === null ? "没读到" : "…"}</span><span></span>`
        : `<span>${days.length} 天</span><span>${num(sum(days.map((d) => countOn(d, id))))} 次</span>`;
      return `<button type="button" data-site="${id}" aria-pressed="${id === site}"><span>${name}</span>${nums}</button>`;
    }).join("");
  }

  // 版本号读各站的 version.json，读不到就用日志里写到的最新版本
  function renderVersions() {
    const [y, m, d] = BORN.split("-").map(Number);
    const rows = SITES.map(([id, name]) => {
      const log = (logs || []).find((l) => l.site === id && l.version);
      const v = versions[id] || (log && { version: log.version.split("–").pop(), date: log.date });
      return `<div><dt>${name}</dt><dd>${v ? `V${esc(v.version)}<small>${esc(v.date.slice(5))} 更新</small>` : "—"}</dd></div>`;
    });
    versionsEl.innerHTML = `<div><dt>建站日期</dt><dd>${y} 年 ${m} 月 ${d} 日</dd></div>${rows.join("")}`;
  }

  /* ---------- 几个数字 ---------- */
  function renderTiles() {
    const age = Math.round((at(today()) - at(BORN)) / 86400000);
    const tiles = [
      [num(age), "天", "建站至今"],
      [num(allDays().length), "天", "有更新的日子"],
      logs ? [num(logs.length), "篇", "更新日志"] : ["—", "", "更新日志"],
      blog ? [num(blog.notes + blog.problems), "篇", "文章和杂题"] : ["—", "", "文章和杂题"],
      blog ? [num(blog.words), "字", "博客正文"] : ["—", "", "博客正文"],
    ];
    tilesEl.innerHTML = tiles.map(([n, unit, label]) => `<div class="portal-about__block"><dt>${label}</dt><dd>${n}<small>${unit}</small></dd></div>`).join("");
  }

  /* ---------- 日历 ---------- */
  const cell = (day, style) => {
    const n = countOn(day);
    return `<button type="button" data-day="${day}" data-level="${level(n)}" style="${style}" tabindex="${day === picked ? 0 : -1}" aria-pressed="${day === picked}" aria-label="${Number(day.slice(5, 7))} 月 ${Number(day.slice(8))} 日，${n ? `改了 ${n} 次` : day === BORN ? "建站第一天" : "没有更新"}"></button>`;
  };
  const daysBetween = (a, b) => { const out = []; for (let d = at(a); iso(d) <= b; d = plus(d, 1)) out.push(d); return out; };

  // 长条：一列一周
  function stripHtml() {
    const [from, to] = range();
    const start = plus(at(from), -weekday(at(from)));
    const col = (d) => Math.floor(Math.round((d - start) / 86400000) / 7) + 2; // 第 1 列是星期
    const end = year === at(today()).getFullYear() ? `${year}-12-31` : to; // 今年把年底的位置留出来
    const days = daysBetween(from, to);
    const labels = [];
    for (let m = at(from).getMonth(); m < 12; m += 1) {
      const first = m === at(from).getMonth() ? at(from) : new Date(year, m, 1);
      labels.push(`<span class="portal-stats__m" style="grid-area:1/${col(first)}/auto/span 3">${m + 1} 月</span>`);
    }
    return `<div class="portal-stats__strip" style="--weeks:${col(at(end)) - 1}${col(at(end)) > 46 ? ";--gap:3px" : ""}">${labels.join("")}${[0, 2, 4].map((w) => `<span class="portal-stats__w" style="grid-area:${w + 2}/1">${WEEK[w]}</span>`).join("")}${days.map((d) => cell(iso(d), `grid-area:${weekday(d) + 2}/${col(d)}`)).join("")}</div>`;
  }

  // 月历：一个月一小块
  function monthsHtml() {
    const [from, to] = range();
    let html = "";
    for (let m = at(from).getMonth(); m <= at(to).getMonth(); m += 1) {
      const a = [from, iso(new Date(year, m, 1))].sort().at(-1), b = [to, iso(new Date(year, m + 1, 0))].sort()[0];
      const lead = weekday(new Date(year, m, 1));
      html += `<div class="portal-stats__month"><p>${m + 1} 月</p><div>${daysBetween(a, b).map((d) => { const i = lead + d.getDate() - 1; return cell(iso(d), `grid-area:${Math.floor(i / 7) + 1}/${(i % 7) + 1}`); }).join("")}</div></div>`;
    }
    return `<div class="portal-stats__grid">${html}</div>`;
  }

  const narrow = window.matchMedia("(max-width: 640px)");
  function renderCalendar() {
    const [from, to] = range();
    const days = allDays(site).filter((d) => d >= from && d <= to);
    const years = []; for (let y = at(BORN).getFullYear(); y <= at(today()).getFullYear(); y += 1) years.push(y);
    const title = years.length > 1
      ? `<span class="portal-stats__years">${years.map((y) => `<button type="button" data-year="${y}" aria-pressed="${y === year}">${y}</button>`).join("")}</span>`
      : `${year} 年`;
    const unread = (site ? [site] : SITES.map(([id]) => id)).every((id) => !data[id]);
    const note = unread ? "次数没有读到，刷新再试一次"
      : `${site ? `${NAMES[site]} ` : ""}${days.length ? `有 ${days.length} 天在更新，一共改了 ${num(sum(days.map((d) => countOn(d))))} 次` : "这一年还没有更新"}`;
    calEl.innerHTML = `<div class="portal-stats__head"><h2>${title}</h2><p>${note}</p></div>
      ${narrow.matches ? monthsHtml() : stripHtml()}
      <p class="portal-stats__legend" aria-hidden="true">少${[0, 1, 2, 3, 4].map((l) => `<i data-level="${l}"></i>`).join("")}多</p>
      <div class="portal-stats__day" data-stats-day aria-live="polite"></div>`;
    renderDay(picked);
  }

  function renderDay(day) {
    const d = at(day);
    const parts = SITES.filter(([id]) => (!site || id === site) && countOn(day, id)).map(([id, name]) => `${name} ${countOn(day, id)} 次`);
    const list = logsOn(day);
    const unread = SITES.some(([id]) => (!site || id === site) && !data[id]);
    $("[data-stats-day]").innerHTML = `<p><strong>${d.getMonth() + 1} 月 ${d.getDate()} 日 星期${WEEK[weekday(d)]}</strong><span>${parts.join("，") || (day === BORN ? "建站第一天" : unread ? "" : "这天没有更新")}</span></p>
      ${list.length ? `<ul>${list.map((l) => `<li><a href="index.html?page=activity&amp;update=${esc(l.file.split("/").pop().replace(/\.md$/, ""))}">${esc(l.title)}</a></li>`).join("")}</ul>` : ""}`;
  }

  function pick(day, focus) {
    picked = day;
    calEl.querySelectorAll("[data-day]").forEach((b) => {
      const on = b.dataset.day === day;
      b.tabIndex = on ? 0 : -1;
      b.setAttribute("aria-pressed", on);
      if (on && focus) b.focus({ preventScroll: true });
    });
    renderDay(day);
  }

  /* ---------- 每个月的柱子 ---------- */
  const shownMonths = () => {
    const [from, to] = range();
    const first = at(from).getMonth(), last = at(to).getMonth();
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  };
  // rows：[名字, 每个月的数, 要不要变淡]；text 是柱子上的字，say 是读屏念的
  function barsHtml(months, rows, text, say) {
    const max = Math.max(1, ...rows.flatMap(([, v]) => v));
    return `<div class="portal-stats__bars" style="--n:${months.length}">${rows.map(([name, v, off]) => `<div class="portal-stats__row${off ? " is-off" : ""}"><span>${name}</span>${v.map((n, i) => `<span class="portal-stats__bar" role="img" aria-label="${name} ${months[i] + 1} 月 ${say(n)}">${n ? `<b>${text(n)}</b>` : ""}<i style="height:${n ? Math.max(3, (n / max) * 46) : 0}px"></i></span>`).join("")}</div>`).join("")}
      <div class="portal-stats__row portal-stats__axis" aria-hidden="true"><span></span>${months.map((m) => `<span>${m + 1} 月</span>`).join("")}</div></div>`;
  }

  // 每个站改了几次
  function renderMonths() {
    const months = shownMonths();
    const rows = SITES.map(([id, name]) => [name, months.map((m) => sum(Object.entries(data[id] || {}).filter(([d]) => d.startsWith(`${year}-${pad(m + 1)}`)).map(([, n]) => n))), site && site !== id]);
    monthsEl.innerHTML = `<div class="portal-stats__head"><h2>最近在忙哪个站</h2><p>每个月各改了多少次</p></div>
      ${barsHtml(months, rows, (n) => n, (n) => `${n} 次`)}`;
  }

  // AI 用量：单位是百万 token。跟着上面的年份走，不受网站筛选影响
  function renderAi() {
    aiEl.hidden = !ai;
    if (!ai) return;
    const months = shownMonths();
    const million = (n) => { const m = n / 1e6; return m < 0.05 ? "&lt;0.1" : m < 9.95 ? m.toFixed(1) : num(Math.round(m)); };
    const rows = [["claude", "Claude"], ["codex", "Codex"]].map(([id, name]) => [name, months.map((m) => ai.months[`${year}-${pad(m + 1)}`]?.[id] || 0)]);
    const day = (s) => `${Number(s.slice(5, 7))} 月 ${Number(s.slice(8))} 日`;
    const billion = (n) => (n / 1e8).toFixed(1); // 单位是亿
    // 都有明细时只写价钱；有些对话只剩总数时，写明算了多少
    const cost = billion(ai.priced) === billion(ai.total) ? `按 API 价格约 $${num(ai.cost)}。` : `其中 ${billion(ai.priced)} 亿有明细，按 API 价格约 $${num(ai.cost)}，其余算不了。`;
    aiEl.innerHTML = `<div class="portal-stats__head"><h2>AI 用量</h2><p>每个月用了多少，单位是百万 token</p></div>
      ${barsHtml(months, rows, million, (n) => `${n ? million(n) : 0} 百万 token`)}
      <p class="portal-stats__note">到 ${day(ai.until)}一共 ${billion(ai.total)} 亿 token，大部分是重复读的上下文。${cost}</p>`;
  }

  function renderAll(keep) {
    if (!keep || !picked) picked = lastActive();
    renderSites(); renderVersions(); renderTiles(); renderCalendar(); renderMonths(); renderAi();
  }

  /* ---------- 悬停提示 ---------- */
  const tip = document.createElement("div");
  tip.className = "portal-stats__tip";
  tip.hidden = true;
  panel.append(tip);
  calEl.addEventListener("pointerover", (event) => {
    const b = event.target.closest("[data-day]");
    if (!b || event.pointerType === "touch") { tip.hidden = true; return; }
    tip.textContent = b.getAttribute("aria-label").replace("，", "　");
    tip.hidden = false;
    const r = b.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), panel.clientWidth - w - 8)}px`;
    tip.style.top = `${r.top - tip.offsetHeight - 8}px`;
  });
  calEl.addEventListener("pointerleave", () => { tip.hidden = true; });
  panel.addEventListener("scroll", () => { tip.hidden = true; });

  /* ---------- 操作 ---------- */
  sitesEl.addEventListener("click", (event) => {
    const b = event.target.closest("[data-site]");
    if (!b) return;
    site = b.dataset.site;
    touched = false;
    renderAll();
    sitesEl.querySelector(`[data-site="${site}"]`).focus({ preventScroll: true });
  });
  calEl.addEventListener("click", (event) => {
    const day = event.target.closest("[data-day]"), y = event.target.closest("[data-year]");
    if (day) { touched = true; pick(day.dataset.day); }
    if (y) { year = Number(y.dataset.year); touched = false; picked = lastActive(); renderCalendar(); renderMonths(); renderAi(); calEl.querySelector(`[data-year="${year}"]`).focus(); }
  });
  calEl.addEventListener("keydown", (event) => {
    if (!event.target.matches("[data-day]")) return;
    const strip = Boolean(calEl.querySelector(".portal-stats__strip"));
    const step = { ArrowLeft: strip ? -7 : -1, ArrowRight: strip ? 7 : 1, ArrowUp: strip ? -1 : -7, ArrowDown: strip ? 1 : 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const day = iso(plus(at(picked), step)), [a, b] = range();
    if (day >= a && day <= b) { touched = true; pick(day, true); }
  });
  narrow.addEventListener("change", () => { if (shown) renderCalendar(); });

  /* ---------- 读数据、按地址显示 ---------- */
  async function load() {
    // 晚到的数据：已经画出来了就补上，自己选过的那天不动
    const late = (render) => () => { if (ready && shown) { render(); window._alignPanel(); } };
    const all = late(() => renderAll(touched));
    const counts = SITES.map(([id]) => window._siteFile(id, "activity.json").then((d) => { data[id] = d; }, () => { data[id] = null; }).then(all));
    const index = fetch("data/updates-index.json", { cache: "no-cache" }).then((r) => r.json()).then((l) => { logs = l; }, () => {}).then(all);
    SITES.forEach(([id]) => window._siteFile(id, "version.json").then((v) => { versions[id] = v; }).then(late(renderVersions)).catch(() => {}));
    window._siteFile("home", "ai-usage.json").then((d) => { ai = d; }).then(late(renderAi)).catch(() => {});
    window._siteFile("blog", "meta.json").then((m) => { blog = m.counts; }).then(late(renderTiles)).catch(() => {});
    // 一次画齐最好；子站慢的话最多等 1.5 秒，先画读到的
    await Promise.race([Promise.all([...counts, index]), new Promise((done) => setTimeout(done, 1500))]);
    ready = true;
  }

  async function sync() {
    shown = root.dataset.panel === "stats";
    if (!shown) return;
    if (!started) {
      started = true;
      year = at(today()).getFullYear();
      renderSites(); renderVersions(); window._alignPanel();
      await load();
      if (!shown) return;
    }
    if (!ready) return; // 还在读：读完由上面那一次画
    renderAll(true); // 看完日志退回来，还停在刚才那天
    window._alignPanel();
  }
  window.addEventListener("y181:pagechange", sync);
  sync(); // 首次切入时脚本才下载，按当前网址初始化
})();
