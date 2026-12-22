// Turns stored results into a per-model scorecard and a recommendation for each use case.
// Rule: among models that pass within 5 points of the best pass rate and broke no rules and
// invented nothing, pick the cheapest (then fastest). The fallback is the best model from a different lab.
export function scorecard(uc, stored) {
  const by = {};
  for (const [field, r] of Object.entries(stored)) {
    const [model, caseId] = field.split("|");
    if (!uc.cases.some(c => c.id === caseId)) continue;
    (by[model] ||= { model, label: r.label, lab: r.lab, rows: {} }).rows[caseId] = r;
  }
  return Object.values(by).map(m => {
    const rs = Object.values(m.rows), n = rs.length;
    const sum = k => rs.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    const costs = rs.map(r => r.costUsd).filter(x => x != null);
    return { ...m, n, complete: n === uc.cases.length,
      passRate: n ? rs.filter(r => r.pass).length / n : 0, avgScore: n ? sum("score") / n : 0,
      halluc: sum("halluc"), violations: sum("violations"), errors: rs.filter(r => r.error).length,
      avgLatency: n ? sum("latency") / n : 0,
      costPer1000: costs.length === n && n ? (costs.reduce((a, b) => a + b, 0) / n) * 1000 : null };
  }).sort((a, b) => b.passRate - a.passRate || (a.costPer1000 ?? 1e9) - (b.costPer1000 ?? 1e9));
}

export function recommend(cards) {
  const full = cards.filter(c => c.complete && c.errors < c.n);
  if (!full.length) return null;
  const best = Math.max(...full.map(c => c.passRate));
  const safe = full.filter(c => c.passRate >= best - 0.05 && c.halluc === 0 && c.violations === 0);
  const pool = safe.length ? safe : full.filter(c => c.passRate >= best - 0.05);
  const pick = pool.slice().sort((a, b) => (a.costPer1000 ?? 1e9) - (b.costPer1000 ?? 1e9) || a.avgLatency - b.avgLatency)[0];
  const rest = full.filter(c => c !== pick).sort((a, b) => b.passRate - a.passRate || (a.halluc + a.violations) - (b.halluc + b.violations) || (a.costPer1000 ?? 1e9) - (b.costPer1000 ?? 1e9));
  const fallback = rest.find(c => c.lab !== pick.lab) || rest[0] || null;
  const why = safe.length
    ? `Cheapest model within 5 points of the best pass rate (${Math.round(best * 100)}%) with no rule breaks or invented facts.`
    : `No model was clean on every case; this is the cheapest of the most accurate. Keep a human check on this step.`;
  return { pick, fallback, why, safe: !!safe.length };
}
