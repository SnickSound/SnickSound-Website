// Centralized configuration for SnickSound Amp Workbench site.
const RELEASE_CONFIG = {
  isPublished: true,
  repoUrl: 'https://github.com/SnickSound/SnickSound-Website',
  version: 'v1.1.0',
  releaseDate: 'Dec 5, 2026',
  platform: 'Windows 10 / 11 (x64)',
  format: 'VST3 Plugin (.zip)',
  // Set directZipUrl to a specific release asset URL when published, or leave empty to route to /releases/latest
  directZipUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.1.0/SnickSound-Workbench-v1.1.0-VST3-win64.zip',
  sha256: '91E49965A97B7945036E5A75052190E10BD17E2B93473B5CED9B1A306316533C',
  macBeta: {
    isAvailable: true,
    version: 'v1.1.0 BETA',
    releaseDate: 'Dec 5, 2026',
    auUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.1.0/SnickSound-Workbench-v1.1.0-AU-mac.zip',
    auSha256: 'D3844DA8A326B23EAD60A0E86DDB85CC1B79F3D8B4E3AEEC78A5AFC1553DD093',
    vst3Url: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.1.0/SnickSound-Workbench-v1.1.0-VST3-mac.zip',
    vst3Sha256: '0EE4DEC61DE0B4660738F04F96817F46DD67B510338E8F10D692A8265E99361F'
  },
  changelogSummary: 'SnickSound Amp Workbench v1.1.0 — adds Fixed-Bias power amp & BIAS panel, quick SE/PP header toggle, classic 5881 power tube, optional Update Checker, refined power-tube response & sag, speaker impedance volume matching, improved block bypass, and refreshed factory presets.',
  changelogSections: [
    {
      heading: 'New Features',
      items: [
        {
          title: 'Fixed-Bias Power Amp & Bias Panel',
          body: 'Switch between Cathode and Fixed bias for both Single-Ended and Push-Pull power stages. Open the new BIAS panel to adjust bias voltage, mute the input for idle measurements, and monitor per-tube current and plate dissipation.'
        },
        {
          title: 'Single-Ended / Push-Pull Toggle',
          body: 'Quickly switch power-stage topology from the power section header, automatically filtering the output transformer list to match.'
        },
        {
          title: '5881 Power Tube',
          body: 'Added the classic 5881 power pentode to the tube library.'
        },
        {
          title: 'Update Checker',
          body: 'Optional update notifications in the header and About window, with Auto / Off and Check now options in Preferences (no personal or usage data is sent).'
        }
      ]
    },
    {
      heading: 'Sound & Workflow Improvements',
      items: [
        {
          title: 'More Realistic Power-Tube Response',
          body: 'Refined power-tube behavior (especially on 5881, 6L6GC, and 6V6GT) for more natural power-supply sag and compression when pushed.'
        },
        {
          title: 'Speaker Impedance Volume Matching',
          body: 'Changing speaker impedance or output transformer taps now keeps overall volume consistent instead of causing unexpected level jumps.'
        },
        {
          title: 'Improved Block Bypass',
          subitems: [
            'Passive blocks (like Volume and Tone-Volume) can now be bypassed straight through.',
            'Bypassed tube stages stay connected to the power supply so overall amp sag and current draw remain realistic.'
          ]
        },
        {
          title: 'Refreshed Factory Presets',
          body: 'Updated factory presets with more familiar starting points, including fixed-bias and 5881-based voicings.'
        }
      ]
    }
  ]
};

// Optional Formspree / Tally endpoint for zero-login feedback submission.
// Example: 'https://formspree.io/f/your_form_id'
// When empty, submitting offers one-click Copy, Email (mailto), or pre-filled GitHub Issue.
const FEEDBACK_CONFIG = {
  formEndpoint: '',
  contactEmail: 'info@snicksound.com'
};

const SUPPORT_CONFIG = {
  kofiUrl: 'https://ko-fi.com/snicksound'
};

const INSPECTOR_HOTSPOTS = {
  preamp: {
    tag: '01 // 6 PREAMP SLOTS + PHASE INVERTER',
    title: 'Modular Preamp Blocks with Editable Values',
    desc: 'Drop ready-to-play preamp blocks—Triode stages, Volume, Tone, etc.—into 6 preamp slots, plus a dedicated Phase Inverter slot in Push-Pull mode. Bypass any slot on the fly and adjust nearly every resistor, capacitor, and tube right on the diagram, with live plate voltage and current readouts.',
    chips: ['6 Preamp Slots + PI', '12AX7 / 12AY7 / 12AT7', 'Editable R & C Values', 'Per-Slot ON/OFF + Live Vp/mA']
  },
  power: {
    tag: '02 // POWER SECTION, OT & SPEAKER LOAD',
    title: 'Single-Ended, Push-Pull, or Preamp-Only',
    desc: 'Switch quickly between Single-Ended and Push-Pull power stages in Cathode or Fixed Bias (5881, 6V6GT, EL34, 6L6GC, EL84, KT88)—or toggle the power section off for preamp-only use. Open the BIAS panel to dial in bias voltage, mute the input for idle measurements, and monitor per-tube current and plate dissipation while mixing output transformers, taps, and speaker loads independently.',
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

const DRY_DI_AUDIO = 'assets/demos/strat-neck-di.mp3';

const SOUND_DEMOS = [
  {
    id: '5f1-1x8',
    group: 'presets',
    title: '5F1 Featherweight',
    badge: 'Preset',
    subtitle: '6V6GT Single-Ended · Tweed Prince 1x8 IR',
    tag: 'FACTORY PRESET // 5F1 FEATHERWEIGHT',
    detailTitle: '5F1 Featherweight — Single-Ended 6V6GT',
    desc: 'Straight from Factory Preset 5F1 Featherweight through Origin Effects\' free Tweed Prince 1x8 Medium Mix IR—raw 5-watt single-ended warmth, simple Volume-only control, and cathode NFB.',
    audio: 'assets/demos/5f1-tweed-prince-1x8.mp3',
    image: 'assets/demos/5f1-tweed-prince-1x8.jpg',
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
    audio: 'assets/demos/5f2a-tweed-prince-1x8.mp3',
    image: 'assets/demos/5f2a-tweed-prince-1x8.jpg',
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
    audio: 'assets/demos/5f2a-tweed-combo-1x12.mp3',
    image: 'assets/demos/5f2a-tweed-combo-1x12.jpg',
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
    desc: 'Factory Preset 5E3 The Luxe with the interactive Tweed Dual Input (shared 820R/22uF cathode, Bright Hi input, Bright 3.2, Normal 9.3), Cathodyne phase inverter, and 2x 6V6GT push-pull stage into the Tweed Combo 1x12 Bright Mix IR. Notice the high Normal volume (9.3) while only the Bright input is in use—an old trick to increase headroom on the Bright side, and it works here just like on a real amp.',
    audio: 'assets/demos/5e3-tweed-combo-1x12.mp3',
    image: 'assets/demos/5e3-tweed-combo-1x12.jpg',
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
    desc: 'Starts from 5F1 Featherweight, adds a 10k unbypassed cold-clipper 2nd triode stage and warm biases the last stage (820R), and swaps the 6V6GT + 8k OT for an EL84/6BQ5 on a 5k tap—instant saturation impossible on a real 5F1 chassis.',
    audio: 'assets/demos/5f1-cold-clipper-el84-1x12.mp3',
    image: 'assets/demos/5f1-cold-clipper-el84-1x12.jpg',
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
    audio: 'assets/demos/5e3-lead-nfb-1x12.mp3',
    image: 'assets/demos/5e3-lead-nfb-1x12.jpg',
    alt: 'SnickSound Amp Workbench screenshot of modded 5E3 The Luxe Lead with jumpered split-cathode input, 2x EL34 push-pull, 47k NFB, and GZ34 plus 4H choke PSU',
    chips: ['Preamp: Jumpered Split Cathode + NFB (47k)', 'Power: PP 2x EL34 · 8.5k:8Ω', 'PSU: GZ34 + 4H/108R Choke · 350V', 'IR: Tweed Combo 1x12 Bright Mix']
  }
];

function boot() {
  initReleaseInfo();
  initSupportLinks();
  initMobileNav();
  initHotspots();
  initSoundDemos();
  initFaqThemes();
  initAccordions();
  initLightbox();
  initChecksumCopy();
  initMacBetaButton();
  initFeedbackForm();
}

function initSupportLinks() {
  if (!SUPPORT_CONFIG.kofiUrl) return;
  ['kofiSupportBtn', 'footerKofiLink', 'faqKofiLink'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = SUPPORT_CONFIG.kofiUrl;
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

function initReleaseInfo() {
  const releasesUrl = `${RELEASE_CONFIG.repoUrl}/releases`;
  const downloadTarget = RELEASE_CONFIG.directZipUrl || `${releasesUrl}/latest`;
  const published = Boolean(RELEASE_CONFIG.isPublished);

  const navBtn = document.getElementById('navDownloadBtn');
  const aboutBtn = document.getElementById('aboutDownloadBtn');
  const heroBadge = document.getElementById('heroBadgeLabel');
  const heroPill = document.getElementById('heroStatusPill');
  const heroBtn = document.getElementById('heroDownloadBtn');
  const downloadKicker = document.getElementById('downloadKicker');
  const downloadHeading = document.getElementById('downloadHeading');
  const downloadLead = document.getElementById('downloadLead');
  const downloadNote = document.getElementById('downloadNote');

  const versionEl = document.getElementById('releaseVersionLabel');
  const dateEl = document.getElementById('metaDate');
  const platformEl = document.getElementById('metaPlatform');
  const formatEl = document.getElementById('metaFormat');
  const shaEl = document.getElementById('sha256Value');
  const primaryBtn = document.getElementById('primaryDownloadBtn');
  const allBtn = document.getElementById('allReleasesBtn');
  const copyShaBtn = document.getElementById('copyShaBtn');
  const verifyWinCmd = document.getElementById('verifyWinCmd');
  const verifyMacCmd = document.getElementById('verifyMacCmd');
  const summaryEl = document.getElementById('changelogSummary');
  const listEl = document.getElementById('changelogList');
  const changelogBody = document.getElementById('changelogBody');

  if (versionEl) versionEl.textContent = RELEASE_CONFIG.version;
  if (dateEl) dateEl.textContent = RELEASE_CONFIG.releaseDate;
  if (platformEl) platformEl.textContent = RELEASE_CONFIG.platform;
  if (formatEl) formatEl.textContent = RELEASE_CONFIG.format;
  if (shaEl) shaEl.textContent = RELEASE_CONFIG.sha256;

  if (published) {
    const versionLabel = RELEASE_CONFIG.version || 'Latest';
    if (navBtn) {
      navBtn.textContent = `Download ${versionLabel}`;
      navBtn.classList.remove('btn-secondary');
      navBtn.classList.add('btn-primary');
    }
    if (aboutBtn) {
      aboutBtn.textContent = `Download ${versionLabel}`;
    }
    if (heroBadge) heroBadge.textContent = `100% Free Plugin · ${versionLabel}`;
    if (heroPill) heroPill.textContent = 'Windows x64 VST3 · macOS AU/VST3 Beta';
    if (heroBtn) {
      heroBtn.textContent = 'Download Windows VST3';
      heroBtn.classList.remove('btn-secondary');
      heroBtn.classList.add('btn-primary');
    }
    if (downloadKicker) downloadKicker.textContent = 'Distribution // Free Release';
    if (downloadHeading) downloadHeading.textContent = 'Download SnickSound Amp Workbench';
    if (downloadLead) {
      downloadLead.textContent = 'Free to download and play—no sign-up, no license key, and no telemetry. Binaries are published exclusively through official GitHub Releases.';
    }
    if (downloadNote) {
      downloadNote.innerHTML = `Binaries are hosted on <a href="${releasesUrl}" target="_blank" rel="noopener">github.com/SnickSound/SnickSound-Website/releases</a>. Verify your archive with SHA-256 after download:`;
    }
    if (primaryBtn) {
      primaryBtn.href = downloadTarget;
      primaryBtn.target = '_blank';
      primaryBtn.rel = 'noopener';
      primaryBtn.textContent = `Download Windows VST3 (${versionLabel})`;
      primaryBtn.classList.remove('btn-disabled');
      primaryBtn.removeAttribute('aria-disabled');
      primaryBtn.removeAttribute('tabindex');
    }
    if (allBtn) {
      allBtn.href = releasesUrl;
      allBtn.target = '_blank';
      allBtn.rel = 'noopener';
      allBtn.textContent = 'View All Releases';
      allBtn.classList.remove('btn-disabled');
      allBtn.removeAttribute('aria-disabled');
      allBtn.removeAttribute('tabindex');
    }
    if (copyShaBtn) copyShaBtn.disabled = false;
    if (verifyWinCmd && RELEASE_CONFIG.directZipUrl) {
      const winZip = RELEASE_CONFIG.directZipUrl.split('/').pop();
      if (winZip) verifyWinCmd.textContent = `Get-FileHash .\\${winZip} -Algorithm SHA256`;
    }
  } else {
    if (primaryBtn) {
      primaryBtn.removeAttribute('href');
      primaryBtn.setAttribute('aria-disabled', 'true');
      primaryBtn.setAttribute('tabindex', '-1');
      primaryBtn.classList.add('btn-disabled');
      primaryBtn.textContent = 'Download Coming Soon (Pre-Release)';
    }
    if (allBtn) {
      allBtn.removeAttribute('href');
      allBtn.setAttribute('aria-disabled', 'true');
      allBtn.setAttribute('tabindex', '-1');
      allBtn.classList.add('btn-disabled');
      allBtn.textContent = 'GitHub Releases (Soon)';
    }
    if (copyShaBtn) copyShaBtn.disabled = true;
  }

  const macBeta = RELEASE_CONFIG.macBeta;
  if (macBeta && macBeta.isAvailable) {
    const macAuBtn = document.getElementById('macAuDownloadBtn');
    const macAuSha = document.getElementById('macAuSha256');
    const macVst3Btn = document.getElementById('macVst3DownloadBtn');
    const macVst3Sha = document.getElementById('macVst3Sha256');
    const macVersionEls = document.querySelectorAll('.mac-beta-version-label');
    const macDateEls = document.querySelectorAll('.mac-beta-date-label');

    if (macAuBtn && macBeta.auUrl) macAuBtn.href = macBeta.auUrl;
    if (macAuSha && macBeta.auSha256) macAuSha.textContent = macBeta.auSha256;
    if (macVst3Btn && macBeta.vst3Url) macVst3Btn.href = macBeta.vst3Url;
    if (macVst3Sha && macBeta.vst3Sha256) macVst3Sha.textContent = macBeta.vst3Sha256;
    macVersionEls.forEach((el) => {
      if (macBeta.version) el.textContent = `${macBeta.version} · Unsigned`;
    });
    macDateEls.forEach((el) => {
      if (macBeta.releaseDate) el.textContent = macBeta.releaseDate;
    });
    if (verifyMacCmd && macBeta.auUrl) {
      const macAuZip = macBeta.auUrl.split('/').pop();
      if (macAuZip) verifyMacCmd.textContent = `shasum -a 256 ${macAuZip}`;
    }
  }

  if (summaryEl) summaryEl.textContent = RELEASE_CONFIG.changelogSummary;
  if (changelogBody && Array.isArray(RELEASE_CONFIG.changelogSections) && RELEASE_CONFIG.changelogSections.length) {
    changelogBody.innerHTML = '';
    if (RELEASE_CONFIG.changelogSummary) {
      const p = document.createElement('p');
      p.id = 'changelogSummary';
      p.textContent = RELEASE_CONFIG.changelogSummary;
      changelogBody.appendChild(p);
    }
    RELEASE_CONFIG.changelogSections.forEach((section) => {
      if (section.heading) {
        const heading = document.createElement('h4');
        heading.className = 'changelog-section-title';
        heading.textContent = section.heading;
        changelogBody.appendChild(heading);
      }
      if (Array.isArray(section.items) && section.items.length) {
        const ul = document.createElement('ul');
        section.items.forEach((item) => {
          const li = document.createElement('li');
          if (typeof item === 'string') {
            li.textContent = item;
          } else {
            if (item.title) {
              const strong = document.createElement('strong');
              strong.textContent = item.title;
              li.appendChild(strong);
              if (item.body) {
                li.appendChild(document.createTextNode(`: ${item.body}`));
              }
            } else if (item.body) {
              li.textContent = item.body;
            }
            if (Array.isArray(item.subitems) && item.subitems.length) {
              const subUl = document.createElement('ul');
              item.subitems.forEach((sub) => {
                const subLi = document.createElement('li');
                subLi.textContent = sub;
                subUl.appendChild(subLi);
              });
              li.appendChild(subUl);
            }
          }
          ul.appendChild(li);
        });
        changelogBody.appendChild(ul);
      }
    });
  } else if (listEl && Array.isArray(RELEASE_CONFIG.changelogItems)) {
    listEl.innerHTML = '';
    RELEASE_CONFIG.changelogItems.forEach((item) => {
      const li = document.createElement('li');
      li.textContent = item;
      listEl.appendChild(li);
    });
  }
}

function initMobileNav() {
  const toggle = document.getElementById('mobileToggle');
  const nav = document.getElementById('navLinks');
  if (!toggle || !nav) return;

  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(isOpen));
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
}

function initHotspots() {
  const pins = document.querySelectorAll('.hotspot-pin');
  const tabs = document.querySelectorAll('.inspector-tab');
  const tagEl = document.getElementById('inspectorTag');
  const titleEl = document.getElementById('inspectorTitle');
  const descEl = document.getElementById('inspectorDesc');
  const chipsEl = document.getElementById('inspectorChips');
  if (!tagEl || !titleEl || !descEl || !chipsEl) return;

  let activeHotspot = 'preamp';

  function renderInspector() {
    const data = INSPECTOR_HOTSPOTS[activeHotspot];
    if (!data) return;

    pins.forEach((p) => p.setAttribute('aria-pressed', String(p.dataset.hotspot === activeHotspot)));
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.hotspot === activeHotspot)));

    tagEl.textContent = data.tag;
    titleEl.textContent = data.title;
    descEl.textContent = data.desc;

    chipsEl.innerHTML = '';
    data.chips.forEach((chip) => {
      const span = document.createElement('span');
      span.className = 'telemetry-chip';
      span.textContent = chip;
      chipsEl.appendChild(span);
    });
  }

  function selectHotspot(key) {
    activeHotspot = key;
    renderInspector();
  }

  pins.forEach((pin) => {
    pin.addEventListener('click', () => selectHotspot(pin.dataset.hotspot));
  });
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => selectHotspot(tab.dataset.hotspot));
  });
}

function initFaqThemes() {
  const buttons = document.querySelectorAll('.faq-filter-btn');
  const groups = document.querySelectorAll('.faq-group');
  if (!buttons.length || !groups.length) return;

  function applyFilter(filter) {
    buttons.forEach((btn) => {
      const isMatch = btn.dataset.faqFilter === filter;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });
    groups.forEach((group) => {
      const show = filter === 'all' || group.dataset.faqGroup === filter;
      group.hidden = !show;
    });
  }

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyFilter(btn.dataset.faqFilter || 'all');
    });
  });

  window.__applyFaqFilter = applyFilter;
}

function initAccordions() {
  const triggers = document.querySelectorAll('.accordion-trigger');
  triggers.forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const targetId = trigger.getAttribute('aria-controls');
      const body = document.getElementById(targetId);
      if (!body) return;
      const expanded = trigger.getAttribute('aria-expanded') === 'true';
      trigger.setAttribute('aria-expanded', String(!expanded));
      body.classList.toggle('open', !expanded);
    });
  });

  function openAccordionFromHash() {
    const id = window.location.hash.replace('#', '');
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;

    const parentGroup = target.closest('.faq-group');
    if (parentGroup && parentGroup.hidden && typeof window.__applyFaqFilter === 'function') {
      window.__applyFaqFilter('all');
    }

    if (!target.classList.contains('accordion-item')) return;
    const trigger = target.querySelector('.accordion-trigger');
    const body = target.querySelector('.accordion-body');
    if (trigger && body) {
      trigger.setAttribute('aria-expanded', 'true');
      body.classList.add('open');
    }
  }

  window.addEventListener('hashchange', openAccordionFromHash);
  openAccordionFromHash();
}

let openLightboxModal = null;

function initLightbox() {
  const openBtn = document.getElementById('openLightbox');
  const closeBtn = document.getElementById('closeLightbox');
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightboxImage');
  if (!closeBtn || !lightbox) return;

  const defaultSrc = lightboxImg ? lightboxImg.getAttribute('src') : '';
  const defaultAlt = lightboxImg ? lightboxImg.getAttribute('alt') : '';
  let returnFocusEl = openBtn || null;

  const close = () => {
    lightbox.classList.remove('open');
    if (returnFocusEl && typeof returnFocusEl.focus === 'function') {
      returnFocusEl.focus();
    }
  };

  openLightboxModal = (src, alt, triggerEl) => {
    if (lightboxImg) {
      lightboxImg.src = src || defaultSrc;
      lightboxImg.alt = alt || defaultAlt;
    }
    returnFocusEl = triggerEl || openBtn || null;
    lightbox.classList.add('open');
    closeBtn.focus();
  };

  if (openBtn) {
    openBtn.addEventListener('click', () => {
      openLightboxModal(defaultSrc, defaultAlt, openBtn);
    });
  }
  closeBtn.addEventListener('click', close);
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightbox.classList.contains('open')) {
      close();
    }
  });
}

function initSoundDemos() {
  const bench = document.getElementById('demoBench');
  const presetsList = document.getElementById('demoListPresets');
  const modsList = document.getElementById('demoListMods');
  const playBtn = document.getElementById('demoPlayBtn');
  const playLabel = document.getElementById('demoPlayLabel');
  const loopBtn = document.getElementById('demoLoopBtn');
  const dryBtn = document.getElementById('demoDryBtn');
  const seekEl = document.getElementById('demoSeek');
  const timeEl = document.getElementById('demoTimeText');
  const stateEl = document.getElementById('demoStateText');
  const shotEl = document.getElementById('demoScreenshot');
  const zoomBtn = document.getElementById('demoZoomBtn');
  const detailTag = document.getElementById('demoDetailTag');
  const detailTitle = document.getElementById('demoDetailTitle');
  const detailDesc = document.getElementById('demoDetailDesc');
  const detailChips = document.getElementById('demoDetailChips');

  if (!bench || !presetsList || !modsList || !playBtn || !seekEl || !shotEl) return;

  let activeDemoId = SOUND_DEMOS[0].id;
  let isDry = false;
  let isLoop = true;
  let isPlaying = false;
  let isSeeking = false;
  let pausedOffset = 0;
  let trackDuration = 18;
  let rafId = null;
  let switchToken = 0;
  let prefetched = false;

  // Web Audio engine for gapless synced A/B switching (with HTMLAudio fallback for file://)
  let audioCtx = null;
  let activeSource = null;
  let ctxStartTime = 0;
  let offsetAtStart = 0;
  let useHtmlFallback = false;
  const bufferCache = new Map();
  const pendingFetches = new Map();
  const htmlAudio = new Audio();
  htmlAudio.preload = 'none';
  htmlAudio.loop = isLoop;

  function formatTime(sec) {
    const clamped = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function getActiveDemo() {
    return SOUND_DEMOS.find((d) => d.id === activeDemoId) || SOUND_DEMOS[0];
  }

  function getActiveAudioUrl() {
    return isDry ? DRY_DI_AUDIO : getActiveDemo().audio;
  }

  function setStateBadge(text) {
    if (stateEl) stateEl.textContent = text;
  }

  function updateTransportUI(pos) {
    const dur = trackDuration || 18;
    const clamped = Math.max(0, Math.min(dur, pos));
    if (!isSeeking) {
      seekEl.max = String(dur);
      seekEl.value = String(clamped);
    }
    if (timeEl) {
      timeEl.textContent = `${formatTime(clamped)} / ${formatTime(dur)}`;
    }
    if (playLabel) {
      playLabel.textContent = isPlaying ? 'Pause' : 'Play';
    }
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause sound demo' : 'Play sound demo');
  }

  function getCurrentPosition() {
    if (!isPlaying) return pausedOffset;
    if (useHtmlFallback) return htmlAudio.currentTime || 0;
    if (!audioCtx || !activeSource) return pausedOffset;
    const elapsed = offsetAtStart + (audioCtx.currentTime - ctxStartTime);
    if (isLoop && trackDuration > 0) return elapsed % trackDuration;
    return Math.min(trackDuration, elapsed);
  }

  function stopWebAudioSource() {
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
        activeSource.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
      activeSource = null;
    }
  }

  function stopTicker() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function tick() {
    if (!isPlaying) return;
    const pos = getCurrentPosition();
    updateTransportUI(pos);
    rafId = requestAnimationFrame(tick);
  }

  function ensureAudioContext() {
    if (useHtmlFallback) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      useHtmlFallback = true;
      return null;
    }
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    return audioCtx;
  }

  async function loadBuffer(url) {
    if (bufferCache.has(url)) return bufferCache.get(url);
    if (pendingFetches.has(url)) return pendingFetches.get(url);

    const ctx = ensureAudioContext();
    if (!ctx) throw new Error('Web Audio unavailable');

    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((buf) => {
        bufferCache.set(url, buf);
        pendingFetches.delete(url);
        return buf;
      })
      .catch((err) => {
        pendingFetches.delete(url);
        throw err;
      });

    pendingFetches.set(url, promise);
    return promise;
  }

  function prefetchRemainingTracks() {
    if (prefetched || useHtmlFallback) return;
    prefetched = true;
    const urls = [DRY_DI_AUDIO, ...SOUND_DEMOS.map((d) => d.audio)];
    urls.forEach((url) => {
      if (!bufferCache.has(url) && !pendingFetches.has(url)) {
        loadBuffer(url).catch(() => {});
      }
    });
  }

  function startWebAudioBuffer(buf, startPos) {
    stopWebAudioSource();
    trackDuration = buf.duration || 18;
    const dur = trackDuration;
    const safeOffset = isLoop ? (startPos % dur) : Math.min(startPos, Math.max(0, dur - 0.01));

    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.loop = isLoop;
    src.loopStart = 0;
    src.loopEnd = dur;
    src.connect(audioCtx.destination);
    src.onended = () => {
      if (activeSource === src && !isLoop) {
        isPlaying = false;
        pausedOffset = 0;
        activeSource = null;
        stopTicker();
        setStateBadge('READY');
        updateTransportUI(0);
      }
    };

    src.start(0, safeOffset);
    activeSource = src;
    offsetAtStart = safeOffset;
    ctxStartTime = audioCtx.currentTime;
    isPlaying = true;
    setStateBadge(isDry ? 'DRY DI' : 'PLAYING');
    updateTransportUI(safeOffset);
    stopTicker();
    rafId = requestAnimationFrame(tick);
  }

  async function startHtmlAudio(url, startPos) {
    useHtmlFallback = true;
    stopWebAudioSource();
    htmlAudio.loop = isLoop;

    const absTarget = new URL(url, window.location.href).href;
    if (htmlAudio.src !== absTarget) {
      setStateBadge('LOADING...');
      await new Promise((resolve) => {
        const onMeta = () => {
          htmlAudio.removeEventListener('loadedmetadata', onMeta);
          htmlAudio.removeEventListener('error', onErr);
          resolve();
        };
        const onErr = () => {
          htmlAudio.removeEventListener('loadedmetadata', onMeta);
          htmlAudio.removeEventListener('error', onErr);
          resolve();
        };
        htmlAudio.addEventListener('loadedmetadata', onMeta);
        htmlAudio.addEventListener('error', onErr);
        htmlAudio.src = url;
        htmlAudio.load();
      });
    }

    if (Number.isFinite(htmlAudio.duration) && htmlAudio.duration > 0) {
      trackDuration = htmlAudio.duration;
    }
    const safePos = Math.min(startPos, Math.max(0, trackDuration - 0.05));
    try {
      htmlAudio.currentTime = safePos;
    } catch {
      // Ignore if seekable range isn't ready yet
    }
    await htmlAudio.play();
    isPlaying = true;
    setStateBadge(isDry ? 'DRY DI' : 'PLAYING');
    updateTransportUI(safePos);
    stopTicker();
    rafId = requestAnimationFrame(tick);
  }

  htmlAudio.addEventListener('ended', () => {
    if (!isLoop) {
      isPlaying = false;
      pausedOffset = 0;
      stopTicker();
      setStateBadge('READY');
      updateTransportUI(0);
    }
  });

  async function playAt(pos) {
    const token = ++switchToken;
    const url = getActiveAudioUrl();
    const requestTime = performance.now();

    const ctx = ensureAudioContext();
    if (ctx && !useHtmlFallback) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        if (!bufferCache.has(url)) {
          setStateBadge('LOADING...');
        }
        const buf = await loadBuffer(url);
        if (token !== switchToken) return;
        const fetchElapsed = isPlaying ? (performance.now() - requestTime) / 1000 : 0;
        startWebAudioBuffer(buf, pos + fetchElapsed);
        prefetchRemainingTracks();
        return;
      } catch {
        // Fall back to <audio> if fetch/decode fails (e.g., local file:// origin)
        useHtmlFallback = true;
      }
    }

    if (token !== switchToken) return;
    try {
      await startHtmlAudio(url, pos);
    } catch {
      isPlaying = false;
      setStateBadge('ERROR');
      updateTransportUI(pos);
    }
  }

  function pausePlayback() {
    switchToken++;
    if (!isPlaying) return;
    pausedOffset = getCurrentPosition();
    isPlaying = false;
    stopTicker();
    if (useHtmlFallback) {
      htmlAudio.pause();
    } else {
      stopWebAudioSource();
    }
    setStateBadge(isDry ? 'DRY DI · PAUSED' : 'PAUSED');
    updateTransportUI(pausedOffset);
  }

  function renderDemoSelection() {
    const demo = getActiveDemo();
    bench.classList.toggle('is-dry', isDry);

    bench.querySelectorAll('.demo-item-btn').forEach((btn) => {
      btn.setAttribute('aria-selected', String(btn.dataset.demoId === activeDemoId));
    });

    if (dryBtn) {
      dryBtn.setAttribute('aria-pressed', String(isDry));
      dryBtn.textContent = isDry ? 'Back to Amp' : 'Compare Dry DI';
    }

    shotEl.src = demo.image;
    shotEl.alt = demo.alt;

    if (isDry) {
      detailTag.textContent = `DRY GUITAR DI // AMP & CAB BYPASSED (COMPARING AGAINST ${demo.title.toUpperCase()})`;
      detailTitle.textContent = 'Strat Neck Pickup — Unprocessed Dry DI';
      detailDesc.textContent = 'Direct guitar signal recorded before entering SnickSound Amp Workbench. Toggle "Back to Amp" or click any circuit on the left to hear how the selected schematic transforms this exact performance.';
      detailChips.innerHTML = '';
      ['Input: Strat Neck Pickup', 'No Amp / No Cab IR', '18s Loopable Reference', 'Click Any Preset to Compare'].forEach((chip) => {
        const span = document.createElement('span');
        span.className = 'telemetry-chip';
        span.textContent = chip;
        detailChips.appendChild(span);
      });
    } else {
      detailTag.textContent = demo.tag;
      detailTitle.textContent = demo.detailTitle;
      detailDesc.textContent = demo.desc;
      detailChips.innerHTML = '';
      demo.chips.forEach((chip) => {
        const span = document.createElement('span');
        span.className = 'telemetry-chip';
        span.textContent = chip;
        detailChips.appendChild(span);
      });
    }
  }

  function buildDemoButtons() {
    presetsList.innerHTML = '';
    modsList.innerHTML = '';

    SOUND_DEMOS.forEach((demo) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'demo-item-btn';
      btn.dataset.demoId = demo.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(demo.id === activeDemoId));

      const top = document.createElement('div');
      top.className = 'demo-item-top';

      const title = document.createElement('span');
      title.className = 'demo-item-title';
      title.textContent = demo.title;

      const badge = document.createElement('span');
      badge.className = 'demo-item-badge';
      badge.textContent = demo.badge;

      top.appendChild(title);
      top.appendChild(badge);

      const sub = document.createElement('span');
      sub.className = 'demo-item-sub';
      sub.textContent = demo.subtitle;

      btn.appendChild(top);
      btn.appendChild(sub);

      btn.addEventListener('click', () => {
        const wasPlaying = isPlaying;
        const pos = getCurrentPosition();
        activeDemoId = demo.id;
        isDry = false;
        renderDemoSelection();
        if (wasPlaying) {
          playAt(pos);
        } else {
          setStateBadge('READY');
        }
      });

      if (demo.group === 'mods') {
        modsList.appendChild(btn);
      } else {
        presetsList.appendChild(btn);
      }
    });
  }

  playBtn.addEventListener('click', () => {
    if (isPlaying) {
      pausePlayback();
    } else {
      playAt(pausedOffset);
    }
  });

  if (loopBtn) {
    loopBtn.addEventListener('click', () => {
      isLoop = !isLoop;
      loopBtn.setAttribute('aria-pressed', String(isLoop));
      loopBtn.textContent = isLoop ? 'Loop: On' : 'Loop: Off';
      htmlAudio.loop = isLoop;
      if (activeSource) {
        activeSource.loop = isLoop;
      }
    });
  }

  if (dryBtn) {
    dryBtn.addEventListener('click', () => {
      const wasPlaying = isPlaying;
      const pos = getCurrentPosition();
      isDry = !isDry;
      renderDemoSelection();
      if (wasPlaying) {
        playAt(pos);
      } else {
        setStateBadge(isDry ? 'DRY DI' : 'READY');
      }
    });
  }

  seekEl.addEventListener('input', () => {
    isSeeking = true;
    const val = parseFloat(seekEl.value) || 0;
    if (timeEl) {
      timeEl.textContent = `${formatTime(val)} / ${formatTime(trackDuration)}`;
    }
  });

  seekEl.addEventListener('change', () => {
    const val = parseFloat(seekEl.value) || 0;
    isSeeking = false;
    pausedOffset = val;
    if (isPlaying) {
      playAt(val);
    } else {
      updateTransportUI(val);
    }
  });

  const openDemoZoom = (triggerEl) => {
    const demo = getActiveDemo();
    if (openLightboxModal) {
      openLightboxModal(demo.image, demo.alt, triggerEl);
    }
  };

  shotEl.addEventListener('click', () => openDemoZoom(zoomBtn || shotEl));
  if (zoomBtn) {
    zoomBtn.addEventListener('click', () => openDemoZoom(zoomBtn));
  }

  buildDemoButtons();
  renderDemoSelection();
  updateTransportUI(0);
}

function initChecksumCopy() {
  const buttons = new Set(document.querySelectorAll('[data-copy-target]'));
  const legacyBtn = document.getElementById('copyShaBtn');
  if (legacyBtn && !legacyBtn.dataset.copyTarget) {
    legacyBtn.dataset.copyTarget = 'sha256Value';
    buttons.add(legacyBtn);
  }

  buttons.forEach((btn) => {
    const targetId = btn.dataset.copyTarget;
    const valEl = targetId ? document.getElementById(targetId) : null;
    if (!valEl) return;

    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(valEl.textContent.trim());
        const prev = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(() => {
          btn.textContent = prev;
        }, 1500);
      } catch {
        btn.textContent = 'Select & Copy';
      }
    });
  });
}

function initMacBetaButton() {
  const btn = document.getElementById('volunteerMacBtn');
  const categorySelect = document.getElementById('fbCategory');
  const systemInput = document.getElementById('fbSystem');
  const messageInput = document.getElementById('fbMessage');
  const feedbackSection = document.getElementById('feedback');

  if (!btn || !categorySelect || !feedbackSection) return;

  btn.addEventListener('click', () => {
    categorySelect.value = 'macOS Beta Feedback';
    if (systemInput && !systemInput.value) {
      systemInput.placeholder = 'e.g. macOS 15 / Apple M2 / Logic Pro 11 (AU)';
    }
    if (messageInput && !messageInput.value) {
      messageInput.placeholder = 'Share your Mac (Apple Silicon/Intel), macOS version, DAW & version, whether AU/VST3 loaded after xattr, CPU load on High vs. Standard oversampling, UI sharpness, and any issues...';
    }
    feedbackSection.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => messageInput && messageInput.focus(), 450);
  });
}

function initFeedbackForm() {
  const form = document.getElementById('feedbackForm');
  const statusEl = document.getElementById('formStatus');
  const submitBtn = document.getElementById('fbSubmitBtn');
  if (!form || !statusEl || !submitBtn) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const data = new FormData(form);
    const name = (data.get('name') || 'Anonymous').toString().trim();
    const email = (data.get('email') || 'Not provided').toString().trim();
    const category = (data.get('category') || 'General').toString().trim();
    const system = (data.get('system') || 'Not specified').toString().trim();
    const message = (data.get('message') || '').toString().trim();

    if (!message) {
      showStatus('Please enter a message before submitting.');
      return;
    }

    const formattedText = [
      `Topic: ${category}`,
      `From: ${name} (${email})`,
      `DAW / OS: ${system}`,
      '',
      message
    ].join('\n');

    if (FEEDBACK_CONFIG.formEndpoint) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending...';
      try {
        const res = await fetch(FEEDBACK_CONFIG.formEndpoint, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: data
        });
        if (res.ok) {
          form.reset();
          showStatus('Thanks! Your feedback was sent to SnickSound.');
          return;
        }
      } catch {
        // Fall through to fallback actions if network/endpoint fails
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Feedback';
      }
    }

    // Graceful fallback when no form endpoint is configured yet
    renderFallbackActions(formattedText, category);
  });

  function showStatus(text) {
    statusEl.textContent = text;
    statusEl.classList.add('visible');
  }

  function renderFallbackActions(formattedText, category) {
    statusEl.innerHTML = '';
    const hasEmail = Boolean(FEEDBACK_CONFIG.contactEmail);
    const p = document.createElement('p');
    p.textContent = hasEmail
      ? `Your message is formatted and ready—send it via email (${FEEDBACK_CONFIG.contactEmail}), open a pre-filled GitHub issue, or copy it below:`
      : 'Direct form endpoint is not connected yet—your message is formatted and ready to copy or submit via GitHub:';
    statusEl.appendChild(p);

    const actions = document.createElement('div');
    actions.className = 'form-fallback-actions';

    const issueTitle = encodeURIComponent(`[${category}] Feedback from www.snicksound.com`);
    const issueBody = encodeURIComponent(formattedText);

    if (hasEmail) {
      const mailLink = document.createElement('a');
      mailLink.className = 'btn btn-primary btn-sm';
      mailLink.href = `mailto:${FEEDBACK_CONFIG.contactEmail}?subject=${issueTitle}&body=${issueBody}`;
      mailLink.textContent = 'Send via Email';
      actions.appendChild(mailLink);
    }

    const ghLink = document.createElement('a');
    ghLink.className = hasEmail ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';
    ghLink.href = `${RELEASE_CONFIG.repoUrl}/issues/new?title=${issueTitle}&body=${issueBody}`;
    ghLink.target = '_blank';
    ghLink.rel = 'noopener';
    ghLink.textContent = 'Open Pre-Filled GitHub Issue';
    actions.appendChild(ghLink);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = hasEmail ? 'btn btn-ghost btn-sm' : 'btn btn-secondary btn-sm';
    copyBtn.textContent = 'Copy Formatted Message';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(formattedText);
        copyBtn.textContent = 'Copied!';
      } catch {
        copyBtn.textContent = 'Copy failed';
      }
    });
    actions.appendChild(copyBtn);

    statusEl.appendChild(actions);
    statusEl.classList.add('visible');
  }
}
