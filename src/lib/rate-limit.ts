import { Redis } from "@upstash/redis";
import { createHash, randomBytes } from "node:crypto";

const LIMIT = 30;
const WINDOW_S = 3600;

/** Stored value: a salted hash and a count, gone after one hour. Never the IP address or the request. */
const salt = process.env.RATE_LIMIT_SALT || randomBytes(16).toString("hex");
const memory = new Map<string, { count: number; resetAt: number }>();

function allowInMemory(key: string): boolean {
  const now = Date.now();
  if (memory.size > 5000) for (const [k, v] of memory) if (v.resetAt < now) memory.delete(k);
  const entry = memory.get(key);
  if (!entry || entry.resetAt < now) {
    memory.set(key, { count: 1, resetAt: now + WINDOW_S * 1000 });
    return true;
  }
  return ++entry.count <= LIMIT;
}

export async function allow(ip: string): Promise<boolean> {
  const key = `rl:${createHash("sha256").update(salt + ip).digest("hex").slice(0, 32)}`;
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  if (!url || !token) return allowInMemory(key);
  try {
    const redis = new Redis({ url, token });
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, WINDOW_S);
    return count <= LIMIT;
  } catch {
    // A counter outage must not take the product down.
    return allowInMemory(key);
  }
}
