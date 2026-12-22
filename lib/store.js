// Saved benchmark results. Uses Upstash Redis (Vercel Marketplace) when its env vars are set;
// otherwise an in-memory map that only suits local testing (it resets on every restart).
import { Redis } from "@upstash/redis";

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;
const mem = new Map();
export const persistent = !!redis;

// Lab results: one hash per use case, field "<model>|<case>" -> latest result (JSON).
export async function labSave(uc, field, obj) {
  const k = `lab:${uc}`, v = JSON.stringify(obj);
  if (redis) return redis.hset(k, { [field]: v });
  const h = mem.get(k) || {}; h[field] = v; mem.set(k, h);
}
export async function labLoad(uc) {
  const k = `lab:${uc}`;
  const h = redis ? (await redis.hgetall(k)) || {} : mem.get(k) || {};
  const out = {};
  for (const [f, v] of Object.entries(h)) { try { out[f] = typeof v === "string" ? JSON.parse(v) : v; } catch {} }
  return out;
}
export async function labReset(uc) { const k = `lab:${uc}`; if (redis) return redis.del(k); mem.delete(k); }
