/**
 * Binary format for pre-solved tube tables (`npm run tube-tables`, AudioWorklet-safe):
 *   bytes 0–3   "TUBD"
 *   4–7         version (uint32 LE)
 *   8–11        JSON header length in bytes (uint32 LE)
 *   12…         ASCII JSON { plain: [[key, yAt, yLen, mAt, mLen], …],
 *                 adaa: [[key, rAt, rLen, mAt, mLen, at], …] } (float64 offsets)
 *   padding     zero-padded to 8-byte alignment
 *   payload     float64 LE (zero-copy TypedArray views on LE hosts, DataView fallback)
 */

const MAGIC = "TUBD";
export const TUBE_DATA_VERSION = 1;
const LITTLE_ENDIAN = new Uint8Array(Float64Array.of(1).buffer)[7] === 0x3f;

/** Encode `{ plain, adaa }` Float64Array tables to binary bytes. */
export function encodeTubeData({ plain, adaa }) {
  const arrays = [];
  let at = 0;
  const place = (a) => { arrays.push(a); const p = at; at += a.length; return p; };
  const header = {
    plain: Object.entries(plain).map(([k, t]) => [k, place(t.y), t.y.length, place(t.m), t.m.length]),
    adaa: Object.entries(adaa).map(([k, t]) => [k, place(t.r), t.r.length, place(t.m), t.m.length, place(Float64Array.of(t.mid, t.half))]),
  };
  const json = JSON.stringify(header);
  if (!/^[\x20-\x7e]*$/.test(json)) throw new Error("tube data: a table key is not printable ASCII");
  const start = 12 + json.length, payload = Math.ceil(start / 8) * 8;
  const bytes = new Uint8Array(payload + at * 8);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < 4; i++) bytes[i] = MAGIC.charCodeAt(i);
  view.setUint32(4, TUBE_DATA_VERSION, true);
  view.setUint32(8, json.length, true);
  for (let i = 0; i < json.length; i++) bytes[12 + i] = json.charCodeAt(i);
  let p = payload;
  for (const a of arrays) for (let i = 0; i < a.length; i++, p += 8) view.setFloat64(p, a[i], true);
  return bytes;
}

/** Decode binary ArrayBuffer to `{ plain, adaa }` tables. */
export function decodeTubeData(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let magic = "";
  for (let i = 0; i < 4; i++) magic += String.fromCharCode(bytes[i]);
  if (magic !== MAGIC) throw new Error("tube data: not a tube data file");
  const version = view.getUint32(4, true);
  if (version !== TUBE_DATA_VERSION) throw new Error(`tube data: version ${version}, expected ${TUBE_DATA_VERSION}`);
  const length = view.getUint32(8, true);
  let json = "";
  for (let i = 0; i < length; i += 8192) json += String.fromCharCode(...bytes.subarray(12 + i, 12 + Math.min(length, i + 8192)));
  const header = JSON.parse(json);
  const payload = Math.ceil((12 + length) / 8) * 8;
  const read = (at, n) => {
    if (LITTLE_ENDIAN) return new Float64Array(buffer, payload + at * 8, n);
    const a = new Float64Array(n);
    for (let i = 0; i < n; i++) a[i] = view.getFloat64(payload + (at + i) * 8, true);
    return a;
  };
  const plain = {}, adaa = {};
  for (const [k, yAt, yN, mAt, mN] of header.plain) plain[k] = { y: read(yAt, yN), m: read(mAt, mN) };
  for (const [k, rAt, rN, mAt, mN, at] of header.adaa) {
    const s = read(at, 2);
    adaa[k] = { r: read(rAt, rN), m: read(mAt, mN), mid: s[0], half: s[1] };
  }
  return { plain, adaa };
}
