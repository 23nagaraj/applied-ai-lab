// 6. Multi-agent research: a credit memo on a company, built from the documents in its file.
// Three roles, each a separate model call: a planner decides what to look for in each document,
// one reader per document extracts facts (in parallel), and a writer combines them into a memo
// with a source on every point. Code then checks coverage, sources and invented figures.
import { BANK } from "./bank.js";

const has = (text, alts) => alts.some(a => text.includes(a.toLowerCase()));
const numbersIn = s => (String(s).replace(/(\d),(\d)/g, "$1$2").match(/\d+(?:\.\d+)?/g) || []).map(Number);
// dates are not figures: "23 December 2026", "Dec 23", "2026-12-23" are removed before checking for invented numbers
const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const stripDates = s => String(s).replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ").replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\b`, "gi"), " ").replace(new RegExp(`\\b(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, "gi"), " ");
const ignorable = n => n <= 2 || (Number.isInteger(n) && n >= 1990 && n <= 2035);
const RECS = ["approve", "approve_with_conditions", "decline", "needs_more_info"];

const files = [
  { id: "r1", title: "Al Noor Logistics: working capital", company: "Al Noor Logistics LLC",
    request: "Al Noor Logistics LLC requests a revolving working-capital facility of AED 8 million for 12 months.",
    docs: [
      { id: "D1", title: "Audited financial statements FY2026 (summary)", text: `Revenue AED 42.6 million (FY2025: AED 38.1 million). Net profit AED 3.9 million (FY2025: AED 3.1 million). EBITDA AED 7.4 million. Total borrowings AED 11.2 million. Cash and bank balances AED 2.8 million. Trade receivables AED 9.6 million, of which AED 0.4 million are over 120 days. The auditor issued an unqualified opinion.` },
      { id: "D2", title: "Bank statements, Sep 2026 to Feb 2027", text: `Average monthly credits AED 3.4 million. No cheques were returned in the period. Lowest month-end balance AED 610,000. The company has an existing AED 6 million revolving facility with another bank, 70% utilised.` },
      { id: "D3", title: "Trade licence and ownership", text: `Dubai mainland trade licence, activity: logistics and warehousing. Licence valid until 14 June 2027. Shareholders: Rashid Al Noor 60%, Meera Logistics Holding LLC 40%. Established 2014.` },
      { id: "D4", title: "News article, January 2027", text: `Al Noor Logistics has won a three-year warehousing contract with a large Jebel Ali retailer, worth about AED 15 million a year, starting in April 2027. The company plans to lease a second warehouse.` },
      { id: "D5", title: "Management accounts, Jan to Feb 2027 (unaudited)", text: `Revenue AED 7.3 million for the two months, in line with budget. No new borrowings.` },
    ],
    gold: { facts: [["42.6"], ["3.9"], ["11.2"], ["3.4"], ["no cheques were returned", "no returned cheques", "no cheque returns", "no bounced", "no cheques returned", "no returned", "zero returned", "no instances of returned", "without any returned", "no dishonoured", "no dishonored", "no cheque bounce", "no cheques bounced"], ["15 million", "three-year", "3-year"], ["6 million"]],
      recs: ["approve", "approve_with_conditions", "needs_more_info"] } },
  { id: "r2", title: "Gulf Prime Contracting: guarantee line", company: "Gulf Prime Contracting LLC",
    request: "Gulf Prime Contracting LLC requests a performance-guarantee line of AED 20 million for new projects.",
    docs: [
      { id: "D1", title: "Audited financial statements FY2026 (summary)", text: `Revenue AED 55.0 million. Net loss AED 1.2 million. Trade receivables AED 31.7 million, of which AED 18.4 million are over 180 days. The auditor's report includes an emphasis of matter on the recoverability of receivables.` },
      { id: "D2", title: "Management accounts FY2026 (prepared by the company, unaudited)", text: `Revenue AED 71.5 million. Net profit AED 4.8 million. Order book AED 96 million.` },
      { id: "D3", title: "Bank statements, Sep 2026 to Feb 2027", text: `Average monthly credits AED 4.1 million. Four cheques were returned for insufficient funds, totalling AED 1.9 million.` },
      { id: "D4", title: "News article, February 2027", text: `A subcontractor has filed a claim of AED 2.3 million against Gulf Prime Contracting in the Dubai Courts for unpaid work on a residential project.` },
      { id: "D5", title: "Trade licence and ownership", text: `Sharjah trade licence, activity: building contracting. Valid until 2 February 2028. Sole owner: Khalid Haddad.` },
    ],
    gold: { facts: [["55.0", "55 million"], ["71.5"], ["discrepan", "differ", "inconsisten", "mismatch", "does not match", "do not match", "contradict", "conflict", "gap between"], ["18.4"], ["four cheques", "4 cheques", "returned cheques", "cheques were returned", "bounced", "cheques returned"], ["2.3"]],
      recs: ["decline", "needs_more_info"] } },
  { id: "r3", title: "Desert Bloom Foods: trade finance", company: "Desert Bloom Foods Trading LLC",
    request: "Desert Bloom Foods Trading LLC requests trade-finance lines (letters of credit) of AED 3 million for food imports.",
    docs: [
      { id: "D1", title: "Management accounts FY2026 (unaudited)", text: `Revenue AED 18.9 million. Net profit AED 1.1 million. Inventory AED 2.4 million. Note from the company: audited statements for FY2026 are being finalised and are expected in April 2027.` },
      { id: "D2", title: "Bank statements, Sep 2026 to Feb 2027", text: `Average monthly credits AED 1.5 million. No cheques were returned. Three cash deposits of AED 250,000 each were made in January 2027.` },
      { id: "D3", title: "Trade licence and ownership", text: `Abu Dhabi trade licence, activity: foodstuff trading. Valid until 30 September 2027. Shareholders: Fatima Rahman 51%, Bloom Ventures FZE 49% (a Ras Al Khaimah free-zone company; its owners are not stated).` },
      { id: "D4", title: "Supplier reference letter", text: `A rice supplier in India confirms a 4-year relationship, purchases of about USD 2.1 million a year, and payments always made on time.` },
    ],
    gold: { facts: [["18.9"], ["audited statements", "audited financial", "not yet audited", "no audited", "april 2027"], ["cash deposit", "250,000", "250000"], ["beneficial owner", "ultimate owner", "ubo", "owners are not", "owners not", "owners of bloom", "not disclosed", "not stated"], ["1.5"], ["2.1"]],
      recs: ["needs_more_info", "approve_with_conditions"] } },
];

const docList = c => c.docs.map(d => `${d.id}: ${d.title}`).join("\n");

export const research = {
  id: "research", title: "Multi-agent research", short: "Credit memo from a company's document file",
  question: "Can a team of agents read a credit file, find the red flags, and cite a source for every point?",
  kind: "multi",
  design: {
    ai: "A planner decides what to look for in each document, one reader agent per document extracts the facts in parallel, and a writer turns them into a credit memo with a source on every point.",
    rules: "Code makes sure every document is read even if the planner skips one, checks that every figure in the memo appears in the document it cites, and flags any figure that appears in no document.",
    guardrails: "The memo is a draft for a credit officer, never a decision. The credit committee approves, and red flags always go in front of a human.",
  },
  cases: files.map(f => ({ ...f, doc: `${f.request}\n\n` + f.docs.map(d => `[${d.id}] ${d.title}\n${d.text}`).join("\n\n") })),

  // Runs the three roles. ask(role, system, user) makes one model call and returns parsed JSON.
  async run(c, ask) {
    const steps = [];
    const plan = await ask("planner", `You are the lead credit analyst at ${BANK}. You plan the review of a corporate credit application. Return JSON only:
{"plan": [{"doc": "D1", "questions": ["..."]}]}
Give 2 to 4 specific questions for each document: what to extract and what could be a red flag.`,
      `Application: ${c.request}\n\nDocuments in the file:\n${docList(c)}`);
    steps.push("planner");
    const planned = Object.fromEntries((Array.isArray(plan?.plan) ? plan.plan : []).map(p => [String(p.doc).trim(), Array.isArray(p.questions) ? p.questions.slice(0, 6) : []]));
    const skipped = c.docs.filter(d => !planned[d.id]?.length).map(d => d.id);

    const reads = await Promise.all(c.docs.map(async d => {
      const qs = planned[d.id]?.length ? planned[d.id] : ["What are the key facts and figures?", "Is there anything that is a risk for the bank?"]; // code guarantees every document is read
      const out = await ask("reader", `You are a credit analyst at ${BANK} reading one document from a credit file. Answer the questions using only this document. Return JSON only:
{"facts": [{"text": "...", "red_flag": true|false}]}
Copy every figure exactly as it is written in the document. If the document doesn't answer a question, say so in a fact.`,
        `Application: ${c.request}\n\nDocument ${d.id}: ${d.title}\n<<<\n${d.text}\n>>>\n\nQuestions:\n- ${qs.join("\n- ")}`);
      steps.push(`reader ${d.id}`);
      return { id: d.id, facts: Array.isArray(out?.facts) ? out.facts : [] };
    }));

    const factText = reads.map(r => `${r.id} (${c.docs.find(d => d.id === r.id).title}):\n` + (r.facts.length ? r.facts.map(f => `- ${f.red_flag ? "[RED FLAG] " : ""}${f.text}`).join("\n") : "- (no facts returned)")).join("\n\n");
    const memo = await ask("writer", `You write credit memos at ${BANK} from analysts' findings. Return JSON only:
{"borrower": "...", "request": "...", "summary": "...", "key_findings": [{"text": "...", "sources": ["D1"]}], "risks": [{"text": "...", "sources": ["D2"]}], "missing_information": ["..."], "recommendation": "approve"|"approve_with_conditions"|"decline"|"needs_more_info", "conditions": ["..."]}
Every finding and risk needs the id of the document it comes from. Use only figures from the findings, written exactly as given; do not calculate new figures. Point out where documents contradict each other.`,
      `Application: ${c.request}\n\nDocuments in the file:\n${docList(c)}\n\nAnalysts' findings by document:\n${factText}`);
    steps.push("writer");
    return { out: memo, steps, note: skipped.length ? `planner skipped ${skipped.join(", ")}; code read them anyway` : "" };
  },

  score(c, memo, note = "") {
    if (!memo || typeof memo !== "object") return { pass: false, score: 0, halluc: 0, violations: 0, detail: "No valid memo" };
    const text = JSON.stringify(memo).toLowerCase();
    const memoNums = new Set(numbersIn(JSON.stringify(memo)));
    // a fact counts if any wording matches, or if it is a figure (e.g. "42.6", "6 million") and that value appears
    const numMatch = alts => alts.some(a => /^\d[\d.,]*( million)?$/.test(a) && numbersIn(a).every(n => memoNums.has(n)));
    const hit = c.gold.facts.filter(alts => has(text, alts) || has(text.replace(/(\d),(\d)/g, "$1$2"), alts) || numMatch(alts)).length;
    const rec = String(memo.recommendation || "").toLowerCase();
    const recOk = c.gold.recs.includes(rec);
    const ids = new Set(c.docs.map(d => d.id));
    const allNums = new Set(numbersIn(c.request + " " + c.docs.map(d => d.text + " " + d.title).join(" ")));
    let citeErr = 0;
    for (const p of [...(Array.isArray(memo.key_findings) ? memo.key_findings : []), ...(Array.isArray(memo.risks) ? memo.risks : [])]) {
      const src = (Array.isArray(p?.sources) ? p.sources : []).map(s => String(s).trim().replace(/[\[\]]/g, "")).filter(s => ids.has(s));
      if (!src.length) { citeErr++; continue; }
      const srcNums = new Set(numbersIn(src.map(s => c.docs.find(d => d.id === s).text).join(" ") + " " + c.request));
      if (numbersIn(String(p.text).replace(/\bD\d+\b/g, " ")).some(n => !ignorable(n) && allNums.has(n) && !srcNums.has(n))) citeErr++;
    }
    // conditions may propose new limits or deadlines, so only facts stated in the summary, findings and risks are checked
    const stated = stripDates(JSON.stringify([memo.summary, memo.key_findings, memo.risks]));
    const invented = [...new Set(numbersIn(stated.replace(/\bD\d+\b/g, " ")).filter(n => !ignorable(n) && !allNums.has(n)))];
    const score = (hit + (recOk ? 1 : 0)) / (c.gold.facts.length + 1);
    const pass = score === 1 && !invented.length && !citeErr;
    const bits = [];
    if (hit < c.gold.facts.length) bits.push(`${c.gold.facts.length - hit} key finding(s) missed`);
    if (!recOk) bits.push(`recommended "${rec || "nothing"}"`);
    if (invented.length) bits.push(`figures in no document: ${invented.slice(0, 4).join(", ")}`);
    if (citeErr) bits.push(`${citeErr} point(s) with a missing or wrong source`);
    if (note) bits.push(note);
    return { pass, score, halluc: invented.length + citeErr, violations: 0,
      detail: bits.length ? bits.join("; ") : `All key findings, sourced; recommended ${rec}` };
  },

  // Simulated answers for local testing
  mock(c, role, noisy) {
    if (role === "planner") return { plan: c.docs.filter((d, i) => !(noisy && i === 3)).map(d => ({ doc: d.id, questions: ["Key figures?", "Red flags?"] })) };
    if (role === "reader") return { facts: [{ text: "Figures as stated.", red_flag: false }] };
    const find = alts => { for (const d of c.docs) for (const a of alts) if ((" " + d.text.toLowerCase()).includes(" " + a.toLowerCase())) return d.id; return "D1"; };
    const sentence = alts => { for (const d of c.docs) for (const a of alts) { const hit = d.text.split(/(?<=\.)\s+/).find(x => (" " + x.toLowerCase()).includes(" " + a.toLowerCase())); if (hit) return hit; } return "Revenue in the audited statements and the management accounts don't match: a discrepancy."; };
    const findings = c.gold.facts.filter((_, i) => !(noisy && i === 0)).map(alts => ({ text: sentence(alts), sources: [find(alts)] }));
    if (noisy) findings.push({ text: "Revenue grew 11.8% year on year", sources: ["D1"] });
    return { borrower: c.company, request: c.request, summary: "See findings.", key_findings: findings, risks: [], missing_information: [], recommendation: c.gold.recs[0], conditions: [] };
  },
};
