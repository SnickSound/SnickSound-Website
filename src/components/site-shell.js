import { RELEASE_CONFIG, SUPPORT_CONFIG, rootHref } from '../config/release-config.js';

const NAV_ITEMS = [
  { id: 'hub', label: 'Hub', path: './' },
  { id: 'tone-stack', label: 'Tone Stack Lab', path: 'tone-stack/' },
  { id: 'gain-control', label: 'Gain Control Lab', path: 'gain-control/' },
  { id: 'workbench', label: 'Amp Workbench', path: 'workbench/' },
  { id: 'bench-notes', label: 'Bench Notes', path: 'bench-notes/' },
  { id: 'about', label: 'About', path: 'about.html' }
];

function buildBrandSvg() {
  return `
    <svg class="brand-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 108" role="img" aria-label="SnickSound DIY Tube Hub &amp; Amp Workbench">
      <path d="M 22 22 Q 58 14 94 22 Q 101 48 94 74 Q 58 82 22 74 Q 15 48 22 22 Z" fill="#132436" stroke="#EDE8DC" stroke-width="2.5"/>
      <line x1="58" y1="20" x2="58" y2="76" stroke="#647D94" stroke-width="0.9" stroke-opacity="0.45"/>
      <text x="118" y="48" font-family="'Jost', 'Futura', sans-serif" font-weight="700" font-size="31" letter-spacing="4.2" fill="#EDE8DC">SNICKSOUND</text>
      <path d="M 20 58 L 36 58 L 45 31 L 58 67 L 70 41 L 79 58 L 392 58" fill="none" stroke="#E68A3E" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="396" cy="58" r="4" fill="#132436" stroke="#E68A3E" stroke-width="2.2"/>
      <rect x="118" y="67" width="186" height="22" rx="2" fill="#0B1622"/>
      <rect x="118" y="66" width="186" height="21" rx="2" fill="#2E4359" stroke="#647D94" stroke-width="1"/>
      <text x="211" y="80.5" text-anchor="middle" font-family="'IBM Plex Mono', monospace" font-weight="600" font-size="11" letter-spacing="3.5" fill="#EDE8DC">DIY TUBE HUB</text>
    </svg>
  `;
}

function renderHeader(headerEl, activeSection, ctaHref) {
  const isWorkbench = activeSection === 'workbench';
  const versionLabel = RELEASE_CONFIG.isPublished && RELEASE_CONFIG.version ? RELEASE_CONFIG.version : 'Plugin';
  const ctaLabel = isWorkbench ? `Download ${versionLabel}` : 'Get Amp Workbench';
  const ctaClass = ['tone-stack', 'gain-control'].includes(activeSection)
    ? 'btn btn-ghost btn-sm nav-workbench-cta'
    : 'btn btn-primary btn-sm';
  const ctaMode = isWorkbench ? 'download' : 'discover';
  const navMarkup = NAV_ITEMS.map((item) => {
    const isCurrent = item.id === activeSection ? ' aria-current="page"' : '';
    return `<a href="${rootHref(item.path)}"${isCurrent}>${item.label}</a>`;
  }).join('\n        ');

  headerEl.innerHTML = `
    <div class="container nav-inner">
      <a class="brand-link" href="${rootHref('./')}" aria-label="SnickSound DIY Tube Hub Home">
        ${buildBrandSvg()}
      </a>

      <nav class="nav-links" id="navLinks" aria-label="Primary navigation">
        ${navMarkup}
      </nav>

      <div class="nav-actions">
        <a class="${ctaClass}" id="navDownloadBtn" data-nav-cta-mode="${ctaMode}" href="${ctaHref}">${ctaLabel}</a>
        <button class="mobile-toggle" id="mobileToggle" type="button" aria-expanded="false" aria-controls="navLinks">Menu</button>
      </div>
    </div>
  `;
}

function renderFooter(footerEl) {
  const kofiUrl = SUPPORT_CONFIG.kofiUrl || 'https://ko-fi.com/snicksound';
  footerEl.innerHTML = `
    <div class="container footer-inner">
      <div>
        <div class="footer-meta">SNICKSOUND — DIY TUBE AMP HUB &amp; AMP WORKBENCH // WWW.SNICKSOUND.COM</div>
        <div class="footer-meta" style="margin-top: 4px;">No cookies · No tracking scripts · Client-side audio stays in your browser</div>
      </div>
      <div class="footer-links">
        <a href="${rootHref('tone-stack/')}">Tone Stack Lab</a>
        <a href="${rootHref('gain-control/')}">Gain Control Lab</a>
        <a href="${rootHref('workbench/')}">Amp Workbench</a>
        <a href="${rootHref('workbench/support.html')}">Workbench FAQ</a>
        <a href="${rootHref('bench-notes/')}">Bench Notes</a>
        <a href="${rootHref('about.html')}">About</a>
        <a href="mailto:info@snicksound.com">Contact</a>
        <a href="https://www.youtube.com/@snicksound" target="_blank" rel="noopener">YouTube</a>
        <a href="https://www.facebook.com/profile.php?id=61596762729342" target="_blank" rel="noopener">Facebook</a>
        <a href="https://www.instagram.com/snicksound/" target="_blank" rel="noopener">Instagram</a>
        <a id="footerKofiLink" href="${kofiUrl}" target="_blank" rel="noopener">Ko-fi</a>
        <a href="${RELEASE_CONFIG.repoUrl}" target="_blank" rel="noopener">GitHub</a>
      </div>
    </div>
  `;
}

function initMobileNav() {
  const toggle = document.getElementById('mobileToggle');
  const nav = document.getElementById('navLinks');
  if (!toggle || !nav) return;

  const closeNav = () => {
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
  };

  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(isOpen));
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', closeNav);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      closeNav();
      toggle.focus();
    }
  });
}

function ensureSkipLink() {
  if (document.querySelector('.skip-link')) return;
  const target = document.querySelector('main');
  if (!target) return;
  if (!target.id) target.id = 'main-content';

  const skip = document.createElement('a');
  skip.className = 'skip-link';
  skip.href = `#${target.id}`;
  skip.textContent = 'Skip to main content';
  document.body.prepend(skip);
}

export function initSiteShell(options = {}) {
  const activeSection = options.activeSection || document.body.dataset.navSection || 'hub';
  const isWorkbench = activeSection === 'workbench';
  const downloadHref = options.downloadHref || (isWorkbench ? rootHref('workbench/#download') : rootHref('workbench/'));

  ensureSkipLink();

  const headerEl = document.querySelector('[data-site-header]');
  if (headerEl && !headerEl.querySelector('.nav-inner')) {
    renderHeader(headerEl, activeSection, downloadHref);
  }

  const footerEl = document.querySelector('[data-site-footer]');
  if (footerEl && !footerEl.querySelector('.footer-inner')) {
    renderFooter(footerEl);
  }

  initMobileNav();
}
