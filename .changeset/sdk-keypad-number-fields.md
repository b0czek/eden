---
"@edenapp/sdk": minor
---

Number fields are entered anew when they get focus: the first key on the on-screen keyboard replaces the value shown, which is selected, and later keys add to it. A tap in the field places the caret, so keys then insert there. This applies to every input that opens the number layout (`type="number"`, or `inputmode="numeric"` or `"decimal"`). A press held while the keyboard opens no longer drags the selected value.
