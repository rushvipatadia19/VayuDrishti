// In-memory per-instance sliding-window limiter.
// shortcut: state is process-local, swap for a shared store (e.g. Redis/Upstash) before relying on it across serverless instances.
export function createRateLimiter(limit: number, windowMs: number, maxEntries = 1000) {
  const hits = new Map<string, number[]>();

  return function isLimited(key: string): boolean {
    const now = Date.now();
    if (hits.size >= maxEntries) {
      for (const [k, timestamps] of hits) {
        if (timestamps.every((t) => now - t >= windowMs)) hits.delete(k);
      }
      if (hits.size >= maxEntries) {
        const oldest = hits.keys().next().value;
        if (oldest) hits.delete(oldest);
      }
    }
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return true;
    }
    recent.push(now);
    hits.set(key, recent);
    return false;
  };
}
