/**
 * Playback gain (dB) of each stock amp on its own cab, over full power at digital full scale: the loudness
 * the other labs play it at, on both guitars (tools/power-amp/makeup.mjs). The single-ended ones, which no
 * other lab has: as loud as those are on average, on both guitars, their knobs at stock. The 5F1 Heavyweight is
 * 0.6 dB under that, to keep the Strat clip's highest peaks under the limiter's ceiling.
 */
export const MAKEUP_DB = Object.freeze({ "5e3": -14, "5f6a": -14, ab763: -14.1, ac30tb: -13.3, 1959: -16, jcm800: -16, slo100: -17.5, mark2cplus: -16.1, ods124: -10.2, "5f1": -14.6, "5f2a": -14.7, "5f1hw": -14.9, axp1: -12.8 });
