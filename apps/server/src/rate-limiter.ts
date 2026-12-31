/** Counts a request of this key, or `count` at once, of which all or none are taken: true, or how many seconds to wait. */
export type RateLimiter = (key: string, now?: number, count?: number) => true | number;

/** Counts requests per key over a sliding minute, or another time (ms); once the limit is reached, the seconds until a request is counted again. */
export function rateLimiter(most: number, within = 60_000): RateLimiter {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now(), count = 1): true | number => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < within);
    if (recent.length + count > most) {
      hits.set(key, recent);
      if (count > most) return within / 1000;
      return Math.max(1, Math.ceil((recent[recent.length + count - 1 - most]! + within - now) / 1000));
    }
    for (let i = 0; i < count; i++) recent.push(now);
    hits.set(key, recent);
    // Keys that went quiet are forgotten now and then.
    if (hits.size > 1000) for (const [k, times] of hits) if (now - times[times.length - 1]! >= within) hits.delete(k);
    return true;
  };
}
