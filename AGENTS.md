# Working in this repository

Read [CONTRIBUTING.md](CONTRIBUTING.md) first ([简体中文](CONTRIBUTING.zh-CN.md)). The rules agents most often miss:

## Issues, pull requests and docs

- A feature to build or a question to settle goes in a GitHub Issue: what, why, how to tell it's done, and the decision once made. Label it `discussion` while it's open for debate.
- There is no `docs/specs/`. Don't write design or plan documents into the repository, and don't add dated progress, status lines ("waiting to merge"), branch names or who-said-what to any file. If a planning skill wants to write a spec file, write it as the Issue's body instead.
- A pull request that finishes an Issue says `Closes #N` in its description.
- Docs in the repository describe what is true now. Change them in the same pull request as the behavior.
- Code comments say why in their own words. Point at background with an Issue or pull request number, or at a doc that describes how things are now (`docs/dev/`, a README), never at a plan or a record of the process.

## Before asking to merge

- Run the checks in CONTRIBUTING ("Before you open a pull request"); `cd app && npm run check` at least, plus `desktop/` checks when it changed.
- Anything visible on screen gets screenshots in the pull request: `node .github/scripts/pr-assets.mjs <N> a.png b.png` prints the markdown to paste.
- New on-screen text is written in both languages, `t("中文", "English")` ([docs/i18n.md](docs/i18n.md)).
- `main` has no required status checks, so `gh pr merge --auto` merges at once. Wait until `gh pr checks <N>` is all green, then merge. Merging changes under `app/` deploys the website.
