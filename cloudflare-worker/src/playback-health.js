// Conservative playback ranking: no server-side requests to untrusted media URLs.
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
export function lineQuality(value) {
  const chunks = String(value || "").split("#");
  let valid = 0, direct = 0, secure = 0;
  for (const chunk of chunks) {
    const at = chunk.indexOf("$");
    if (at < 0) continue;
    try {
      const u = new URL(chunk.slice(at + 1).trim());
      if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) continue;
      valid++;
      if (u.protocol === "https:") secure++;
      if (/\.(m3u8|mp4|m4v|mov|mpd)$/i.test(u.pathname)) direct++;
    } catch {}
  }
  return {valid, direct, secure};
}
export function rankLines(lines) {
  return lines.map((line, index) => {
    const q = lineQuality(line.url);
    // Direct media format is a compatibility hint, not a speed measurement.
    // CMS detail latency is NOT media segment throughput. Do not promote a
    // stream just because its catalogue API answered quickly. Prefer
    // compatible direct HTTPS URLs, then keep original source order stable.
    const score = (q.valid ? 0 : 2000) + (q.direct ? 0 : 350)
      + (q.secure ? 0 : 100) + Math.min(800, sourcePenalty(line.siteKey));
    return {line, index, score};
  }).sort((a,b) => a.score - b.score || a.index - b.index).map(x => x.line);
}
