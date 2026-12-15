const REPO_ROOT_URL = new URL('../../', import.meta.url);

export function rootHref(relPath) {
  return new URL(relPath, REPO_ROOT_URL).href;
}

export const RELEASE_CONFIG = {
  isPublished: true,
  repoUrl: 'https://github.com/SnickSound/SnickSound-Website',
  version: 'v1.1.1',
  // Empty falls back to /releases/latest.
  directZipUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.1.1/SnickSound-Workbench-v1.1.1-win64-VST3.zip',
  mac: {
    isAvailable: true,
    version: 'v1.1.1',
    auUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.1.1/SnickSound-Workbench-v1.1.1-mac-AU.zip',
    vst3Url: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.1.1/SnickSound-Workbench-v1.1.1-mac-VST3.zip'
  },
  changelogSummary: 'SnickSound Amp Workbench v1.1.1 — adds an 85% UI size option for smaller screens, sets Standard oversampling as default with automatic High quality on offline renders, optimizes trim meter redraws for lighter UI performance, and fixes an input/output clip LED edge case.',
  changelogSections: [
    {
      heading: 'Improvements & Fixes',
      items: [
        {
          title: '85% UI Size for Smaller Screens',
          body: 'Added an 85% zoom option in Preferences (automatically selected when a display is narrower than the 100% layout, such as 13" laptops).'
        },
        {
          title: 'Lower CPU Usage Out of the Box',
          body: 'Standard oversampling is now the default for new setups (existing users who already selected High keep their setting).'
        },
        {
          title: 'Automatic High Quality on Offline Renders',
          body: 'When your DAW bounces, exports, or freezes a track offline, the plugin now automatically switches to High oversampling regardless of your real-time setting.'
        },
        {
          title: 'Lighter UI Performance While Playing',
          body: 'Optimized the input/output trim meters to redraw only their own header widgets instead of the full window, significantly reducing UI drawing overhead.'
        },
        {
          title: 'Clip Indicator Fix',
          body: 'Fixed an edge case where the input or output clip LED could stay lit after audio dropped to silence.'
        }
      ]
    }
  ]
};

export const SUPPORT_CONFIG = {
  kofiUrl: 'https://ko-fi.com/snicksound'
};

export const INSPECTOR_HOTSPOTS = {
  preamp: {
    tag: '01 // 6 PREAMP SLOTS + PHASE INVERTER',
    title: 'Modular Preamp Blocks with Editable Values',
    desc: 'Drop ready-to-play preamp blocks—Triode stages, Volume, Tone, etc.—into 6 preamp slots, plus a dedicated Phase Inverter slot in Push-Pull mode. Bypass any slot on the fly and adjust nearly every resistor, capacitor, and tube right on the diagram, with live plate voltage and current readouts.',
    chips: ['6 Preamp Slots + PI', '12AX7 / 12AY7 / 12AT7', 'Editable R & C Values', 'Per-Slot ON/OFF + Live Vp/mA']
  },
  power: {
    tag: '02 // POWER SECTION, OT & SPEAKER LOAD',
    title: 'Single-Ended, Push-Pull, or Preamp-Only',
    desc: 'Switch quickly between Single-Ended and Push-Pull power stages in Cathode or Fixed Bias (5881, 6V6GT, EL34, 6L6GC, EL84, KT88)—or toggle the power section off for preamp-only use. Open the BIAS panel to dial in bias voltage (in Fixed Bias mode), mute the input for idle measurements, and monitor per-tube current and plate dissipation while mixing output transformers, taps, and speaker loads independently.',
    chips: ['5881 / 6V6GT / 6L6GC / EL34 / EL84 / KT88', 'Cathode & Fixed Bias + BIAS Panel', 'SE / PP Toggle + Filtered OTs', 'Per-Tube mA & Plate Dissipation']
  },
  psu: {
    tag: '03 // REAL-TIME COUPLED B+ POWER SUPPLY',
    title: '3–6 Node B+ Filter Ladder with Live Sag',
    desc: 'Configure 3 to 6 B+ nodes with selectable RC or LC choke filters, editable drop resistors and filter caps, solid-state or tube rectification (5Y3GT / GZ34), and mains voltage/frequency—tracking live node voltages, ripple, and total current draw as you play.',
    chips: ['3–6 Nodes (RC or Choke)', 'SS / 5Y3GT / GZ34 Rectifier', 'Mains V & Hz Selection', 'Live Voltage, Ripple & mA']
  },
  telemetry: {
    tag: '04 // GLOBAL STRIP, PRESETS & IR LOADER',
    title: 'Factory Presets, CAB Loader & Global Strip',
    desc: 'Load classic circuits straight from the Factory Presets bar—and save your own amps or mod variations using your DAW/host preset manager to flip between them almost instantaneously. Also includes the header CAB IR loader (bring your own IR), IN/OUT trim, Standby, and Dark/Light themes in Settings.',
    chips: ['Built-In Factory Presets', 'User Presets via DAW/Host', 'CAB IR Loader (Bring Own IR)', 'IN / OUT Trim + Standby']
  }
};

export const DRY_DI_AUDIO = rootHref('assets/demos/strat-neck-di.mp3');

export const SOUND_DEMOS = [
  {
    id: '5f1-1x8',
    group: 'presets',
    title: '5F1 Featherweight',
    badge: 'Preset',
    subtitle: '6V6GT Single-Ended · Tweed Prince 1x8 IR',
    tag: 'FACTORY PRESET // 5F1 FEATHERWEIGHT',
    detailTitle: '5F1 Featherweight — Single-Ended 6V6GT',
    desc: 'Straight from Factory Preset 5F1 Featherweight through Origin Effects\' free Tweed Prince 1x8 Medium Mix IR—raw 5-watt single-ended warmth, simple Volume-only control, and cathode NFB.',
    audio: rootHref('assets/demos/5f1-tweed-prince-1x8.mp3'),
    image: rootHref('assets/demos/5f1-tweed-prince-1x8.jpg'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5F1 Featherweight (5F1 Champ style with 6V6GT single-ended power section)',
    chips: ['Preamp: 2x 12AX7 + Vol 6.0', 'Power: SE 6V6GT · 8k:4Ω', 'PSU: 5Y3GT · 336V', 'IR: Tweed Prince 1x8 Medium Mix']
  },
  {
    id: '5f2a-1x8',
    group: 'presets',
    title: '5F2a Ivy League',
    badge: 'Tuned',
    subtitle: 'Vol 5.0 / Tone 6.1 · 5k:4Ω Tap · 1x8 Alnico & IR',
    tag: 'TUNED 5F2A IVY LEAGUE // 1x8 LOAD & IR',
    detailTitle: '5F2a Ivy League — Dialed In on 1x8 Alnico & 5k:4Ω Tap',
    desc: 'Tweaked 5F2a Ivy League setup (Vol 5.0, Tone 6.1, 5k:4Ω OT tap) into the 1x8 Alnico speaker load (4Ω, 134Hz) and Origin Effects\' free Tweed Prince 1x8 Medium Mix IR—compare with 5F1 Featherweight above to hear how tone shaping and OT tap selection open up the top end.',
    audio: rootHref('assets/demos/5f2a-tweed-prince-1x8.mp3'),
    image: rootHref('assets/demos/5f2a-tweed-prince-1x8.jpg'),
    alt: 'SnickSound Amp Workbench screenshot for tuned 5F2a Ivy League (5F2a Princeton, Vol 5.0, Tone 6.1, 5k:4Ω tap, and 1x8 Alnico load)',
    chips: ['Preamp: 68k Rgs · Vol 5.0 / Tone 6.1', 'Power: SE 6V6GT · 5k:4Ω Tap', 'Load: 1x8 Alnico (4Ω · 134Hz)', 'IR: Tweed Prince 1x8 Medium Mix']
  },
  {
    id: '5f2a-1x12',
    group: 'presets',
    title: '5F2a Ivy League',
    badge: 'IR + Load',
    subtitle: 'Stock 5F2a Ivy League · 1x12 Alnico Load (8Ω/90Hz) + 1x12 IR',
    tag: 'FACTORY PRESET // 5F2A IVY LEAGUE (1x12 ALNICO LOAD + IR)',
    detailTitle: '5F2a Ivy League — Stock Preset on 1x12 Alnico & 1x12 IR',
    desc: 'Stock Factory Preset 5F2a Ivy League (Vol 6.0, Tone 5.0) driving the 8k:8Ω tap, 1x12 Alnico speaker load (8Ω, 90Hz resonance), and Origin Effects\' free Tweed Combo 1x12 Medium Mix IR—showing how speaker load impedance and cab IR shape low-end body.',
    audio: rootHref('assets/demos/5f2a-tweed-combo-1x12.mp3'),
    image: rootHref('assets/demos/5f2a-tweed-combo-1x12.jpg'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5F2a Ivy League with 8k:8Ω tap and 1x12 Alnico load (8Ω 90Hz)',
    chips: ['Preamp: Stock Ivy League (Vol 6.0 / Tone 5.0)', 'Power: SE 6V6GT · 8k:8Ω Tap', 'Load: 1x12 Alnico (8Ω · 90Hz)', 'IR: Tweed Combo 1x12 Medium Mix']
  },
  {
    id: '5e3-1x12',
    group: 'presets',
    title: '5E3 The Luxe',
    badge: 'Preset',
    subtitle: '2x 6V6GT Push-Pull · Tweed Combo 1x12 Bright',
    tag: 'FACTORY PRESET // 5E3 THE LUXE',
    detailTitle: '5E3 The Luxe — Push-Pull 2x 6V6GT',
    desc: 'Factory Preset 5E3 The Luxe with the interactive Tweed Dual Input (shared 820R/22uF cathode, Bright Hi input, Bright 3.2, Normal 9.3), Cathodyne phase inverter, and 2x 6V6GT push-pull stage into the Tweed Combo 1x12 Bright Mix IR. Notice the high Normal volume (9.3) while only the Bright input is in use—an old trick to reduce loading and open up the Bright side, and it works here just like on a real amp.',
    audio: rootHref('assets/demos/5e3-tweed-combo-1x12.mp3'),
    image: rootHref('assets/demos/5e3-tweed-combo-1x12.jpg'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5E3 The Luxe (5E3 Deluxe style with Tweed Dual Input and 2x 6V6GT push-pull)',
    chips: ['Preamp: Tweed Dual Input + 12AX7 + Cathodyne', 'Power: PP 2x 6V6GT · NFB Off', 'PSU: 5Y3GT · 341V', 'IR: Tweed Combo 1x12 Bright Mix']
  },
  {
    id: '5f1-hotrod',
    group: 'mods',
    title: '5F1 + Cold Clipper & EL84',
    badge: 'Mod',
    subtitle: 'Cascaded Gain Stage + Power Tube Swap · 1x12',
    tag: 'MODDED 5F1 FEATHERWEIGHT // CASCADED COLD CLIPPER + EL84',
    detailTitle: 'Hot-Rodded 5F1 — Extra 10k Stage & EL84 Swap',
    desc: 'Starts from 5F1 Featherweight, adds a 10k unbypassed cold-clipper 2nd triode stage and warm biases the last stage (820R), and swaps the 6V6GT + 8k OT for an EL84/6BQ5 on a 5k tap—instant saturation without taking a drill to it.',
    audio: rootHref('assets/demos/5f1-cold-clipper-el84-1x12.mp3'),
    image: rootHref('assets/demos/5f1-cold-clipper-el84-1x12.jpg'),
    alt: 'SnickSound Amp Workbench screenshot of modded 5F1 Featherweight with 3 triode gain stages including 10k cold clipper and EL84 single-ended power section',
    chips: ['Preamp: 3x 12AX7 (10k Cold Clipper)', 'Power: SE EL84 · 5k:8Ω · Rk 390Ω', 'PSU: 5Y3GT · 336V', 'IR: Tweed Combo 1x12 Medium Mix']
  },
  {
    id: '5e3-lead-nfb',
    group: 'mods',
    title: '5E3 Lead + NFB Mod',
    badge: 'Mod',
    subtitle: 'Jumpered, Split Cathode, EL34, GZ34 & NFB',
    tag: 'MODDED 5E3 THE LUXE LEAD // SPLIT CATHODE + EL34 + GZ34',
    detailTitle: '5E3 Lead Mod — Jumpered + EL34 + Choke + NFB',
    desc: 'Jumpering Bright -> Normal with split cathodes (2k7/0.68uF + 820R/22uF), enabling 47k Negative Feedback, swapping power tubes to 2x EL34/6CA7, and upgrading the PSU to a GZ34 rectifier with a 4H choke.',
    audio: rootHref('assets/demos/5e3-lead-nfb-1x12.mp3'),
    image: rootHref('assets/demos/5e3-lead-nfb-1x12.jpg'),
    alt: 'SnickSound Amp Workbench screenshot of modded 5E3 The Luxe Lead with jumpered split-cathode input, 2x EL34 push-pull, 47k NFB, and GZ34 plus 4H choke PSU',
    chips: ['Preamp: Jumpered Split Cathode + NFB (47k)', 'Power: PP 2x EL34 · 8.5k:8Ω', 'PSU: GZ34 + 4H/108R Choke · 350V', 'IR: Tweed Combo 1x12 Bright Mix']
  }
];
