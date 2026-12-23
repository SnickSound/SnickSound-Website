/**
 * Listening on the Bright Cap Bench Note's plots: the lab link each plot keeps on its settings, for
 * the article player to follow (listen-links.js), and the mark on the curve heard.
 */

import { SPEAKER_ICON } from './speaker-icon.js';

const inPf = (farads) => `${Math.round(farads * 1e12)}p`;

/**
 * The plots' flat test bed in Gain Control Lab, both sides of it: V1's cathode unbypassed on 1.5k, no
 * peaker, Master at 2. CM out of the circuit keeps its usual value there, for the reader to put back.
 * @param {{ gain: number, cm: number, parts?: string, a?: string, b?: string }} o  `cm` in farads, 0 for
 *        none; `parts`, more of the lab's keys on both sides, `a` and `b` on one
 */
export function testBedHref({ gain, cm, parts = '', a = '', b = '' }) {
  const bed = `p=jcm800&g=${gain}&rk=1.5k&ck=25u&off=${cm > 0 ? 'ck' : 'ck-cm'}&pk=off&ms=2&cm=${inPf(cm > 0 ? cm : 20e-12)}`;
  const side = (prefix, own) => [bed, parts, own].filter(Boolean).join('&').split('&').map((key) => prefix + key).join('&');
  return `/gain-control/?v=1&${side('', a)}&${side('b.', b)}`;
}

/** An amp's preset as it comes, on both sides, with its Bright switch off on B. */
export function stockHref({ preset, gain, miller }) {
  const side = (prefix) => `${prefix}p=${preset}&${prefix}g=${gain}${miller ? '' : `&${prefix}off=cm`}`;
  return `/gain-control/?v=1&${side('')}&${side('b.')}&b.bs=0`;
}

/** Puts a plot's settings on its link: what plays, and what the player calls it. */
export function setListen(link, href, title) {
  if (!link) return;
  if (link.dataset.listen !== title) link.dataset.listen = title;
  if (link.getAttribute('href') !== href) link.setAttribute('href', href);
}

/**
 * Follows the player on a plot's link.
 * @param {HTMLAnchorElement|null} link
 * @param {string[]} traces  the curve of each slot, by its legend button's `data-trace-toggle`
 * @param {() => void} onChange
 * @returns {{ heard: string|null }}  the curve playing
 */
export function followListen(link, traces, onChange) {
  const listening = { heard: null };
  link?.addEventListener('listen', ({ detail: { state, slot } }) => {
    const now = state === 'playing' ? traces[slot] : null;
    if (now === listening.heard) return;
    listening.heard = now;
    onChange();
  });
  return listening;
}

/** The speaker in place of the dash, on the legend button of the curve heard. */
export function markLegend(button, on) {
  const swatch = button.querySelector('.plot-legend-swatch'), icon = button.querySelector('svg');
  swatch.style.display = on ? 'none' : '';
  if (on && !icon) swatch.insertAdjacentHTML('afterend', SPEAKER_ICON);
  else if (!on) icon?.remove();
}

/** Strokes a curve's path: the one heard with a halo, the others behind it. */
export function strokeCurve(ctx, path, { id, heard, color, width, dash }) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  if (heard === id) {
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = width + 4.5;
    ctx.stroke(path);
  }
  ctx.globalAlpha = heard && heard !== id ? 0.55 : 1;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke(path);
  ctx.restore();
}
