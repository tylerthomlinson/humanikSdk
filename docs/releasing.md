# Releasing

## Versions

Semver per package:

| Change | Bump |
| --- | --- |
| A fix that changes no public name or shape | patch |
| Something new that does not break existing code | minor |
| A renamed or removed export, a changed type or return shape, a changed wire format between `@humanik/sdk/server` and `@humanik/react` | major (for both packages) |

The first published version is `0.1.0`. Before `1.0.0` a minor may break things; `1.0.0` comes
after TradeStep StepBot runs on the packages in production.

## Changesets

Every PR that changes what a customer sees adds a changeset:

```bash
npx changeset          # pick the packages and the bump, write one line for the changelog
```

At release time Changesets bumps the versions and writes each `CHANGELOG.md`. A changeset that
touches the handler's routes bumps `@humanik/react` too.

## GitHub workflows

| Workflow | Runs on | Does |
| --- | --- | --- |
| `ci.yml` | every PR and push to `main` | install, typecheck, unit and contract tests, build, `publint`, `attw`, on Node 20 and 22 |
| `release.yml` | push to `main` | Changesets opens or updates a "Version packages" PR. Merging that PR publishes the bumped packages to npm |

Publishing uses an npm token in the repo secret `NPM_TOKEN` (a granular automation token for
the `@humanik` scope, publish-only): the repo is user-owned, and npm trusted publishing (OIDC)
pairs only with org-owned repos. If the repo ever moves to an org, switch `release.yml` to
`id-token: write` + OIDC and the token goes away, with npm provenance on every release.

The "Version Packages" PR is opened with a fine-grained PAT in the secret `CHANGESETS_TOKEN`
(repo access: this repo; Contents and Pull requests, read and write): a GITHUB_TOKEN on a
user-owned repo is not permitted to create pull requests.

## Where things live

- Source: GitHub [`tylerthomlinson/humanikSdk`](https://github.com/tylerthomlinson/humanikSdk),
  public, MIT (created 2026-12-15; in push-notes.yaml).
- Packages: the public npm registry, scope `@humanik`, owned by the npm organization `humanik`
  (to be created after Tyler's npm user is renamed; see spec 9.2 #1). Not GitHub
  Packages: it requires a login even to install a public package.
