export function normalizeSearchText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeQuery(rawQuery) {
  const normalized = normalizeSearchText(rawQuery);
  if (!normalized) return [];
  const seen = new Set();
  const tokens = [];
  for (const part of normalized.split(' ')) {
    if (part && !seen.has(part)) {
      seen.add(part);
      tokens.push(part);
    }
  }
  return tokens;
}

export function matchesAllTokens(normalizedHaystack, tokens) {
  if (!tokens.length) return true;
  for (const token of tokens) {
    if (!normalizedHaystack.includes(token)) return false;
  }
  return true;
}

export function findMatchRanges(text, tokens, minHighlightLength = 2) {
  if (!text || !tokens.length) return [];
  const activeTokens = tokens.filter((t) => t.length >= minHighlightLength);
  if (!activeTokens.length) return [];

  const lower = text.toLowerCase();
  const rawRanges = [];

  for (const token of activeTokens) {
    let idx = lower.indexOf(token);
    while (idx !== -1) {
      rawRanges.push([idx, idx + token.length]);
      idx = lower.indexOf(token, idx + token.length);
    }
  }

  if (!rawRanges.length) return [];

  rawRanges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);

  const merged = [rawRanges[0]];
  for (let i = 1; i < rawRanges.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = rawRanges[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }
  return merged;
}
