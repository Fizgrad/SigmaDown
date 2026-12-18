const STORAGE_KEY = 'sigmadown.pane-layout.v2';
const LEGACY_STORAGE_KEY = 'sigmadown.pane-widths.v1';
export const PANE_NAMES = ['sidebar', 'editor', 'content'];
export const PANE_MIN = { sidebar: 120, editor: 160, content: 220 };
export const PANE_MAX = { sidebar: 420, editor: Infinity, content: Infinity };
const DEFAULT_DESIRED = { sidebar: 240, editor: 360, content: null };
const FALLBACK_SPLITTER = 8;

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
const usable = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const sumOf = values => values.reduce((total, value) => total + value, 0);

/**
 * Fit the visible panes into `available` pixels.
 * - `desired` holds each pane's preferred width; a missing content width means "take the rest".
 * - Growth goes to the rightmost (flex) pane first so the reading pane absorbs window resizes.
 * - Shortfalls come out of the flex pane first, then proportionally from the others.
 */
export function fitPaneWidths(visible, desired, available) {
  const panes = PANE_NAMES.filter(pane => visible[pane]);
  const widths = { sidebar: 0, editor: 0, content: 0 };
  if (!panes.length || !(available > 0)) return widths;
  if (panes.length === 1) {
    const only = panes[0];
    if (only === 'sidebar') {
      // A lone table of contents keeps its column width instead of stretching across the window.
      const want = usable(desired.sidebar) ? desired.sidebar : DEFAULT_DESIRED.sidebar;
      const min = Math.min(PANE_MIN.sidebar, available);
      const max = Math.min(PANE_MAX.sidebar, available);
      widths.sidebar = clamp(want, min, Math.max(min, max));
    } else {
      widths[only] = available;
    }
    return widths;
  }

  const mins = panes.map(pane => PANE_MIN[pane]);
  const minSum = sumOf(mins);
  if (available <= minSum) {
    panes.forEach((pane, index) => { widths[pane] = available * mins[index] / minSum; });
    return widths;
  }

  const sizes = panes.map((pane, index) => {
    const want = usable(desired[pane]) ? desired[pane] : mins[index];
    return clamp(want, mins[index], PANE_MAX[pane]);
  });
  const flex = panes.length - 1;
  const used = sumOf(sizes);

  if (used < available) {
    sizes[flex] += available - used;
  } else if (used > available) {
    let deficit = used - available;
    const given = Math.min(deficit, sizes[flex] - mins[flex]);
    sizes[flex] -= given;
    deficit -= given;
    if (deficit > 1e-6) {
      const others = panes.map((_, index) => index).filter(index => index !== flex && sizes[index] > mins[index]);
      const capacity = sumOf(others.map(index => sizes[index] - mins[index]));
      if (capacity > 0) {
        const ratio = Math.min(1, deficit / capacity);
        others.forEach(index => { sizes[index] -= (sizes[index] - mins[index]) * ratio; });
      }
    }
  }

  panes.forEach((pane, index) => { widths[pane] = sizes[index]; });
  return widths;
}

export function createPaneLayout({ container, panes, splitters, closeButtons = {}, dock = null, dockButtons = {}, onExitEdit = null }) {
  const desired = { ...DEFAULT_DESIRED };
  const visible = { sidebar: true, editor: false, content: true };
  const current = { sidebar: 0, editor: 0, content: 0 };
  let editing = false;

  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (stored && typeof stored === 'object') {
      if (usable(stored.widths?.sidebar)) desired.sidebar = stored.widths.sidebar;
      if (usable(stored.widths?.editor)) desired.editor = stored.widths.editor;
      if (usable(stored.widths?.content)) desired.content = stored.widths.content;
      if (typeof stored.open?.sidebar === 'boolean') visible.sidebar = stored.open.sidebar;
      if (typeof stored.open?.content === 'boolean') visible.content = stored.open.content;
    } else {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || 'null');
      if (usable(legacy?.sidebar)) desired.sidebar = legacy.sidebar;
      if (usable(legacy?.editor)) desired.editor = legacy.editor;
    }
  } catch { /* Layout remains usable when storage is unavailable. */ }

  function splitterGap() {
    const parsed = parseFloat(getComputedStyle(container).getPropertyValue('--splitter-size'));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : FALLBACK_SPLITTER;
  }

  function pairFor(which) {
    if (which === 'sidebar') {
      if (!visible.sidebar) return null;
      if (visible.editor) return ['sidebar', 'editor'];
      if (visible.content) return ['sidebar', 'content'];
      return null;
    }
    if (which === 'editor') return visible.editor && visible.content ? ['editor', 'content'] : null;
    return null;
  }

  function boundsFor(pair) {
    const [left, right] = pair;
    const total = current[left] + current[right];
    const minLeft = Math.min(PANE_MIN[left], Math.floor(total * PANE_MIN[left] / (PANE_MIN[left] + PANE_MIN[right])));
    const minRight = Math.min(PANE_MIN[right], total - minLeft);
    const maxLeft = Math.max(minLeft, Math.min(PANE_MAX[left], total - minRight));
    return { total, minLeft, maxLeft };
  }

  function replayAppear(node) {
    if (!node) return;
    node.classList.remove('is-appearing');
    void node.offsetWidth;
    node.classList.add('is-appearing');
    node.addEventListener('animationend', () => node.classList.remove('is-appearing'), { once: true });
  }

  function apply() {
    const paneList = PANE_NAMES.filter(pane => visible[pane]);
    const available = Math.max(0, container.clientWidth - splitterGap() * Math.max(0, paneList.length - 1));
    const widths = fitPaneWidths(visible, desired, available);

    current.sidebar = 0;
    current.editor = 0;
    current.content = 0;
    if (paneList.length === 1) {
      current[paneList[0]] = Math.round(widths[paneList[0]]);
    } else if (paneList.length > 1) {
      const flexible = paneList[paneList.length - 1];
      let fixed = 0;
      for (const pane of paneList) {
        if (pane === flexible) continue;
        current[pane] = Math.round(widths[pane]);
        fixed += current[pane];
      }
      current[flexible] = Math.max(0, Math.round(available) - fixed);
    }

    for (const pane of PANE_NAMES) {
      if (panes[pane]) panes[pane].hidden = !visible[pane];
    }
    container.style.setProperty('--sidebar-width', `${current.sidebar}px`);
    container.style.setProperty('--editor-width', `${current.editor}px`);
    container.style.setProperty('--content-width', `${current.content}px`);

    for (const which of ['sidebar', 'editor']) {
      const handle = splitters?.[which];
      if (!handle) continue;
      const pair = pairFor(which);
      handle.hidden = !pair;
      if (!pair) continue;
      const { minLeft, maxLeft } = boundsFor(pair);
      handle.setAttribute('aria-valuemin', String(Math.round(minLeft)));
      handle.setAttribute('aria-valuemax', String(Math.round(maxLeft)));
      handle.setAttribute('aria-valuenow', String(Math.round(current[pair[0]])));
    }

    if (dock) {
      const collapsed = ['sidebar', 'content'].filter(pane => !visible[pane]);
      dock.hidden = collapsed.length === 0;
      for (const pane of ['sidebar', 'content']) {
        if (dockButtons[pane]) dockButtons[pane].hidden = visible[pane];
      }
    }
  }

  function persist() {
    try {
      const widths = { sidebar: Math.round(desired.sidebar), editor: Math.round(desired.editor) };
      if (usable(desired.content)) widths.content = Math.round(desired.content);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ widths, open: { sidebar: visible.sidebar, content: visible.content } }));
    } catch { /* Private mode can disable storage. */ }
  }

  function setPaneOpen(pane, open, { save = true, focus = false } = {}) {
    if (pane === 'editor' || visible[pane] === open) return;
    visible[pane] = open;
    if (open) replayAppear(panes[pane]);
    apply();
    if (save) persist();
    if (focus) (open ? closeButtons[pane] : dockButtons[pane])?.focus({ preventScroll: true });
  }

  function setEditing(value) {
    const next = !!value;
    if (editing === next) { apply(); return; }
    editing = next;
    visible.editor = next;
    if (next) replayAppear(panes.editor);
    apply();
  }

  function moveBoundary(pair, value) {
    const [left, right] = pair;
    const { total, minLeft, maxLeft } = boundsFor(pair);
    const next = Math.round(clamp(value, minLeft, maxLeft));
    desired[left] = next;
    desired[right] = total - next;
    apply();
  }

  for (const pane of PANE_NAMES) {
    closeButtons[pane]?.addEventListener('click', () => {
      if (pane === 'editor') {
        if (onExitEdit) onExitEdit();
        else setEditing(false);
        return;
      }
      setPaneOpen(pane, false, { focus: true });
    });
  }
  for (const pane of ['sidebar', 'content']) {
    dockButtons[pane]?.addEventListener('click', () => setPaneOpen(pane, true, { focus: true }));
  }

  for (const which of ['sidebar', 'editor']) {
    const handle = splitters?.[which];
    if (!handle) continue;
    let drag = null;
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      const pair = pairFor(which);
      if (!pair) return;
      event.preventDefault();
      drag = { id: event.pointerId, pair, x: event.clientX, left: current[pair[0]] };
      handle.setPointerCapture(event.pointerId);
      handle.classList.add('is-dragging');
      document.body.classList.add('is-resizing-panes');
    });
    handle.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      moveBoundary(drag.pair, drag.left + event.clientX - drag.x);
    });
    function finish(event) {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      handle.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing-panes');
      persist();
    }
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('lostpointercapture', finish);
    handle.addEventListener('keydown', event => {
      const pair = pairFor(which);
      if (!pair) return;
      const { minLeft, maxLeft } = boundsFor(pair);
      const step = event.shiftKey ? 48 : 16;
      let target;
      if (event.key === 'ArrowLeft') target = current[pair[0]] - step;
      else if (event.key === 'ArrowRight') target = current[pair[0]] + step;
      else if (event.key === 'Home') target = minLeft;
      else if (event.key === 'End') target = maxLeft;
      else return;
      event.preventDefault();
      moveBoundary(pair, target);
      persist();
    });
  }

  const observer = new ResizeObserver(apply);
  observer.observe(container);
  apply();

  return {
    setEditing,
    openPane(pane) { setPaneOpen(pane, true); },
    closePane(pane, options = {}) {
      if (pane === 'editor') {
        if (onExitEdit) onExitEdit();
        else setEditing(false);
        return;
      }
      setPaneOpen(pane, false, options);
    },
    isOpen(pane) { return !!visible[pane]; },
    widths() { return { ...current }; }
  };
}