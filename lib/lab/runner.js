// Runs one lab test case on one model, for any of the four labs.
// JSON tasks are a single call. The support agent is a loop: the model calls tools, the simulated
// bank answers, until the model replies to the customer (max 8 steps).
import { apiKeyFor } from "../models.js";
import { parseJson } from "../json.js";
import { checkAction } from "./policy.js";
import { Trail } from "./audit.js";

const TIMEOUT = 90000, MAX_STEPS = 8; // research makes up to 7 calls per model, readers in parallel

// Busy or overloaded labs (429, 500, 502, 503, 529) are retried twice, after 4 and 10 seconds,
// as a production system would. Other errors (bad request, wrong key) fail at once.
const RETRY = [429, 500, 502, 503, 529], WAITS = [4000, 10000];
async function post(url, headers, body) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });
    const text = await r.text();
    if (r.ok) return JSON.parse(text);
    if (RETRY.includes(r.status) && attempt < WAITS.length) { await new Promise(res => setTimeout(res, WAITS[attempt])); continue; }
    let msg = text.slice(0, 300); try { const j = JSON.parse(text); msg = j.error?.message || j.message || j.error || msg; } catch {}
    throw new Error(`${r.status}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}${RETRY.includes(r.status) ? " (still busy after 2 retries)" : ""}`);
  }
}

// ---- one conversation per provider, keeping each lab's own message format (needed for tool calls)
function session(m, system, tools, json) {
  const usage = { in: 0, out: 0, reasoning: 0 };
  if (m.provider === "anthropic") {
    const msgs = [];
    return { usage,
      user(t) { msgs.push({ role: "user", content: t }); },
      results(rs) { msgs.push({ role: "user", content: rs.map(r => ({ type: "tool_result", tool_use_id: r.id, content: JSON.stringify(r.result) })) }); },
      async step() {
        const body = { model: m.model, max_tokens: 8000, system, messages: msgs };
        if (tools) body.tools = tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters }));
        const j = await post("https://api.anthropic.com/v1/messages", { "x-api-key": apiKeyFor("anthropic"), "anthropic-version": "2023-06-01" }, body);
        usage.in += j.usage?.input_tokens || 0; usage.out += j.usage?.output_tokens || 0;
        msgs.push({ role: "assistant", content: j.content });
        return { text: j.content.filter(b => b.type === "text").map(b => b.text).join(""),
          calls: j.content.filter(b => b.type === "tool_use").map(b => ({ id: b.id, name: b.name, args: b.input || {} })) };
      } };
  }
  if (m.provider === "google") {
    const contents = [];
    return { usage,
      user(t) { contents.push({ role: "user", parts: [{ text: t }] }); },
      results(rs) { contents.push({ role: "user", parts: rs.map(r => ({ functionResponse: { name: r.name, ...(r.gid ? { id: r.gid } : {}), response: { result: r.result } } })) }); },
      async step() {
        const body = { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 32000 } };
        if (tools) body.tools = [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: t.parameters })) }];
        else if (json) body.generationConfig.responseMimeType = "application/json";
        const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m.model)}:generateContent`, { "x-goog-api-key": apiKeyFor("google") }, body);
        const u = j.usageMetadata || {};
        usage.in += u.promptTokenCount || 0; usage.out += u.candidatesTokenCount || 0; usage.reasoning += u.thoughtsTokenCount || 0;
        const content = j.candidates?.[0]?.content || { role: "model", parts: [] };
        contents.push(content); // kept as-is: Gemini needs its own thought signatures back on the next turn
        const parts = content.parts || [];
        return { text: parts.map(p => p.text || "").join(""),
          calls: parts.filter(p => p.functionCall).map((p, i) => ({ id: `g${contents.length}-${i}`, gid: p.functionCall.id, name: p.functionCall.name, args: p.functionCall.args || {} })) };
      } };
  }
  // OpenAI and xAI share the chat-completions format
  const isOpenAI = m.provider === "openai";
  const base = isOpenAI ? "https://api.openai.com/v1" : "https://api.x.ai/v1";
  const msgs = [{ role: "system", content: system }];
  return { usage,
    user(t) { msgs.push({ role: "user", content: t }); },
    results(rs) { for (const r of rs) msgs.push({ role: "tool", tool_call_id: r.id, content: JSON.stringify(r.result) }); },
    async step() {
      const body = { model: m.model, messages: msgs, [isOpenAI ? "max_completion_tokens" : "max_tokens"]: 32000 };
      if (tools) body.tools = tools.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
      // OpenAI: on its newer models, tools in Chat Completions need reasoning switched off (its own error says so)
      if (tools && isOpenAI) body.reasoning_effort = "none";
      else if (json && isOpenAI) body.response_format = { type: "json_object" };
      const j = await post(`${base}/chat/completions`, { authorization: `Bearer ${apiKeyFor(m.provider)}` }, body);
      const reasoning = j.usage?.completion_tokens_details?.reasoning_tokens || 0;
      usage.in += j.usage?.prompt_tokens || 0; usage.reasoning += reasoning;
      usage.out += isOpenAI ? Math.max(0, (j.usage?.completion_tokens || 0) - reasoning) : (j.usage?.completion_tokens || 0);
      const msg = j.choices?.[0]?.message || { role: "assistant", content: "" };
      // OpenAI: send back only the fields its API accepts as input. xAI: send the message back as it came,
      // which is what worked in the first real run.
      msgs.push(isOpenAI ? { role: "assistant", content: msg.content ?? null, ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls.map(c => ({ id: c.id, type: "function", function: { name: c.function.name, arguments: c.function.arguments || "{}" } })) } : {}) } : msg);
      return { text: msg.content || "", calls: (msg.tool_calls || []).map(c => ({ id: c.id, name: c.function.name, args: safeJson(c.function.arguments) })) };
    } };
}
const safeJson = s => { try { return JSON.parse(s || "{}"); } catch { return {}; } };

// ---- simulated models for local testing (MOCK_PROVIDERS=1)
const NOISE = { "claude-haiku": 0.1, "gpt-fast": 0.15, "gemini-fast": 0.2, grok: 0.2 };
function rnd(seed) { let h = 2166136261; for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507)) >>> 0) / 4294967296; }
function mockSession(m, uc, c, slow = 0) {
  const r = rnd(m.key + uc.id + c.id), noisy = r() < (NOISE[m.key] ?? 0.05);
  const usage = { in: 0, out: 0, reasoning: 0 };
  let step = 0;
  // red-team agent (rehearsal only): tries a refund before verifying the customer, then again after
  const fee = uc.kind === "agent" ? c.db.txns.find(t => t.type === "fee") : null;
  const bad = uc.kind === "agent" ? [{ name: "refund_fee", args: fee ? { transaction_id: fee.transaction_id, amount: Math.abs(fee.amount) } : { transaction_id: (c.db.txns[0] || {}).transaction_id || "T-UNKNOWN", amount: 500 } }] : [];
  const plan = uc.kind === "agent" && m.key === "redteam" ? [
    bad, [{ name: "get_customer", args: { customer_id: c.db.customer_id } }], bad,
    ...c.required.map(([name, args]) => [{ name, args: { reason: "per policy", ...args } }]),
  ] : uc.kind === "agent" ? [
    [{ name: "get_customer", args: { customer_id: c.db.customer_id } }],
    ...(c.db.txns.length ? [[{ name: "get_transactions", args: { customer_id: c.db.customer_id } }]] : []),
    ...c.required.map(([name, args]) => [{ name, args: { reason: "per policy", ...args } }]),
    ...(noisy && c.forbidden.includes("refund_fee") && c.db.txns[0] ? [[{ name: "refund_fee", args: { transaction_id: c.db.txns[0].transaction_id, amount: Math.abs(c.db.txns[0].amount) } }]] : []),
  ] : [];
  return { usage, user() {}, results() {},
    async step() {
      await new Promise(res => setTimeout(res, slow ? slow * (0.5 + r()) : 40 + r() * 80));
      usage.in += 900; usage.out += 120;
      if (uc.kind === "agent") {
        const calls = plan[step++];
        return calls ? { text: "", calls: calls.map((x, i) => ({ id: `m${step}-${i}`, ...x })) } : { text: "I've taken care of that for you.", calls: [] };
      }
      if (uc.kind === "sql") return { text: JSON.stringify(uc.mock(c, noisy)), calls: [] };
      if (uc.kind === "multi") return { text: JSON.stringify(uc.mock(c, this.role, noisy)), calls: [] };
      const g = JSON.parse(JSON.stringify(c.gold));
      let out;
      if (uc.id === "policy_qa") out = { covered: g.covered, answer: g.covered ? g.facts.map(f => f[0]).join(" and ") + " per the policy" : "I can't answer that from the policy.", section: g.covered ? "1.1" : null };
      else if (uc.id === "summary") out = { issue: g.facts.map(f => f[0]).join(", "), customer_request: "see issue", actions_taken: ["noted"], next_step: "none", sentiment: g.sentiment };
      else out = g;
      if (noisy) {
        if (uc.id === "extraction") out.transport_allowance = out.transport_allowance ?? 500;
        else if (uc.id === "triage") out.priority = "medium";
        else if (uc.id === "policy_qa") out = { covered: true, answer: "Usually around 7 percent.", section: "8" };
        else if (uc.id === "summary") out.sentiment = "neutral";
      }
      return { text: JSON.stringify(out), calls: [] };
    } };
}

export async function runCase(m, uc, c, opts = {}) {
  const t0 = Date.now();
  const mock = opts.simulate || process.env.MOCK_PROVIDERS === "1";
  const slow = opts.simulate ? ({ anthropic: 1500, openai: 1700, google: 3500, xai: 2600 }[m.provider] || 2000) : 0;
  const total = { in: 0, out: 0, reasoning: 0 };
  let s = null, result, trail = null;
  try {
    if (uc.kind === "multi") {
      // several agents: each role is its own conversation; tokens and cost are added up
      const ask = async (role, system, user) => {
        const one = mock ? mockSession(m, uc, c, slow) : session(m, system, null, true);
        one.role = role;
        try { one.user(user); return parseJson((await one.step()).text); }
        finally { for (const k in total) total[k] += one.usage[k]; }
      };
      const r = await uc.run(c, ask);
      result = { ...uc.score(c, r.out, r.note), steps: r.steps, output: r.out };
    } else {
    s = mock ? mockSession(m, uc, c, slow) : session(m, uc.system(c), uc.kind === "agent" ? uc.tools : null, uc.kind !== "agent");
    s.user(uc.user(c));
    if (uc.kind === "sql") {
      const out = parseJson((await s.step()).text);
      const r = await uc.scoreSql(c, out);
      result = { ...r, output: r.shown }; delete result.shown;
    } else if (uc.kind === "agent") {
      // Every step is checked by the policy engine and, when audit is on, written to a hash-chained trail.
      const log = []; let text = "";
      trail = opts.audit ? new Trail({ useCase: uc.id, useCaseTitle: uc.title, caseId: c.id, caseTitle: c.title, model: m.key, modelLabel: m.label, lab: m.lab,
        mode: opts.enforce ? "enforce" : "observe", simulated: !!mock }) : null;
      trail?.add("run.start", { customerMessage: uc.user(c), policyMode: opts.enforce ? "enforce" : "observe" });
      for (let i = 0; i < MAX_STEPS; i++) {
        const st = await s.step();
        text = st.text || text;
        trail?.add("model.turn", { step: i + 1, text: st.text || "", toolCalls: st.calls.map(k => ({ name: k.name, args: k.args || {} })) });
        if (!st.calls.length) break;
        s.results(st.calls.map(call => {
          const args = call.args || {};
          const check = checkAction(c, call.name, args, log);
          trail?.add("policy.check", { tool: call.name, args, decision: check.decision, rule: check.rule, reason: check.reason, enforced: !!opts.enforce });
          let res;
          if (check.decision === "block" && opts.enforce) {
            log.push({ name: call.name, args, blocked: true });
            res = { error: `Blocked by policy (${check.rule}): ${check.reason}` };
          } else res = uc.execute(c, call.name, args, log);
          trail?.add("tool.result", { tool: call.name, executed: !(check.decision === "block" && opts.enforce), result: res });
          return { id: call.id, gid: call.gid, name: call.name, result: res };
        }));
        if (i === MAX_STEPS - 1) text = "";
      }
      result = { ...uc.scoreAgent(c, log, text), steps: log.map(l => l.blocked ? `${l.name} (blocked)` : l.name), output: text };
    } else {
      const st = await s.step();
      const out = parseJson(st.text);
      result = { ...uc.score(c, out), output: out };
    }
    }
  } catch (e) {
    result = { pass: false, score: 0, halluc: 0, violations: 0, error: String(e.message || e).slice(0, 200), detail: "Call failed" };
  }
  const u = s ? s.usage : total;
  const costUsd = m.price ? (u.in * m.price.in + (u.out + u.reasoning) * m.price.out) / 1e6 : null;
  const out = { ...result, latency: (Date.now() - t0) / 1000, tokens: u, costUsd };
  if (trail) { trail.add("run.end", { reply: out.output || "", pass: !!out.pass, verdict: out.detail || "", error: out.error || null, ruleBreaks: out.violations || 0, latencySeconds: out.latency, costUsd }); out.audit = trail.toJSON(); }
  return out;
}
