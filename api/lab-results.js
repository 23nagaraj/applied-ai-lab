// GET /api/lab-results -> every use case with its test cases, per-model scorecards, the
// recommended model and fallback, and the design notes. Public: reading costs nothing.
import { USE_CASES } from "../lib/lab/usecases.js";
import { scorecard, recommend } from "../lib/lab/router.js";
import { labLoad } from "../lib/store.js";
import { enabledModels, publicModel } from "../lib/models.js";
import { send } from "../lib/http.js";

export default async function handler(req, res) {
  const useCases = await Promise.all(USE_CASES.map(async uc => {
    const stored = await labLoad(uc.id);
    const cards = scorecard(uc, stored);
    const rec = recommend(cards);
    return {
      id: uc.id, title: uc.title, short: uc.short, question: uc.question, kind: uc.kind, design: uc.design,
      cases: uc.cases.map(c => ({ id: c.id, title: c.title, input: c.doc })),
      cards: cards.map(({ rows, ...rest }) => ({ ...rest, rows: Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, { pass: r.pass, score: r.score, halluc: r.halluc, violations: r.violations, detail: r.detail, error: r.error, latency: r.latency, costUsd: r.costUsd, steps: r.steps }])) })),
      recommendation: rec && { pick: rec.pick.model, pickLabel: rec.pick.label, pickLab: rec.pick.lab, fallback: rec.fallback?.model || null,
        fallbackLabel: rec.fallback?.label || null, fallbackLab: rec.fallback?.lab || null, why: rec.why, safe: rec.safe },
    };
  }));
  res.setHeader("cache-control", "no-store");
  send(res, 200, { useCases, models: enabledModels().map(publicModel), mock: process.env.MOCK_PROVIDERS === "1" });
}
