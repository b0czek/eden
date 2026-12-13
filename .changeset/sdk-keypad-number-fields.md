---
"@edenapp/sdk": minor
---

Number fields select their value when they get focus, so the first key replaces it, as on a calculator. A tap in the field places the caret. This applies to inputs with `inputmode="numeric"` or `"decimal"`; the on-screen keyboard cannot replace the selected value of a `type="number"` input. A press held while the keyboard opens no longer drags the selected value.
