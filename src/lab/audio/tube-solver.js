/**
 * Tube tables solved in the page, for curves no shipped file has: the audio thread
 * then solves none. A table's name is its key (`tubeTableKeys`), which holds the whole
 * curve, with `adaa|` ahead of it for an antialiased stage, whose two tables it has.
 */

import { StageChain, builtTubeTables, tubeTableKeys } from "../dsp/snapshot-chain.js";
import { encodeTubeData } from "../dsp/tube-data.js";

const SOLVED = "tube|", ANTIALIASED = "adaa|";

/** A stage's table names. The feedback's curve is always antialiased; a push-pull's second one (its unrounded current) never is. */
const namesOf = (d) => [...tubeTableKeys([d])].map((k, i) => ((d.adaa && (d.type !== "pushPull" || i === 0)) || d.type === "nfb" ? ANTIALIASED + k : k));

/** The names of the tables `stages` need. @returns {string[]} */
export function tableNames(stages) {
  const flat = stages.flatMap((d) => (d.type === "split" ? d.branches.flat() : [d]));
  return [...new Set(flat.flatMap(namesOf))];
}

export const isTableName = (name) => name.startsWith(SOLVED) || name.startsWith(ANTIALIASED);

/** One curve's tables as tube data, by its name. @returns {ArrayBuffer} */
export function solveTubeTable(name) {
  const adaa = name.startsWith(ANTIALIASED), key = adaa ? name.slice(ANTIALIASED.length) : name;
  const [, pos, neg] = key.split("|", 3), curve = JSON.parse(key.slice(`${SOLVED}${pos}|${neg}|`.length));
  new StageChain([{ type: "shape", pos: Number(pos), neg: Number(neg), curve, ...(adaa && { adaa }) }], 48000);
  const built = builtTubeTables(), pick = (tables) => (tables[key] ? { [key]: tables[key] } : {});
  if (!(adaa ? built.adaa : built.plain)[key]) throw new Error("the curve built another table than its key's");
  return encodeTubeData({ plain: pick(built.plain), adaa: pick(built.adaa) }).buffer;
}

/** A tube data loader that solves the tables it is asked for by name, and leaves the files to `files`. */
export const solvingLoader = (files) => ({
  load: (name) => (isTableName(name) ? Promise.resolve().then(() => solveTubeTable(name)) : files.load(name)),
});
