/**
 * What a pedal's input does to the guitar. A DI has the pickup, the pots and the cable in it already, resonance
 * included, as the interface it was recorded into loads them. A pedal is another load, so only the change
 * from one to the other is applied: none for a pedal of an interface's own 1M, a little off or onto the
 * resonance around that, and another response altogether into a few kΩ.
 *
 * The guitar's controls are on 10. No DOM access (AudioWorklet-safe).
 */

import { attenuate, par } from "../../../src/lab/models/snapshots/stages.js";

/** What a DI is taken to be recorded into: an instrument input. */
export const DI_LOAD = 1e6;
/** 4 or 5 m of cable. */
const CABLE = 470e-12;

/** `l` with `loss` across it: the coil and the eddy currents in the metal around it. `pots`: Volume and Tone, side by side. */
const coil = ({ r, l, loss, winding, pots }) => Object.freeze({ r, l, loss, c: winding + CABLE, g: 1 / pots });

/**
 * By pickup type (src/lab/models/pickups.js). `hotsingle`, `paf` and `hot` are an SSL-5, a Jazz and a JB as
 * measured on guitarnuts2.proboards.com, `l` and `loss` fitted to the peak measured into 200k and 470 pF.
 * `single` is Fender's own figures for a vintage Strat set, its loss the SSL-5's by inductance. An active one is
 * EMG's: 10k into 25k pots, and no coil for the cable or the pedal to resonate with.
 */
const GUITARS = Object.freeze({
  single: coil({ r: 5.9e3, l: 2.5, loss: 600e3, winding: 130e-12, pots: 125e3 }),
  hotsingle: coil({ r: 13.7e3, l: 6.3, loss: 1.5e6, winding: 137e-12, pots: 125e3 }),
  paf: coil({ r: 7.8e3, l: 3, loss: 190e3, winding: 112e-12, pots: 250e3 }),
  hot: coil({ r: 16.8e3, l: 6.3, loss: 290e3, winding: 128e-12, pots: 250e3 }),
  active: Object.freeze({ r: par(10e3, 12.5e3) }),
  hotactive: Object.freeze({ r: par(10e3, 12.5e3) }),
});

const TWO_PI = 2 * Math.PI;

/**
 * A guitar's own signal over what reaches a conductance `g`, by powers of s: a0 + a1·s + a2·s². The coil's loss
 * leaves a zero too, the same into any load, so it drops out of the change between two.
 */
function divider({ r, l, loss, c, g: pots }, g) {
  const G = pots + g, coil = l * (1 + r / loss);
  return [1 + r * G, l / loss + r * c + coil * G, coil * c];
}

/** A second-order polynomial's corner (Hz) and Q. */
const corner = ([a0, a1, a2]) => ({ hz: Math.sqrt(a0 / a2) / TWO_PI, q: Math.sqrt(a0 * a2) / a1 });

/**
 * Into a pedal of `zIn` ohms, from a DI: the resonance a little lower or higher. The corner itself
 * moves by 1% at most, so the two share one.
 * @param {string} pickup  @param {number} zIn
 */
export function pickupInto(pickup, zIn) {
  const guitar = GUITARS[pickup];
  if (zIn === DI_LOAD) return [];
  if (!guitar.l) return [attenuate((1 + guitar.r / DI_LOAD) / (1 + guitar.r / zIn))];
  const di = divider(guitar, 1 / DI_LOAD), pedal = divider(guitar, 1 / zIn), a = corner(di), b = corner(pedal);
  return [attenuate(di[0] / pedal[0]), { type: "resonance", hz: Math.sqrt(a.hz * b.hz), qn: a.q, qd: b.q }];
}

/** The guitar into `cap` and then `zIn` ohms, by powers of s: b0 + … + b3·s³ (`divider`). */
function dividerThrough(cap, guitar, zIn) {
  const [a0, a1, a2] = divider(guitar, 0), tau = cap * zIn;
  return [a0, a1 + a0 * tau + cap * guitar.r, a2 + a1 * tau + cap * guitar.l * (1 + guitar.r / guitar.loss), a2 * tau];
}

/**
 * Into a pedal of a few kΩ behind a small input cap, from a DI: what is across those ohms. The DI's resonance goes,
 * and the coil makes another, lower, with the input cap: a peak, where a plain source gets a high-pass.
 * @param {string} pickup  @param {{ zIn: number, cap: number }} input
 */
export function pickupThroughCap(pickup, { zIn, cap }) {
  const guitar = GUITARS[pickup];
  if (!guitar.l) return [attenuate((zIn * (1 + guitar.r / DI_LOAD)) / (zIn + guitar.r)), { type: "hp", hz: 1 / (TWO_PI * cap * (zIn + guitar.r)) }];
  const di = divider(guitar, 1 / DI_LOAD), [b0, b1, b2, b3] = dividerThrough(cap, guitar, zIn);
  // One real root, −w: the cubic is stable, so it changes sign between 0 and −b2/b3. It is the cable's, around 30 kHz.
  let lo = 0, hi = b2 / b3;
  for (let i = 0; i < 60; i++) { const w = (lo + hi) / 2; if (b0 - w * (b1 - w * (b2 - w * b3)) > 0) lo = w; else hi = w; }
  const w = (lo + hi) / 2, from = corner(di), to = corner([b0, b1 - b0 / w, b3 * w]);
  return [
    attenuate((cap * zIn * TWO_PI * to.hz * di[0]) / b0),
    // Each resonance by way of a Q of 1/2, two equal real corners: the DI's are the tilts' zeros, the new one's a pole and the high-pass.
    { type: "resonance", hz: from.hz, qn: from.q, qd: 0.5 },
    { type: "tilt", zeroHz: from.hz, poleHz: to.hz }, { type: "tilt", zeroHz: from.hz, poleHz: w / TWO_PI },
    { type: "hp", hz: to.hz }, { type: "resonance", hz: to.hz, qn: 0.5, qd: to.q },
  ];
}

/** Where `pickupThroughCap` cuts the bass: 3 dB under its peak, or its high-pass's corner (Hz). */
export function bassCutHz(pickup, { zIn, cap }) {
  const guitar = GUITARS[pickup];
  if (!guitar.l) return 1 / (TWO_PI * cap * (zIn + guitar.r));
  const [a0, a1, a2] = divider(guitar, 1 / DI_LOAD), [b0, b1, b2, b3] = dividerThrough(cap, guitar, zIn);
  const level = (hz) => { const s = TWO_PI * hz; return (s * Math.hypot(a0 - a2 * s * s, a1 * s)) / Math.hypot(b0 - b2 * s * s, s * (b1 - b3 * s * s)); };
  const step = 1.01;
  let hz = 20;
  while (hz < 10e3 && level(hz * step) > level(hz)) hz *= step;
  const edge = level(hz) * Math.SQRT1_2;
  while (level(hz) > edge) hz /= step;
  return hz;
}
