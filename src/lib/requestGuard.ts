import { NextRequest } from "next/server";

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    // Azure may append a port (ip:port); IPv6 is left as-is
    const first = forwarded.split(",")[0].trim();
    return /^\d+\.\d+\.\d+\.\d+:\d+$/.test(first) ? first.split(":")[0] : first;
  }
  return "unknown";
}

// In-memory sliding-window limiter, per client IP. Each server instance
// counts separately and a restart resets the counts.
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  // Returns seconds to wait if the client is over the limit, otherwise 0.
  return function check(ip: string): number {
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      hits.set(ip, recent);
      return Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
    }
    recent.push(now);
    hits.set(ip, recent);

    // Drop stale entries so the map cannot grow without bound
    if (hits.size > 5000) {
      for (const [key, times] of hits) {
        if (times.every((t) => now - t >= windowMs)) hits.delete(key);
      }
    }
    return 0;
  };
}

// Browsers always send Origin on cross-origin and on same-origin POST requests.
// A request without Origin (scripts, curl, same-origin GET) is allowed here and
// is covered by the rate limit instead.
export function isAllowedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host")]
      .filter(Boolean)
      .map((h) => (h as string).split(",")[0].trim());
    return hosts.includes(originHost);
  } catch {
    return false;
  }
}
