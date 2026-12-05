(() => {
  'use strict';

  // Grand Line browser-side deterrence. This is not an authorization boundary.
  if (window.__GRAND_LINE_INSPECTION_GUARD__) return;

  const blockedShortcuts = (event) => {
    const key = String(event.key || '').toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;

    return (
      key === 'f12' ||
      (modifier && event.shiftKey && ['i', 'j', 'c'].includes(key)) ||
      (modifier && key === 'u')
    );
  };

  const isEditableTarget = (target) => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]'
    ));
  };

  const onKeyDown = (event) => {
    if (!event.isTrusted || !blockedShortcuts(event)) return;

    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') {
      event.stopImmediatePropagation();
    }

    window.dispatchEvent(new CustomEvent('grandline:inspection-attempt', {
      detail: { method: 'keyboard-shortcut', key: event.key }
    }));
  };

  const onContextMenu = (event) => {
    if (!event.isTrusted || isEditableTarget(event.target)) return;
    event.preventDefault();

    window.dispatchEvent(new CustomEvent('grandline:inspection-attempt', {
      detail: { method: 'context-menu' }
    }));
  };

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('contextmenu', onContextMenu, true);

  window.__GRAND_LINE_INSPECTION_GUARD__ = Object.freeze({
    enabled: true,
    limitations: 'Deterrence only; browser menus, extensions, remote debugging and other tools may bypass it.'
  });
})();
