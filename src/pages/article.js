import { initSiteShell } from '../components/site-shell.js';
import { initReleaseInfo, initSupportLinks } from './release-ui.js';
import {
  initInsertionLossPlot,
  initSourceImpedancePlot,
  initMillerPlot,
} from './insertion-loss-plot.js';

function boot() {
  initSiteShell({ activeSection: document.body.dataset.navSection || 'bench-notes' });
  initReleaseInfo();
  initSupportLinks();
  initInsertionLossPlot();
  initSourceImpedancePlot();
  initMillerPlot();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
