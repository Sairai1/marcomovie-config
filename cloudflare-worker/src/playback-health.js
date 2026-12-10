// Conservative playback ranking: never fetch arbitrary third-party media.
const stats = new Map();
export function recordHealth(key, latency, usable, now = Date.now()) {
  const old = stats.get(key);
  const prev = old && now - old.at < 600000 ? old : null;
  if (stats.size >= 128 && !stats.has(key)) stats.delete(stats.keys().next().value);
  stats.set(key, {at: now, ms: prev ? prev.ms * .7 + latency * .3 : latency,
    failures: usable ? 0 : Math.min(4, (prev?.failures || 0) + 1)});
}
export function sourcePenalty(key, now = Date.now()) {
  const s = stats.get(key);
  return s && now - s.at < 600000 ? s.failures * 900 + Math.min(800, s.ms * .2) : 0;
}
function parseEpisode(chunk) {
  const at = chunk.indexOf("$");
  if (at < 0) return null;
  try {
    const u = new URL(chunk.slice(at + 1).trim());
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
    return u;
  } catch { return null; }
}
export function lineQuality(value) {
  const chunks = String(value || "").split("#");
  let valid = 0, direct = 0, secure = 0;
  for (const chunk of chunks) {
    const u = parseEpisode(chunk);
    if (!u) continue;
    valid++;
    if (u.protocol === "https:") secure++;
    if (/\.(m3u8|mp4|m4v|mov|mpd)$/i.test(u.pathname)) direct++;
  }
  return {valid, direct, secure};
}
// Different CMS sites often embed the same underlying CDN.
export function playbackHost(value) {
  for (const chunk of String(value || "").split("#")) {
    const url = parseEpisode(chunk);
    if (url) return url.hostname.toLowerCase();
  }
  return null;
}
// Only explicit advertising labels, not generic strings such as "adventure".
// Prefer a clean alternative, but retain ad-labelled lines as fallbacks.
export function markedAsAdLine(name) {
  const label = String(name || "");
  if (/无广告|無廣告|去广告|去廣告|免广告|免廣告|no[ -]?ads?/i.test(label)) return false;
  return /广告|廣告|贴片|貼片|插播|片头广告|片頭廣告/i.test(label)
    || /(?:^|[\\s_\\-|·()【\\[）])(?:ads?|pre-?roll)(?=$|[\\s_\\-|·()】\\]）])/i.test(label);
}
export function rankLines(lines) {
  const sorted = lines.map((line, index) => {
    const q = lineQuality(line.url);
    // Format and HTTPS indicate compatibility, never actual throughput.
    const tier = (q.valid ? 0 : 2) + (q.direct ? 0 : 1);
    const adHint = markedAsAdLine(line.name) ? 1 : 0;
    const score = q.secure ? 0 : 100; // CMS API failures do not measure media throughput.
    return {line, index, tier, score, adHint, host: playbackHost(line.url)};
  }).sort((a, b) => a.adHint - b.adHint || a.tier - b.tier || a.score - b.score || a.index - b.index);
  // Within each compatibility tier, expose independent CDN hosts first.
  // Keep every backup and preserve signed playback URLs verbatim.
  const ranked = [];
  for (const groupKey of [...new Set(sorted.map(x => `${x.adHint}:${x.tier}`))]) {
    const group = sorted.filter(x => `${x.adHint}:${x.tier}` === groupKey);
    const seenHosts = new Set();
    const deferred = [];
    for (const entry of group) {
      if (entry.host && seenHosts.has(entry.host)) deferred.push(entry);
      else {
        ranked.push(entry.line);
        if (entry.host) seenHosts.add(entry.host);
      }
    }
    ranked.push(...deferred.map(x => x.line));
  }
  return ranked;
}
