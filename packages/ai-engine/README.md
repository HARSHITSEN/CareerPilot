# @careerpilot/ai-engine (reserved)

The local-AI code ships inside the API rather than in this package:

- `apps/backend/src/ai/` - Ollama client (chat + embeddings, configurable model names) and `prompt-safety.ts`
  (resumes, job descriptions and emails are passed as delimited, untrusted data - never as instructions).
- `apps/backend/src/job-matching/` - the explainable, deterministic match scorer with configurable weights.

This package is kept as a placeholder in case the AI helpers are extracted for reuse later. It has no code today.
