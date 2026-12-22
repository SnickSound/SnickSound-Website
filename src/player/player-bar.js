/**
 * The article player: one bar at the bottom of the page, there from the first Listen press until
 * it is closed. It plays one example at a time, a lab link and the slots to compare. A slot is
 * the link's query with a few keys added, so what plays is what "Open in Lab" opens. While an
 * example is up its link is followed: a plot that rewrites it is heard live.
 *
 * @typedef {Object} Example
 * @property {HTMLAnchorElement} link
 * @property {string} title  read again at each change of the link
 * @property {{ label: string, keys: string }[]} slots
 * @property {(state: 'stopped'|'loading'|'playing', query?: string|null) => void} onState  with the query of the slot up
 * @property {() => void} focus  back to the button that started it
 */

import { segmented } from '../lab/ui/controls.js';

/** Each lab's audio, by the path of its links: loaded for the first example that needs it. */
const LABS = Object.freeze({
  '/tone-stack/': () => import('./tone-stack.js'),
});

const COPY = Object.freeze({
  bar: 'Clip player', compare: 'Compare', play: 'Play', stop: 'Stop', close: 'Close player', open: ['Open in ', 'Lab'],
  loading: 'Loading…', blocked: 'Tap Play to start', failed: 'Couldn’t load the clip. Tap Play to try again.',
});

/** How often a start that hangs is checked for the browser holding the sound back. */
const BLOCKED_CHECK_MS = 300;

function buildBar() {
  const el = document.createElement('div');   // not a section: the site's sections have their own padding
  el.className = 'player-bar';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', COPY.bar);
  el.hidden = true;
  el.innerHTML = `
    <div class="player-inner">
      <button type="button" class="player-play" data-play><span class="player-icon" aria-hidden="true"></span></button>
      <div class="player-meta"><strong data-title></strong><span role="status" data-status></span></div>
      <div class="player-slots" role="radiogroup" aria-label="${COPY.compare}" data-slots></div>
      <a class="player-open" aria-label="${COPY.open.join('')}" data-open><span data-long>${COPY.open[0]}</span>${COPY.open[1]} <span aria-hidden="true">&rarr;</span></a>
      <button type="button" class="player-close" aria-label="${COPY.close}" data-close><span aria-hidden="true">&times;</span></button>
    </div>`;
  document.body.append(el);
  return el;
}

export function createPlayerBar() {
  const el = buildBar(), part = (name) => el.querySelector(`[data-${name}]`);
  const labs = new Map();      // path → its audio, once loaded
  let audio = null;            // the one the example plays through
  /** @type {Example|null} */
  let example = null;
  let slot = null;             // index of the slot heard; null until the lab says which one the link is
  let linkSlot = null;         // the one the link itself is
  let wanted = false;          // asked to play, whether or not it does yet
  let blocked = false, failed = false, checking = 0, frame = 0;
  let showSlot = () => {};

  // --- What plays ---

  function queryOf(index) {
    const q = new URLSearchParams(example.link.search);
    for (const [k, v] of new URLSearchParams(example.slots[index].keys)) q.set(k, v);
    return q.toString();
  }

  function findLinkSlot() {
    const own = example.link.search;
    return Math.max(0, example.slots.findIndex((_, i) => audio.same(queryOf(i), own)));
  }

  /** The slot heard goes to the audio, the next one ready behind it. */
  function load() {
    audio.load(queryOf(slot), queryOf((slot + 1) % example.slots.length));
  }

  /** A link now on another slot than before takes the bar with it; otherwise the reader's choice stays. */
  function followSlot() {
    const now = findLinkSlot();
    if (slot === null || (linkSlot !== null && now !== linkSlot)) slot = now;
    linkSlot = now;
  }

  function followLink() {
    frame = 0;
    if (!example) return;
    if (audio && slot !== null) {
      followSlot();
      load();
    }
    render();
  }
  const watcher = new MutationObserver(() => { frame ||= requestAnimationFrame(followLink); });

  // --- Transport ---

  function begin(lab) {
    if (audio !== lab) { audio?.stop(); audio = lab; }
    followSlot();
    load();
    audio.play();
    render();
  }

  function start() {
    const asked = example, path = asked.link.pathname;
    wanted = true;
    failed = false;
    // A loaded lab starts within the press: a browser may only let sound start there.
    if (labs.has(path)) { begin(labs.get(path)); return; }
    render();
    LABS[path]().then(({ createLabPlayer }) => {
      if (!labs.has(path)) labs.set(path, createLabPlayer({ onState: render, onMeter() {}, onError: fail, onClipReset() {} }));
      if (wanted && example === asked) begin(labs.get(path));
    }).catch(() => { if (example === asked) fail(); });
  }

  /** Play or stop, within a press. A start the browser held back begins again: this press lets it through. */
  function press() {
    if (blocked) { audio.stop(); audio.play(); }
    else if (wanted) stop();
    else start();
  }

  function stop() {
    wanted = false;
    audio?.stop();
    render();
  }

  function fail() {
    wanted = false;
    failed = true;
    render();
  }

  /** Whether the start is waiting for a tap on the page, not for a download. */
  function watchBlocked(loading) {
    if (!loading) { clearInterval(checking); checking = 0; blocked = false; return; }
    let seen = 0;
    checking ||= setInterval(() => {
      seen = audio?.blocked ? seen + 1 : 0;
      if (blocked === seen > 1) return;
      blocked = seen > 1;
      render();
    }, BLOCKED_CHECK_MS);
  }

  // --- The bar ---

  function render() {
    if (!example) return;
    const playing = wanted && audio?.state === 'playing';
    const state = playing ? 'playing' : wanted ? 'loading' : 'stopped';
    watchBlocked(state === 'loading');
    const canPlay = state === 'stopped' || blocked;
    el.dataset.state = canPlay ? 'stopped' : state;
    part('play').setAttribute('aria-label', canPlay ? COPY.play : COPY.stop);
    part('status').textContent = failed ? COPY.failed : blocked ? COPY.blocked : state === 'loading' ? COPY.loading : audio?.clipLabel ?? '';
    part('open').href = slot === null ? example.link.href : `${example.link.pathname}?${queryOf(slot)}`;
    part('title').textContent = example.title;
    showSlot();
    example.onState(canPlay ? 'stopped' : state, slot === null ? null : queryOf(slot));
  }

  function show(next) {
    example?.onState('stopped');
    watcher.disconnect();
    example = next;
    slot = linkSlot = null;
    watcher.observe(next.link, { attributes: true, attributeFilter: ['href'] });
    showSlot = segmented(part('slots'), next.slots.map(({ label }, id) => ({ id, label })), (id) => id === slot, (id) => {
      slot = id;
      if (audio && linkSlot !== null) load();
      render();
    });
    el.hidden = false;
    document.documentElement.classList.add('has-player');
  }

  function close() {
    const inside = el.contains(document.activeElement), { focus } = example;
    stop();
    watcher.disconnect();
    example = null;
    el.hidden = true;
    document.documentElement.classList.remove('has-player');
    if (inside) focus();
  }

  part('play').addEventListener('click', press);
  part('close').addEventListener('click', close);
  part('open').addEventListener('click', stop);
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  // A page kept for the back button comes back silent.
  window.addEventListener('pagehide', () => { if (example) stop(); });
  // Room at the end of the page, and for focus, as tall as the bar.
  new ResizeObserver(() => {
    if (!el.hidden) document.documentElement.style.setProperty('--player-height', `${el.offsetHeight}px`);
  }).observe(el);

  return {
    /** An example's Listen button: starts it, or stops it when it is the one playing. */
    toggle(next, { fromKeyboard = false } = {}) {
      if (next === example && wanted && !blocked) { stop(); return; }
      if (next === example) press();
      else { show(next); start(); }
      if (fromKeyboard) part('play').focus();
    },
  };
}
