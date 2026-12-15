import {
  INSPECTOR_HOTSPOTS,
  DRY_DI_AUDIO,
  SOUND_DEMOS
} from '../config/release-config.js';
import { initSiteShell } from '../components/site-shell.js';
import {
  initReleaseInfo,
  initSupportLinks,
  initChecksumCopy,
  initAccordions,
  initLightbox
} from './release-ui.js';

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

function initSoundDemos(openLightboxModal) {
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

function initInfoTooltips() {
  const tips = Array.from(document.querySelectorAll('.info-tip'));
  if (!tips.length) return;

  const positionBubble = (tip) => {
    const bubble = tip.querySelector('.info-tip-bubble');
    if (!bubble) return;
    bubble.style.setProperty('--tip-shift', '0px');
    const rect = bubble.getBoundingClientRect();
    const pad = 12;
    let shift = 0;
    if (rect.left < pad) {
      shift = pad - rect.left;
    } else if (rect.right > window.innerWidth - pad) {
      shift = window.innerWidth - pad - rect.right;
    }
    if (shift !== 0) {
      bubble.style.setProperty('--tip-shift', `${Math.round(shift)}px`);
    }
  };

  const closeAll = (except = null) => {
    tips.forEach((tip) => {
      if (tip === except) return;
      tip.classList.remove('open');
      const btn = tip.querySelector('.info-tip-btn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  };

  tips.forEach((tip) => {
    const btn = tip.querySelector('.info-tip-btn');
    if (!btn) return;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !tip.classList.contains('open');
      closeAll(willOpen ? tip : null);
      tip.classList.toggle('open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) positionBubble(tip);
    });

    tip.addEventListener('mouseenter', () => positionBubble(tip));
    tip.addEventListener('focusin', () => positionBubble(tip));
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.info-tip')) closeAll();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const active = tips.find((tip) => tip.classList.contains('open'));
    closeAll();
    if (active) {
      const btn = active.querySelector('.info-tip-btn');
      if (btn) btn.focus();
    }
  });
}

function boot() {
  initSiteShell({ activeSection: 'workbench', downloadHref: '#download' });
  initReleaseInfo();
  initSupportLinks();
  initHotspots();
  const openLightboxModal = initLightbox();
  initSoundDemos(openLightboxModal);
  initAccordions();
  initChecksumCopy();
  initInfoTooltips();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
