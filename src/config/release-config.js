const REPO_ROOT_URL = new URL('../../', import.meta.url);

export function rootHref(relPath) {
  return new URL(relPath, REPO_ROOT_URL).href;
}

export const RELEASE_CONFIG = {
  isPublished: true,
  repoUrl: 'https://github.com/SnickSound/SnickSound-Website',
  version: 'v1.2.0',
  // Empty falls back to /releases/latest.
  directZipUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.2.0/SnickSound-Workbench-win64-VST3-v1.2.0.zip',
  mac: {
    isAvailable: true,
    version: 'v1.2.0',
    auUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.2.0/SnickSound-Workbench-mac-AU-v1.2.0.zip',
    vst3Url: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.2.0/SnickSound-Workbench-mac-VST3-v1.2.0.zip'
  },
  changelogSummary: 'SnickSound Amp Workbench v1.2.0 — adds 6 built-in cabinet IRs (on by default), Long-Tail Pair phase inverter with Classic & Modern Presence control, NFB tap and resistor additions, +12.2 dBu input calibration, resizable UI (85%–200%), optional Ultra offline oversampling, and circuit/session fixes.',
  changelogSections: [
    {
      heading: "What's New",
      items: [
        {
          title: 'Built-In Cabinet IRs (On by Default)',
          body: "New instances now open with the cabinet section enabled and a 1x8 Combo IR loaded, so you get a mic'd speaker signal out of the box instead of a raw output-transformer feed. Six synthetic built-in cabs are included (1x8 Combo, 1x12 Combo, 2x12 Combo, 4x10 Combo, 4x12 Green, 4x12 Vin30), and custom .wav/.aif/.flac IR loading works as before. Sessions saved before cab IR support keep the cab off."
        },
        {
          title: 'Long-Tail Pair Phase Inverter',
          body: 'Added Long-Tail Pair alongside Ideal Splitter and Cathodyne in Push-Pull mode, with configurable plate loads, bias and tail resistors, coupling and high-frequency capacitors, and live DC plate voltage readouts (PA and PB).'
        },
        {
          title: 'Presence Control (Classic & Modern)',
          body: "Added a Presence network at the bottom of the Long-Tail Pair's tail inside the negative feedback loop, with a selectable Presence capacitor.",
          subitems: [
            'Classic (5F6-A / JTM45 wiring): The Presence pot replaces the tail-bottom resistor. DC tail current runs through the pot track, so quick turns recharge the capacitor and thump.',
            'Modern (JCM800 wiring): Keeps the tail-bottom resistor and puts the Presence pot in series with the capacitor, with no DC across the pot.'
          ]
        },
        {
          title: 'Negative Feedback Additions',
          subitems: [
            'NFB Tap selector: Pull feedback from the active speaker tap or another secondary tap sharing the same primary winding.',
            'Expanded feedback resistor options: Added intermediate values to the NFB resistor list.'
          ]
        },
        {
          title: 'Input Calibrated to +12.2 dBu',
          body: "0 dBFS at the plugin input now equals +12.2 dBu (4.46 V peak) at the amp's input jack instead of 1.0 V peak, matching typical guitar amp plugins with Input Trim at 0 dB. This gives a more realistic starting point with your interface's input gain backed off for loud strums on high-output pickups, or when using an overdrive pedal in front, while Input Trim remains available to tailor to your setup. (Note: Because the input sees ~13 dB more signal, existing sessions will break up earlier than in v1.1.1.)"
        },
        {
          title: 'Resizable Window (85%–200%)',
          body: 'Drag the bottom-right corner protector (or window edges) to resize with locked proportions, double-click the corner to fit your monitor, or step in 5% increments (− / +, FIT, 100%) in Preferences. Windows with no saved size automatically scale to fit the screen on open.'
        },
        {
          title: 'Ultra Oversampling for Offline Renders',
          body: 'Added an optional Ultra oversampling tier (running at 8× at 44.1/48 kHz, 4× at 88.2/96 kHz, or 2× at 176.4/192 kHz) for offline DAW renders (bounce, export, and track freeze).',
          subitems: [
            'Preferences toggle: Enable "Use Ultra for offline rendering" under Preferences -> Oversampling (off by default, so renders run at High as before). The setting is saved globally across instances.',
            'No effect on live playing: Real-time playing (including real-time bounces) continues to use your Standard or High setting.',
            'What changes in the bounce: Reduces high-frequency aliasing on hard-driven high notes and retains slightly more top end near 20 kHz compared to High, at the cost of roughly up to twice the offline render time.'
          ]
        }
      ]
    },
    {
      heading: 'Circuit & Session Fixes',
      items: [
        'Removed high-frequency ringing on small inter-electrode and phase-inverter capacitors.',
        'Fixed negative-feedback tracking errors on hard picking transients at Standard oversampling.',
        'Older saved sessions now reset newly added v1.2 controls to their defaults instead of keeping values from a previously loaded patch.',
        'Update checks and About links now read directly from the SnickSound GitHub repository feed (reducing dependency on a domain name).'
      ]
    }
  ]
};

export const SUPPORT_CONFIG = {
  kofiUrl: 'https://ko-fi.com/snicksound'
};

export const INSPECTOR_THEMES = {
  light: {
    image: rootHref('assets/demos/5e3-splitfire.png'),
    alt: 'SnickSound Amp Workbench v1.2 interface in Light theme (Tweed) with the 5E3 Splitfire factory preset loaded'
  },
  dark: {
    image: rootHref('assets/workbench-ui-dark.png'),
    alt: 'SnickSound Amp Workbench v1.2 interface in Dark theme (Navy Blue tolex) with the 5E3 Splitfire factory preset loaded'
  }
};

export const INSPECTOR_HOTSPOTS = {
  preamp: {
    tag: '01 // PREAMP & PHASE INVERTER',
    title: '6 Preamp Slots + Phase Inverter',
    desc: 'Scroll across 6 modular preamp slots (triode stages, volume/tone blocks, dual inputs) plus a Push-Pull Phase Inverter slot (Ideal, Cathodyne, or Long-Tail Pair with Presence). Swap tubes (12AX7, 12AY7, 12AT7), bypass any stage, and edit values live.'
  },
  power: {
    tag: '02 // POWER SECTION & LOAD',
    title: 'SE, Push-Pull, or Preamp-Only',
    desc: 'Run Single-Ended, Push-Pull, or bypass for preamp-only use across 6 power tubes (6V6GT, 5881, 6L6GC, EL34, EL84, KT88). Supports cathode or fixed bias (open BIAS to dial voltage with input mute) plus independent OT, tap, and speaker-load selection.'
  },
  psu: {
    tag: '03 // COUPLED B+ POWER SUPPLY',
    title: 'Live 3–6 Node B+ Ladder',
    desc: 'Real-time coupled supply that sags as you play. Configure 3–6 nodes with RC or choke filtering, solid-state or tube rectifiers (5Y3GT, GZ34), and mains voltage/frequency.'
  },
  telemetry: {
    tag: '04 // HEADER, PRESETS & CAB',
    title: 'Presets, IR Loader & Preferences',
    desc: 'Load 9 Factory Presets (save your own in your DAW), pick from 6 built-in synthetic cabs or load custom .wav/.aif/.flac IRs in CAB, and adjust Dark/Light theme, window scale, or oversampling in Preferences.'
  }
};

export const DRY_DI_AUDIO = rootHref('assets/demos/strat-neck-di.mp3');

export const SOUND_DEMOS = [
  {
    id: '5f1-featherweight',
    group: 'presets',
    title: '5F1 Featherweight',
    audio: rootHref('assets/demos/5f1-featherweight.mp3'),
    image: rootHref('assets/demos/5f1-featherweight.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5F1 Featherweight'
  },
  {
    id: '5f2a-ivy-league',
    group: 'presets',
    title: '5F2a Ivy League',
    audio: rootHref('assets/demos/5f2a-ivy-league.mp3'),
    image: rootHref('assets/demos/5f2a-ivy-league.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5F2a Ivy League'
  },
  {
    id: '5e3-the-luxe',
    group: 'presets',
    title: '5E3 The Luxe',
    audio: rootHref('assets/demos/5e3-the-luxe.mp3'),
    image: rootHref('assets/demos/5e3-the-luxe.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5E3 The Luxe'
  },
  {
    id: '5f1-brawler',
    group: 'mods',
    title: '5F1 Brawler',
    audio: rootHref('assets/demos/5f1-brawler.mp3'),
    image: rootHref('assets/demos/5f1-brawler.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5F1 Brawler'
  },
  {
    id: '5f1-heavyweight',
    group: 'mods',
    title: '5F1 Heavyweight',
    audio: rootHref('assets/demos/5f1-heavyweight.mp3'),
    image: rootHref('assets/demos/5f1-heavyweight.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5F1 Heavyweight'
  },
  {
    id: '5e3-splitfire',
    group: 'mods',
    title: '5E3 Splitfire',
    audio: rootHref('assets/demos/5e3-splitfire.mp3'),
    image: rootHref('assets/demos/5e3-splitfire.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5E3 Splitfire'
  },
  {
    id: '5e3-tempest-45',
    group: 'mods',
    title: '5E3 Tempest 45',
    audio: rootHref('assets/demos/5e3-tempest-45.mp3'),
    image: rootHref('assets/demos/5e3-tempest-45.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5E3 Tempest 45'
  },
  {
    id: '5e3-tweedle-the-luxe',
    group: 'mods',
    title: '5E3 Tweedle The Luxe',
    audio: rootHref('assets/demos/5e3-tweedle-the-luxe.mp3'),
    image: rootHref('assets/demos/5e3-tweedle-the-luxe.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5E3 Tweedle The Luxe'
  },
  {
    id: '5f10-magna',
    group: 'mods',
    title: '5F10 Magna',
    audio: rootHref('assets/demos/5f10-magna.mp3'),
    image: rootHref('assets/demos/5f10-magna.png'),
    alt: 'SnickSound Amp Workbench screenshot for Factory Preset 5F10 Magna'
  }
];
