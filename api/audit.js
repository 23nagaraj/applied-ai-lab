// GET /api/audit             -> the latest agent runs that wrote an audit trail
// GET /api/audit?run=<id>    -> one run's full trail, plus the server's own check of the hash chain
// Public: trails hold only the fictional bank's synthetic data.
import { auditGet, auditList } from "../lib/store.js";
import { verify } from "../lib/lab/audit.js";
import { send } from "../lib/http.js";

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const id = new URL(req.url, "http://x").searchParams.get("run");
  if (!id) return send(res, 200, { runs: await auditList() });
  if (!/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { error: "Unknown run." });
  const t = await auditGet(id);
  if (!t) return send(res, 404, { error: "No audit trail for this run (trails are kept for 30 days)." });
  send(res, 200, { ...t, serverCheck: verify(t.events) });
}
