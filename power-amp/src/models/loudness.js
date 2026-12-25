/**
 * Playback gain (dB) of each stock amp on its own cab, over full power at digital full scale: the loudness
 * the other labs play it at, on both guitars (tools/power-amp/makeup.mjs). The single-ended ones, which no
 * other lab has: as loud as those are on average, on both guitars, their knobs at stock. The ODS is 0.5 dB
 * under its own, by hand: the Strat clip's highest peak went over the limiter's ceiling and lowered OUT.
 */
export const MAKEUP_DB = Object.freeze({ "5e3": -15.3, "5f6a": -13.8, ab763: -13.9, ac30tb: -13.5, 1959: -16, jcm800: -16, slo100: -18, mark2cplus: -16.7, ods124: -10.4, "5f1": -15, "5f2a": -15.1, "5f1hw": -15.1, axp1: -13 });
