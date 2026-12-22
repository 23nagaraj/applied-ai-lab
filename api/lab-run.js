// POST /api/lab-run  header x-lab-key: <LAB_KEY>
// { useCase, caseId, models: [...] }  -> runs that test case on each model in parallel and stores the results
// { ..., simulate: true }               -> rehearsal with simulated models: free, not saved
// { useCase, reset: true }            -> clears stored results for that use case
// Owner only: runs spend your API credit. Visitors read results through /api/lab-results.
import { useCase } from "../lib/lab/usecases.js";
import { runCase } from "../lib/lab/runner.js";
import { findModel } from "../lib/models.js";
import { labSave, labReset } from "../lib/store.js";
import { send, readBody } from "../lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const body = await readBody(req);
  const key = process.env.LAB_KEY;
  if (!body.simulate || body.reset) { // rehearsals use no API credit, so they need no key
    if (!key && process.env.MOCK_PROVIDERS !== "1") return send(res, 503, { error: "The lab isn't switched on. Add a LAB_KEY environment variable in Vercel." });
    if (key && req.headers["x-lab-key"] !== key) return send(res, 401, { error: "Wrong lab key." });
  }
  const uc = useCase(body.useCase);
  if (!uc) return send(res, 400, { error: "Unknown use case." });
  if (body.reset) { await labReset(uc.id); return send(res, 200, { reset: true }); }
  const c = uc.cases.find(x => x.id === body.caseId);
  if (!c) return send(res, 400, { error: "Unknown test case." });
  const models = [...new Set(Array.isArray(body.models) ? body.models : [])].slice(0, 6).map(findModel).filter(Boolean);
  if (!models.length) return send(res, 400, { error: "Choose at least one available model." });

  const results = await Promise.all(models.map(async m => {
    const r = await runCase(m, uc, c, { simulate: !!body.simulate });
    if (body.simulate) return { model: m.key, label: m.label, lab: m.lab, simulated: true, ...r }; // rehearsal: free, never saved
    const row = { ...r, label: m.label, lab: m.lab, at: new Date().toISOString() };
    delete row.output; // keep storage small; the latest output is returned below
    await labSave(uc.id, `${m.key}|${c.id}`, row);
    return { model: m.key, label: m.label, lab: m.lab, ...r };
  }));
  send(res, 200, { useCase: uc.id, caseId: c.id, results });
}
