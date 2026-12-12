# VALOPRAC GitHub releases

Each `docs/releases/vMAJOR.NN.md` file is the English note for one GitHub
Release, published by `.github/workflows/release.yml`.

## Writing a release

- Ship fewer, larger releases. Batch related work into one patch instead of
  releasing every small change.
- Notes are in English, short and factual: one line per user-visible change,
  described by its effect. Do not paste task instructions or name individual
  players; for example, write "Bot movement modelled on professional players".
- First line `# VALOPRAC MAJOR.NN — <title>`, then a date and patch-size line,
  a one-sentence summary and a `## Changes` list.

## Publishing

1. Bump `package.json` to `MAJOR.0.N` (13.01 → `13.0.1`) and `public/release.json`.
2. Add the in-game entry in `src/ui/patchNotesData.ts` (Korean) and
   `src/i18n/patches.en.json` (English).
3. Add `docs/releases/vMAJOR.NN.md`, commit and push to `production` or a
   `claude/` branch.

On that push the workflow releases every version that has notes but no release
yet: it tags the last commit whose `package.json` matches, runs the tests,
typecheck, broker/hosting tests and the bundle build on that commit, packages
the browser + Unreal staging source, appends its SHA-256 and publishes the
release. The newest version is marked latest.

The workflow needs the repository secret `RELEASE_TOKEN`: a fine-grained personal
access token for `ExilQ/valoprac` only, with **Contents** and **Workflows** set to
read and write.

A GitHub Release does not deploy the website.

## History

On 2026-12-06 the 64 small 12.xx releases were consolidated into 12.01–12.12,
and every release was re-published in patch order with `vMAJOR.NN` tags
(`v4.0.0` became `v4.00`, and so on). Each consolidated entry lists the former
numbers it absorbed, and the patch-notes search still finds them. The original
release notes are kept verbatim in [`archive/`](archive/).
