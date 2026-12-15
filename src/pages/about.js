import { initSiteShell } from '../components/site-shell.js';
import { initReleaseInfo, initSupportLinks, initLightbox } from './release-ui.js';

function boot() {
  initSiteShell({ activeSection: 'about' });
  initReleaseInfo();
  initSupportLinks();
  initLightbox();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
