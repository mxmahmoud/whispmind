/** Counts a request of this key: true, or how many seconds to wait. */
export type RateLimiter = (key: string, now?: number) => true | number;

/** Counts requests per key over a sliding minute; once the limit is reached, the seconds until a request is counted again. */
export function rateLimiter(perMinute: number): RateLimiter {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()): true | number => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= perMinute) {
      hits.set(key, recent);
      if (perMinute <= 0) return 60;
      return Math.max(1, Math.ceil((recent[recent.length - perMinute]! + 60_000 - now) / 1000));
    }
    recent.push(now);
    hits.set(key, recent);
    // Keys that went quiet are forgotten now and then.
    if (hits.size > 1000) for (const [k, times] of hits) if (now - times[times.length - 1]! >= 60_000) hits.delete(k);
    return true;
  };
}
