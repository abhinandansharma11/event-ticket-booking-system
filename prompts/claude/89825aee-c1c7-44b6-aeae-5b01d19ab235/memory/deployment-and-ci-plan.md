---
name: deployment-and-ci-plan
description: Target deployment (Vercel/Render/Atlas) and when CI/CD gets introduced; env-based config requirements
metadata:
  node_type: memory
  type: project
  originSessionId: 89825aee-c1c7-44b6-aeae-5b01d19ab235
  modified: 2026-12-12T16:39:32.592Z
---

Deployment targets: frontend on Vercel, backend on Render, database on MongoDB Atlas, CI/CD with GitHub Actions.

Timing (decided 2026-12-12):
- The CI workflow comes right after the database/test-infrastructure step. It covers install, lint, typecheck, tests and build.
- CD comes later. Deploys must run only after CI passes.

Requirements throughout: environment-based configuration, production-ready build/start scripts, CORS origin set from env, secrets only in env vars, isolated test databases. No hardcoded URLs, ports, credentials or business data.

**Why:** A live deployment and CI/CD are explicit plus points in Incubyte's evaluation.
**How to apply:** Every config decision must work on Render and Vercel. Keep checking the assignment PDF so no mandatory requirement is missed. Don't build CI/CD before its scheduled step. Related: [[testing-and-data-guidelines]], [[no-auto-commit-tdd-workflow]].
