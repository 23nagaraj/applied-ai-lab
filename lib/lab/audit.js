// Tamper-evident audit trail. Every event carries the hash of the event before it, so changing,
// removing or reordering any event breaks the chain from that point on, and anyone can re-check it.
// In production the latest hash would also be written to write-once storage or signed, so that
// rewriting the whole chain is caught too.
import { createHash, randomUUID } from "node:crypto";

export const GENESIS = "0".repeat(64);
// The exact text that is hashed. The browser re-checks with the same rule (public/audit.html).
export const hashInput = (prev, e) => prev + "|" + JSON.stringify({ seq: e.seq, ts: e.ts, type: e.type, data: e.data });
const sha256 = s => createHash("sha256").update(s, "utf8").digest("hex");

export class Trail {
  constructor(meta) {
    this.id = randomUUID();
    this.meta = { id: this.id, startedAt: new Date().toISOString(), ...meta };
    this.events = [];
    this.head = GENESIS;
  }
  add(type, data) {
    const e = { seq: this.events.length + 1, ts: new Date().toISOString(), type, data };
    e.prev = this.head;
    e.hash = sha256(hashInput(this.head, e));
    this.head = e.hash;
    this.events.push(e);
    return e;
  }
  toJSON() { return { meta: { ...this.meta, head: this.head, events: this.events.length }, events: this.events }; }
}

// Re-computes every hash. Returns the first event that no longer matches, if any.
export function verify(events) {
  let prev = GENESIS;
  for (const e of events) {
    if (e.prev !== prev) return { ok: false, brokenAt: e.seq, why: "link to the previous event is broken" };
    if (sha256(hashInput(prev, e)) !== e.hash) return { ok: false, brokenAt: e.seq, why: "event content was changed" };
    prev = e.hash;
  }
  return { ok: true, head: prev, events: events.length };
}
