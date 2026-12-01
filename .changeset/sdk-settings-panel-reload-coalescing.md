---
"@edenapp/sdk": patch
---

Settings reads a panel or the panel catalog at most once at a time, so a burst of panel invalidations no longer causes a burst of reads, and an older catalog read can no longer replace a newer one.
