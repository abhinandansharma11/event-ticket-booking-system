---
name: commit-coauthor-trailer
description: "Exact AI co-author trailer for every suggested commit in the Incubyte kata, taken from the assessment PDF"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 89825aee-c1c7-44b6-aeae-5b01d19ab235
  modified: 2026-12-12T15:52:54.555Z
---

Every suggested commit message must end with exactly:

`Co-authored-by: Claude <AI@users.noreply.github.com>`

preceded by two empty lines. This follows the assessment PDF's template, `Co-authored-by: AI Tool Name <AI@users.noreply.github.com>`, with "Claude" as the tool name.

**Why:** On 2026-12-12 the user corrected an earlier `<noreply@anthropic.com>` version, which I had accepted without checking it against the PDF. They asked me to verify claims against the assignment instead of agreeing when unsure.
**How to apply:** Use this line verbatim. Use `--cleanup=verbatim` so git keeps both empty lines. Whenever the user says "the assignment says X", check the PDF first and say so if it doesn't match. See [[no-auto-commit-tdd-workflow]].
