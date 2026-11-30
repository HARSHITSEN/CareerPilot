# @careerpilot/ai-engine (Phase 3)

Not implemented yet. Planned contents:

- Ollama client (chat + embeddings) with configurable model names - no model is hardcoded.
- Prompt templates that treat resumes, job descriptions and web content as **untrusted data**
  (delimited, never executed as instructions) to resist prompt injection.
- Hybrid, explainable job-matching scorer (embeddings + keyword/skill/experience/location/salary),
  with configurable weights.

Kept as a separate package so it can be unit-tested without NestJS.
