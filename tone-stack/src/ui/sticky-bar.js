/**
 * Computes `--ab-stick-top` for the sticky top bar (`position: sticky` in CSS):
 * pins below a sticky `.site-header` on desktop, and lifts rows above the A/B
 * controls row out of view when wrapped.
 */
export function pinTopBar(bar, controls, header = document.querySelector(".site-header")) {
  const place = () => {
    const headerH = header && getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().height : 0;
    const top = controls.offsetTop, bottom = top + controls.offsetHeight;
    const rowTop = Math.min(...[...bar.children]
      .filter((c) => c.offsetTop < bottom && c.offsetTop + c.offsetHeight > top)
      .map((c) => c.offsetTop));
    const lift = Math.max(0, rowTop - parseFloat(getComputedStyle(bar).paddingTop));
    bar.style.setProperty("--ab-stick-top", `${Math.round(headerH - lift)}px`);
  };
  const ro = new ResizeObserver(place);
  ro.observe(bar);
  if (header) ro.observe(header);
  document.fonts?.ready.then(place);
  place();
}
