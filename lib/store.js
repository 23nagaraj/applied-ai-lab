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

// Audit trails: one record per agent run (kept 30 days) plus a list of the latest 200 runs.
export async function auditSave(trail) {
  const v = JSON.stringify(trail), m = trail.meta;
  const summary = JSON.stringify({ id: m.id, startedAt: m.startedAt, useCaseTitle: m.useCaseTitle, caseTitle: m.caseTitle, modelLabel: m.modelLabel, lab: m.lab, mode: m.mode, simulated: m.simulated,
    pass: trail.events.at(-1)?.data?.pass ?? null, blocked: trail.events.filter(e => e.type === "policy.check" && e.data.decision === "block").length, events: trail.events.length });
  if (redis) { await redis.set(`audit:run:${m.id}`, v, { ex: 30 * 86400 }); await redis.lpush("audit:runs", summary); await redis.ltrim("audit:runs", 0, 199); return; }
  mem.set(`audit:run:${m.id}`, v); const l = mem.get("audit:runs") || []; l.unshift(summary); mem.set("audit:runs", l.slice(0, 200));
}
export async function auditGet(id) {
  const v = redis ? await redis.get(`audit:run:${id}`) : mem.get(`audit:run:${id}`);
  return v ? (typeof v === "string" ? JSON.parse(v) : v) : null;
}
export async function auditList() {
  const l = redis ? await redis.lrange("audit:runs", 0, 199) : mem.get("audit:runs") || [];
  return l.map(x => typeof x === "string" ? JSON.parse(x) : x);
}

// Continuous evaluation: check history (newest first, last 1,000) and status-change alerts (last 100).
const LIST = async (key, n) => { const l = redis ? await redis.lrange(key, 0, n - 1) : (mem.get(key) || []).slice(0, n); return l.map(x => typeof x === "string" ? JSON.parse(x) : x); };
// items newest first; after the push items[0] is the head of the list
const PUSH = async (key, items, keep) => {
  if (!items.length) return;
  const v = items.map(x => JSON.stringify(x));
  if (redis) { await redis.lpush(key, ...[...v].reverse()); await redis.ltrim(key, 0, keep - 1); return; }
  mem.set(key, [...v, ...(mem.get(key) || [])].slice(0, keep));
};
export const evalHistory = () => LIST("eval:history", 1000);
export const evalPush = items => PUSH("eval:history", items, 1000);
export async function evalReplace(items) { // used to end a failover drill
  if (redis) { await redis.del("eval:history"); if (items.length) await redis.rpush("eval:history", ...items.map(x => JSON.stringify(x))); return; }
  mem.set("eval:history", items.map(x => JSON.stringify(x)));
}
export const alertList = () => LIST("eval:alerts", 100);
export const alertPush = items => PUSH("eval:alerts", items, 100);
