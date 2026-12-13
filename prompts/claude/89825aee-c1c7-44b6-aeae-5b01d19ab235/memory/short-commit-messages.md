---
name: short-commit-messages
description: User wants short suggested commit messages (subject line + co-author trailer), not long bodies
metadata:
  type: feedback
---

Suggested commit messages should be short: a conventional-commit subject line, then the co-author trailer ([[commit-coauthor-trailer]]). No long multi-paragraph bodies.

**Why:** On 2026-12-13 the user said "give small commit message, i dont need large commit message" after several long suggested commit bodies.
**How to apply:** Put explanations in the chat reply, not the commit message. Keep `--cleanup=verbatim` and the two blank lines before the trailer.
