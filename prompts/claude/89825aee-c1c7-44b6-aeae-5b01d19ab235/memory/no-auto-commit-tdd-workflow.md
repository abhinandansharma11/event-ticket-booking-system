---
name: no-auto-commit-tdd-workflow
description: User reviews and commits each TDD step; Claude must never commit/push and must stop at red for review
metadata:
  node_type: memory
  type: feedback
  originSessionId: 89825aee-c1c7-44b6-aeae-5b01d19ab235
  modified: 2026-12-12T15:50:51.120Z
---

Never run git commit or git push. Work only on the step named in the prompt, and don't implement future features. Write the failing test, run it, show the red output, and stop so the user can commit the red step before implementation. Suggest commit commands with [[commit-coauthor-trailer]], and explain the key technical decisions.

**Why:** For the Incubyte TDD kata, the commit history must show Red-Green-Refactor, and the user wants to review every stage.
**How to apply:** Every step ends with the files created, the reasoning behind them, and the suggested git commands. Also remind the user not to paste secrets into the chat, because the raw chat history goes into prompts/.
