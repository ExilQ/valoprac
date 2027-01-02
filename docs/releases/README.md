# VALOPRAC GitHub releases

Each `docs/releases/vMAJOR.NN.md` file is the English note for one GitHub
Release, published by `.github/workflows/release.yml`.

## When the version goes up

The number goes up when **at least 10 pull requests** have been merged into
`production` since the last version, or when the owner asks for a release. To change
the threshold, change it here and in `AGENTS.md`.

Count them (prints the number of pull requests merged since the last version):

```
git fetch origin production
last=$(git log --first-parent -m -1 --format=%H -G'"version":' origin/production -- package.json)
git rev-list --first-parent --count "$last..origin/production"
```

Merging still deploys every pull request to valoprac.trade straight away. Only the
number, the in-game patch notes and the GitHub Release wait for the batch.

## Pending notes

A pull request whose change users can notice adds `docs/releases/pending/<topic>.md`.
One file per pull request, so parallel work does not conflict:

```
en: Smoke now fades at the same speed on every graphics level.
ko: 연막이 모든 그래픽 단계에서 같은 속도로 걷힙니다.
```

Repeat the two lines for each change. A change users cannot notice needs no file, but
its pull request still counts towards the 10.

## Writing a release

- Ship fewer, larger releases: one version for at least 10 merged pull requests
  (see above), not one version per pull request.
- Notes are in English, short and factual: one line per user-visible change,
  described by its effect. Do not paste task instructions or name individual
  players; for example, write "Bot movement modelled on professional players".
- First line `# VALOPRAC MAJOR.NN — <title>`, then a date and patch-size line,
  a one-sentence summary and a `## Changes` list.

## Publishing

These steps make one release pull request that carries no other work.

1. Bump `package.json` to `MAJOR.0.N` (13.01 → `13.0.1`) and `public/release.json`.
2. Add the in-game entry in `src/ui/patchNotesData.ts` (Korean) and
   `src/i18n/patches.en.json` (English).
3. Add `docs/releases/vMAJOR.NN.md`. Steps 2 and 3 cover every file in
   `docs/releases/pending/`; delete those files.
4. Run `pnpm build`, commit the regenerated validation JSON, and have the owner merge
   the pull request into `production`.

On that push the workflow releases every version that has notes but no release
yet: it tags the last commit whose `package.json` matches, runs the tests,
typecheck, broker/hosting tests and the bundle build on that commit, packages
the browser + Unreal staging source, appends its SHA-256 and publishes the
release. The newest version is marked latest.

The workflow needs the repository secret `RELEASE_TOKEN`: a fine-grained personal
access token for `ExilQ/valoprac` only, with **Contents** and **Workflows** set to
read and write.

Releases come only from `production`, the branch GitHub Actions (CI job
`deploy`) deploys to valoprac.trade, so a release is the commit the site deployed for
that version. Later merges go live under the same number until the next release. A
release is finished when CI passes and https://valoprac.trade/release.json shows
the new version.

## History

On 2026-12-06 the 64 small 12.xx releases were consolidated into 12.01–12.12,
and every release was re-published in patch order with `vMAJOR.NN` tags
(`v4.0.0` became `v4.00`, and so on). Each consolidated entry lists the former
numbers it absorbed, and the patch-notes search still finds them. The original
release notes are kept verbatim in [`archive/`](archive/).
