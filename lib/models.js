// Which models the app offers. A model appears only when its lab's API key is set.
// Model ids and prices change often: confirm each against the lab's own model list and
// pricing page, and override any id with an environment variable (e.g. MODEL_GEMINI_FAST).
//
// price - USD per million tokens {in, out}, used to show the real cost of each test.
const env = process.env;

// Defaults checked against public price lists on 22 Dec 2026 (USD per million tokens, standard
// tier, prompts under 100k tokens). Prices change: re-check each lab's pricing page before launch.
// Gemini 3.8 Flash doubles to 1.50 / 7.50 on 1 Jan 2027.
export const MODELS = [
  { key: "claude-haiku", lab: "Anthropic", label: "Claude Haiku 5.5", provider: "anthropic",
    model: env.MODEL_CLAUDE_HAIKU || "claude-haiku-5-5", price: { in: 0.10, out: 0.50 } },
  { key: "claude-sonnet", lab: "Anthropic", label: "Claude Sonnet 5.5", provider: "anthropic",
    model: env.MODEL_CLAUDE_SONNET || "claude-sonnet-5-5", price: { in: 2, out: 10 } },
  { key: "claude-opus", lab: "Anthropic", label: "Claude Opus 5.5", provider: "anthropic",
    model: env.MODEL_CLAUDE_OPUS || "claude-opus-5-5", price: { in: 4, out: 20 } },
  { key: "gpt-fast", lab: "OpenAI", label: "GPT-6 Luna", provider: "openai",
    model: env.MODEL_GPT_FAST || "gpt-6-luna", price: { in: 0.10, out: 0.50 } },
  { key: "gpt-mid", lab: "OpenAI", label: "GPT-6.2 Sol", provider: "openai",
    model: env.MODEL_GPT_MID || "gpt-6.2-sol", price: { in: 2, out: 10 } },
  { key: "gpt-top", lab: "OpenAI", label: "GPT-6.2 Astra", provider: "openai",
    model: env.MODEL_GPT_TOP || "gpt-6.2-astra", price: { in: 8, out: 40 } },
  { key: "gemini-fast", lab: "Google", label: "Gemini 3.8 Flash", provider: "google",
    model: env.MODEL_GEMINI_FAST || "gemini-3.8-flash", price: { in: 0.75, out: 3.75 } },
  { key: "gemini-top", lab: "Google", label: "Gemini 4 Argon", provider: "google",
    model: env.MODEL_GEMINI_TOP || "gemini-4-argon", price: { in: 4, out: 20 } },
  // Grok 4.7 took 2+ minutes per task in testing; Grok 4.3 is xAI's faster, cheaper model
  { key: "grok", lab: "xAI", label: env.MODEL_GROK_LABEL || "Grok 4.3", provider: "xai",
    model: env.MODEL_GROK || "grok-4.3", price: { in: 1.25, out: 2.5 } },
];

// Optional price overrides without editing code:
// PRICES_JSON='{"claude-haiku":{"in":1,"out":5}}'
try {
  const p = JSON.parse(env.PRICES_JSON || "{}");
  for (const m of MODELS) if (p[m.key]) m.price = p[m.key];
} catch { /* ignore bad JSON */ }

const KEY_ENV = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", google: "GEMINI_API_KEY", xai: "XAI_API_KEY" };

export function enabledModels() {
  return MODELS.filter(m => m.model && (env.MOCK_PROVIDERS === "1" || env[KEY_ENV[m.provider]]));
}
export function apiKeyFor(provider) { return env[KEY_ENV[provider]]; }
export function findModel(key) { return enabledModels().find(m => m.key === key) || null; }

export function publicModel(m) {
  return { key: m.key, lab: m.lab, label: m.label };
}
