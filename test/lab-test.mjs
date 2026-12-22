// API checks for the lab. Expects the dev server on PORT with MOCK_PROVIDERS=1 and LAB_KEY=testkey.
const base = `http://localhost:${process.env.PORT || 3001}`;
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const run = (body, key = "testkey") => fetch(base + "/api/lab-run", { method: "POST", headers: { "content-type": "application/json", "x-lab-key": key }, body: JSON.stringify(body) });
const results = async () => (await fetch(base + "/api/lab-results")).json();

let r = await results();
ok(r.useCases.length === 7, "7 use cases listed");
ok(r.useCases.every(u => u.cards.length === 0 && !u.recommendation), "no results to start with");

ok((await run({ useCase: "triage", caseId: "t1", models: ["gpt-fast"] }, "wrong")).status === 401, "wrong lab key refused");
ok((await run({ useCase: "nope", caseId: "t1", models: ["gpt-fast"] })).status === 400, "unknown use case refused");
ok((await run({ useCase: "triage", caseId: "zz", models: ["gpt-fast"] })).status === 400, "unknown case refused");
ok((await run({ useCase: "triage", caseId: "t1", models: [] })).status === 400, "no models refused");

const models = ["claude-haiku", "gpt-fast", "gemini-fast", "grok"];
for (const u of r.useCases) {
  const t0 = Date.now();
  for (const c of u.cases) {
    const res = await run({ useCase: u.id, caseId: c.id, models });
    const j = await res.json();
    if (res.status !== 200 || j.results.length !== 4) { ok(false, `${u.id}/${c.id} ran (${res.status} ${JSON.stringify(j).slice(0, 200)})`); }
    else if (j.results.some(x => x.error)) console.log("  note", u.id, c.id, j.results.filter(x => x.error).map(x => x.label + ": " + x.error));
  }
  console.log(`  ${u.id} done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
r = await results();
for (const u of r.useCases) {
  ok(u.cards.length === 4 && u.cards.every(c => c.complete), `${u.id}: 4 complete scorecards`);
  ok(!!u.recommendation, `${u.id}: pick ${u.recommendation?.pickLabel} · fallback ${u.recommendation?.fallbackLabel} · ${u.recommendation?.safe ? "clean" : "needs human check"}`);
  if (u.recommendation?.fallbackLab) ok(u.recommendation.fallbackLab !== u.recommendation.pickLab, `${u.id}: fallback is from another lab`);
  console.log("   ", u.cards.map(c => `${c.label} ${Math.round(c.passRate * 100)}% h${c.halluc} v${c.violations} $${c.costPer1000?.toFixed(2)}`).join(" | "));
}
const agent = r.useCases.find(u => u.kind === "agent");
ok(Object.values(agent.cards[0].rows).every(x => Array.isArray(x.steps)), "agent results record tool steps");

const sim = await run({ useCase: "research", caseId: "r2", models: ["grok"], simulate: true }, "");
const sj = await sim.json();
ok(sim.status === 200 && sj.results[0].simulated && Array.isArray(sj.results[0].steps), "rehearsal runs without a key");
ok((await run({ useCase: "summary", reset: true }, "")).status === 401, "reset still needs the key");
ok((await run({ useCase: "summary", reset: true })).status === 200, "reset accepted");
r = await results();
ok(r.useCases.find(u => u.id === "summary").cards.length === 0, "reset cleared summary only");
ok(r.useCases.find(u => u.id === "triage").cards.length === 4, "other use cases kept");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
