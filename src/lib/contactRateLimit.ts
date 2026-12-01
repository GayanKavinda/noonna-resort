import { CONTACT_RATE_LIMIT } from "./contact";

type RateLimitResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds?: number;
};

type MemoryEntry = { count: number; resetAt: number };
const memoryStore = new Map<string, MemoryEntry>();

function memoryLimit(key: string): RateLimitResult {
  const now = Date.now();
  const windowMs = CONTACT_RATE_LIMIT.windowSeconds * 1000;
  const entry = memoryStore.get(key);
  if (!entry || entry.resetAt <= now) {
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, limit: CONTACT_RATE_LIMIT.max, remaining: CONTACT_RATE_LIMIT.max - 1 };
  }
  if (entry.count >= CONTACT_RATE_LIMIT.max) {
    return {
      ok: false,
      limit: CONTACT_RATE_LIMIT.max,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { ok: true, limit: CONTACT_RATE_LIMIT.max, remaining: CONTACT_RATE_LIMIT.max - entry.count };
}

export function resetContactRateLimitForTest(identifier: string): void {
  // Test-only helper. Route must gate usage to CONTACT_DELIVERY_MODE=mock.
  memoryStore.delete(identifier);
}

async function upstashLimit(key: string): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const windowSeconds = CONTACT_RATE_LIMIT.windowSeconds;
  const nowBucket = Math.floor(Date.now() / 1000 / windowSeconds);
  const redisKey = `contact:rl:${nowBucket}:${key}`;
  const pipeline = [
    ["INCR", redisKey],
    ["EXPIRE", redisKey, String(windowSeconds + 5)],
  ];
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(pipeline),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: number; error?: string }>;
    const count = Number(data?.[0]?.result ?? 0);
    if (!Number.isFinite(count) || count <= 0) return null;
    const resetIn = windowSeconds - (Math.floor(Date.now() / 1000) % windowSeconds);
    if (count > CONTACT_RATE_LIMIT.max) {
      return {
        ok: false,
        limit: CONTACT_RATE_LIMIT.max,
        remaining: 0,
        retryAfterSeconds: Math.max(1, resetIn),
      };
    }
    return {
      ok: true,
      limit: CONTACT_RATE_LIMIT.max,
      remaining: Math.max(0, CONTACT_RATE_LIMIT.max - count),
    };
  } catch {
    return null;
  }
}

export async function checkContactRateLimit(
  identifier: string
): Promise<RateLimitResult & { mode: "upstash" | "memory" }> {
  const shared = await upstashLimit(identifier);
  if (shared) return { ...shared, mode: "upstash" };
  return { ...memoryLimit(identifier), mode: "memory" };
}
