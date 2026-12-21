import { initSiteShell } from '../components/site-shell.js';
import { initReleaseInfo, initSupportLinks } from './release-ui.js';

const PLOT_SELECTOR = '[data-insertion-loss-plot], [data-source-impedance-plot], [data-miller-plot]';
const TWEED_PLOT_SELECTOR = '[data-5e3-plot]';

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
  if (document.querySelector(TWEED_PLOT_SELECTOR)) {
    import('./tweed-5e3-plots.js').then(({
      initTweed5e3ActiveVolumePlot,
      initTweed5e3UnusedJumpedPlot,
      initTweed5e3ToneMillerPlot,
      initTweed5e3SharedCathodePlot,
    }) => {
      initTweed5e3ActiveVolumePlot();
      initTweed5e3UnusedJumpedPlot();
      initTweed5e3ToneMillerPlot();
      initTweed5e3SharedCathodePlot();
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
