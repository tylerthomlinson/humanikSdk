# Releasing

## Versions

Semver per package:

| Change | Bump |
| --- | --- |
| A fix that changes no public name or shape | patch |
| Something new that does not break existing code | minor |
| A renamed or removed export, a changed type or return shape, a changed wire format between `@humanikio/sdk/server` and `@humanikio/react` | major (for both packages) |

The first published version is `0.1.0`. Before `1.0.0` a minor may break things; `1.0.0` comes
after TradeStep StepBot runs on the packages in production.

## Changesets

Every PR that changes what a customer sees adds a changeset:

```bash
npx changeset          # pick the packages and the bump, write one line for the changelog
```

At release time Changesets bumps the versions and writes each `CHANGELOG.md`. A changeset that
touches the handler's routes bumps `@humanikio/react` too.

## GitHub workflows

| Workflow | Runs on | Does |
| --- | --- | --- |
| `ci.yml` | every PR and push to `main` | install, typecheck, unit and contract tests, build, `publint`, `attw`, on Node 20 and 22 |
| `release.yml` | push to `main` | Changesets opens or updates a "Version packages" PR. Merging that PR publishes the bumped packages to npm |

Publishing uses an npm token in the repo secret `NPM_TOKEN` (a granular automation token for
the `@humanikio` scope, publish-only): the repo is user-owned, and npm trusted publishing (OIDC)
pairs only with org-owned repos. If the repo ever moves to an org, switch `release.yml` to
`id-token: write` + OIDC and the token goes away, with npm provenance on every release.

The "Version Packages" PR is opened with a fine-grained PAT in the secret `CHANGESETS_TOKEN`
(repo access: this repo; Contents and Pull requests, read and write): a GITHUB_TOKEN on a
user-owned repo is not permitted to create pull requests. The PR runs `npm run version-packages`:
`changeset version`, then the package-lock refreshed to the new versions (`npm ci` in the publish
job needs the two to agree).

Until that secret exists, version by hand: on a branch, `npm run version-packages`, commit with a
message that contains "version packages", PR, merge. The publish job runs on that commit. 0.1.0
and 0.2.0 went out this way: the action's `version` input read `true`, which runs the shell
command `true` (fixed 2026-12-19).

## Every place to update

A release is not done until each of these is right. Go through the list on every version.

| Place | What changes | When |
| --- | --- | --- |
| `docs/specs/*.md` here | The shape and the reason | First, before the code |
| `packages/*/README.md` (shown on npm), `packages/sdk/src/server/README.md` | Options, returns, codes | A public name or option changed |
| `.changeset/*.md` | One entry, both packages when the handler's routes changed | Every change a customer sees |
| `CLAUDE.md` here | The list of specs | A new spec |
| The public API reference: `humachat.yaml`, `namespaces.yaml` | The route the SDK calls. **It must be public before the SDK uses it** | A new route or field |
| The public pages, docs.humanik.io `/docs/sdks/*` | `index`, `client`, `route-handler`, `react`, `embedded-humas`, `groups`, `namespaces`, `data-hooks`: the page of what changed, its error table, and the version it needs | Every change a customer sees |
| `examples/*` | Package versions, and code that used an old name | A breaking change |

Do not write a current version number in prose: it goes out of date. The npm badge in `README.md`
shows it. "Needs 0.10.0 or later" is fine, because it stays true.

Humanik's own list (the private docs and the apps that run on the packages) is in hos-api
`docs/humanikDocs/sdk.md`, *Every place to update on a release*.

## Where things live

- Source: GitHub [`tylerthomlinson/humanikSdk`](https://github.com/tylerthomlinson/humanikSdk),
  public, MIT (created 2026-12-15; in push-notes.yaml).
- Packages: the public npm registry, scope `@humanikio`, owned by the npm organization `humanikio` (created 2026-12-16;
  see spec 9.2 #1). Not GitHub
  Packages: it requires a login even to install a public package.
