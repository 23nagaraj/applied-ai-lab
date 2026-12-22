// GET /api/health -> each use case's chosen model, fallback, current status, the model in use now,
// recent checks, and the latest alerts. Public: reading costs nothing.
import { plans, status, LABELS, dailyCase } from "../lib/lab/health.js";
import { evalHistory, alertList } from "../lib/store.js";
import { send } from "../lib/http.js";

export default async function handler(req, res) {
  const [ps, h, alerts] = await Promise.all([plans(), evalHistory(), alertList()]);
  res.setHeader("cache-control", "no-store");
  send(res, 200, {
    lastCheck: h.find(x => !x.drill)?.at || null,
    schedule: "Daily at 05:00 UTC (09:00 Dubai)",
    useCases: ps.map(p => { const s = status(p, h); return { id: p.uc.id, title: p.uc.title, pick: p.pick, fallback: p.fallback, state: s.state, label: LABELS[s.state],
      active: s.active, reason: s.reason, drill: !!s.drill, nextCase: dailyCase(p.uc).title,
      pickChecks: (s.pickChecks || []).map(({ at, pass, error, caseTitle, detail, drill }) => ({ at, pass, error, caseTitle, detail, drill })),
      fallbackChecks: (s.fallbackChecks || []).map(({ at, pass, error, caseTitle, detail, drill }) => ({ at, pass, error, caseTitle, detail, drill })) }; }),
    alerts,
  });
}
