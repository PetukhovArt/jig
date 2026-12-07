---
"jig": minor
---

The process adapter gains an optional author side: `author-queue` marks your merge requests the team returned (`jig mr status`), and `jig mr handback <iid>` sends one back for review the team's way and counts the rounds; mr-watching hands back after a pass that addressed every thread, asks the person after the third round, and with `reviewCycle.declineReplies: "draft"` keeps decline and defer replies as drafts (#55)
