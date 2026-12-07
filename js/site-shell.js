/* Shared shell: presentation state only. Audio and timer nodes are never recreated. */
(() => {
  'use strict';
  const root = document.documentElement;
  if (window.sitePanels) return;
  const mobile = matchMedia('(max-width: 900px)');
  const panels = new Map();
  const stack = [];
  const focusable = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])';

  // Modules (search, theme, …) react to these instead of owning the buttons.
  function emit(type, key) {
    window.dispatchEvent(new CustomEvent(type, { detail: { key } }));
  }
  // Popovers (theme) are non-modal: no backdrop, no focus trap, the page stays usable.
  // A popover marked data-mobile-panel="sheet" opens as a modal bottom sheet on mobile instead;
  // the mode is fixed when it opens, so a breakpoint change can never mix the two lifecycles.
  const modeFor = dialog => dialog.dataset.panel !== 'popover' ? 'modal'
    : dialog.dataset.mobilePanel === 'sheet' && mobile.matches ? 'sheet' : 'popover';
  const isPopover = key => {
    const panel = panels.get(key);
    return Boolean(panel) && (panel.mode || modeFor(panel.dialog)) === 'popover';
  };
  function syncModalState() {
    root.classList.toggle('has-tool-panel', stack.some(key => !isPopover(key)));
    document.querySelectorAll('[data-tool]').forEach(button => {
      button.setAttribute('aria-expanded', String(Boolean(panels.get(button.dataset.tool)?.dialog.open)));
    });
  }
  function close(key, restore = true) {
    const panel = panels.get(key);
    if (!panel?.dialog.open) return;
    // Close children first, so focus never goes behind a remaining modal.
    const index = stack.indexOf(key);
    while (stack.length > index + 1) close(stack.at(-1), false);
    stack.splice(index, 1);
    panel.dialog.close();
    if (isPopover(key)) popoverCleanup();
    panel.onClose?.();
    syncModalState();
    emit('site-panel:close', key);
    if (restore) {
      const target = panel.trigger?.isConnected && panel.trigger.getClientRects().length
        ? panel.trigger : document.querySelector(`[data-tool="${key}"]`);
      target?.focus({ preventScroll: true });
    }
  }
  function open(key, trigger = document.activeElement, nested = false) {
    const panel = panels.get(key);
    if (!panel || panel.dialog.open) return;
    // A control inside an open dialog that switches panels returns focus to the
    // original shell button, not to an element inside the dialog being replaced.
    if (!nested && trigger?.closest('dialog[open]') && stack.length) trigger = panels.get(stack.at(-1)).trigger;
    if (!nested) while (stack.length) close(stack.at(-1), false);
    panel.trigger = trigger;
    panel.mode = modeFor(panel.dialog);
    panel.dialog.dataset.mode = panel.mode;
    if (panel.mode === 'popover') {
      panel.dialog.show();
      placePopover(key);
      popoverWatch(key);
    } else {
      // A sheet is laid out by CSS; drop any desktop anchoring left from an earlier popover.
      if (panel.mode === 'sheet') ['left', 'top', 'max-height'].forEach(prop => panel.dialog.style.removeProperty(prop));
      panel.dialog.showModal();
    }
    stack.push(key);
    syncModalState();
    emit('site-panel:open', key);
    requestAnimationFrame(() => syncFades(panel.dialog));
    // Text inputs (search) take focus; music focuses its play button rather than the playlist filter,
    // so touch devices do not pop the keyboard on open.
    const first = panel.dialog.querySelector('[data-autofocus]:not(:disabled), [autofocus], input[type="text"]:not([hidden])');
    (first || panel.dialog.querySelector(focusable))?.focus({ preventScroll: true });
  }
  // Scroll hint for inner scroll areas marked [data-scroll-fade]: data-fade-bottom is set only while
  // content continues below. Updated on scroll / resize / interaction inside the panel, never polled.
  function syncFades(dialog) {
    dialog.querySelectorAll('[data-scroll-fade]').forEach(el => {
      el.toggleAttribute('data-fade-bottom', el.scrollHeight - el.clientHeight - el.scrollTop > 2);
    });
  }
  const fadeObserver = new ResizeObserver(entries => {
    new Set(entries.map(entry => entry.target.closest('dialog'))).forEach(dialog => dialog && syncFades(dialog));
  });
  function register(key, dialog, onClose) {
    panels.set(key, { dialog, onClose });
    dialog.querySelectorAll('[data-scroll-fade]').forEach(el => fadeObserver.observe(el));
    dialog.addEventListener('scroll', () => syncFades(dialog), { capture: true, passive: true });
    ['input', 'click'].forEach(type => dialog.addEventListener(type, () => requestAnimationFrame(() => syncFades(dialog))));
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(key); });
    let backdropDown = false;
    dialog.addEventListener('pointerdown', event => {
      const rect = dialog.getBoundingClientRect();
      backdropDown = event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog && backdropDown) close(key);
      if (event.target.closest('[data-tool-close]')) close(key);
    });
  }
  function adopt(key, content, label, onClose) {
    if (panels.has(key)) return panels.get(key).dialog;
    const dialog = document.createElement('dialog');
    dialog.className = 'tool-dialog tool-dialog--legacy';
    dialog.setAttribute('aria-label', label);
    document.body.append(dialog);
    dialog.append(content);
    register(key, dialog, onClose);
    return dialog;
  }
  function toggle(key, trigger) {
    if (panels.get(key)?.dialog.open) close(key);
    else open(key, trigger);
  }

  // Popover placement: desktop beside the rail button, mobile under the toolbar button, always on screen.
  function anchorFor(key) {
    const trigger = panels.get(key).trigger;
    if (trigger?.isConnected && trigger.getClientRects().length) return trigger;
    return [...document.querySelectorAll(`[data-tool="${key}"]`)].find(el => el.getClientRects().length);
  }
  function placePopover(key) {
    const { dialog } = panels.get(key);
    const anchor = anchorFor(key);
    if (!anchor || !dialog.open) return;
    const r = anchor.getBoundingClientRect();
    const view = window.visualViewport;
    const vw = document.documentElement.clientWidth, vh = view ? view.height : innerHeight;
    const edge = 8, gap = 10;
    // Tool buttons sit in the top-right page bar: the panel opens below them, right-aligned.
    let top = r.bottom + gap;
    dialog.style.maxHeight = `${Math.max(160, vh - top - edge)}px`;
    const w = dialog.offsetWidth, h = dialog.offsetHeight;
    let left = r.right - w;
    left = Math.min(Math.max(left, edge), vw - w - edge);
    top = Math.min(Math.max(top, edge), vh - h - edge);
    dialog.style.left = `${Math.round(left)}px`;
    dialog.style.top = `${Math.round(top)}px`;
    dialog.dataset.side = 'bottom';
  }
  let popoverStop = null;
  function popoverWatch(key) {
    popoverCleanup();
    const { dialog } = panels.get(key);
    const reposition = () => placePopover(key);
    const observer = new ResizeObserver(reposition);
    observer.observe(dialog);
    const outside = event => {
      if (dialog.contains(event.target) || event.target.closest?.(`[data-tool="${key}"]`)) return;
      close(key, false); // The click still reaches the page; focus goes where the user clicked.
    };
    window.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('resize', reposition);
    document.addEventListener('pointerdown', outside, true);
    popoverStop = () => {
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      window.visualViewport?.removeEventListener('resize', reposition);
      document.removeEventListener('pointerdown', outside, true);
    };
  }
  function popoverCleanup() { popoverStop?.(); popoverStop = null; }

  window.sitePanels = { open, close, toggle, adopt, get active() { return stack.at(-1); } };
  document.querySelectorAll('dialog[id^="tool-"]').forEach(dialog => register(dialog.id.slice(5), dialog));
  // Capture Esc before legacy document handlers; exactly one layer closes per press.
  document.addEventListener('keydown', event => {
    if (!stack.length) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation(); close(stack.at(-1));
    } else if (event.key === 'Tab' && !isPopover(stack.at(-1))) {
      const dialog = panels.get(stack.at(-1)).dialog;
      const items = [...dialog.querySelectorAll(focusable)].filter(el => el.getClientRects().length && !el.closest('[hidden], [inert]'));
      const first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }, true);

  // One delegated handler for every tool button (page bar on About / Activity, corner buttons on the portal).
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-tool]');
    if (!button || !panels.has(button.dataset.tool)) return;
    toggle(button.dataset.tool, button);
  });

  // A panel whose mode depends on the breakpoint (theme: popover ↔ sheet) closes instead of switching while open.
  mobile.addEventListener('change', () => {
    [...stack].reverse().forEach(key => {
      const panel = panels.get(key);
      if (panel.mode !== modeFor(panel.dialog)) close(key, false);
    });
  });
})();
