# Prompt versions

| Version | Owner | Why |
| --- | --- | --- |
| v1.0.0 | ops-tools | Initial dispatcher assistant |
| v1.1.0 | ops-tools | Added refusal for injection / cross-tenant |
| v1.2.0 | ops-tools | Require citations; no invented ETAs |

Rollback: set `PROMPT_FILE=apps/api/prompts/assistant.v1.json` and keep git tag `prompts-v1.1.0`.
Evaluate locally: `python apps/tracking/evals/run_eval.py`
