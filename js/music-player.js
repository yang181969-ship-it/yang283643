/* =============================================================
 * js/music-player.js —— 音乐面板（主站和博客共用这一份，改的时候在主站改）
 *
 * 按 [data-music-open] 打开。面板由这里生成，歌单和署名读 data/playlist.json，按下播放才下载音频。
 * 布局：components/_music-player.scss，入口图标：_music-trigger.scss，外观（--mp-*）：各站自己的 _music-skin.scss。
 * 歌单读不到时在 window 上发出 music:error，由各站提示。
 * ============================================================= */
(() => {
  'use strict';
  const ROOT = new URL('../', document.currentScript.src);
  const TRIGGER = '[data-music-open]';

  const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    play: icon('<path d="M8 5.2v13.6L19 12z" fill="currentColor"/>'),
    pause: icon('<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3.2"/>'),
    prev: icon('<path d="M18 6v12l-9-6z" fill="currentColor"/><path d="M6 6v12"/>'),
    next: icon('<path d="M6 6v12l9-6z" fill="currentColor"/><path d="M18 6v12"/>'),
    order: icon('<path d="M4 8h14l-3-3M4 16h14l-3 3"/>'),
    shuffle: icon('<path d="M3 7h3c5 0 6 10 11 10h4M3 17h3c2 0 3.3-1.6 4.3-3.4M13.7 10.4C14.7 8.6 16 7 17 7h4M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5"/>'),
    one: icon('<path d="M4 12v-1a4 4 0 0 1 4-4h11l-3-3M20 12v1a4 4 0 0 1-4 4H5l3 3M11 10.5l1.5-1v5"/>'),
    vol: icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'),
    mute: icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
    close: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
  };
  const MODES = [['order', '顺序播放'], ['shuffle', '随机播放'], ['one', '单曲循环']];

  const curve = ([a, b], phase = Math.PI / 5) => {
    let d = '';
    const n = 60 * Math.max(a, b);
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 2 * Math.PI;
      d += `${i ? 'L' : 'M'}${(50 + 40 * Math.sin(a * t + phase)).toFixed(1)} ${(50 - 40 * Math.sin(b * t)).toFixed(1)}`;
    }
    return d + 'Z';
  };
  const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function start(TRACKS) {
    // ---------- 记住上次：cookie 能跨子域名读到，各站接着放（本机各端口也共用） ----------
    // by 是哪个页面写的；left 表示那个页面正在放的时候被离开，下一页可以接着放
    const id = Math.random().toString(36).slice(2, 10);
    const DOMAIN = /(^|\.)yang181969\.com$/.test(location.hostname) ? '; domain=yang181969.com; secure' : '';
    const load = () => {
      const raw = document.cookie.match(/(?:^|; )y181_music=([^;]*)/);
      try { return JSON.parse(decodeURIComponent(raw[1])); } catch { return {}; }
    };
    const state = { i: 0, t: 0, playing: false, mode: 0, vol: 80, muted: false, failed: false };
    const save = (left = false) => {
      const s = { by: id, id: TRACKS[state.i].id, t: Math.round(state.t * 10) / 10, playing: state.playing, left, mode: state.mode, vol: state.vol, muted: state.muted, at: Date.now() };
      document.cookie = `y181_music=${encodeURIComponent(JSON.stringify(s))}; path=/; max-age=31536000; samesite=lax${DOMAIN}`;
    };
    const restore = s => {
      const i = TRACKS.findIndex(t => t.id === s.id);
      state.i = Math.max(0, i);
      state.t = i < 0 ? 0 : s.t || 0;
      state.mode = s.mode || 0;
      state.vol = s.vol ?? 80;
      state.muted = !!s.muted;
    };
    restore(load());

    // ---------- 结构：各站完全一样 ----------
    const dialog = document.createElement('dialog');
    dialog.className = 'mp';
    dialog.setAttribute('aria-label', '音乐');
    dialog.innerHTML = `
      <div class="mp-body">
        <section class="mp-now" aria-label="正在播放">
          <div class="mp-cover" aria-hidden="true"><svg viewBox="0 0 100 100"><path/></svg></div>
          <div class="mp-meta"><h2 class="mp-title"></h2><p class="mp-artist"></p></div>
          <div class="mp-seek">
            <input class="mp-range" type="range" min="0" step="1" aria-label="播放进度">
            <div class="mp-time"><span></span><span></span></div>
          </div>
          <div class="mp-controls">
            <button type="button" class="mp-btn" data-act="mode"></button>
            <button type="button" class="mp-btn" data-act="prev" aria-label="上一首">${ICON.prev}</button>
            <button type="button" class="mp-btn mp-play" data-act="play" autofocus></button>
            <button type="button" class="mp-btn" data-act="next" aria-label="下一首">${ICON.next}</button>
            <div class="mp-vol">
              <button type="button" class="mp-btn" data-act="mute"></button>
              <div class="mp-vol__pop"><input class="mp-range" type="range" min="0" max="100" step="1" aria-label="音量"></div>
            </div>
          </div>
        </section>
        <section class="mp-side" aria-label="歌单">
          <header class="mp-head"><h3>歌单</h3><span>${TRACKS.length} 首</span></header>
          <ol class="mp-list">${TRACKS.map((t, i) => `
            <li><button type="button" class="mp-row" data-i="${i}">
              <svg class="mp-row__curve" viewBox="0 0 100 100" aria-hidden="true"><path d="${curve(t.ratio)}"/></svg>
              <span class="mp-row__text"><span class="mp-row__title">${t.title}</span><span class="mp-row__artist">${t.artist}</span></span>
              <span class="mp-row__time">${time(t.length)}</span>
            </button></li>`).join('')}</ol>
          <p class="mp-credit"></p>
        </section>
      </div>
      <button type="button" class="mp-btn mp-close" data-act="close" aria-label="关闭">${ICON.close}</button>`;
    document.body.append(dialog);

    const $ = s => dialog.querySelector(s);
    const coverPath = $('.mp-cover path');
    const seek = $('.mp-seek input');
    const vol = $('.mp-vol input');
    const btn = act => $(`[data-act="${act}"]`);
    const fill = el => el.style.setProperty('--v', `${(el.value - el.min) / (el.max - el.min) * 100}%`);

    // ---------- 入口按钮：停着是音符；播放时换成跳动的条，和旁边图标一样大 ----------
    const BARS = [[4.5, 4], [9.5, 7.5], [14.5, 5.5], [19.5, 7]]
      .map(([x, h], i) => `<line class="mp-bar" style="--n:${i}" x1="${x}" x2="${x}" y1="${12 - h}" y2="${12 + h}"/>`).join('');
    const triggers = [...document.querySelectorAll(TRIGGER)];
    triggers.filter(b => b.querySelector('svg')).forEach(b => {
      b.classList.add('mp-trigger');
      b.insertAdjacentHTML('beforeend', `<svg class="mp-ico" viewBox="0 0 24 24" aria-hidden="true">${BARS}</svg>`);
    });

    // ---------- 声音：按下播放才开始下载 ----------
    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = .5;
    if (audio.volume !== .5) dialog.dataset.fixedVolume = ''; // iOS 只能用侧边键调音量，滑条藏起来，静音照用
    let loaded = null;  // audio 里现在是哪首
    let ready = false;  // 这首的时长已经读到，可以跳转
    let blocked = 0;    // 浏览器不让自动播放，是什么时候拦的

    let phase = Math.PI / 5;
    let seeking = false;
    function drawTime() {
      const t = TRACKS[state.i];
      if (!seeking) seek.value = state.t;
      fill(seek);
      seek.setAttribute('aria-valuetext', `${time(state.t)}，共 ${time(t.length)}`);
      $('.mp-time span').textContent = time(state.t);
    }
    function drawTrack() {
      const t = TRACKS[state.i];
      $('.mp-title').textContent = t.title;
      $('.mp-artist').textContent = state.failed ? '这首暂时放不出来，过会儿再试' : t.artist;
      $('.mp-credit').innerHTML = [
        t.by ? `演奏：${t.by}` : t.artist,
        `<a href="${t.license.basis}" target="_blank" rel="noopener">${t.license.type}</a>`,
        `<a href="${t.license.sourceUrl}" target="_blank" rel="noopener">来源</a>`,
        '调整过音量和格式',
      ].join(' · ');
      coverPath.setAttribute('d', curve(t.ratio, phase));
      seek.max = t.length;
      $('.mp-time span:last-child').textContent = time(t.length);
      dialog.querySelectorAll('.mp-row').forEach((row, i) => (i === state.i ? row.setAttribute('aria-current', 'true') : row.removeAttribute('aria-current')));
      drawTime();
    }
    function drawState() {
      btn('play').innerHTML = state.playing ? ICON.pause : ICON.play;
      btn('play').setAttribute('aria-label', state.playing ? '暂停' : '播放');
      const [key, label] = MODES[state.mode];
      btn('mode').innerHTML = ICON[key];
      btn('mode').setAttribute('aria-label', `播放顺序：${label}`);
      btn('mode').title = label;
      const silent = state.muted || state.vol === 0;
      btn('mute').innerHTML = silent ? ICON.mute : ICON.vol;
      btn('mute').setAttribute('aria-label', silent ? '取消静音' : '静音');
      vol.value = state.muted ? 0 : state.vol;
      audio.volume = state.vol / 100;
      audio.muted = state.muted;
      fill(vol);
      triggers.forEach(b => b.toggleAttribute('data-playing', state.playing));
    }
    const showCurrent = () => $('.mp-row[aria-current]').scrollIntoView({ block: 'nearest' });
    function play() {
      const t = TRACKS[state.i];
      state.playing = true;
      state.failed = false;
      if (loaded !== t.id) {
        loaded = t.id;
        ready = false;
        audio.src = new URL(t.src, ROOT);
      } else if (ready && Math.abs(audio.currentTime - state.t) > 1) audio.currentTime = state.t;
      audio.play().catch(error => {
        if (error.name === 'NotAllowedError') { pause(); blocked = Date.now(); }
      });
      if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist });
      drawTrack(); drawState(); save(); animate();
    }
    function pause() {
      state.playing = false;
      audio.pause();
      drawState(); save();
    }
    function go(i, on = state.playing) {
      state.i = (i + TRACKS.length) % TRACKS.length;
      state.t = 0;
      state.failed = false;
      if (on) play(); else { drawTrack(); save(); }
      if (dialog.open) showCurrent();
    }
    function step(dir) {
      if (MODES[state.mode][0] !== 'shuffle') return go(state.i + dir);
      let i;
      do { i = Math.floor(Math.random() * TRACKS.length); } while (i === state.i);
      go(i);
    }
    function toggle() {
      if (state.playing) return pause();
      adopt();
      play();
    }
    function jump(t) {
      state.t = Math.min(TRACKS[state.i].length, Math.max(0, t));
      if (ready && loaded === TRACKS[state.i].id) audio.currentTime = state.t;
      drawTime(); save();
    }
    // 停着的时候，别的页面换过歌、放到了后面，就跟上它
    function adopt() {
      const s = load();
      if (state.playing || !s.by || s.by === id) return;
      restore(s);
      drawTrack(); drawState();
    }

    audio.addEventListener('loadedmetadata', () => {
      if (state.t > 0) audio.currentTime = state.t;
      ready = true;
    });
    audio.addEventListener('timeupdate', () => {
      if (!ready || audio.seeking || loaded !== TRACKS[state.i].id) return;
      state.t = audio.currentTime;
      drawTime();
    });
    audio.addEventListener('ended', () => {
      if (MODES[state.mode][0] === 'one') { state.t = 0; play(); } else step(1);
    });
    // 拔耳机、来电、系统里按了暂停
    audio.addEventListener('pause', () => { if (state.playing && audio.paused && !audio.ended) pause(); });
    audio.addEventListener('error', () => {
      if (!loaded) return;
      loaded = null;
      state.failed = true;
      drawTrack(); pause();
    });

    // 按下和松开都在遮罩上才关，从面板里拖出去松手不算
    let down = false;
    dialog.addEventListener('pointerdown', e => { down = e.target === dialog; });
    dialog.addEventListener('click', e => {
      if (e.target === dialog) { if (down) dialog.close(); return; }
      const row = e.target.closest('.mp-row');
      if (row) { const i = +row.dataset.i; if (i === state.i) toggle(); else go(i, true); return; }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'play') toggle();
      if (act === 'prev') { if (state.t > 3) jump(0); else step(-1); }
      if (act === 'next') step(1);
      if (act === 'mode') { state.mode = (state.mode + 1) % MODES.length; drawState(); save(); }
      if (act === 'mute') { if (state.vol === 0) state.vol = 50; else state.muted = !state.muted; drawState(); save(); }
      if (act === 'close') dialog.close();
    });
    // 拖动时只改显示，松手才跳过去
    seek.addEventListener('input', () => { seeking = true; state.t = +seek.value; drawTime(); });
    seek.addEventListener('change', () => { seeking = false; jump(+seek.value); });
    vol.addEventListener('input', () => { state.vol = +vol.value; state.muted = false; drawState(); save(); });

    // 面板里：← → 快退快进 5 秒；空格在按钮上就是按下它（打开时焦点在播放键）
    dialog.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input')) return;
      if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); jump(state.t - 5); }
      if (e.key === 'ArrowRight') { e.preventDefault(); jump(state.t + 5); }
    });

    let opener = null;
    const open = from => {
      opener = from;
      triggers.forEach(b => b.setAttribute('aria-expanded', 'true'));
      adopt();
      dialog.showModal();
      animate();
      showCurrent();
    };
    dialog.addEventListener('close', () => {
      triggers.forEach(b => b.setAttribute('aria-expanded', 'false'));
      if (opener?.offsetParent) opener.focus({ preventScroll: true });
    });
    // 封面的曲线：放着而且面板开着才转
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let last = 0;
    function frame(now) {
      if (!state.playing || !dialog.open || still.matches) { last = 0; return; }
      if (last) phase += Math.min(.1, (now - last) / 1000) * .35;
      last = now;
      coverPath.setAttribute('d', curve(TRACKS[state.i].ratio, phase));
      requestAnimationFrame(frame);
    }
    function animate() { if (!last) { last = performance.now(); requestAnimationFrame(frame); } }

    // ---------- 换页接着放；两个页面不同时响 ----------
    setInterval(() => {
      if (!state.playing) return;
      const s = load();
      if (s.by !== id && s.playing) { state.playing = false; audio.pause(); drawState(); } // 别的页面开始放了，让给它
      else save();
    }, 1000);
    addEventListener('pagehide', () => {
      if (!state.playing) return;
      save(true);
      state.playing = false;
      audio.pause();
    });
    // 跨站时上一页的 pagehide 可能晚到一点，等它两秒；一直没来，说明那一页还开着、还在放，不抢
    function resume(tries = 10) {
      const s = load();
      if (state.playing || !s.playing || Date.now() - s.at > 15000) return;
      if (s.left) { restore(s); play(); } else if (tries) setTimeout(resume, 200, tries - 1);
    }
    // 被浏览器拦下的（按「后退」、Safari）：15 秒内在页面上点一下、按一下就接着放
    for (const type of ['click', 'keydown']) addEventListener(type, e => {
      if (e.target.closest?.(TRIGGER)) return; // 打开面板的，让他在面板里按
      const soon = Date.now() - blocked < 15000;
      blocked = 0;
      if (soon && !state.playing && !dialog.open) play();
    }, true);
    addEventListener('pageshow', e => { if (e.persisted) { drawState(); resume(); } }); // 按「后退」回来
    document.addEventListener('visibilitychange', () => { if (!document.hidden) adopt(); });

    // 锁屏、耳机、键盘上的播放键
    if ('mediaSession' in navigator) {
      const on = { play: toggle, pause, previoustrack: () => step(-1), nexttrack: () => step(1), seekto: e => jump(e.seekTime) };
      for (const [name, fn] of Object.entries(on)) try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* 这个浏览器没有这个键 */ }
    }

    drawTrack();
    drawState();
    resume();
    return open;
  }

  // ---------- 读歌单；没读到的话，下次点再试 ----------
  let ready = null;
  const begin = () => (ready ??= fetch(new URL('data/playlist.json', ROOT), { cache: 'no-cache' })
    .then(res => { if (!res.ok) throw new Error(`playlist ${res.status}`); return res.json(); })
    .then(data => start(data.tracks))
    .catch(error => { ready = null; throw error; }));
  document.addEventListener('click', e => {
    const b = e.target.closest?.(TRIGGER);
    if (b) begin().then(open => open(b)).catch(() => dispatchEvent(new Event('music:error')));
  });
  begin().catch(() => {});
})();
