/**
 * Sliding-window rate limiter, per API key, in memory. Best effort: on Fluid
 * Compute several instances may run, so the real ceiling is limit x instances.
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly limit = 120,
    private readonly windowMs = 60_000
  ) {}

  /** true = allowed (and counted). */
  take(key: string, now: number = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const arr = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (arr.length >= this.limit) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (v[v.length - 1] <= cutoff) this.hits.delete(k);
    }
    return true;
  }
}
