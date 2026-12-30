# Why datasheet-accurate power pentodes fizz, and how to keep the accuracy

Investigation branch `investigate/pentode-fizz` (local worktree, nothing committed, nothing pushed, no existing file changed).
This is a copy of the report. The scripts, data, plots and audio it names are in the worktree, at
`C:\Dev\SnickSound Website\SnickSound-Website-fizz\research\pentode-fizz\`; every script name and relative path below is
relative to that folder. All figures are measured; I could not listen, so every claim about what is audible is an
inference from the measurements and should be checked by ear with the files in
[audio/](../../SnickSound-Website-fizz/research/pentode-fizz/audio/).

## Round 7: a high cut after the cab, as a modeller's IR block has

**Decided by listening: 8 kHz at 12 dB/oct is the default.** One low-pass after the cab paths, at that default, with a
control for the user to move it. At that setting the cab-on sound stays as modelled (0.5 dB at 5 kHz, 0.2 dB at 4 kHz),
and with the cab off 10-20 kHz drops 10 dB and 5-10 kHz drops 2 dB.

The test behind it: one low-pass after the cab paths, at several settings. `node hicut.mjs <preset> write`
runs the shipped lab on the Les Paul clip, cab off and on the amp's own cab, then a low-pass computed as a
`BiquadFilterNode` computes it. Treble in 2-5 / 5-10 / 10-20 kHz against each render's own 80 Hz-2 kHz:

| ab763 | cab off | cab on (twin-2x12) | filter alone at 3 / 4 / 5 kHz |
|---|---|---|---|
| no high cut | -9 / -20 / -29 | -9 / -28 / -60 | |
| 10 kHz, 12 dB/oct | -9 / -21 / -35 | | 0.0 / -0.1 / -0.2 |
| 8 kHz, 12 dB/oct | -9 / -22 / -39 | -9 / -29 / -67 | -0.1 / -0.2 / -0.5 |
| 6 kHz, 12 dB/oct | -9 / -24 / -44 | -9 / -31 / -72 | -0.2 / -0.7 / -1.6 |
| 5 kHz, 12 dB/oct | -9 / -26 / -48 | -9 / -32 / -76 | -0.5 / -1.4 / -3.0 |
| 6 kHz, 24 dB/oct | -9 / -24 / -57 | | 0.0 / -0.1 / -0.8 |

| 1959 | cab off | cab on (greenback-4x12) |
|---|---|---|
| no high cut | -5 / -13 / -19 | -6 / -23 / -51 |
| 10 kHz, 12 dB/oct | -5 / -14 / -25 | |
| 8 kHz, 12 dB/oct | -5 / -15 / -29 | -6 / -24 / -58 |
| 6 kHz, 12 dB/oct | -5 / -17 / -34 | -7 / -25 / -63 |
| 5 kHz, 12 dB/oct | -6 / -19 / -38 | -7 / -27 / -67 |
| 6 kHz, 24 dB/oct | -5 / -18 / -47 | |

What the figures say before any listening:

- The cab is already a fourth-order low-pass at 4-6 kHz, so with the cab on a high cut at 8 kHz or above changes
  almost nothing (0.5 dB at 5 kHz) and one at 5-6 kHz starts to change the cab as modelled (1.6-3 dB at 5 kHz).
- With the cab off it is the only thing above the amp. At 12 dB/oct, 8 kHz takes 10 dB off 10-20 kHz and 2 dB off
  5-10 kHz; 6 kHz takes 15 and 4. To do to 5-10 kHz what the cab does (8-10 dB) it would have to sit near 4 kHz.
- Nothing here touches 2-5 kHz, where the clipped stage is strongest (0 dB in the brightest frame). If the fizz you
  hear is there, no high cut that leaves the tone alone will remove it.
- It is a linear filter: it takes the same treble off a clean note as off a clipped one.

Clips, all at the same loudness: `audio/r6-powerlab-{ab763,1959}-caboff-{1-highcut-none, 2-highcut-10k-12dB,
3-highcut-8k-12dB, 4-highcut-6k-12dB, 5-highcut-5k-12dB, 6-highcut-6k-24dB}.wav` and
`audio/r6-powerlab-{ab763,1959}-cabon-{1-highcut-none, 2-highcut-8k-12dB, 3-highcut-6k-12dB, 4-highcut-5k-12dB}.wav`.

To port (one node, and all three labs get it, since they share `src/lab/audio/lab-audio.js`): in `build()`, a
`BiquadFilterNode` of type `lowpass`, `frequency` 8000, `Q` -3.01, ahead of `mix`, and the cab paths (`buildCabPath`'s
`outputNode`) connected to it. The analyser hangs off `mix`, so the spectrum shows the cut. A `lowpass` node's `Q` is in dB: -3.01 is the flat
(Butterworth) 12 dB/oct used here, and the node's default of 0 leaves a 1.2 dB bump under the cutoff. For 24 dB/oct, two nodes at Q 0.5412 and
1.3066 linear, -5.33 and +2.32 dB. Ramp `frequency` when the control moves.

## Round 6: where it stands once every part has been checked

The cabinets are already modelled against their datasheets, so the speaker's top end is not in question. The 47 pF
across the inverter plates (5F6-A, 1959, 2203, SLO) is already in `drives.js`. With the pentode law, both grid currents,
the inverter's parts and gain, the levels, the oversampling, the transformer and the speaker coil all checked, nothing
inside the model is left that takes treble off and is missing or wrong.

A reference for the numbers: an ideal square wave, same treble measure (band power relative to 80 Hz-2 kHz):

| fundamental | 2-5 kHz | 5-10 kHz | 10-20 kHz |
|---|---|---|---|
| 82 Hz | -20 | -25 | -28 |
| 110 Hz | -19 | -24 | -26 |
| 196 Hz | -16 | -21 | -24 |
| 330 Hz | -14 | -19 | -21 |

The AB763 as played reads -9 / -21 / -30 at the speaker terminals: a square wave's 5-10 kHz and 6 dB less above it. The
1959 reads -6 / -14 / -19, brighter than a square wave, and round 4 traced that to the speaker coil (-18 / -27 into a
resistor). So what the model puts out on a pick attack is what hard clipping puts out, no more.

Published measurements to compare against: none found. A search for scope or spectrum captures of an overdriven
push-pull guitar stage at the speaker terminals turned up no figures, only descriptions, and they agree with the model
in kind: the raw output of an amp on a load box is described as fizzy until a speaker or a speaker simulation follows
it, and an overdriven class AB stage is described as cutting in and out on transients when its grids charge the coupling
caps. Whether a real 1959 or Twin at these settings measures the same as the model is still unanswered; only a capture
of a real amp on a load, with the DI that drove it, can answer it.

## Round 5: would more transformer leakage attenuate it?

No. The circuit already has each transformer's leakage inductance and primary capacitance (`output-transformers.js`), and
raising the leakage far past any real unit changes nothing (`node lab-leak.mjs`, Les Paul clip, the lab's own drive,
speaker treble in 5-10 / 10-20 kHz):

| 1959 (stock 8 mH, 1 nF) | as played | brightest 43 ms |
|---|---|---|
| 8 mH, 1 nF | -14 / -19 | -4 / -7 |
| 20 mH, 1 nF | -14 / -19 | -4 / -6 |
| 60 mH, 1 nF | -13 / -17 | -2 / -4 |
| 8 mH, 5 nF | -14 / -23 | -5 / -11 |
| 60 mH, 5 nF | -13 / -23 | -4 / -12 |

The AB763 (stock 1.28 mH, 0.2 nF) reads -21 / -30 at 10, 30 and 60 mH alike. Leakage is in series with the load, and a
pentode stage pushes a current through it: a series inductance cannot hold back a current that is forced. Only what
shunts that current takes treble off, which is the capacitance across the primary, and 5 nF (five times the Marshall
unit's) is worth 4 dB at 10-20 kHz. Not modelled: the leakage between the two halves of the primary, which matters when
one side cuts off; that adds a switching spike, it does not remove treble.

## Round 4: the inverter's drive, audited

Your listening result on the third set: today's law, the accurate corner and the soft corner sound alike; only the clip
12 dB quieter has less fizz. That closes the accuracy question for Power Amp Lab and leaves the drive. This round checks
the inverter and what feeds it.

1. **The parts are right.** The AB763 already has a 12AT7 on a 22k tail (82k / 100k plates, 470 ohm, 1 nF in, 450 V).
   Gain from the inverter's input to each power grid at 1 kHz, measured in the circuit (`node pi-audit.mjs`):

   | | without the feedback loop | with it | textbook, without |
   |---|---|---|---|
   | ab763, 12AT7, 22k tail | 17.7 / 19.0 | 9.3 / 10.0 | about 20 |
   | 1959, 12AX7, 10k tail | 26.5 / 27.4 | 15.4 / 15.9 | about 27 |
   | 5f6a, 12AX7, 10k tail | 27.0 / 28.0 | 15.1 / 15.7 | about 27 |

2. **No single clip is responsible.** On the lab's own drive (Les Paul clip), each mechanism switched off in turn, treble
   at a power grid in 2-5 / 5-10 / 10-20 kHz (`node lab-pi-what.mjs`):

   | ab763 | at a power grid | speaker |
   |---|---|---|
   | as shipped | -11 / -23 / -30 | -9 / -21 / -30 |
   | inverter's grid draws no current | -11 / -23 / -30 | -9 / -20 / -29 |
   | power grids draw no current | -11 / -23 / -31 | -9 / -21 / -31 |
   | neither draws grid current | -11 / -23 / -31 | -9 / -21 / -30 |
   | neither, and the feedback loop cut | -11 / -24 / -36 | -9 / -15 / -19 |

   Take one limit away and the next one clips: the inverter's tubes cut off and bottom whatever the grids do. The 1959
   behaves the same way.
3. **The treble follows the amount of overdrive and nothing else.** The same drive scaled down (`node lab-pi-level.mjs`),
   ab763, speaker: 0 dB -21 / -30; -6 dB -24 / -36; -12 dB -27 / -44; -18 dB and below -30 / -51 (5-10 / 10-20 kHz), where
   the stage is linear. A signal 18 dB over the stage's range crosses the few volts where any of these corners live in a
   small fraction of a cycle, so the output is close to a square wave however the corners are shaped.
4. **The levels are what the circuits give.** The Les Paul clip at the lab's nominal level is 61 mV rms and 834 mV peak
   at the guitar. Front-end gain to the inverter's input at 1 kHz (`node front-levels.mjs`): 5f6a crunch 30 dB, ab763 hi
   34 dB, 1959 crunch 34 dB, ac30tb chime 14 dB. For the AB763 that is 44 V of peak before anything clips and 46 V as
   played: the preamp is not limiting it.
5. **The two labs agree once the rounding is off.** Same clip, same amp, cab off, 5-10 / 10-20 kHz (`node labs-compare.mjs`):

   | | Tone Stack Lab as shipped | Tone Stack Lab, rounding off | Power Amp Lab |
   |---|---|---|---|
   | 5f6a | -27 / -42 | -23 / -32 | -22 / -31 |
   | ab763 | -25 / -40 | -21 / -30 | -21 / -30 |
   | ac30tb | -21 / -34 | -21 / -34 | -18 / -29 |
   | 1959 | -18 / -30 | -17 / -25 | -14 / -19 |

   Two models built differently, static curves and a circuit solver, land within 1 dB of each other on the Fenders. The
   1959 is 3 to 6 dB brighter in Power Amp Lab than in the unrounded Tone Stack model, and 9 dB brighter in its brightest
   moment at 10-20 kHz. That difference is the speaker's coil: with a plain resistor for the speaker the Power Amp Lab
   1959 reads -18 / -27 (brightest moment -8 / -15), the unrounded Tone Stack figure. The Greenback's impedance is 2.8
   times nominal at 5 kHz and 3.8 times at 10 kHz in the model, and a pentode stage with little feedback follows it.
   Presence moves it by 2 to 4 dB either way (0: -16 / -22, 10: -11 / -15).

**Where this leaves it.** I found no fault in the inverter or its drive. As drawn, these circuits driven 13 to 20 dB past
full power put a near-square wave on the speaker's terminals, and that is the fizz with the cab off. Whether a real amp
at the same settings measures the same there is the one thing no test here can answer: it needs a capture of a real amp
on a load, or a published one.

## Round 3: the shipped Power Amp Lab on a real DI clip

Your listening result on the second set: with grid current removed the AB763 still fizzes, only a little less; the 1959
versions are all close, slightly more fizz from round 0.1 down. And the shipped lab fizzes on transients with the cab
off. So grid conduction is at most a small part. This round reproduces the shipped lab offline (`lab-pa.mjs`: the lab's
own front end, the Les Paul bridge DI clip at the lab's nominal level, the stage, cab off) and measures that.

1. **The stage is far into overdrive on the clip's peaks.** Drive at the inverter's input against the drive that gives
   full clean power (`node lab-pa-levels.mjs`):

   | amp, front end level | full clean power at | clip's peak drive | time above full power |
   |---|---|---|---|
   | 5f6a, crunch | 3.5 V | 22.8 V, 16 dB over | 12 % |
   | ab763, hi | 5.7 V | 46.5 V, 18 dB over | 8 % |
   | ac30tb, chime | 0.9 V | 3.8 V, 13 dB over | 3 % |
   | 1959, crunch | 2.9 V | 29.3 V, 20 dB over | 21 % |

2. **The treble is made by that overdrive.** Treble in 2-5 / 5-10 / 10-20 kHz against each signal's own 80 Hz-2 kHz
   level, whole clip (`node lab-pa-where.mjs`):

   | | stage input | at a power grid (the inverter's output) | speaker |
   |---|---|---|---|
   | ab763 | -10 / -33 / -54 | -11 / -23 / -30 | -9 / -21 / -30 |
   | 1959 | -8 / -28 / -51 | -8 / -20 / -29 | -6 / -14 / -19 |

   On the AB763 the inverter, driven 18 dB past what the stage needs, has already made nearly all of it before the power
   tubes. On the 1959 the inverter makes most and the power tubes with the speaker's inductance add 6 to 11 dB.
3. **It is not numerical.** The same drive at 4x and at 32x: the difference is -62 to -79 dB over the clip and, in the
   worst 43 ms, 40 to 55 dB below the treble that is really there (`node lab-pa-rate.mjs`).
4. **The pentode law makes no measurable difference.** Same drive, same stage (`node lab-pa-what.mjs`), ab763:

   | stage | whole clip | brightest 43 ms |
   |---|---|---|
   | today's law | -9 / -21 / -30 | 0 / -6 / -11 |
   | accurate corner (sharpness 37) | -9 / -20 / -29 | 0 / -6 / -11 |
   | that corner made soft (sharpness 6, then 2) | -9 / -20 / -30 | 0 / -6 / -11 |
   | today's law, no grid current | -9 / -21 / -31 | 0 / -6 / -12 |
   | today's law, plain resistor for the speaker | -11 / -24 / -33 | -1 / -9 / -17 |

   The SLO-100 and the ODS give the same picture (within 1-2 dB between laws), and so does the Strat clip.

**Conclusion for Power Amp Lab.** The fizz with the cab off is the sound of the stage, the inverter first, being clipped
13 to 20 dB past full power on pick attacks. It is the circuit's real output, heard at the speaker's terminals. The shape
of the pentode's plate curves does not enter into it, so they can be as accurate as the datasheets allow.

**Third set of clips** (`node render3.mjs`): `audio/r3-powerlab-ab763-1-lab-law-caboff.wav`, `-2-accurate-law-`,
`-3-soft-knee-`, `-4-lab-law-12dB-less-`. If 1, 2 and 3 sound alike, the accuracy question is closed for this lab; 4 shows
how the fizz follows the drive.

## Round 2: the first conclusion did not survive listening

Your listening result on the first set of clips:

- Tone Stack 1959, driven: only the stock rounded version is free of fizz. The smooth-table version still fizzes.
- Power Amp AB763, edge: all three clean, including the deliberately rough one.
- Power Amp AB763, driven: all three very fizzy, including today's law.

So the roughness measured in round one is real as a measurement but it is **not** the fizz that is heard. What round two
established:

1. **It is not aliasing.** The driven AB763 phrase at 4x and at 32x oversampling differ by -72 dB or less against the low
   band, while the clip's own treble sits at -5 / -15 / -24 dB (2-5 / 5-10 / 10-20 kHz). `node alias-phrase.mjs pa ab763 24`
2. **It is not the pentode's plate curves.** In the AB763 circuit on a 196 Hz sine the plate never comes near its knee: its
   floor is 109-136 V at every drive from 6 to 24 V. Today's law and the datasheet-accurate corner cannot differ there, and
   by ear they did not. `node pa-inside.mjs ab763 196 3,6,12,24`
3. **It is the power grids conducting.** The grids reach 0 V and are clamped there, a clip about as hard as a diode's
   (the lab's grid law gives 4 mA at +4 V and 11 mA at +8 V, close to GE's grid-current chart, against tens of kOhm of
   source impedance).
   Harmonics of a 196 Hz sine in 2-5 / 5-10 / 10-20 kHz, dB against the fundamental (`node pa-block.mjs`):

   | AB763, drive | as shipped | same, grids drawing no current | grid: time at 0 V, mean volts (rest -50) |
   |---|---|---|---|
   | 6 V ("edge") | -44 / -53 / -63 | -68 / -86 / -106 | 12 %, -52 V |
   | 12 V | -33 / -41 / -50 | -41 / -59 / -83 | 26 %, -80 V |
   | 24 V ("driven") | -21 / -34 / -44 | -26 / -43 / -60 | 39 %, -86 V |

   At 24 V the grids' conduction has also dragged the bias 36 V colder (blocking), so both tubes are off for much of the
   cycle: crossover distortion on top of the clamp. Larger grid stoppers (47 k, 220 k) change neither figure by more than
   2 dB.
4. **The Tone Stack rounding removes that clamp entirely.** The fitted 1959 side curve's push-pull slope rises to 2.05
   times its rest value and falls to 0.19 within the last tenth of the swing (the grid conducting). The rounding is a
   Gaussian 27.6 V wide on a 42.8 V swing: the slope is 0.65 at that point and still 0.11 at twice the swing. It turns a
   hard clip into a soft limiter. `node ts-curve.mjs 1959 cranked`. At 4 V drive (2-5 / 5-10 / 10-20 kHz):

   | 1959 power section | harmonics |
   |---|---|
   | stock, round 1 | -67 / -89 / -105 |
   | round 0.5 | -53 / -88 / -106 |
   | round 0.25 | -42 / -82 / -103 |
   | round 0.1 | -35 / -61 / -95 |
   | no rounding | -33 / -48 / -61 |
   | no rounding, grids drawing no current | -48 / -70 / -85 |

   Below the clamp (1-2 V) the smooth table still measures 8 to 33 dB cleaner than the fitted knots, as in round one.

**Working conclusion at the time (narrowed by round 3: by ear, removing grid current took away only a little of the fizz;
the clipping as a whole is the cause, the inverter's included).** What fizzes is the grid circuit clipping, not the plate curves. For Power Amp Lab that means the
curves on screen can be datasheet-accurate at no cost in fizz: the fizz at high drive is there with today's rounded law
too. What is not settled is whether a real amp fizzes as much when pushed this far; the clamp itself is physically right.

**Second set of clips** (`node render2.mjs`, files `audio/r2-*.wav`, each at the same loudness):

- `r2-poweramp-ab763-driven-1-lab`, `-2-lab-nogridcurrent`, `-3-accurate-nogridcurrent`. If 2 is clean, the fizz is the
  grids' conduction. Then 3 against 2 is the plate knee's accuracy heard alone, because without the clamp the plate does
  bottom out (floor 18-25 V).
- `r2-tonestack-1959-driven-1-stock-rounded`, `-2-round0.5`, `-3-round0.25`, `-4-round0.1`, `-5-noround`,
  `-6-noround-nogridcurrent`. Where the fizz starts between 1 and 5 says how much softening the clamp needs; 6 says
  whether the clamp is all of it.

## First-round conclusion (superseded for the audible fizz; the measurements stand)

**The fizz comes from the roughness of the fitted curve, not from its accuracy and not from the sharpness of the real knee.**

1. A transfer curve that follows digitized points closely also follows their reading noise (pen width, scan, a fraction of a
   percent), and a table read through its knots with a cubic that is only C1 has a jump of curvature at every knot. Both are
   invisible on a chart. Both produce high-order harmonics, because a wiggle the width of one knot is a very "fast" feature
   of the curve.
2. A smooth curve's high harmonics die away fast as a note decays. A wiggle's do not: they stay until the swing is smaller
   than the wiggle. So the fizz rides on sustained and decaying notes, exactly where nothing masks it. On a chord the
   high-order products of several notes land between the harmonics, which reads as hash and not as tone.
3. The Gaussian rounding in Tone Stack / Gain Control (`PUSH_PULL_ROUND`) removes it because it blurs the wiggles. It also
   blurs the curve itself, by a lot: the push-pull side curve at half the positive swing reads 0.226 rounded against 0.352
   as fitted, and at hard drive the rounded stage has 34 dB less 2-5 kHz harmonic content than the fitted one (real
   distortion, not fizz).
4. The real datasheet shape (a common rise for all grid voltages, then a sharp corner, then the kink) costs nothing: with a
   smooth formula for it, the fizz figure and the solver's behaviour are the same as with today's soft knee, and the
   aliasing is within a few dB.

So accuracy and clean sound are compatible. What has to change is how the curve is represented: smooth functions fitted
within the reading tolerance of the chart, not knots that pass through every reading.

## Evidence

### 1. Roughness of a fraction of a percent is enough (Tone Stack power section, 1959, 196 Hz sine, 4x)

`node ts-sweep.mjs 1959 1 sine 196 0.25,1,4 4 stock,noround,noround+smoothG,noround+noise:0.01,stock+noise:0.01`

Harmonic power in the 2-5 kHz band, dB against the fundamental:

| drive | stock (rounded) | as fitted, no rounding | no rounding, smooth table | no rounding, knots moved 1 % | rounded, knots moved 1 % |
|---|---|---|---|---|---|
| 0.25 V | -105 | -88 | -106 | -78 | -105 |
| 1 V | -96 | **-62** | **-95** | -45 | -96 |
| 4 V (clipping) | -67 | -33 | -33 | -33 | -67 |

- "Smooth table" is the same ln G knots replaced by a smooth polynomial fit, which stays within 0.14-0.3 % of them. That
  alone gives back the 33 dB at moderate drive that the rounding was buying, with no rounding.
- Moving the knots by 1 % at random (a fit that chases every reading) costs another 17 dB. Rounding hides it completely,
  which is why rounding looked like the cure.
- At 4 V the three unrounded columns agree: that is the stage's real clipping, and the rounded column shows how much of it
  the rounding takes away.

### 2. Same thing in Power Amp Lab's real path (4x oversampler + WASM kernel)

`node pa-rough.mjs 1959 sine 196 0.25,1 lab,smooth,noise:0.01,noise:0.03`

Today's laws are already fairly smooth (lab and smooth table measure alike). Moving the ln G knots by 1 % lifts the 2-5 kHz
harmonics at 1 V drive from -97 to -52 dB, and by 3 % to -43 dB. Distortion at 0.25 V goes from -61 to -38 dB.

### 3. The sharp knee and the kink are innocent

`node knee-sweep.mjs ab763 196 4,16,64 4,16 lab,beam:4,beam:12,beam:32,dip:2,dip:4`, reference solver (true law, 1e-8).

A beam corner up to sharpness 32 and kinks deep enough to give -1336 µS of plate conductance per tube: no oscillation, no
solver failure, harmonic and non-harmonic bands within 1-2 dB of today's law, sine and saw. (Today's laws already have a
little negative conductance: EL34 -113 µS, 6V6GT -144 µS, 6L6GC -17 µS.)

### 4. An accurate 6L6GC that does not fizz

The corner and kink were fitted to GE's 250 V chart (ET-T1515A page 6, digitized here). Today's plateau table is kept.

| rms error against GE's chart, mA | knee (< 80 V) | 80-200 V | plateau | all |
|---|---|---|---|---|
| Ec2 250 V, today's law | 5.05 | 1.31 | 1.83 | 2.32 |
| Ec2 250 V, fitted corner | 1.32 | 1.29 | 2.13 | 1.91 |
| Ec2 400 V (not used for the fit), today's law | 6.44 | 8.31 | 7.91 | 7.88 |
| Ec2 400 V, fitted corner | 5.63 | 4.31 | 5.93 | 5.58 |

Plots (datasheet black, model red, knee zoom on the right):
[250 V today](../../SnickSound-Website-fizz/research/pentode-fizz/plots/ge-6l6gc-250-vs-lab.png), [250 V fitted](../../SnickSound-Website-fizz/research/pentode-fizz/plots/ge-6l6gc-250-vs-fit.png),
[400 V today](../../SnickSound-Website-fizz/research/pentode-fizz/plots/ge-6l6gc-400-vs-lab.png), [400 V fitted](../../SnickSound-Website-fizz/research/pentode-fizz/plots/ge-6l6gc-400-vs-fit.png).

In the shipped real-time path (`node pa-accurate.mjs ab763 data/fit-6l6gc-ge.json saw 196 4,16,64`, also slo100, 5f6a,
ods124): the kernel matches the exact solver, harmonic bands are within 1-2 dB of today's law and non-harmonic power
within about 3 dB (worst seen: saw at 16 V, -66 against -69 dB, which is the 4x aliasing described below), no late
blocks, fallback steps comparable (27 against 38 on the hardest case), output +0.3 dB.

### 5. Rendered phrase (notes, a fifth, a chord left to decay)

`node render.mjs` then `node audio-bands.mjs`. Level on the decaying chord (5-8.9 s) against the reference file:

| set | file | 5-10 kHz | 10-20 kHz |
|---|---|---|---|
| Power Amp ab763, edge | accurate vs lab | 0.0 dB | 0.0 dB |
| Power Amp ab763, edge | rough (knots 1 %) vs lab | **+33.3 dB** | **+21.6 dB** |
| Tone Stack 1959, edge | no rounding vs stock | +14.2 dB | +11.0 dB |
| Tone Stack 1959, edge | no rounding + smooth vs stock | -2.4 dB | -7.3 dB |
| Tone Stack 1959, driven | no rounding vs stock | +28.3 dB | +30.0 dB |
| Tone Stack 1959, driven | no rounding + smooth vs stock | +10.8 dB | +0.1 dB |

While notes are being struck, all versions are within 1 dB of each other in every band. The difference is only in the tail,
which matches "fizz on sustained notes".

**What to listen for.** In `audio/`, compare the last four seconds of
`poweramp-ab763-edge-lab-raw.wav`, `...-accurate-raw.wav` and `...-rough-raw.wav`; then
`tonestack-1959-driven-stock-rounded-raw.wav`, `...-noround-raw.wav` and `...-noround-smooth-raw.wav`. The `-speaker`
versions have a plain 4.5 kHz low-pass, closer to what a cab lets through. If "rough" and "noround" are the fizz you know,
the diagnosis holds. If they are not, tell me what differs and I will look again.

### 6. A number for it: the fizz meter

`node fizz-meter.mjs` needs no audio engine. It sweeps a push-pull pair along a load line and reports the worst level of
harmonics 20 and up for drives up to 0.6 of the bias (a note dying away).

| law | decay figure |
|---|---|
| today's four laws | -87 to -98 dB |
| same knots, smooth table | -132 to -152 dB |
| knots moved 0.3 % | -63 to -71 dB |
| knots moved 1 % | -52 to -61 dB |
| knots moved 3 % | -43 to -51 dB |
| accurate 6L6GC corner | -96.4 dB (today's 6L6GC: -97.0) |

A fit can be accepted or rejected on this figure before anyone listens. I suggest -85 dB as the bar, since today's laws
pass it and you do not hear fizz from them; the true threshold of audibility needs your ears.

## The fix, ready to port

Nothing below needs a change to the WASM kernel (`kernel.ts`); it reads tables, and only the tables change.

1. **Plateau (ln G) as a smooth function.** Fit ln G(u) with a smooth form (a smoothing spline or a low-order polynomial)
   to the tolerance of the chart, then write its values on the knot table. `retable.mjs` `smooth(id)` shows the mechanics
   and returns a law in the lab's own form. Its degree-9 polynomial is a demonstration only: it is within 0.3-0.5 % rms of
   today's EL34, EL84 and 6L6GC tables but 1.7 % rms (6 % worst) off the 6V6GT's, so the real refit should use a smoothing
   spline.
2. **Beam corner in today's parameters.** The corner `Ip = i·x^n / (1 + x^(n·p))^(1/p)` on the common rise `Id = P·Ep^n`
   is the lab's own knee with `eq = 1/n`, `ek = (0.1/P)^(1/n)`, `a = 1`, and the knee's table `e^(-x)` replaced by
   `W(x) = 1 - x^n / (1 + x^(n·p))^(1/p)`:
   - `power-amp/src/dsp/power-tubes.js`, `pentode()`: the knee term (see `xpentode` in `xlaws.mjs`, kind `shape`);
   - `power-amp/src/dsp/stage-program.js` line 61, `T.add((x) => Math.exp(-x), 0, 20, 2048)`: the shape's table. I used
     16384 points for the sharp corner (`make-xprogram.mjs` writes the patched copy `xprogram.mjs`).
   - 6L6GC values from GE's 250 V chart: `P 0.003216, n 1.099, p 36.98` (so `eq 0.9098, ek 22.81`), kink
     `d0 0.3806, di 0.1659, p1 10.45, p2 102.4, pq 1.697` ([data/fit-6l6gc-ge.json](../../SnickSound-Website-fizz/research/pentode-fizz/data/fit-6l6gc-ge.json)).
3. **Tone Stack / Gain Control.** Build the push-pull side curve from the smooth ln G and set `PUSH_PULL_ROUND` to 0
   (`ts-sweep.mjs`, variant `noround+smoothG`, function `apply`). This will change how those labs sound and feel, because
   the rounding was also softening the real curve: expect more bite at hard drive. That is a voicing decision for you.
4. **Acceptance test.** Run the fizz meter on every law in the test suite.
5. **High cut after the cab (decided in round 7).** A 12 dB/oct low-pass at 8 kHz after the cab paths, user-adjustable,
   in the shared `src/lab/audio/lab-audio.js`. This is what deals with the fizz that is left once the curves are
   accurate: rounds 3 to 6 showed it comes from the overdrive, not from the curves, so items 1 to 3 make the curves
   right and this item makes the top end listenable with the cab off.

## Found on the way (separate from the fizz, not fixed)

- **Power Amp Lab aliases at 4x with bright, hard drive, whatever the law.** ab763, 196 Hz saw: non-harmonic power -58 to
  -69 dB at 4x against about -90 dB at 16x. 5 kHz sine at 64 V: -38 dB at 4x, -62 to -70 dB at 16x. 5f6a, saw at 4 V:
  -49 dB (4x), -63 dB (8x), -80 dB (16x). This is true non-harmonic hash and may be part of what you hear at high drive.
  It is 50-60 dB below the clip's own treble on the phrase, so it is not the fizz. (An earlier draft said the kernel
  costs 0.57 s per second of audio; that was wrong. The shipped path measures 0.08-0.10 s per second at 4x in Node.)
- **Plateau at 400 V screen.** Both laws sit 4-6 % low on the top curves of GE's 400 V chart (about -20 mA at Eg1 = 0).
  That is today's table and screen exponent, not the corner. The corner's rise line reads the same at 250 V and 400 V
  within 2-3 V, which supports a corner that does not depend on the screen voltage, but the shoulder between 40 and 100 V
  is softer at 400 V than the 250 V fit (up to 20 mA on the -8 V curve). The final fit should use both charts together.

## Limits

- Fully digitized and fitted: GE 6L6GC, 250 V chart only. The 400 V chart is digitized from the corner up (its rise is
  hidden under the screen-current curves) and used as a check.
- 6V6GT (GE, 250 V): digitized; fitted corner gives 1.00 mA rms against 2.29 for today's law, but below about 15 V the
  readings are contaminated by lettering and dashed curves and the fit shows humps there. Not to be ported as is.
- EL34: only Svetlana's vector curves were extracted (exact). No fit yet; the Mullard, Philips and Telefunken scans are
  not digitized. EL34 and EL84 are true pentodes with a softer knee, so the beam corner may not be the right form.
- EL84: no datasheet in `assets/Datasheets/`.
- Screen current (dashed curves) not fitted.
- The fitting tools and tests the code's comments mention (`tools/power-amp/...`, `tests/power-amp/datasheets.test.js`)
  are not in the repo, so I could not rerun the fits that fizzed. The roughness explanation rests on the measurements
  above. If you still have one of the versions that fizzed, the fizz meter will confirm or refute it in a second.

## Files

| what | where |
|---|---|
| harness (build a preset, shipped path, exact solver, spectra, WAV) | `lib.mjs` |
| law variants, beam corner, system that runs them | `xlaws.mjs`, `retable.mjs`, `make-xprogram.mjs` → `xprogram.mjs` |
| experiments | `sweep1.mjs`, `knee-sweep.mjs`, `pa-rough.mjs`, `pa-accurate.mjs`, `ts-sweep.mjs`, `gpmin.mjs`, `negres.mjs`, `smooth-resid.mjs` |
| fizz meter | `fizz-meter.mjs` |
| digitizing (PDF vectors, raster charts) | `vextract.py`, `cloud.py`, `cloud2.py`, `trace_cloud.py`, `label.mjs`, `diode_line.py` |
| fitting and checks | `fit-knee.mjs`, `curves.mjs`, `check-eg2.mjs`, `gen-curves.mjs`, `plot.py` |
| digitized data and fits | `data/` |
| overlays | `plots/` |
| A/B audio | `render.mjs`, `audio-bands.mjs`, `audio/` |

Python runs from `research/.venv` (numpy, pillow, pymupdf, scipy), ignored by git.
