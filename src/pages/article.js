import { initSiteShell } from '../components/site-shell.js';
import { initReleaseInfo, initSupportLinks } from './release-ui.js';

const PLOT_SELECTOR = '[data-insertion-loss-plot], [data-source-impedance-plot], [data-miller-plot]';

function boot() {
  initSiteShell({ activeSection: document.body.dataset.navSection || 'bench-notes' });
  initReleaseInfo();
  initSupportLinks();
  if (document.querySelector(PLOT_SELECTOR)) {
    import('./insertion-loss-plot.js').then(({
      initInsertionLossPlot,
      initSourceImpedancePlot,
      initMillerPlot,
    }) => {
      initInsertionLossPlot();
      initSourceImpedancePlot();
      initMillerPlot();
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
