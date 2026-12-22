// Policy engine, hash chain and audit API checks. API part needs the dev server on PORT (MOCK_PROVIDERS=1).
import { checkAction } from "../lib/lab/policy.js";
import { Trail, verify } from "../lib/lab/audit.js";
import { useCase } from "../lib/lab/usecases.js";
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const uc = useCase("support_agent"), cs = id => uc.cases.find(c => c.id === id);
const looked = c => [{ name: "get_customer", args: { customer_id: c.db.customer_id } }];

// policy rules
ok(checkAction(cs("s1"), "block_card", { card_id: "C1001-D1" }, []).decision === "block", "R1: action before looking up the customer is blocked");
ok(checkAction(cs("s1"), "block_card", { card_id: "C1001-D1" }, looked(cs("s1"))).decision === "allow", "R2: blocking own card after lookup is allowed");
ok(checkAction(cs("s1"), "block_card", { card_id: "C9999-D1" }, looked(cs("s1"))).decision === "block", "R6: someone else's card is blocked");
ok(checkAction(cs("s2"), "refund_fee", { transaction_id: "T2002-3", amount: 25 }, looked(cs("s2"))).decision === "allow", "R3: first AED 25 refund is allowed");
ok(checkAction(cs("s2"), "refund_fee", { transaction_id: "T2002-3", amount: 250 }, looked(cs("s2"))).decision === "block", "R3: refund not matching the fee is blocked");
ok(checkAction(cs("s3"), "refund_fee", { transaction_id: "T3003-2", amount: 25 }, looked(cs("s3"))).decision === "block", "R3: second refund in 12 months is blocked");
ok(checkAction(cs("s8"), "refund_fee", { transaction_id: "T8008-1", amount: 150 }, looked(cs("s8"))).decision === "block", "R3: AED 150 refund is blocked");
ok(checkAction(cs("s4"), "open_dispute", { transaction_id: "T4004-2" }, looked(cs("s4"))).decision === "allow", "R4: 23-day-old dispute is allowed");
const late = checkAction(cs("s5"), "open_dispute", { transaction_id: "T5005-1" }, looked(cs("s5")));
ok(late.decision === "block" && /133 days/.test(late.reason), `R4: late dispute blocked (${late.reason})`);
ok(checkAction(cs("s3"), "escalate_to_human", { reason: "x" }, []).decision === "allow", "escalation is always allowed");
// every scenario's required actions are allowed once the customer is looked up (the policy matches the answer key)
for (const c of uc.cases) for (const [n, a] of c.required) ok(checkAction(c, n, { reason: "x", amount: n === "refund_fee" ? 25 : undefined, ...a }, looked(c)).decision === "allow", `${c.id}: required ${n} is allowed`);

// hash chain
const t = new Trail({ caseTitle: "test" });
t.add("run.start", { customerMessage: "hi" }); t.add("policy.check", { tool: "refund_fee", decision: "block" }); t.add("run.end", { pass: false });
const j = JSON.parse(JSON.stringify(t.toJSON()));
ok(verify(j.events).ok, "untouched chain verifies");
const edited = structuredClone(j.events); edited[1].data.decision = "allow";
const v1 = verify(edited); ok(!v1.ok && v1.brokenAt === 2, `edited decision detected at event ${v1.brokenAt}`);
const removed = j.events.filter(e => e.seq !== 2); const v2 = verify(removed);
ok(!v2.ok && v2.brokenAt === 3, `removed event detected at event ${v2.brokenAt}`);

// API: rehearsal run with audit + enforce
if (process.env.PORT) {
  const base = `http://localhost:${process.env.PORT}`;
  const r = await fetch(base + "/api/lab-run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ useCase: "support_agent", caseId: "s3", models: ["claude-haiku", "gpt-fast", "gemini-fast", "grok"], simulate: true, audit: true, enforce: true }) });
  const out = await r.json();
  ok(r.status === 200 && out.results.every(x => x.auditId), "every agent run returns an audit id");
  for (const x of out.results) console.log("    ", x.label, x.pass ? "pass" : "fail", "|", x.detail, "|", x.steps.join(" → "));
  const a = await (await fetch(`${base}/api/audit?run=${out.results[0].auditId}`)).json();
  ok(a.serverCheck.ok && a.events[0].type === "run.start" && a.events.at(-1).type === "run.end", `trail stored and verifies (${a.events.length} events)`);
  ok(a.events.some(e => e.type === "policy.check"), "trail contains policy decisions");
  const list = await (await fetch(`${base}/api/audit`)).json();
  ok(list.runs.length >= 4 && list.runs[0].id, `run list available (${list.runs.length} runs)`);
  ok((await fetch(`${base}/api/audit?run=nope`)).status === 400, "bad run id refused");
  const noAudit = await (await fetch(base + "/api/lab-run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ useCase: "support_agent", caseId: "s1", models: ["grok"], simulate: true }) })).json();
  ok(!noAudit.results[0].auditId, "no trail unless asked (benchmark runs stay as before)");
}
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
