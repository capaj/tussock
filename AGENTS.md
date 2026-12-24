# Instructions for agents

## Commit and push after every request

As soon as the work on a user's request is complete, commit it and push it, before you end your turn. Do not wait to be told and do not ask first: this is the user's standing instruction.

- One request, one commit. Do not save up several requests, and do not leave finished work uncommitted.
- Commit on the branch that is checked out.
- Several agents may work in this folder at the same time. Stage the files you changed by name, not with `git add -A`, and leave everybody else's changes alone.
- If the push is rejected because the remote has moved on, bring in its commits with `git pull --rebase` and push again. Never force a push.
- If you cannot push (no remote, no access), commit all the same and say in your reply that nothing was pushed, and why.
- A request that changed no files needs no commit.
