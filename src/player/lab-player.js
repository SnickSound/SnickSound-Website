/**
 * What the article player needs of a lab's audio, on top of `createAudio`: a query in, its sound
 * out, and silence from one circuit to another. Each lab brings its own (tone-stack.js,
 * gain-control.js).
 */

/** Silence kept after another circuit comes in: its first blocks are the ones a phone may not keep up with. */
const SETTLE_MS = 200;

/**
 * @param {Object} lab
 * @param {(hooks: Object) => Object} lab.create  the lab's audio, from `createAudio`'s hooks
 * @param {(query: string) => { spec: Object, cab: string }} lab.setupOf  what a query plays
 * @param {(setup: { spec: Object }) => string} lab.circuitOf  the preset: the sound stops from one to another
 * @param {string} lab.ampOut  what plays with Full amp off, after the clip's name in the bar
 * @param {Object} hooks  as `createAudio`'s
 */
export function labPlayer({ create, setupOf, circuitOf, ampOut }, hooks) {
  let circuit = null, busy = false, hushed = false, settling = 0;
  const audio = create({
    ...hooks,
    onBusy(now) {
      busy = now;
      if (hushed) settle();
      hooks.onState({ state: audio.state });
    },
  });

  /** From one circuit to another the sound stops until the new one plays: the old one would play on under its name. */
  function hush() {
    hushed = true;
    audio.setLevel(0);
    settle();
  }
  function settle() {
    clearTimeout(settling);
    if (!busy) settling = setTimeout(() => { hushed = false; audio.setLevel(1); }, SETTLE_MS);
  }

  return {
    play: audio.play,
    stop: audio.stop,
    ampOut,
    get state() { return audio.state; },
    /** Playing, but what was asked last still loads. */
    get busy() { return busy; },
    get clipLabel() { return audio.clipLabel(audio.clipId); },
    /** The browser holds the sound back until the page is tapped again. */
    get blocked() { return audio.state === 'loading' && !!audio.analyser && audio.analyser.context.state !== 'running'; },
    /** Whether two queries sound the same. */
    same: (a, b) => JSON.stringify(setupOf(a)) === JSON.stringify(setupOf(b)),
    /** Plays `query` from now on, with `next` made ready for a switch. */
    load(query, next) {
      const now = setupOf(query), then = setupOf(next), other = circuit !== null && circuit !== circuitOf(now);
      circuit = circuitOf(now);
      if (other) hush();
      audio.setCab(now.cab);
      audio.setStack(now.spec);
      audio.setStandby(then.spec, then.cab);
    },
  };
}
