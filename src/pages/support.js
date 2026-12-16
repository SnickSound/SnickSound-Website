import { initSiteShell } from '../components/site-shell.js';
import { initReleaseInfo, initSupportLinks, initAccordions } from './release-ui.js';
import {
  normalizeSearchText,
  tokenizeQuery,
  matchesAllTokens,
  findMatchRanges
} from './faq-search.js';

function unwrapSearchMarks(rootEl) {
  if (!rootEl) return;
  const marks = rootEl.querySelectorAll('mark.faq-search-mark');
  if (!marks.length) return;
  const parents = new Set();
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parents.add(parent);
    parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
  });
  parents.forEach((parent) => parent.normalize());
}

function highlightElement(rootEl, tokens) {
  if (!rootEl) return;
  unwrapSearchMarks(rootEl);
  if (!tokens.length) return;

  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let current = walker.nextNode();
  while (current) {
    const parent = current.parentElement;
    if (
      parent &&
      !parent.closest('script, style, mark, .accordion-icon') &&
      current.nodeValue &&
      current.nodeValue.trim().length > 0
    ) {
      textNodes.push(current);
    }
    current = walker.nextNode();
  }

  for (const node of textNodes) {
    const text = node.nodeValue;
    const ranges = findMatchRanges(text, tokens);
    if (!ranges.length) continue;

    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const [start, end] of ranges) {
      if (start > cursor) {
        frag.appendChild(document.createTextNode(text.slice(cursor, start)));
      }
      const mark = document.createElement('mark');
      mark.className = 'faq-search-mark';
      mark.textContent = text.slice(start, end);
      frag.appendChild(mark);
      cursor = end;
    }
    if (cursor < text.length) {
      frag.appendChild(document.createTextNode(text.slice(cursor)));
    }
    node.parentNode.replaceChild(frag, node);
  }
}

function setAccordionExpanded(itemEl, expanded) {
  if (itemEl.tagName === 'DETAILS') {
    itemEl.open = Boolean(expanded);
    return;
  }
  const trigger = itemEl.querySelector('.accordion-trigger');
  const body = itemEl.querySelector('.accordion-body');
  if (!trigger || !body) return;
  trigger.setAttribute('aria-expanded', String(expanded));
  body.classList.toggle('open', expanded);
}

function createActionBtn(label, className, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

function initFaqSearchAndThemes() {
  const buttons = Array.from(document.querySelectorAll('.faq-filter-btn'));
  const groups = Array.from(document.querySelectorAll('.faq-group'));
  if (!buttons.length || !groups.length) return;

  const searchInput = document.getElementById('faqSearchInput');
  const searchClear = document.getElementById('faqSearchClear');
  const statusEl = document.getElementById('faqSearchStatus');
  const faqEmptyEl = document.getElementById('faqEmptyState');
  const presetEmptyEl = document.getElementById('presetEmptyState');

  const faqItems = Array.from(document.querySelectorAll('.faq-groups .accordion-item')).map((el) => {
    const groupEl = el.closest('.faq-group');
    const trigger = el.querySelector('.accordion-trigger');
    const questionEl = trigger ? trigger.querySelector('span:first-child') : null;
    const bodyEl = el.querySelector('.accordion-body');
    const questionText = normalizeSearchText(questionEl ? questionEl.textContent : '');
    const bodyText = normalizeSearchText(bodyEl ? bodyEl.textContent : '');
    const initialExpanded = el.tagName === 'DETAILS'
      ? el.open
      : (trigger ? trigger.getAttribute('aria-expanded') === 'true' : false);
    el.dataset.manualOpen = String(initialExpanded);
    return {
      el,
      group: groupEl ? groupEl.dataset.faqGroup || '' : '',
      questionEl,
      bodyEl,
      fullText: `${questionText} ${bodyText}`.trim()
    };
  });

  const presetGroups = Array.from(document.querySelectorAll('#factory-presets .preset-ref-group')).map((el) => ({
    el,
    cards: Array.from(el.querySelectorAll('.preset-ref-card')).map((cardEl) => ({
      el: cardEl,
      text: normalizeSearchText(cardEl.textContent)
    }))
  }));

  const filterMeta = buttons.map((btn) => {
    const filter = btn.dataset.faqFilter || 'all';
    const countEl = btn.querySelector('.faq-count');
    const labelText = (btn.firstChild && btn.firstChild.textContent ? btn.firstChild.textContent : '').trim();
    const totalCount =
      filter === 'all'
        ? faqItems.length
        : faqItems.filter((item) => item.group === filter).length;
    return { btn, filter, countEl, labelText, totalCount };
  });

  let activeFilter = 'all';

  function syncUrlQuery(rawQuery) {
    const url = new URL(window.location.href);
    const trimmed = rawQuery.trim();
    if (trimmed) {
      url.searchParams.set('q', trimmed);
    } else {
      url.searchParams.delete('q');
    }
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  function renderEmptyStates(hasQuery, trimmedQuery, visibleFaqCount, totalFaqMatches, presetMatchCount) {
    if (faqEmptyEl) {
      faqEmptyEl.innerHTML = '';
      if (hasQuery && visibleFaqCount === 0) {
        const msg = document.createElement('span');
        const actions = document.createElement('div');
        actions.className = 'faq-empty-actions';

        if (totalFaqMatches > 0) {
          const activeMeta = filterMeta.find((m) => m.filter === activeFilter);
          const topicName = activeMeta ? activeMeta.labelText : activeFilter;
          msg.textContent = `No matches in "${topicName}" for "${trimmedQuery}".`;
          actions.appendChild(
            createActionBtn(
              `Show all ${totalFaqMatches} ${totalFaqMatches === 1 ? 'match' : 'matches'} in All Topics`,
              'btn btn-sm btn-primary',
              () => applyFilter('all')
            )
          );
          actions.appendChild(createActionBtn('Clear search', 'btn btn-sm btn-ghost', () => clearSearch()));
        } else if (presetMatchCount > 0) {
          msg.textContent = `No FAQ questions match "${trimmedQuery}", but ${presetMatchCount} Factory ${presetMatchCount === 1 ? 'Preset matches' : 'Presets match'} below.`;
          const jumpLink = document.createElement('a');
          jumpLink.className = 'btn btn-sm btn-secondary';
          jumpLink.href = '#factory-presets';
          jumpLink.textContent = 'Jump to Factory Presets';
          actions.appendChild(jumpLink);
          actions.appendChild(createActionBtn('Clear search', 'btn btn-sm btn-ghost', () => clearSearch()));
        } else {
          msg.textContent = `No FAQ questions or Factory Presets match "${trimmedQuery}".`;
          actions.appendChild(createActionBtn('Clear search', 'btn btn-sm btn-ghost', () => clearSearch()));
        }

        faqEmptyEl.appendChild(msg);
        faqEmptyEl.appendChild(actions);
        faqEmptyEl.hidden = false;
      } else {
        faqEmptyEl.hidden = true;
      }
    }

    if (presetEmptyEl) {
      presetEmptyEl.innerHTML = '';
      if (hasQuery && presetMatchCount === 0) {
        const msg = document.createElement('span');
        msg.textContent = `No Factory Presets match "${trimmedQuery}".`;
        const actions = document.createElement('div');
        actions.className = 'faq-empty-actions';
        actions.appendChild(createActionBtn('Clear search', 'btn btn-sm btn-ghost', () => clearSearch()));
        presetEmptyEl.appendChild(msg);
        presetEmptyEl.appendChild(actions);
        presetEmptyEl.hidden = false;
      } else {
        presetEmptyEl.hidden = true;
      }
    }
  }

  function renderStatus(hasQuery, visibleFaqCount, totalFaqMatches, presetMatchCount) {
    if (!statusEl) return;
    statusEl.innerHTML = '';
    if (!hasQuery) return;

    const summary = document.createElement('span');
    const faqWord = totalFaqMatches === 1 ? 'match' : 'matches';
    const presetWord = presetMatchCount === 1 ? 'match' : 'matches';
    let faqText = `${totalFaqMatches} FAQ ${faqWord}`;
    if (activeFilter !== 'all' && visibleFaqCount !== totalFaqMatches) {
      faqText += ` (${visibleFaqCount} in selected topic)`;
    }
    summary.textContent = `${faqText} · ${presetMatchCount} preset ${presetWord}`;
    statusEl.appendChild(summary);

    if (presetMatchCount > 0) {
      const jump = document.createElement('a');
      jump.href = '#factory-presets';
      jump.textContent = 'Jump to presets ↓';
      statusEl.appendChild(jump);
    }
  }

  function updateView({ syncUrl = false } = {}) {
    const rawQuery = searchInput ? searchInput.value : '';
    const trimmedQuery = rawQuery.trim();
    const tokens = tokenizeQuery(rawQuery);
    const hasQuery = tokens.length > 0;

    if (searchClear) {
      searchClear.hidden = rawQuery.length === 0;
    }

    const countsByGroup = Object.create(null);
    let totalFaqMatches = 0;
    let visibleFaqCount = 0;

    for (const item of faqItems) {
      item.matched = matchesAllTokens(item.fullText, tokens);
      if (item.matched) {
        totalFaqMatches += 1;
        countsByGroup[item.group] = (countsByGroup[item.group] || 0) + 1;
        if (activeFilter === 'all' || item.group === activeFilter) {
          visibleFaqCount += 1;
        }
      }
    }

    const shouldAutoExpand =
      hasQuery &&
      normalizeSearchText(rawQuery).length >= 2 &&
      visibleFaqCount > 0 &&
      visibleFaqCount <= 8;

    for (const item of faqItems) {
      const inActiveFilter = activeFilter === 'all' || item.group === activeFilter;
      item.el.hidden = !item.matched;

      const highlightTokens = hasQuery && item.matched && inActiveFilter ? tokens : [];
      highlightElement(item.questionEl, highlightTokens);
      highlightElement(item.bodyEl, highlightTokens);

      if (shouldAutoExpand && item.matched && inActiveFilter) {
        setAccordionExpanded(item.el, true);
      } else {
        setAccordionExpanded(item.el, item.el.dataset.manualOpen === 'true');
      }
    }

    for (const meta of filterMeta) {
      const isActive = meta.filter === activeFilter;
      meta.btn.classList.toggle('active', isActive);
      meta.btn.setAttribute('aria-selected', String(isActive));

      const displayCount = hasQuery
        ? meta.filter === 'all'
          ? totalFaqMatches
          : countsByGroup[meta.filter] || 0
        : meta.totalCount;

      if (meta.countEl) {
        meta.countEl.textContent = String(displayCount);
      }
      meta.btn.classList.toggle('is-empty', hasQuery && displayCount === 0);
    }

    for (const group of groups) {
      const groupName = group.dataset.faqGroup || '';
      const matchesTab = activeFilter === 'all' || groupName === activeFilter;
      const hasVisibleItems = !hasQuery || (countsByGroup[groupName] || 0) > 0;
      group.hidden = !(matchesTab && hasVisibleItems);
    }

    let presetMatchCount = 0;
    for (const pGroup of presetGroups) {
      let groupVisibleCount = 0;
      for (const card of pGroup.cards) {
        const matched = matchesAllTokens(card.text, tokens);
        card.el.hidden = !matched;
        highlightElement(card.el, hasQuery && matched ? tokens : []);
        if (matched) {
          groupVisibleCount += 1;
          presetMatchCount += 1;
        }
      }
      pGroup.el.hidden = hasQuery && groupVisibleCount === 0;
    }

    renderStatus(hasQuery, visibleFaqCount, totalFaqMatches, presetMatchCount);
    renderEmptyStates(hasQuery, trimmedQuery, visibleFaqCount, totalFaqMatches, presetMatchCount);

    if (syncUrl) {
      syncUrlQuery(rawQuery);
    }
  }

  function applyFilter(filter) {
    activeFilter = filter || 'all';
    updateView();
  }

  function clearSearch({ focus = true } = {}) {
    if (!searchInput) return;
    if (!searchInput.value) return;
    searchInput.value = '';
    updateView({ syncUrl: true });
    if (focus) searchInput.focus();
  }

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyFilter(btn.dataset.faqFilter || 'all');
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      updateView({ syncUrl: true });
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchInput.value) {
        e.preventDefault();
        clearSearch({ focus: true });
      }
    });

    const initialQ = new URLSearchParams(window.location.search).get('q');
    if (initialQ) {
      searchInput.value = initialQ;
    }
  }

  if (searchClear) {
    searchClear.addEventListener('click', () => clearSearch({ focus: true }));
  }

  document.addEventListener('keydown', (e) => {
    if (
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      searchInput &&
      document.activeElement !== searchInput
    ) {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
        return;
      }
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  window.__applyFaqFilter = applyFilter;
  window.__clearFaqSearch = clearSearch;

  updateView();
}

function boot() {
  initSiteShell({ activeSection: 'workbench' });
  initReleaseInfo();
  initSupportLinks();
  initFaqSearchAndThemes();
  initAccordions();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
