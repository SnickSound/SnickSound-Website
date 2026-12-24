/** The readouts and rating flags under the plot. */

const mA = (a) => `${(1e3 * a).toFixed(1)} mA`;
const V = (v) => `${Math.round(v)} V`;
const W = (w) => `${w.toFixed(1)} W`;
const share = (x) => `${Math.round(100 * x)} %`;

const FLAGS = {
  plateV: ["Plate voltage", V],
  screenV: ["Screen voltage", V],
  plateW: ["Plate dissipation", W],
  screenW: ["Screen dissipation", W],
  cathodeA: ["Cathode current", mA],
};

/** Feedback and what the speaker sees, at 1 kHz: a stage with its inverter only. */
function loopCells({ feedbackDb, outputOhm, loadOhm }) {
  return [
    ["Feedback", feedbackDb ? `${feedbackDb.toFixed(1)} dB` : "None", "at 1 kHz"],
    ["Damping factor", (loadOhm / outputOhm).toFixed(loadOhm < outputOhm ? 2 : 1), `${loadOhm} Ω over ${outputOhm.toFixed(1)} Ω, at 1 kHz`],
  ];
}

/** [label, value, detail] */
function cells({ idle, full, limit, fullW, classAW, allClassA, hottest, screenW, loop }, ratings) {
  const { a } = idle;
  return [
    ["Full power", W(fullW), `${(100 * full.distortion).toFixed(1)} % distortion, ${limit === "grid" ? "grids at 0 V" : "its limit"}`],
    ["Class A up to", W(classAW), allClassA ? "all of it" : `${share(classAW / fullW)} of full power`],
    ["Idle dissipation", share(a.plateW / ratings.plateW), `${W(a.plateW)} of ${ratings.plateW} W, each tube`],
    ["Highest dissipation", W(hottest.plateW), hottest.watts ? `at ${W(hottest.watts)} out` : "at idle"],
    ["Screens at full power", W(screenW), `of ${ratings.signal?.screenW ?? ratings.screenW} W, each tube`],
    ["Idle current", mA(a.plateA), `screen ${mA(a.screenA)}`],
    ["Grid bias", `${idle.gridV.toFixed(1).replace("-", "−")} V`, idle.cathodeV ? `cathode ${idle.cathodeV.toFixed(1)} V` : "fixed"],
    ["Drive for full power", `${full.amp.toFixed(1)} V`, "peak, each grid"],
    ["B+", V(idle.supplyV), `${V(full.supplyV)} at full power`],
    ["Screen node", V(idle.screenNodeV), `${V(full.screenNodeV)} at full power`],
    ...(loop ? loopCells(loop) : []),
  ];
}

export function renderReadouts({ list, flags }, read, ratings, passed, note) {
  list.replaceChildren(...cells(read, ratings).map(([label, value, detail]) => {
    const div = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd"), small = document.createElement("small");
    dt.textContent = label;
    small.textContent = detail;
    dd.append(value, small);
    div.append(dt, dd);
    return div;
  }));
  const items = passed.map(({ what, at, value, max }) => {
    const [name, unit] = FLAGS[what], li = document.createElement("li");
    li.dataset.flag = `${what}-${at}`;
    li.textContent = `${name} ${unit(value)} ${at === "idle" ? "at idle" : "under drive"}: over the ${unit(max)} rating by ${share(value / max - 1)}`;
    return li;
  });
  if (note) {
    const li = document.createElement("li");
    li.dataset.kind = "note";
    li.textContent = `Transformer DC ${mA(note.side)} a side: over the recommended ${mA(note.dcA)}`;
    items.push(li);
  }
  flags.replaceChildren(...items);
}
