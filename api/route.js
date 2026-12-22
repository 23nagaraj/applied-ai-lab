// GET /api/route?useCase=<id> -> the model an application should call for this job right now.
// This is the routing service: it follows the health status, so a failover needs no change in the app.
import { plans, status } from "../lib/lab/health.js";
import { evalHistory } from "../lib/store.js";
import { send } from "../lib/http.js";

export default async function handler(req, res) {
  const id = new URL(req.url, "http://x").searchParams.get("useCase");
  const [ps, h] = await Promise.all([plans(), evalHistory()]);
  const p = ps.find(x => x.uc.id === id);
  res.setHeader("cache-control", "no-store");
  if (!p) return send(res, 400, { error: "Unknown use case.", useCases: ps.map(x => x.uc.id) });
  const s = status(p, h);
  send(res, s.active ? 200 : 503, { useCase: id, model: s.active?.key || null, label: s.active?.label || null, lab: s.active?.lab || null,
    state: s.state, reason: s.reason, routeToPeople: !s.active });
}
