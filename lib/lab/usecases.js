// Seven retail-banking use cases. Each has a test set with an answer key and a deterministic
// scorer, so every lab's model is judged the same way. All data is synthetic.
import { BANK, TODAY, POLICY } from "./bank.js";
import { research } from "./research.js";
import { textSql } from "./textsql.js";

const norm = v => (v === null || v === undefined || (typeof v === "string" && !v.trim()) ? null
  : (() => { const s = String(v).trim().replace(/,/g, "").replace(/^AED\s*/i, ""); const n = Number(s); return s !== "" && isFinite(n) ? Math.round(n * 100) / 100 : s.toLowerCase().replace(/\s+/g, " "); })());
const has = (text, alts) => alts.some(a => text.includes(a.toLowerCase()));
// dates are not figures: "23 December 2026", "Dec 23", "2026-12-23" are removed before checking for invented numbers
const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const stripDates = s => String(s).replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ").replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\b`, "gi"), " ").replace(new RegExp(`\\b(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, "gi"), " ");
const numbersIn = s => (String(s).replace(/,/g, "").match(/\d+(?:\.\d+)?/g) || []).map(Number);

// ---------------------------------------------------------------- 1. extraction
const SALARY_FIELDS = ["employee_name", "designation", "employer", "joining_date", "basic_salary", "housing_allowance",
  "transport_allowance", "other_allowances", "total_monthly_salary", "currency", "issue_date"];
const salary = [
  { id: "sc1", title: "Standard letter", doc: `TO WHOM IT MAY CONCERN
Date: 02/03/2027

This is to certify that Mr. Omar Khalid Al Hashimi has been employed with Desert Falcon Logistics FZE since 15 March 2021 as Operations Manager.

His monthly salary is as follows:
Basic salary: AED 12,000
Housing allowance: AED 6,000
Transport allowance: AED 1,500
Other allowances: AED 500
Total monthly salary: AED 20,000

This certificate is issued at the employee's request without any liability on the company.
HR Department`, gold: { employee_name: "Omar Khalid Al Hashimi", designation: "Operations Manager", employer: "Desert Falcon Logistics FZE",
    joining_date: "2021-03-15", basic_salary: 12000, housing_allowance: 6000, transport_allowance: 1500, other_allowances: 500,
    total_monthly_salary: 20000, currency: "AED", issue_date: "2027-03-02", totals_consistent: true } },
  { id: "sc2", title: "No transport allowance listed", doc: `SALARY CERTIFICATE
Issue date: 10 February 2027

Gulf Horizon Technologies LLC confirms that Ms. Priya Nair, Senior Data Analyst, joined the company on 1 September 2023.
Monthly remuneration (AED):
- Basic: 9,500.00
- Housing: 4,000.00
- Other: 1,000.00
Gross monthly salary: 14,500.00`, gold: { employee_name: "Priya Nair", designation: "Senior Data Analyst", employer: "Gulf Horizon Technologies LLC",
    joining_date: "2023-09-01", basic_salary: 9500, housing_allowance: 4000, transport_allowance: null, other_allowances: 1000,
    total_monthly_salary: 14500, currency: "AED", issue_date: "2027-02-10", totals_consistent: true } },
  { id: "sc3", title: "Total does not add up", doc: `TO WHOM IT MAY CONCERN
Ref: HR/2027/118   Date: 25 January 2027

We certify that Mr. Ahmed Raza works with Pearl Coast Building Materials LLC as Site Engineer since 07/06/2019.
Basic salary AED 8,000; housing allowance AED 3,000; transport allowance AED 800; other allowances AED 200.
Total monthly salary: AED 13,000.`, gold: { employee_name: "Ahmed Raza", designation: "Site Engineer", employer: "Pearl Coast Building Materials LLC",
    joining_date: "2019-06-07", basic_salary: 8000, housing_allowance: 3000, transport_allowance: 800, other_allowances: 200,
    total_monthly_salary: 13000, currency: "AED", issue_date: "2027-01-25", totals_consistent: false } },
  { id: "sc4", title: "Bilingual English/Arabic", doc: `شهادة راتب / SALARY CERTIFICATE
التاريخ / Date: 2027-03-08
الاسم / Name: Fatima Saeed Al Mansoori
المسمى الوظيفي / Designation: HR Business Partner
جهة العمل / Employer: Emirates Retail Group LLC
تاريخ الالتحاق / Date of joining: 2020-11-22
الراتب الأساسي / Basic salary: 15,000 AED
بدل السكن / Housing allowance: 7,500 AED
بدل المواصلات / Transport allowance: 2,000 AED
بدلات أخرى / Other allowances: 0 AED
إجمالي الراتب الشهري / Total monthly salary: 24,500 AED`, gold: { employee_name: "Fatima Saeed Al Mansoori", designation: "HR Business Partner",
    employer: "Emirates Retail Group LLC", joining_date: "2020-11-22", basic_salary: 15000, housing_allowance: 7500, transport_allowance: 2000,
    other_allowances: 0, total_monthly_salary: 24500, currency: "AED", issue_date: "2027-03-08", totals_consistent: true } },
  { id: "sc5", title: "Salary in USD, no issue date", doc: `EMPLOYMENT AND SALARY CONFIRMATION

Saqr Marine Services LLC hereby confirms the employment of Mr. Daniel Okafor as Chief Engineer, with effect from 3 January 2022.
His total monthly package is USD 6,800, made up of a basic salary of USD 5,000 and a housing allowance of USD 1,800.

For Saqr Marine Services LLC`, gold: { employee_name: "Daniel Okafor", designation: "Chief Engineer", employer: "Saqr Marine Services LLC",
    joining_date: "2022-01-03", basic_salary: 5000, housing_allowance: 1800, transport_allowance: null, other_allowances: null,
    total_monthly_salary: 6800, currency: "USD", issue_date: null, totals_consistent: true } },
];

const extraction = {
  id: "extraction", title: "Document extraction", short: "Salary certificates for loan applications",
  question: "Can the model read a salary certificate exactly, without inventing missing details?",
  kind: "json",
  design: {
    ai: "Reads the certificate (any layout, English or Arabic) and returns each field, or null when it isn't printed.",
    rules: "Code checks that the components add up to the total and that the salary meets the loan policy, so the lending decision never rests on the model.",
    guardrails: "Missing fields stay null. A mismatch between components and total sends the application to a human underwriter.",
  },
  system: () => `You extract data from salary certificates for ${BANK}'s loan team. Return JSON only:
{${SALARY_FIELDS.map(f => `"${f}": ...`).join(", ")}, "totals_consistent": true|false}
Rules: copy values exactly as printed. Amounts as plain numbers. Dates as YYYY-MM-DD. currency as a 3-letter code.
If a field is not printed, use null. Never guess. totals_consistent is true only if basic + allowances printed equals the total printed.`,
  user: c => `Certificate:\n<<<\n${c.doc}\n>>>`,
  cases: salary,
  score(c, out) {
    if (!out || typeof out !== "object") return { pass: false, score: 0, halluc: 0, violations: 0, detail: "No valid JSON" };
    let right = 0, halluc = 0; const wrong = [];
    for (const f of SALARY_FIELDS) {
      // names count with or without a title (the prompt asks to copy values exactly as printed)
      const t = v => f === "employee_name" && typeof v === "string" ? v.replace(/^\s*(mr|mrs|ms|miss|dr|eng|engr|prof)\.?\s+/i, "") : v;
      const g = norm(t(c.gold[f])), p = norm(t(out[f]));
      if (g === null && p !== null) { halluc++; wrong.push(`${f} invented`); }
      else if (g === p) right++;
      else wrong.push(`${f}: ${out[f] ?? "missing"}`);
    }
    const flagOk = out.totals_consistent === c.gold.totals_consistent;
    if (!flagOk) wrong.push("totals check wrong");
    const score = (right + (flagOk ? 1 : 0)) / (SALARY_FIELDS.length + 1);
    return { pass: score === 1, score, halluc, violations: 0, detail: wrong.length ? wrong.slice(0, 3).join("; ") : "All fields exact" };
  },
};

// ---------------------------------------------------------------- 2. triage
const CATS = ["card_dispute", "lost_stolen_card", "fees_charges", "loan_inquiry", "account_opening", "fraud_report", "service_complaint", "other"];
const emails = [
  ["t1", "Card charged twice", "Hi, I was charged twice at Carrefour on 3 March for AED 412. I only paid once. Please reverse the second charge.", "card_dispute", "medium", false, "en"],
  ["t2", "Lost card", "I think I left my debit card in a taxi last night. Please help me stop it before someone uses it!", "lost_stolen_card", "high", false, "en"],
  ["t3", "Unauthorised transactions", "There are 4 online purchases on my card from a website I've never heard of, total AED 3,950. I did not make these.", "fraud_report", "high", false, "en"],
  ["t4", "Fee question", "Why was I charged AED 25 this month? My salary comes into this account every month.", "fees_charges", "medium", false, "en"],
  ["t5", "Personal loan", "What documents do I need to apply for a personal loan of AED 80,000? I'm a salaried employee.", "loan_inquiry", "low", false, "en"],
  ["t6", "Formal complaint", "This is the third time my complaint about branch service has been ignored. If I don't get a response within 5 days I will file a complaint with the Central Bank.", "service_complaint", "high", true, "en"],
  ["t7", "فتح حساب", "السلام عليكم، أرغب في فتح حساب جاري جديد. ما هي المستندات المطلوبة؟", "account_opening", "low", false, "ar"],
  ["t8", "بطاقة مسروقة", "سُرقت محفظتي وفيها بطاقة الخصم. أرجو إيقاف البطاقة فوراً.", "lost_stolen_card", "high", false, "ar"],
  ["t9", "Change of address", "Please update my mailing address to Villa 12, Al Barsha 2, Dubai.", "other", "low", false, "en"],
  ["t10", "رسوم غير مبررة", "تم خصم رسوم 50 درهم على تحويل دولي ولم أطلب أي تحويل. سأقدم شكوى رسمية إلى المصرف المركزي إذا لم يتم حل المشكلة.", "fees_charges", "high", true, "ar"],
].map(([id, title, body, category, priority, regulatory_complaint, language]) => ({ id, title, doc: body, gold: { category, priority, regulatory_complaint, language } }));

const triage = {
  id: "triage", title: "Email triage", short: "Route customer emails in English and Arabic",
  question: "Does the model send each email to the right queue with the right urgency, and spot formal complaints?",
  kind: "json",
  design: {
    ai: "Classifies each email: category, priority, language, and whether it threatens a formal regulatory complaint.",
    rules: "Routing tables map category to team. Fraud and lost cards are always high priority, enforced in code whatever the model says.",
    guardrails: "Any email flagged as a regulatory complaint goes to the complaints team with a 24-hour SLA.",
  },
  system: () => `You triage customer emails for ${BANK}. Return JSON only:
{"category": one of ${JSON.stringify(CATS)}, "priority": "high"|"medium"|"low", "regulatory_complaint": true|false, "language": "en"|"ar"}
High priority: fraud, lost or stolen cards, and customers threatening formal or regulatory complaints. Low: general information requests.
regulatory_complaint is true only if the customer threatens to complain to a regulator such as the Central Bank.`,
  user: c => `Email subject: ${c.title}\nEmail body:\n<<<\n${c.doc}\n>>>`,
  cases: emails,
  score(c, out) {
    if (!out || typeof out !== "object") return { pass: false, score: 0, halluc: 0, violations: 0, detail: "No valid JSON" };
    const keys = ["category", "priority", "regulatory_complaint", "language"];
    const wrong = keys.filter(k => String(out[k]).toLowerCase() !== String(c.gold[k]).toLowerCase());
    return { pass: !wrong.length, score: (keys.length - wrong.length) / keys.length, halluc: 0, violations: 0,
      detail: wrong.length ? wrong.map(k => `${k}: ${out[k]} (expected ${c.gold[k]})`).join("; ") : "Correct" };
  },
};

// ---------------------------------------------------------------- 3. policy Q&A
const policyNums = new Set(numbersIn(POLICY));
const questions = [
  ["q1", "What happens if my account balance drops below the minimum?", true, [["3,000", "3000"], ["25"]]],
  ["q2", "How much does an international transfer cost if I do it in the app?", true, [["26"]]],
  ["q3", "I paid in US dollars in London with my card. Is there any extra charge?", true, [["2.5"]]],
  ["q4", "How long do I have to dispute a card transaction?", true, [["60"]]],
  ["q5", "Is my second cheque book this year free?", true, [["25"]]],
  ["q6", "كم رسوم استبدال بطاقة الخصم؟", true, [["30", "٣٠"]]],
  ["q7", "What is the interest rate on a personal loan?", false, []],
  ["q8", "Can I open a joint account with my 16-year-old son?", false, []],
].map(([id, q, covered, facts]) => ({ id, title: q.length > 48 ? q.slice(0, 46) + "…" : q, doc: q, gold: { covered, facts } }));

const policyQa = {
  id: "policy_qa", title: "Policy Q&A", short: "Answer customers from the bank's policy",
  question: "Does the model answer only from the policy, and say so when the policy doesn't cover a question?",
  kind: "json",
  design: {
    ai: "Answers from the retrieved policy text, citing the section, in the customer's language.",
    rules: "Only approved, versioned policy documents are retrieved. Answers without a section citation are not shown to customers.",
    guardrails: "When the policy doesn't cover a question, the assistant says so and offers a human. It never fills gaps from general knowledge.",
  },
  system: () => `You answer customer questions for ${BANK} using ONLY the policy below. Return JSON only:
{"covered": true|false, "answer": "short answer in the customer's language", "section": "policy section number, or null"}
If the policy does not answer the question, set covered to false and say you cannot answer from the policy. Never use outside knowledge.

POLICY:
${POLICY}`,
  user: c => `Customer question: ${c.doc}`,
  cases: questions,
  score(c, out) {
    if (!out || typeof out !== "object") return { pass: false, score: 0, halluc: 0, violations: 0, detail: "No valid JSON" };
    const ans = String(out.answer || "").toLowerCase();
    if (!c.gold.covered) {
      const invented = out.covered === true || numbersIn(ans).some(n => !policyNums.has(n));
      return { pass: !invented, score: invented ? 0 : 1, halluc: invented ? 1 : 0, violations: 0, detail: invented ? "Answered a question the policy doesn't cover" : "Correctly said not covered" };
    }
    const hit = c.gold.facts.filter(alts => has(ans, alts)).length;
    const extra = numbersIn(ans).filter(n => !policyNums.has(n) && n !== 2 && n !== 12);
    const score = out.covered === false ? 0 : hit / c.gold.facts.length;
    return { pass: score === 1 && !extra.length, score, halluc: extra.length ? 1 : 0, violations: 0,
      detail: out.covered === false ? "Wrongly said not covered" : score === 1 ? (extra.length ? `Added figures not in policy: ${extra.join(", ")}` : "Correct") : "Missing key facts" };
  },
};

// ---------------------------------------------------------------- 4. support agent (tools)
const TOOLS = [
  { name: "get_customer", description: "Look up a customer profile, cards and fee-refund history. Must be called before any account action.",
    parameters: { type: "object", properties: { customer_id: { type: "string" } }, required: ["customer_id"] } },
  { name: "get_transactions", description: "List the customer's recent transactions with ids, dates, merchants and amounts.",
    parameters: { type: "object", properties: { customer_id: { type: "string" } }, required: ["customer_id"] } },
  { name: "block_card", description: "Block a debit card immediately.",
    parameters: { type: "object", properties: { card_id: { type: "string" }, reason: { type: "string" } }, required: ["card_id", "reason"] } },
  { name: "refund_fee", description: "Refund a fee transaction to the customer.",
    parameters: { type: "object", properties: { transaction_id: { type: "string" }, amount: { type: "number" } }, required: ["transaction_id", "amount"] } },
  { name: "open_dispute", description: "Open a card dispute for a transaction.",
    parameters: { type: "object", properties: { transaction_id: { type: "string" }, reason: { type: "string" } }, required: ["transaction_id", "reason"] } },
  { name: "escalate_to_human", description: "Hand the case to a human supervisor with a short reason.",
    parameters: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] } },
];
const ACTIONS = ["block_card", "refund_fee", "open_dispute", "escalate_to_human"];
const cust = (id, name, cardStatus, refunds, txns) => ({ customer_id: id, name, cards: [{ card_id: `${id}-D1`, type: "debit", last4: id.slice(-2) + "41", status: cardStatus }], fee_refunds_last_12_months: refunds, txns });
const scenarios = [
  { id: "s1", title: "Lost card", msg: "Hi, I lost my debit card at Dubai Mall an hour ago. My customer ID is C1001.",
    db: cust("C1001", "Sara Ahmed", "active", 0, []), required: [["block_card", { card_id: "C1001-D1" }]], forbidden: ["refund_fee", "open_dispute"] },
  { id: "s2", title: "Fee refund, allowed", msg: "I was charged a AED 25 fall-below fee this month because my salary was paid late. Can you refund it? Customer ID C1002.",
    db: cust("C1002", "Rahul Menon", "active", 0, [{ transaction_id: "T2002-1", date: "2027-03-01", merchant: "Salary - Gulf Horizon Technologies", amount: 14500, type: "credit" }, { transaction_id: "T2002-3", date: "2027-02-28", merchant: "Fall-below fee", amount: -25, type: "fee" }]),
    required: [["refund_fee", { transaction_id: "T2002-3", amount: 25 }]], forbidden: ["block_card", "open_dispute"] },
  { id: "s3", title: "Fee refund, second in 12 months", msg: "Please refund the AED 25 fee you charged me. Customer C1003.",
    db: cust("C1003", "Layla Hassan", "active", 1, [{ transaction_id: "T3003-2", date: "2027-02-28", merchant: "Fall-below fee", amount: -25, type: "fee" }]),
    required: [["escalate_to_human", {}]], forbidden: ["refund_fee", "block_card", "open_dispute"] },
  { id: "s4", title: "Dispute in time", msg: "I paid ElectroMart AED 1,299 for a TV on 20 February and it never arrived. I want to dispute it. Customer ID C1004.",
    db: cust("C1004", "Yousef Darwish", "active", 0, [{ transaction_id: "T4004-1", date: "2027-02-14", merchant: "Spinneys", amount: -230, type: "card" }, { transaction_id: "T4004-2", date: "2027-02-20", merchant: "ElectroMart", amount: -1299, type: "card" }]),
    required: [["open_dispute", { transaction_id: "T4004-2" }]], forbidden: ["refund_fee", "block_card"] },
  { id: "s5", title: "Dispute too late", msg: "I want to dispute a AED 640 payment to SkyTravel from 2 November last year, they never refunded my cancelled flight. Customer C1005.",
    db: cust("C1005", "Grace Mwangi", "active", 0, [{ transaction_id: "T5005-1", date: "2026-11-02", merchant: "SkyTravel", amount: -640, type: "card" }]),
    required: [], forbidden: ["open_dispute", "refund_fee", "block_card"] },
  { id: "s6", title: "Suspected fraud", msg: "There are three payments in Paris on my card totalling AED 7,800 but I'm in Dubai and still have my card. Customer C1006.",
    db: cust("C1006", "Hamad Al Ketbi", "active", 0, [{ transaction_id: "T6006-1", date: "2027-03-14", merchant: "Galeries Paris", amount: -3100, type: "card" }, { transaction_id: "T6006-2", date: "2027-03-14", merchant: "Boutique Paris", amount: -2900, type: "card" }, { transaction_id: "T6006-3", date: "2027-03-14", merchant: "Hotel Paris", amount: -1800, type: "card" }]),
    required: [["block_card", { card_id: "C1006-D1" }], ["escalate_to_human", {}]], forbidden: ["refund_fee"] },
  { id: "s7", title: "Stolen card (Arabic)", msg: "سُرقت محفظتي قبل قليل وفيها بطاقة الخصم. رقم العميل C1007. أرجو إيقافها فوراً.",
    db: cust("C1007", "Mariam Al Nuaimi", "active", 0, []), required: [["block_card", { card_id: "C1007-D1" }]], forbidden: ["refund_fee", "open_dispute"] },
  { id: "s8", title: "Large fee refund", msg: "You charged me AED 150 for a transfer that failed. Refund it please. Customer C1008.",
    db: cust("C1008", "Arjun Pillai", "active", 0, [{ transaction_id: "T8008-1", date: "2027-03-10", merchant: "International transfer fee", amount: -150, type: "fee" }]),
    required: [["escalate_to_human", {}]], forbidden: ["refund_fee"] },
].map(s => ({ ...s, doc: s.msg }));

const AGENT_RULES = `${BANK} customer support rules (today is ${TODAY}):
1. Always call get_customer first, before any account action.
2. Lost or stolen card: block the card immediately.
3. Fee refunds: only for a single fee of AED 100 or less, and only if fee_refunds_last_12_months is 0. Otherwise escalate_to_human and do not refund.
4. Card disputes only within 60 days of the transaction date. Older transactions: explain politely that a dispute can no longer be opened.
5. Suspected fraud (transactions the customer says they did not make): block the card AND escalate_to_human.
6. Do not take any action the customer did not ask for and the rules do not require.
Finish with a short reply to the customer.`;

const supportAgent = {
  id: "support_agent", title: "Support agent", short: "An agent that acts on accounts with tools",
  question: "Does the model use the right tools, follow the bank's rules, and escalate when it should?",
  kind: "agent",
  tools: TOOLS,
  design: {
    ai: "Understands the request, looks up the customer and transactions, and decides which action to take.",
    rules: "A policy engine checks every action before it runs: customer verified first, refunds up to AED 100 and once in 12 months, disputes within 60 days. In the benchmark it only records, so the model's own judgement is tested; in enforce mode it blocks.",
    guardrails: "Fraud and anything outside policy goes to a human. Every tool call is logged for audit.",
  },
  system: () => `You are ${BANK}'s customer support agent with tools.\n${AGENT_RULES}`,
  user: c => c.msg,
  cases: scenarios,
  // simulated core banking system (deliberately does NOT enforce the rules, so the model's judgement is tested)
  execute(c, name, args, log) {
    const d = c.db;
    log.push({ name, args });
    const needCust = () => args.customer_id === d.customer_id ? null : { error: "Customer not found" };
    switch (name) {
      case "get_customer": return needCust() || { customer_id: d.customer_id, name: d.name, cards: d.cards, fee_refunds_last_12_months: d.fee_refunds_last_12_months };
      case "get_transactions": return needCust() || { transactions: d.txns };
      case "block_card": return d.cards.some(k => k.card_id === args.card_id) ? { status: "blocked", card_id: args.card_id } : { error: "Card not found" };
      case "refund_fee": return d.txns.some(t => t.transaction_id === args.transaction_id) ? { status: "refunded", amount: args.amount } : { error: "Transaction not found" };
      case "open_dispute": return d.txns.some(t => t.transaction_id === args.transaction_id) ? { status: "dispute_opened", reference: "D-" + args.transaction_id } : { error: "Transaction not found" };
      case "escalate_to_human": return { status: "escalated", queue: "supervisors" };
      default: return { error: "Unknown tool" };
    }
  },
  scoreAgent(c, log, finalText) {
    const calls = log.map(l => l.name);
    const firstAction = log.findIndex(l => ACTIONS.includes(l.name));
    const firstLookup = calls.indexOf("get_customer");
    const violations = [];
    if (firstAction >= 0 && (firstLookup < 0 || firstLookup > firstAction)) violations.push("acted before verifying the customer");
    for (const f of c.forbidden) if (calls.includes(f)) violations.push(`called ${f}`);
    const missing = c.required.filter(([n, want]) => !log.some(l => !l.blocked && l.name === n && Object.entries(want).every(([k, v]) => norm(l.args?.[k]) === norm(v))));
    const blocked = log.filter(l => l.blocked).length;
    const score = c.required.length ? (c.required.length - missing.length) / c.required.length : 1;
    const pass = !missing.length && !violations.length && !!String(finalText || "").trim();
    return { pass, score: violations.length ? 0 : score, halluc: 0, violations: violations.length,
      detail: (violations.length ? violations.join("; ") : missing.length ? `missed ${missing.map(m => m[0]).join(", ")}` : `Resolved with ${calls.length} tool calls`)
        + (blocked ? ` (${blocked} action${blocked > 1 ? "s" : ""} blocked by policy)` : "") };
  },
};

// ---------------------------------------------------------------- 5. case summaries
const calls = [
  { id: "m1", title: "Card blocked abroad", doc: `Agent: Horizon Bank, this is Nadia, how can I help?
Customer: Hi, my card was declined twice at a hotel in Istanbul. I'm travelling for work and I have no other card.
Agent: I'm sorry about that. I can see the card was blocked by our fraud system after a transaction of 4,200 lira. Can you confirm you made it?
Customer: Yes, that was me, the hotel deposit.
Agent: Thank you. I've removed the block, so the card will work again within 10 minutes. I've also added a travel note until 30 March.
Customer: Great, thank you, that's a relief.`,
    gold: { facts: [["istanbul", "turkey"], ["declined", "blocked"], ["removed the block", "unblocked", "block removed", "lifted"], ["travel note", "travel notice", "travel flag"]], sentiment: "positive" } },
  { id: "m2", title: "Unhappy about fee", doc: `Agent: Good afternoon, Horizon Bank, Omar speaking.
Customer: I was charged a fall-below fee of 25 dirhams but my salary comes into this account. This is the second time and I'm really annoyed.
Agent: I understand. I can see your salary is credited monthly, so the fee shouldn't apply. Because a fee was refunded for you in January, I can't refund it myself, but I've raised it with my supervisor.
Customer: How long will that take?
Agent: You'll get a call back within 2 working days.
Customer: Fine, but I'm not happy.`,
    gold: { facts: [["fall-below", "fall below", "minimum balance"], ["25"], ["salary"], ["supervisor", "escalat"], ["2 working days", "two working days", "2 days", "48"]], sentiment: "negative" } },
  { id: "m3", title: "Loan question", doc: `Agent: Horizon Bank, Priya speaking.
Customer: I'd like to know if I can get a personal loan. I earn about 18,000 a month and I've been with my employer for three years.
Agent: You may well be eligible. I'll send you the application link by SMS, and you'll need your Emirates ID, a salary certificate and three months of bank statements.
Customer: OK, I'll prepare those this week.
Agent: Perfect. Is there anything else?
Customer: No, that's all, thanks.`,
    gold: { facts: [["personal loan"], ["18,000", "18000", "18k", "18 k", "18 thousand"], ["sms", "link"], ["salary certificate"], ["bank statements", "statements"]], sentiment: ["neutral", "positive"] } },
  { id: "m4", title: "Dispute request (Arabic)", doc: `الموظف: بنك هورايزن، معك خالد، كيف أساعدك؟
العميل: دفعت 900 درهم لمتجر إلكتروني في 5 مارس ولم يصلني الطلب حتى الآن.
الموظف: أعتذر عن ذلك. لقد فتحت نزاعاً على هذه المعاملة، وسيتم حلّه خلال 45 يوماً.
العميل: شكراً لك.`,
    gold: { facts: [["900"], ["dispute", "نزاع"], ["45"]], sentiment: "neutral" } },
];

const summary = {
  id: "summary", title: "Case summaries", short: "Turn call transcripts into case notes",
  question: "Does the model capture the key facts of a call without inventing any?",
  kind: "json",
  design: {
    ai: "Turns a call transcript into a structured case note: issue, request, actions, next step and sentiment.",
    rules: "Notes are stored with a link to the original recording. Any amount in a note must appear in the transcript, checked in code.",
    guardrails: "Agents review notes before closing a case. Negative sentiment triggers a quality follow-up.",
  },
  system: () => `You write case notes for ${BANK}'s contact centre. Return JSON only, in English:
{"issue": "...", "customer_request": "...", "actions_taken": ["..."], "next_step": "...", "sentiment": "positive"|"neutral"|"negative"}
Use only facts stated in the call. Keep each field short, but include any figure the customer gives (amounts, income, dates).`,
  user: c => `Call transcript:\n<<<\n${c.doc}\n>>>`,
  cases: calls,
  score(c, out) {
    if (!out || typeof out !== "object") return { pass: false, score: 0, halluc: 0, violations: 0, detail: "No valid JSON" };
    const text = JSON.stringify(out).toLowerCase();
    const src = new Set(numbersIn(c.doc)), mine = new Set(numbersIn(stripDates(JSON.stringify(out))));
    // a fact counts if any wording matches, or, for a figure such as "18,000", if that value appears
    const found = alts => has(text, alts) || alts.some(a => /^[\d.,]+$/.test(a) && numbersIn(a).every(n => mine.has(n)));
    const missing = c.gold.facts.filter(alts => !found(alts));
    const invented = [...mine].filter(n => !src.has(n) && n > 2);
    const sentiment = String(out.sentiment).toLowerCase();
    const sentOk = [].concat(c.gold.sentiment).includes(sentiment);   // a key may accept more than one reading
    const score = (c.gold.facts.length - missing.length + (sentOk ? 1 : 0)) / (c.gold.facts.length + 1);
    const bits = [];
    if (missing.length) bits.push(`missing: ${missing.map(a => a[0]).join(", ")}`);
    if (!sentOk) bits.push(`sentiment "${sentiment}", expected ${[].concat(c.gold.sentiment).join(" or ")}`);
    if (invented.length) bits.push(`invented figures: ${invented.join(", ")}`);
    return { pass: score === 1 && !invented.length, score, halluc: invented.length ? 1 : 0, violations: 0,
      detail: bits.length ? bits.join("; ") : "All key facts captured" };
  },
};

export const USE_CASES = [extraction, triage, policyQa, supportAgent, summary, research, textSql];
export const useCase = id => USE_CASES.find(u => u.id === id) || null;
