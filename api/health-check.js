// Runs the daily health check (Vercel Schedule "model-health-check", 09:00 Dubai): one test case per use case (a different one each day) on the chosen
// model and its fallback, about 14 runs. Records results, and an alert whenever a use case's status changes.
//   GET  from Vercel Cron, with header Authorization: Bearer <CRON_SECRET>  (set CRON_SECRET in Vercel)
//   POST from the owner, header x-lab-key: <LAB_KEY>
//        {}                                  -> run the check now
//        { drill: "start", useCase: "..." }  -> failover drill: record a simulated outage of the chosen model
//        { drill: "end" }                    -> remove every drill record
import { plans, dailyCase, status, LABELS } from "../lib/lab/health.js";
import { runCase } from "../lib/lab/runner.js";
import { findModel } from "../lib/models.js";
import { evalHistory, evalPush, evalReplace, alertPush } from "../lib/store.js";
import { send, readBody } from "../lib/http.js";

async function statuses() {
  const [ps, h] = await Promise.all([plans(), evalHistory()]);
  return { ps, map: Object.fromEntries(ps.map(p => [p.uc.id, status(p, h)])) };
}
async function alertChanges(before, after, ps, note) {
  const now = new Date().toISOString();
  const changes = ps.filter(p => before[p.uc.id].state !== after[p.uc.id].state).map(p => ({
    at: now, useCase: p.uc.id, title: p.uc.title, from: LABELS[before[p.uc.id].state], to: LABELS[after[p.uc.id].state],
    active: after[p.uc.id].active?.label || "people", reason: after[p.uc.id].reason, note }));
  await alertPush(changes);
  return changes;
}

export default async function handler(req, res) {
  const cron = req.method === "GET";
  if (cron) {
    if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return send(res, 401, { error: "Not allowed." });
  } else {
    if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
    const key = process.env.LAB_KEY;
    if (!key && process.env.MOCK_PROVIDERS !== "1") return send(res, 503, { error: "Add a LAB_KEY environment variable in Vercel." });
    if (key && req.headers["x-lab-key"] !== key) return send(res, 401, { error: "Wrong lab key." });
  }
  const body = cron ? {} : await readBody(req);
  const { ps, map: before } = await statuses();

  if (body.drill === "start") {
    const p = ps.find(x => x.uc.id === body.useCase);
    if (!p?.pick) return send(res, 400, { error: "Choose a benchmarked use case." });
    const at = new Date().toISOString(), c = dailyCase(p.uc);
    const fake = n => ({ at: new Date(Date.parse(at) - n * 1000).toISOString(), useCase: p.uc.id, caseId: c.id, model: p.pick.key, pass: false, error: "Failover drill: simulated outage", drill: true });
    await evalPush([fake(0), fake(1)]);
    const after = (await statuses()).map;
    return send(res, 200, { drill: "started", status: after[p.uc.id], alerts: await alertChanges(before, after, ps, "Failover drill") });
  }
  if (body.drill === "end") {
    await evalReplace((await evalHistory()).filter(h => !h.drill));
    const after = (await statuses()).map;
    return send(res, 200, { drill: "ended", alerts: await alertChanges(before, after, ps, "Failover drill ended") });
  }

  // the check itself: chosen model + fallback for every benchmarked use case, all in parallel
  const jobs = ps.filter(p => p.pick).flatMap(p => [p.pick, p.fallback].filter(Boolean).map(m => ({ p, m: findModel(m.key), c: dailyCase(p.uc) }))).filter(j => j.m);
  if (!jobs.length) return send(res, 200, { checked: 0, note: "Nothing benchmarked yet." });
  const at = new Date().toISOString();
  const results = await Promise.all(jobs.map(async ({ p, m, c }) => {
    const r = await runCase(m, p.uc, c);
    return { at, useCase: p.uc.id, caseId: c.id, caseTitle: c.title, model: m.key, label: m.label, pass: !!r.pass, error: r.error || null,
      detail: r.detail || "", latency: Math.round(r.latency * 10) / 10, costUsd: r.costUsd, trigger: cron ? "schedule" : "manual" };
  }));
  await evalPush(results);
  const after = (await statuses()).map;
  send(res, 200, { checked: results.length, passed: results.filter(r => r.pass).length, costUsd: results.reduce((s, r) => s + (r.costUsd || 0), 0),
    results, alerts: await alertChanges(before, after, ps, cron ? "Scheduled check" : "Manual check") });
}
