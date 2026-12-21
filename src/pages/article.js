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
  if (document.querySelector('[data-5e3-explorer], [data-5e3-schematic]')) {
    import('./tweed-5e3-plots.js').then(({ initTweed5e3Explorer, initTweed5e3SchematicToggle }) => {
      initTweed5e3Explorer();
      initTweed5e3SchematicToggle();
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
