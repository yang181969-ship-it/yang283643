/* =============================================================
 * js/site-shell.js —— 面板的开关（现在只有音乐面板 #tool-music）
 *
 * [data-tool="<名字>"] 的按钮打开 <dialog id="tool-<名字>">，原生 showModal()：焦点留在面板里，Esc 关闭。
 * 打开、关闭时发出 site-panel:open / site-panel:close（detail.key 是名字），播放器在 js/music-player.js 监听。
 * ============================================================= */
(() => {
  'use strict';
  const panels = new Map(); // 名字 → { dialog, trigger }
  const emit = (type, key) => window.dispatchEvent(new CustomEvent(type, { detail: { key } }));
  const buttons = key => document.querySelectorAll(`[data-tool="${key}"]`);
  const expand = (key, on) => buttons(key).forEach(button => button.setAttribute('aria-expanded', String(on)));

  // [data-scroll-fade]：下面还有内容时标 data-fade-bottom，底边淡出（样式在 layout/_shell.scss）
  function syncFades(dialog) {
    dialog.querySelectorAll('[data-scroll-fade]').forEach(el => {
      el.toggleAttribute('data-fade-bottom', el.scrollHeight - el.clientHeight - el.scrollTop > 2);
    });
  }

  function open(key, trigger = document.activeElement) {
    const panel = panels.get(key);
    if (!panel || panel.dialog.open) return;
    panel.trigger = trigger;
    panel.dialog.showModal();
    expand(key, true);
    emit('site-panel:open', key);
    requestAnimationFrame(() => syncFades(panel.dialog));
    // 焦点给播放键，不给搜索框，免得手机上弹出键盘
    (panel.dialog.querySelector('[data-autofocus]:not(:disabled)') || panel.dialog.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
  }
  const close = key => panels.get(key)?.dialog.close();

  document.querySelectorAll('dialog[id^="tool-"]').forEach(dialog => {
    const key = dialog.id.slice(5);
    const panel = { dialog, trigger: null };
    panels.set(key, panel);
    const refresh = () => requestAnimationFrame(() => syncFades(dialog));
    new ResizeObserver(refresh).observe(dialog);
    dialog.addEventListener('scroll', refresh, { capture: true, passive: true });
    dialog.addEventListener('input', refresh);

    dialog.addEventListener('close', () => {
      expand(key, false);
      emit('site-panel:close', key);
      (panel.trigger?.isConnected ? panel.trigger : buttons(key)[0])?.focus({ preventScroll: true });
    });
    // 点遮罩关闭：按下和松开都要在遮罩上，从面板里拖出去松手不算
    let backdropDown = false;
    dialog.addEventListener('pointerdown', event => {
      const rect = dialog.getBoundingClientRect();
      backdropDown = event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
    });
    dialog.addEventListener('click', event => {
      if ((event.target === dialog && backdropDown) || event.target.closest('[data-tool-close]')) close(key);
      refresh();
    });
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-tool]');
    if (button) open(button.dataset.tool, button);
  });

  window.sitePanels = { open, close };
})();
