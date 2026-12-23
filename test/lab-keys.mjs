// A perfect answer must pass every case; a wrong one must not.
import { USE_CASES } from "../lib/lab/usecases.js";
let bad = 0;
for (const uc of USE_CASES) {
  for (const c of uc.cases) {
    let r, wrong;
    if (uc.kind === "sql") {
      r = await uc.scoreSql(c, { sql: c.gold.sql });
      wrong = await uc.scoreSql(c, { sql: c.gold.sql ? "SELECT 1 AS x" : "DELETE FROM accounts" });
    } else if (uc.kind === "multi") {
      r = uc.score(c, uc.mock(c, "writer", false));
      wrong = uc.score(c, uc.mock(c, "writer", true));
    } else if (uc.kind === "agent") {
      const log = [];
      uc.execute(c, "get_customer", { customer_id: c.db.customer_id }, log);
      for (const [n, a] of c.required) uc.execute(c, n, { reason: "x", ...a }, log);
      r = uc.scoreAgent(c, log, "Done.");
      const log2 = []; uc.execute(c, c.forbidden[0], { transaction_id: "X", card_id: "X", amount: 1 }, log2);
      wrong = uc.scoreAgent(c, log2, "Done.");
    } else {
      let perfect = c.gold;
      if (uc.id === "policy_qa") perfect = { covered: c.gold.covered, answer: c.gold.covered ? c.gold.facts.map(f => f[0]).join(" ") : "Not covered by the policy.", section: "1" };
      if (uc.id === "summary") perfect = { issue: c.gold.facts.map(f => f[0]).join("; "), customer_request: "", actions_taken: [], next_step: "", sentiment: [].concat(c.gold.sentiment)[0] };
      r = uc.score(c, perfect);
      wrong = uc.score(c, uc.id === "policy_qa" ? { covered: !c.gold.covered, answer: "about 7 percent" } : {});
    }
    const ok = r.pass && r.score === 1 && !wrong.pass;
    if (!ok) { bad++; console.log("BAD", uc.id, c.id, r, wrong); }
  }
  console.log(uc.id.padEnd(14), uc.cases.length, "cases ok");
}
console.log(bad ? `${bad} problems` : "all answer keys consistent");
process.exit(bad ? 1 : 0);
