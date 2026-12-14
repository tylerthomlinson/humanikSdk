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

Publishing uses npm trusted publishing (OIDC from GitHub Actions), so no long-lived npm token is
stored. Each release has npm provenance attached.

## Where things live

- Source: GitHub `humanikio/humanikSdk`, public (decided 2026-12-11; not created yet).
- Packages: the public npm registry, scope `@humanik`, owned by the npm organization `humanik`
  (to be created after Tyler's npm user is renamed; see spec 9.2 #1). Not GitHub
  Packages: it requires a login even to install a public package.
