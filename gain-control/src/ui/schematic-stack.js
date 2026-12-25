/**
 * The Mark IIC+'s gain control (models/topology-stack.js): V1 straight into its tone stack, drawn as Tone
 * Stack Lab's, and the Volume 1 pot with its bright cap. Its two Shift switches are where they are in the
 * amp: Treble Shift across the resistor of a second treble cap, Bass Shift across that of a second bypass cap.
 */

import { s, resistorV, resistorH, groundAt, nodeDot, capH, capV, arrowPath } from "../../../src/lab/ui/schematic-svg.js";
import { W, X_V1, Y_K, Y_S, Y_W, createPens, drawOut, drawV1, gainWiper, levelNote } from "./schematic-pens.js";

const H = 516;

// The stack: V1's plate comes in on the left, the three pots are in line on the right.
const X_IN = 470, X_CAP = 555, X_POTS = 640, X_TIE = 674;
const TREBLE = Object.freeze({ y0: 204, y1: 270 }), BASS = Object.freeze({ y0: 318, y1: 376 }), MID = Object.freeze({ y0: 412, y1: 462 });
const Y_LOW = 296, Y_MID = 392;        // the slope resistor's end, and the bass pot's
const X_CHIP_L = 412, X_CHIP_R = 727;
const TS = Object.freeze({ y: 104, ySw: 64, cap: 505, x0: 540, x1: 620, sw0: 566, sw1: 594 });
const BS = Object.freeze({ x: 320, xSw: 364, cap: 386, y0: 412, y1: 474, sw0: 429, sw1: 457, gnd: 488 });

// The Volume 1 pot, from the treble wiper's line.
const Y_OUT = 215, X_TOP = 775, FEED = Object.freeze({ x0: 694, x1: 750 });
const X_POT = 800, POT = Object.freeze({ y0: 225, y1: 300 }), X_WIPER = 837;
const BRIGHT = Object.freeze({ x1: 890, y: 110, cap: 805, sw0: 836, sw1: 864 });
const X_CM = 945;

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {() => void} onPedal
 * @param {{ topology: string, branches: Object<string, boolean> }} layout
 * @returns {import('./schematic.js').Drawing}
 */
export function drawStack(g, addChip, onPedal, { topology, branches }) {
  const pens = createPens(g, addChip, topology), { chip, wire, partPath, cap, label, wiperDrop, contacts } = pens;
  const v1 = drawV1(g, pens, onPedal, { branches, cathodeTo: BS.x });

  // --- Bass Shift: a second bypass cap, its resistor shorted by the switch ---------------
  wire(`M ${BS.x} ${Y_K} L ${BS.x} ${BS.cap - 5}`);
  cap("CK2", capV(g, BS.x, BS.cap));
  wire(`M ${BS.x} ${BS.cap + 5} L ${BS.x} ${BS.y0 + 8}`);
  nodeDot(g, BS.x, BS.y0);
  partPath("RK2", resistorV(BS.x, BS.y0 + 8, BS.y1 - 8, 4), false, g);
  wire(`M ${BS.x} ${BS.y1 - 8} L ${BS.x} ${BS.gnd - 10}`);
  nodeDot(g, BS.x, BS.y1);
  groundAt(g, BS.x, BS.gnd);
  wire(`M ${BS.x} ${BS.y0} L ${BS.xSw} ${BS.y0} L ${BS.xSw} ${BS.sw0 - 3}`);
  wire(`M ${BS.xSw} ${BS.sw1 + 3} L ${BS.xSw} ${BS.y1} L ${BS.x} ${BS.y1}`);
  const setBassShift = contacts("bassShift", [BS.xSw, BS.sw0, BS.xSw, BS.sw1]);
  label(BS.xSw + 22, BS.sw1 - 9, "Bass Shift");
  chip(g, "CK2", 392, 390, "CK2 BASS SHIFT");
  chip(g, "RK2", 250, 452, "RK2 BASS SHIFT");

  // --- The treble cap, and Treble Shift's across it ----------------------------------------
  wire(`M ${X_V1} ${Y_S} L ${X_CAP - 5} ${Y_S}`, true);
  cap("C1", capH(g, X_CAP, Y_S, true));
  wire(`M ${X_CAP + 5} ${Y_S} L ${X_POTS} ${Y_S} L ${X_POTS} ${TREBLE.y0}`, true);
  for (const x of [X_IN, X_POTS]) nodeDot(g, x, Y_S, true);
  wire(`M ${X_IN} ${Y_S} L ${X_IN} ${TS.y} L ${TS.cap - 5} ${TS.y}`);
  cap("CTS", capH(g, TS.cap, TS.y, false));
  wire(`M ${TS.cap + 5} ${TS.y} L ${TS.x0 + 12} ${TS.y}`);
  partPath("RTS", resistorH(TS.x0 + 12, TS.x1 - 12, TS.y, 4), false, g);
  wire(`M ${TS.x1 - 12} ${TS.y} L ${X_POTS} ${TS.y} L ${X_POTS} ${Y_S}`);
  for (const x of [TS.x0, TS.x1]) nodeDot(g, x, TS.y);
  wire(`M ${TS.x0} ${TS.y} L ${TS.x0} ${TS.ySw} L ${TS.sw0 - 3} ${TS.ySw}`);
  wire(`M ${TS.sw1 + 3} ${TS.ySw} L ${TS.x1} ${TS.ySw} L ${TS.x1} ${TS.y}`);
  const setTrebleShift = contacts("trebleShift", [TS.sw0, TS.ySw, TS.sw1, TS.ySw]);
  label(TS.x1 + 10, TS.ySw + 4, "Treble Shift");
  chip(g, "CTS", 472, 64, "CTS TREBLE SHIFT");
  chip(g, "RTS", 612, 30, "RTS TREBLE SHIFT");
  chip(g, "C1", X_CAP, 152, "C1 TREBLE CAP");

  // --- The slope resistor, and the bass and mid caps -----------------------------------------
  wire(`M ${X_IN} ${Y_S} L ${X_IN} 208`);
  partPath("R4", resistorV(X_IN, 208, 278), false, g);
  wire(`M ${X_IN} 278 L ${X_IN} ${Y_LOW}`);
  nodeDot(g, X_IN, Y_LOW);
  chip(g, "R4", X_CHIP_L, 243, "R4 SLOPE");
  wire(`M ${X_IN} ${Y_LOW} L ${X_CAP - 5} ${Y_LOW}`);
  cap("C2", capH(g, X_CAP, Y_LOW, false));
  wire(`M ${X_CAP + 5} ${Y_LOW} L ${X_POTS} ${Y_LOW}`);
  chip(g, "C2", X_CAP, 258, "C2 BASS CAP");
  wire(`M ${X_IN} ${Y_LOW} L ${X_IN} 339`);
  cap("C3", capV(g, X_IN, 344));
  wire(`M ${X_IN} 349 L ${X_IN} ${Y_MID} L ${X_POTS} ${Y_MID}`);
  chip(g, "C3", X_CHIP_L, 338, "C3 MID CAP");

  // --- The three pots: Bass and Middle are variable resistors, their wipers tied to their tops -----
  const wiper = (id) => s("path", { class: "wiper", "data-wiper": id }, g);
  const place = (arrow, { y0, y1 }, fraction) => {
    const y = y1 - fraction * (y1 - y0);
    arrow.setAttribute("d", arrowPath(X_POTS + 8, y, true));
    return y;
  };
  partPath("R1", resistorV(X_POTS, TREBLE.y0, TREBLE.y1, 5), true, g);
  wire(`M ${X_POTS} ${TREBLE.y1} L ${X_POTS} ${BASS.y0}`);
  nodeDot(g, X_POTS, Y_LOW);
  const treble = wiper("treble"), trebleLead = wire("", true);
  chip(g, "R1", X_CHIP_R, 254, "R1 TREBLE");
  partPath("R2", resistorV(X_POTS, BASS.y0, BASS.y1, 4), false, g);
  wire(`M ${X_POTS} ${BASS.y1} L ${X_POTS} ${MID.y0}`);
  nodeDot(g, X_POTS, Y_MID);
  const bass = wiper("bass"), bassTie = wire("");
  chip(g, "R2", X_CHIP_R, 350, "R2 BASS");
  partPath("R3", resistorV(X_POTS, MID.y0, MID.y1, 4), false, g);
  wire(`M ${X_POTS} ${MID.y1} L ${X_POTS} ${MID.y1 + 8}`);
  groundAt(g, X_POTS, MID.y1 + 18);
  const mid = wiper("mid"), midTie = wire("");
  chip(g, "R3", X_CHIP_R, 440, "R3 MIDDLE");
  const tie = (path, arrow, pot, fraction, yTop) => {
    const y = place(arrow, pot, fraction);
    path.setAttribute("d", `M ${X_POTS + 19} ${y} L ${X_TIE} ${y} L ${X_TIE} ${yTop} L ${X_POTS} ${yTop}`);
  };

  // --- Volume 1 -----------------------------------------------------------------------------
  if (branches.volumeFeed) {
    wire(`M ${X_TIE} ${Y_OUT} L ${FEED.x0} ${Y_OUT}`, true);
    partPath("RSV", resistorH(FEED.x0, FEED.x1, Y_OUT, 4), true, g);
    wire(`M ${FEED.x1} ${Y_OUT} L ${X_POT} ${Y_OUT} L ${X_POT} ${POT.y0}`, true);
  } else wire(`M ${X_TIE} ${Y_OUT} L ${X_POT} ${Y_OUT} L ${X_POT} ${POT.y0}`, true);
  chip(g, "RSV", X_CHIP_R - 5, 176, "RSV SERIES");
  partPath("RGP", resistorV(X_POT, POT.y0, POT.y1, 5), true, g);
  wire(`M ${X_POT} ${POT.y1} L ${X_POT} 312`);
  groundAt(g, X_POT, 322);
  chip(g, "RGP", X_POT + 22, 384, "RGP VOLUME 1");
  const setVolume = gainWiper(g, pens, { x: X_POT, ...POT, to: X_WIPER });

  // Its bright cap, from the pot's top to its wiper.
  nodeDot(g, X_TOP, Y_OUT, true);
  nodeDot(g, BRIGHT.x1, Y_W, true);
  wire(`M ${X_TOP} ${Y_OUT} L ${X_TOP} ${BRIGHT.y} L ${BRIGHT.cap - 5} ${BRIGHT.y}`);
  cap("CB", capH(g, BRIGHT.cap, BRIGHT.y, false));
  wire(`M ${BRIGHT.cap + 5} ${BRIGHT.y} L ${BRIGHT.sw0 - 3} ${BRIGHT.y}`);
  wire(`M ${BRIGHT.sw1 + 3} ${BRIGHT.y} L ${BRIGHT.x1} ${BRIGHT.y} L ${BRIGHT.x1} ${Y_W}`);
  const setBright = contacts("bright", [BRIGHT.sw0, BRIGHT.y, BRIGHT.sw1, BRIGHT.y]);
  label(BRIGHT.x1 + 8, BRIGHT.y + 4, "Bright");
  chip(g, "CB", BRIGHT.cap, 72, "CB BRIGHT CAP");

  // The wiper's line to V2's grid.
  drawOut(g, pens, X_WIPER);
  wiperDrop("CM", "C", branches.miller, X_CM, "CM MILLER");
  const setLevel = levelNote(pens, W - 2, H - 8, "end");

  return {
    width: W, height: H,
    /** @param {Object} view  the other drawing's, with `switches`: each Shift, closed or not */
    render({ pots, brightOn, switches, pedal, levelNote: level, plateNote }) {
      v1.render(pedal, plateNote);
      const y = place(treble, TREBLE, pots.t);
      trebleLead.setAttribute("d", `M ${X_POTS + 19} ${y} L ${X_TIE} ${y} L ${X_TIE} ${Y_OUT}`);
      tie(bassTie, bass, BASS, pots.l, Y_LOW + 12);
      tie(midTie, mid, MID, pots.m, Y_MID + 11);
      setVolume(pots.gain);
      setBright(brightOn);
      setTrebleShift(switches.trebleShift);
      setBassShift(switches.bassShift);
      setLevel(level);
    },
  };
}
