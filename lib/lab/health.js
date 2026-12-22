// Continuous evaluation: health status and automatic failover, worked out from the check history.
// Rules (simple on purpose, so an operator can predict them):
//   the chosen model's 2 latest checks both failed (wrong answer, rule break or no answer)  -> switch to the fallback
//   the chosen model's latest check failed, the one before passed                         -> watching
//   otherwise                                                                              -> healthy
// After a switch, 2 passes in a row on the chosen model switch back. Nothing is stored but the history.
import { USE_CASES } from "./usecases.js";
import { scorecard, recommend } from "./router.js";
import { labLoad } from "../store.js";

// The plan for one use case: the chosen model and its fallback, from the benchmark.
export async function plans() {
  return Promise.all(USE_CASES.map(async uc => {
    const rec = recommend(scorecard(uc, await labLoad(uc.id)));
    return { uc, pick: rec?.pick ? { key: rec.pick.model, label: rec.pick.label, lab: rec.pick.lab, passRate: rec.pick.passRate } : null,
      fallback: rec?.fallback ? { key: rec.fallback.model, label: rec.fallback.label, lab: rec.fallback.lab, passRate: rec.fallback.passRate } : null };
  }));
}

// The test case a daily check uses: a different one each day, in turn.
export const dailyCase = (uc, day = Math.floor(Date.now() / 864e5)) => uc.cases[day % uc.cases.length];

// history: newest first, entries { at, useCase, caseId, model, pass, error, drill }
export function status(plan, history) {
  const mine = k => history.filter(h => h.useCase === plan.uc.id && h.model === k);
  if (!plan.pick) return { state: "not-benchmarked", active: null, reason: "Run the benchmark first to choose a model." };
  const p = mine(plan.pick.key), f = plan.fallback ? mine(plan.fallback.key) : [];
  const failed = h => !h.pass;
  const base = { pickChecks: p.slice(0, 7), fallbackChecks: f.slice(0, 7) };
  if (!p.length) return { ...base, state: "unchecked", active: plan.pick, reason: "No health checks yet." };
  if (p.length >= 2 && failed(p[0]) && failed(p[1])) {
    const why = p[0].error ? `${plan.pick.label} is not answering (${p[0].drill ? "failover drill" : p[0].error.slice(0, 80)})` : `${plan.pick.label} failed its last 2 checks`;
    if (!plan.fallback) return { ...base, state: "needs-human", active: null, reason: `${why}, and there is no fallback. Route this job to people.` };
    if (f.length && failed(f[0])) return { ...base, state: "needs-human", active: null, reason: `${why}, and the fallback ${plan.fallback.label} also failed its latest check. Route this job to people.` };
    return { ...base, state: "failed-over", active: plan.fallback, reason: `${why}. Switched to ${plan.fallback.label} (${plan.fallback.lab}).`, drill: !!p[0].drill };
  }
  if (failed(p[0])) return { ...base, state: "watching", active: plan.pick, reason: `${plan.pick.label} failed its latest check. One more failure switches to the fallback.` };
  return { ...base, state: "healthy", active: plan.pick, reason: `${plan.pick.label} passed its latest check.` };
}

export const LABELS = { healthy: "Healthy", watching: "Watching", "failed-over": "Switched to fallback", "needs-human": "Needs people", unchecked: "Not checked yet", "not-benchmarked": "Not benchmarked" };
