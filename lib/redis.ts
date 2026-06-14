/**
 * @file lib/redis.ts
 * @description Redis client configuration for LifeOS AI.
 * Handles connections for short-term memory (LangGraph Checkpoints) 
 * and long-term memory (User Profiles).
 */

import { createClient } from "redis";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

// Singleton Redis connection using node-redis
export const redisClient = createClient({
  url: REDIS_URL,
});

export let isRedisConnected = false;

redisClient.on("error", (err) => {
  // Suppress spammy connection errors if redis is simply not installed
  if (err.code !== 'ECONNREFUSED') {
    console.error("[Redis] Connection error:", err);
  }
  isRedisConnected = false;
});

redisClient.on("connect", () => {
  console.log("[Redis] Connected successfully.");
  isRedisConnected = true;
});

// Immediately connect to Redis since createClient is lazy
redisClient.connect().catch(() => {
  console.warn("[Redis] Could not connect to Redis. Falling back to in-memory storage.");
  isRedisConnected = false;
});

// ---------------------------------------------------------------------------
// Rate Limiting (Phase 9)
// ---------------------------------------------------------------------------
export async function checkRateLimit(userId: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number }> {
  if (!isRedisConnected) return { allowed: true, remaining: limit }; // Bypass if Redis is offline

  const key = `rate_limit:${userId}`;
  try {
    const current = await redisClient.incr(key);
    if (current === 1) {
      await redisClient.expire(key, windowSeconds);
    }
    return {
      allowed: current <= limit,
      remaining: Math.max(0, limit - current),
    };
  } catch (error) {
    console.error("[RateLimit] Error:", error);
    return { allowed: true, remaining: limit }; // Fail open
  }
}
