// Pulls a JSON object out of a model's reply, even if it is wrapped in a code fence or text.
export function parseJson(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try { return JSON.parse(t); } catch {}
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}
