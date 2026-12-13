---
name: testing-and-data-guidelines
description: "User's standing rules for the kata: no hardcoded business data, real Mongo in tests, generic logic, meaningful varied tests"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 89825aee-c1c7-44b6-aeae-5b01d19ab235
  modified: 2026-12-12T16:13:08.453Z
---

These apply to every development step:

- Never hardcode business data in the app: users, events, credentials, prices or seat counts. Read it from MongoDB.
- Write generic business logic, never code shaped to pass one specific test.
- Tests use varied inputs, fixtures built at runtime, boundary values and failure cases.
- Test against a real database where it makes sense. Transactions and concurrent bookings run on an isolated replica set (mongodb-memory-server's MongoMemoryReplSet).
- A fixed expected value is fine only when it is an independently calculated outcome.
- Never mock core business logic just to make a test pass.
- Use genuine TDD, clean code and SOLID, without overengineering.

**Why:** Incubyte reviewers inspect the HOW closely and spot test-fitted or copy-pasted code (stated 2026-12-12).
**How to apply:** Check these rules when writing each red test and each green implementation. Related: [[no-auto-commit-tdd-workflow]], [[commit-coauthor-trailer]].
