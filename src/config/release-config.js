const REPO_ROOT_URL = new URL('../../', import.meta.url);

export function rootHref(relPath) {
  return new URL(relPath, REPO_ROOT_URL).href;
}

export const RELEASE_CONFIG = {
  isPublished: true,
  repoUrl: 'https://github.com/SnickSound/SnickSound-Website',
  version: 'v1.2.2',
  // Empty falls back to /releases/latest.
  directZipUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/v1.2.2/SnickSound-Workbench-win64-v1.2.2.zip',
  mac: {
    isAvailable: true,
    version: 'v1.2.2',
    auUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/v1.2.2/SnickSound-Workbench-mac-AU-v1.2.2.zip',
    vst3Url: 'https://github.com/SnickSound/SnickSound-Website/releases/download/v1.2.2/SnickSound-Workbench-mac-VST3-v1.2.2.zip'
  },
  changelogSummary: 'SnickSound Amp Workbench v1.2.2 — run standalone on Windows without a DAW (SnickSound Workbench.exe), enjoy Azure Trusted Signing on Windows VST3 and Standalone builds, get ~5–7% lower average CPU (4–6% peak) on Long-Tail Pair amps with unchanged tone, and cleaner Windows/macOS app icon scaling.',
  changelogSections: [
    {
      heading: "What's New",
      items: [
        {
          title: 'Lower CPU usage on Long-Tail Pair amps',
          body: 'Optimized the phase inverter solver for roughly 5–7% lower average CPU (and 4–6% lower peak load), including with Presence enabled — with zero change to tone or feel.'
        },
        {
          title: 'Windows Standalone app included',
          body: 'The Windows 64-bit zip now includes SnickSound Workbench.exe alongside the VST3 plugin. Run it directly without a DAW—select your audio interface and buffer size under Options > Audio/MIDI Settings....'
        },
        {
          title: 'Code-signed Windows builds',
          body: 'Windows VST3 and Standalone binaries are now signed with Azure Trusted Signing.'
        },
        {
          title: 'App icon polish',
          body: 'Adjusted icon scaling so it renders cleanly across Windows and macOS.'
        }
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
