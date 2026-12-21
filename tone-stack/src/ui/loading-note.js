/**
 * The "Loading…" note under the lab's top bar, while audio waits on a download.
 * It shows only after `showDelayMs`, so cached loads never flash it, and once
 * shown stays at least `minShowMs`. It never takes pointer input.
 */

/**
 * @param {HTMLElement} el  hidden at first; holds a `[data-text]` element for the copy
 * @returns {(want: boolean) => void}
 */
export function createLoadingNote(el, { text = "Loading…", showDelayMs = 250, minShowMs = 400 } = {}) {
  const label = el.querySelector("[data-text]") ?? el;
  let want = false, timer = 0, shownAt = 0;
  // The text is set on show (not kept while hidden) so the status is announced.
  const show = () => { el.hidden = false; label.textContent = text; shownAt = performance.now(); };
  const hide = () => { el.hidden = true; label.textContent = ""; };
  return (next) => {
    if (next === want) return;
    want = next;
    clearTimeout(timer);
    if (want) {
      if (el.hidden) timer = setTimeout(show, showDelayMs);
    } else if (!el.hidden) {
      timer = setTimeout(hide, Math.max(0, shownAt + minShowMs - performance.now()));
    }
  };
}
