import { RELEASE_CONFIG, SUPPORT_CONFIG } from '../config/release-config.js';

export function initSupportLinks() {
  if (!SUPPORT_CONFIG.kofiUrl) return;
  ['kofiSupportBtn', 'footerKofiLink', 'faqKofiLink'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = SUPPORT_CONFIG.kofiUrl;
  });
}

export function initReleaseInfo() {
  const releasesUrl = `${RELEASE_CONFIG.repoUrl}/releases`;
  const downloadTarget = RELEASE_CONFIG.directZipUrl || `${releasesUrl}/latest`;
  const published = Boolean(RELEASE_CONFIG.isPublished);
  const versionLabel = RELEASE_CONFIG.version || 'Latest';

  const navBtn = document.getElementById('navDownloadBtn');
  const aboutBtn = document.getElementById('aboutDownloadBtn');
  const heroBtn = document.getElementById('heroDownloadBtn');
  const downloadKicker = document.getElementById('downloadKicker');
  const downloadHeading = document.getElementById('downloadHeading');
  const downloadLead = document.getElementById('downloadLead');

  const versionEl = document.getElementById('releaseVersionLabel');
  const primaryBtn = document.getElementById('primaryDownloadBtn');
  const allBtn = document.getElementById('allReleasesBtn');
  const verifyWinCmd = document.getElementById('verifyWinCmd');
  const verifyMacCmd = document.getElementById('verifyMacCmd');
  const summaryEl = document.getElementById('changelogSummary');
  const changelogBody = document.getElementById('changelogBody');

  if (versionEl) versionEl.textContent = RELEASE_CONFIG.version;

  document.querySelectorAll('[data-release-version]').forEach((el) => {
    el.textContent = versionLabel;
  });

  if (published) {
    if (navBtn && navBtn.dataset.navCtaMode === 'download') {
      navBtn.textContent = `Download ${versionLabel}`;
      navBtn.classList.remove('btn-secondary');
      navBtn.classList.add('btn-primary');
    }
    if (aboutBtn) {
      aboutBtn.textContent = 'Download Amp Workbench';
    }
    if (heroBtn) {
      heroBtn.textContent = `Download ${versionLabel}`;
      heroBtn.classList.remove('btn-secondary');
      heroBtn.classList.add('btn-primary');
    }
    if (downloadKicker) downloadKicker.textContent = 'Download // Free Release';
    if (downloadHeading) downloadHeading.textContent = 'Download SnickSound Amp Workbench';
    if (downloadLead) {
      downloadLead.textContent = 'Free for Windows and macOS—no sign-up, no DRM, no usage telemetry.';
    }
    if (primaryBtn) {
      primaryBtn.href = downloadTarget;
      primaryBtn.target = '_blank';
      primaryBtn.rel = 'noopener';
      primaryBtn.textContent = 'Download Windows VST3 + App';
      primaryBtn.classList.remove('btn-disabled');
      primaryBtn.removeAttribute('aria-disabled');
      primaryBtn.removeAttribute('tabindex');
    }
    if (allBtn) {
      allBtn.href = releasesUrl;
      allBtn.target = '_blank';
      allBtn.rel = 'noopener';
      allBtn.textContent = 'GitHub Releases & SHA-256 ->';
      allBtn.classList.remove('btn-disabled');
      allBtn.removeAttribute('aria-disabled');
      allBtn.removeAttribute('tabindex');
    }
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
  }

  const mac = RELEASE_CONFIG.mac;
  if (mac && mac.isAvailable) {
    const macAuBtn = document.getElementById('macAuDownloadBtn');
    const macVst3Btn = document.getElementById('macVst3DownloadBtn');
    const macVersionEls = document.querySelectorAll('.mac-version-label');

    if (macAuBtn && mac.auUrl) macAuBtn.href = mac.auUrl;
    if (macVst3Btn && mac.vst3Url) macVst3Btn.href = mac.vst3Url;
    macVersionEls.forEach((el) => {
      if (mac.version) el.textContent = mac.version;
    });
    if (verifyMacCmd && mac.auUrl) {
      const macAuZip = mac.auUrl.split('/').pop();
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
        const heading = document.createElement('h3');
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
  }
}

export function initChecksumCopy() {
  const buttons = document.querySelectorAll('[data-copy-target]');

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

export function initAccordions() {
  const triggers = document.querySelectorAll('.accordion-trigger');
  triggers.forEach((trigger) => {
    const item = trigger.closest('.accordion-item');
    if (item && item.tagName === 'DETAILS') {
      trigger.addEventListener('click', () => {
        item.dataset.manualOpen = String(!item.open);
      });
      return;
    }

    trigger.addEventListener('click', () => {
      const targetId = trigger.getAttribute('aria-controls');
      const body = document.getElementById(targetId);
      if (!body) return;
      const expanded = trigger.getAttribute('aria-expanded') === 'true';
      const nextExpanded = !expanded;
      trigger.setAttribute('aria-expanded', String(nextExpanded));
      body.classList.toggle('open', nextExpanded);
      if (item) {
        item.dataset.manualOpen = String(nextExpanded);
      }
    });
  });

  function openAccordionFromHash() {
    const id = window.location.hash.replace('#', '');
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;

    const parentGroup = target.closest('.faq-group');
    const isHiddenAccordion = target.hidden || (parentGroup && parentGroup.hidden);
    if (isHiddenAccordion && typeof window.__clearFaqSearch === 'function') {
      window.__clearFaqSearch({ focus: false });
    }
    if (parentGroup && parentGroup.hidden && typeof window.__applyFaqFilter === 'function') {
      window.__applyFaqFilter('all');
    }

    if (!target.classList.contains('accordion-item')) return;
    if (target.tagName === 'DETAILS') {
      target.open = true;
      target.dataset.manualOpen = 'true';
      return;
    }
    const trigger = target.querySelector('.accordion-trigger');
    const body = target.querySelector('.accordion-body');
    if (trigger && body) {
      trigger.setAttribute('aria-expanded', 'true');
      body.classList.add('open');
      target.dataset.manualOpen = 'true';
    }
  }

  window.addEventListener('hashchange', openAccordionFromHash);
  openAccordionFromHash();
}

export function setPictureSources(imgEl, src) {
  if (!imgEl || !src) return;
  const picture = imgEl.parentElement;
  if (picture && picture.tagName === 'PICTURE') {
    const avifSource = picture.querySelector('source[type="image/avif"]');
    const webpSource = picture.querySelector('source[type="image/webp"]');
    if (avifSource) avifSource.srcset = src.replace(/\.(png|jpe?g)$/i, '.avif');
    if (webpSource) webpSource.srcset = src.replace(/\.(png|jpe?g)$/i, '.webp');
  }
  imgEl.src = src;
}

export function initLightbox() {
  const openBtn = document.getElementById('openLightbox');
  const closeBtn = document.getElementById('closeLightbox');
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightboxImage');
  const workbenchImg = document.getElementById('workbenchImage');
  if (!closeBtn || !lightbox) return null;

  const defaultSrc = lightboxImg ? lightboxImg.getAttribute('src') : '';
  const defaultAlt = lightboxImg ? lightboxImg.getAttribute('alt') : '';
  let returnFocusEl = openBtn || null;

  const close = () => {
    lightbox.classList.remove('open');
    if (returnFocusEl && typeof returnFocusEl.focus === 'function') {
      returnFocusEl.focus();
    }
  };

  const openModal = (src, alt, triggerEl) => {
    if (lightboxImg) {
      setPictureSources(lightboxImg, src || defaultSrc);
      lightboxImg.alt = alt || defaultAlt;
    }
    returnFocusEl = triggerEl || openBtn || null;
    lightbox.classList.add('open');
    closeBtn.focus();
  };

  if (openBtn) {
    openBtn.addEventListener('click', () => {
      const currentSrc = workbenchImg ? workbenchImg.getAttribute('src') : defaultSrc;
      const currentAlt = workbenchImg ? workbenchImg.getAttribute('alt') : defaultAlt;
      openModal(currentSrc, currentAlt, openBtn);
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

  return openModal;
}
