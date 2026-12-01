// Centralized configuration for SnickSound Amp Workbench site.
// Flip `isPublished` to true and fill in version/URL/SHA-256 when you cut your first release on GitHub Releases.
const RELEASE_CONFIG = {
  isPublished: true,
  repoUrl: 'https://github.com/SnickSound/SnickSound-Website',
  version: 'v1.0.1',
  releaseDate: 'Nov 30, 2026',
  platform: 'Windows 10 / 11 (x64)',
  format: 'VST3 Plugin (.zip)',
  // Set directZipUrl to a specific release asset URL when published, or leave empty to route to /releases/latest
  directZipUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.0.1/SnickSoundWorkbench-v1.0.1-win64.zip',
  sha256: '24D5FD7B852EBA6544661086C63BB03D074A059E4CC5E2DF596435DD0A7AF0BD',
  macBeta: {
    isAvailable: true,
    version: 'v1.0.1 BETA',
    releaseDate: 'Nov 30, 2026',
    auUrl: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.0.1/SnickSound-Workbench-v1.0.1-BETA-AU-mac.zip',
    auSha256: '40AC2F23AD9CC0D04B2BD7B4178F2170FC2E0F6E3FC2ABC7166AA2EE57685D81',
    vst3Url: 'https://github.com/SnickSound/SnickSound-Website/releases/download/V1.0.1/SnickSound-Workbench-v1.0.1-BETA-VST3-mac.zip',
    vst3Sha256: 'E4CC2312C3273B5B7AA1E76CC38765A3672434AE2631641E311CB84D467CFFED'
  },
  changelogSummary: 'v1.0.1 — fixes Output Transformer names across all platforms and opens public macOS BETA testing for unsigned Universal AU & VST3 builds (GitHub Actions compiled + pluginval validated; untested on Mac hardware).',
  changelogItems: [
    'v1.0.1: Fixed some Output Transformer names (all platforms).',
    'v1.0.1: Opened public macOS BETA for Universal AU and VST3 (macOS 10.15+, Apple Silicon & Intel, unsigned; see Mac Beta section).',
    '6 preamp slots (12AX7, 12AY7, 12AT7): Single Triode Stage, Tweed Dual Input (vol & tone), Volume (+/- bright cap), and Tweed Volume & Tone.',
    'Cathode-biased Single-Ended or Push-Pull power section (6V6GT, EL34, 6L6GC, EL84, KT88) with independent OT, tap, and speaker load selection—plus full power-section bypass.',
    'Negative Feedback (NFB) injection to preamp (Single-Ended and Push-Pull; Push-Pull NFB is CPU-heavy) and editable resistors/capacitors across blocks.',
    'Real-time 3–6 node coupled B+ power supply (choke or resistor + editable cap per node, solid-state / 5Y3GT / GZ34 rectification, mains V/Hz, live voltage/ripple/current telemetry).',
    'Header CAB block is a simple Impulse Response (IR) loader (no IRs bundled with the download).'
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
    desc: 'Pick cathode-biased Single-Ended or Push-Pull power stages (6V6GT, EL34, 6L6GC, EL84, KT88)—or toggle the power section off for preamp-only use. Mix and match output transformers, taps, and speaker loads independently while watching live plate/screen current, cathode voltage, and dissipation.',
    chips: ['6V6GT / EL34 / 6L6GC / EL84 / KT88', 'Independent OT, Tap & Load', 'Toggleable Power Section', 'Live Ip / Ig2 / Vk / Dissipation']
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

function boot() {
  initReleaseInfo();
  initSupportLinks();
  initMobileNav();
  initHotspots();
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
  const summaryEl = document.getElementById('changelogSummary');
  const listEl = document.getElementById('changelogList');

  if (versionEl) versionEl.textContent = RELEASE_CONFIG.version;
  if (dateEl) dateEl.textContent = RELEASE_CONFIG.releaseDate;
  if (platformEl) platformEl.textContent = RELEASE_CONFIG.platform;
  if (formatEl) formatEl.textContent = RELEASE_CONFIG.format;
  if (shaEl) shaEl.textContent = RELEASE_CONFIG.sha256;

  if (published) {
    if (navBtn) {
      navBtn.textContent = 'Download v1.0.1';
      navBtn.classList.remove('btn-secondary');
      navBtn.classList.add('btn-primary');
    }
    if (heroBadge) heroBadge.textContent = '100% Free Plugin · v1.0.1';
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
      primaryBtn.textContent = 'Download Windows VST3 (v1.0.1)';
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
  }

  if (summaryEl) summaryEl.textContent = RELEASE_CONFIG.changelogSummary;
  if (listEl && Array.isArray(RELEASE_CONFIG.changelogItems)) {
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
    const item = document.getElementById(id);
    if (!item || !item.classList.contains('accordion-item')) return;
    const trigger = item.querySelector('.accordion-trigger');
    const body = item.querySelector('.accordion-body');
    if (trigger && body) {
      trigger.setAttribute('aria-expanded', 'true');
      body.classList.add('open');
    }
  }

  window.addEventListener('hashchange', openAccordionFromHash);
  openAccordionFromHash();
}

function initLightbox() {
  const openBtn = document.getElementById('openLightbox');
  const closeBtn = document.getElementById('closeLightbox');
  const lightbox = document.getElementById('lightbox');
  if (!openBtn || !closeBtn || !lightbox) return;

  const close = () => lightbox.classList.remove('open');

  openBtn.addEventListener('click', () => {
    lightbox.classList.add('open');
    closeBtn.focus();
  });
  closeBtn.addEventListener('click', close);
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightbox.classList.contains('open')) {
      close();
      openBtn.focus();
    }
  });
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
