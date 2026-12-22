/**
 * Adds a Listen button to each lab link that has `data-listen`: a hidden one is there for the
 * player only, whose bar opens it. This is all a page loads up front: the bar comes with the
 * first press, the lab's audio after it.
 *
 *   data-listen        the example's title in the player bar
 *   data-listen-slots  what to compare, a JSON list of [label, keys]: the keys are added to the
 *                      link's own query ("" for the link as it is, "ab=b" for its B side)
 *   data-listen-modes  what the bar's Full amp and Same loudness switches add to the query, a JSON object
 *                      (`Example.modes` in player-bar.js); without it, no switches
 *   data-listen-spot   id of the element the button goes in, large; without it, in front of the link
 *
 * For a page with more to it than a link:
 *   `listen`          the link gets one whenever its example's state or slot changes: `detail.state`,
 *                     and `detail.query` and `detail.slot`, the slot's lab query and index (or null)
 *   `listenrequest`   sent to the link within a press of another button (`detail.opener`), it does
 *                     what the Listen button does
 */

const COPY = Object.freeze({ listen: 'Listen', stop: 'Stop', failed: 'Couldn’t load' });

let bar = null;
let waiting = null;   // the last press while the bar loads: the only one that counts

function addButton(link) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'listen-btn';
  button.innerHTML = '<span class="player-icon" aria-hidden="true"></span><span data-text></span>';

  const say = (text) => {
    button.querySelector('[data-text]').textContent = text;
    button.setAttribute('aria-label', `${text}: ${link.dataset.listen}`);
  };
  /** @param {'stopped'|'loading'|'playing'} state  @param {string|null} [query]  @param {number|null} [slot] */
  const onState = (state, query = null, slot = null) => {
    button.dataset.state = state;
    say(state === 'stopped' ? COPY.listen : COPY.stop);
    link.dispatchEvent(new CustomEvent('listen', { detail: { state, query, slot } }));
  };
  onState('stopped');

  let opener = button;   // the button pressed last, for the focus to go back to
  const example = {
    link,
    get title() { return link.dataset.listen; },
    slots: JSON.parse(link.dataset.listenSlots).map(([label, keys]) => ({ label, keys })),
    modes: link.dataset.listenModes ? JSON.parse(link.dataset.listenModes) : null,
    onState,
    onFail: () => { onState('stopped'); say(COPY.failed); },
    focus: () => opener.focus(),
  };
  const press = (by, fromKeyboard) => {
    const options = { fromKeyboard };
    opener = by;
    // Once loaded, within the press itself: a browser may only let sound start there.
    if (bar) { bar.toggle(example, options); return; }
    const again = waiting?.example === example;
    waiting?.example.onState('stopped');
    waiting = again ? null : { example, options };
    waiting?.example.onState('loading');
    import('../player/player-bar.js').then(({ createPlayerBar }) => {
      bar ??= createPlayerBar();
      const last = waiting;
      waiting = null;
      if (last) bar.toggle(last.example, last.options);
    }).catch(() => {
      waiting?.example.onFail();
      waiting = null;
    });
  };
  button.addEventListener('click', (e) => press(button, e.detail === 0));
  link.addEventListener('listenrequest', ({ detail }) => press(detail.opener, detail.fromKeyboard));
  const spot = document.getElementById(link.dataset.listenSpot ?? '');
  if (spot) spot.append(button);
  else link.before(button);
}

document.querySelectorAll('a[data-listen]').forEach(addButton);
