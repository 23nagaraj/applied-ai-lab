# Applied AI Architect Lab

Which AI model should do which job in a bank? Seven everyday retail-banking use cases, tested on
models from Anthropic, OpenAI, Google and xAI against an answer key. The lab recommends a model for
each job, a fallback from a different lab, the cost per 1,000 tasks, and what code (not AI) decides.

Horizon Bank is fictional and every test case is synthetic.

| Use case | Shape | Test cases | What's checked |
|---|---|---|---|
| Document extraction | one call | 5 salary certificates | every field, nothing invented |
| Email triage | one call | 10 emails, English and Arabic | category, priority, regulator complaint |
| Policy Q&A | one call | 8 questions, 2 not covered | facts from the policy, no invented numbers |
| Support agent | agent with 6 tools | 8 scenarios | right actions, no rule breaks |
| Case summaries | one call | 4 call transcripts | key facts, sentiment, no invented numbers |
| Multi-agent research | planner, readers, writer | 3 credit files | findings, recommendation, a source for every figure |
| Questions to SQL | one call, code runs it | 8 questions, 1 unanswerable, 1 unsafe | result rows match, read-only only |

## Pages
- `/` results, scorecards and the architecture blueprint
- `/demo.html` live side-by-side run for recording. Rehearsal mode uses simulated models: free, not saved.

## How it decides
For each use case, the pick is the cheapest model within 5 points of the best pass rate that
invented nothing and broke no rules. The fallback is the strongest model from a different lab.

## Files
- `lib/lab/usecases.js`, `research.js`, `textsql.js`: test cases, answer keys and scorers
- `lib/lab/runner.js`: calls each lab's API (tool calling included), plus simulated models for testing
- `lib/lab/router.js`: scorecards and recommendations
- `api/lab-run.js` (owner only, needs LAB_KEY), `api/lab-results.js` (public)

## Run locally
`npm install`, then `bash test/run-local.sh` (simulated models, no API keys needed). Needs Node 22.
