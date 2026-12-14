# Development Guide

Guide for contributors and maintainers of Better DB (`@btst/*`).

## Architecture

Better DB is a **thin wrapper** around Better Auth's database layer. This allows us to:

- Reuse battle-tested adapter implementations
- Stay syncable with upstream updates
- Provide a focused, database-only API

### Package Structure

```
packages/btst/
├── db/                   # @btst/db — defineDb() DSL, types, plugin system
├── cli/                  # @btst/cli — schema generation CLI
├── adapter-drizzle/      # @btst/adapter-drizzle — vendored + wrapped
├── adapter-kysely/       # @btst/adapter-kysely — vendored + wrapped
├── adapter-memory/       # @btst/adapter-memory — vendored + wrapped
├── adapter-mongodb/      # @btst/adapter-mongodb — vendored + wrapped
├── adapter-prisma/       # @btst/adapter-prisma — vendored + wrapped
├── plugins/              # @btst/plugins — reusable table definitions
├── DEVELOPMENT.md        # this file
└── README.md             # shared README (copied to each package on release)
```

### What We Add

- `defineDb()` DSL for schema definition
- Plugin system compatible with Better Auth
- CLI wrapper that filters auth tables
- Type utilities for better DX

The adapter implementations come from the synced Better Auth workspace.

## Development Setup

```bash
# Install dependencies
pnpm install

# Build @btst packages (builds all dependencies automatically)
pnpm turbo build --filter="./packages/btst/*"

# Run tests
pnpm turbo test --filter="./packages/btst/*"
```

> **Note:** Some e2e CLI tests require live Postgres and MySQL connections.
> These only run fully in CI. See [Testing](#testing) for details.

## Key Principles

### Adapter wrappers

Keep Better DB helpers in the wrapper entry points. Use the sync script for
the five standalone adapter implementations and the CLI generators. Changes to
generated files belong in their source packages so the next sync preserves them.

### Version Alignment

- `@btst/*@3.0.2-beta.0` tracks `better-auth@1.7.30` (see [migration guide](MIGRATION-3.md))
- Minor `@btst` bump = minor `better-auth` bump (1.4→1.5 maps to 2.0→2.1)
- Patch `@btst` cohort bump = patch `better-auth` bump only. The standalone
  `@btst/cli` may receive a CLI-only patch when database and adapter packages
  are unchanged; use the dedicated release flow below.
- Pin `better-auth`, `@better-auth/core`, and `@better-auth/utils` peers to the
  exact versions in the synced Better Auth release. Better Auth patch releases
  can change shared adapter types, so broad peer ranges can produce duplicate,
  incompatible type universes in consumers.
- Import from Better Auth internally: `import ... from "better-auth/..."`

## Making Changes

### Core (`packages/btst/db/`)

- DSL, types, plugin system
- Ensure compatibility with Better Auth schema format
- Update exports in `src/index.ts`

### Adapters (`packages/btst/adapter-*/`)

Each `src/index.ts` exports the synced adapter and its Better DB helper.
The helper supplies the schema and preserves the caller's database settings.

### CLI (`packages/btst/cli/`)

- Wraps Better Auth CLI generators
- Filters auth domain models out of generated schemas
- Key files:
  - `src/commands/generate.ts` — schema generation command
  - `src/commands/migrate.ts` — migration wrapper
  - `src/generators/index.ts` — generator registry (custom; not synced)
  - `src/generators/drizzle.ts` — synced from upstream
  - `src/generators/prisma.ts` — synced from upstream
  - `src/generators/kysely.ts` — synced from upstream

### Plugins (`packages/btst/plugins/`)

- Add reusable table definitions
- Follow Better Auth plugin schema format
- Update exports in `src/index.ts`

## Upstream Sync

The `scripts/sync-upstream.ts` script copies specific files from upstream into `@btst` packages.
For the full step-by-step runbook, see [WEEKLY-SYNC-UPSTREAM.md](../../WEEKLY-SYNC-UPSTREAM.md).

### Running the Sync

The complete fork source tree is synced to the stable upstream tag `v1.7.30`.
The script vendors files from that local source tree. BTST development dependencies
use the workspace Auth/core packages at `1.7.30` and the utils `0.5.2` catalog entry,
matching the exact published peer versions used by consumers.

```bash
pnpm --filter @btst/cli exec tsx ../../../scripts/sync-upstream.ts
```

The fork’s memory adapter source retains BTST’s timestamp equality patch for
isolated transaction snapshots. Sync copies that fix into the BTST adapter; the
existing regression test covers this behavior.

The script validates all source paths and copies the files with a generated
header. Imports use the matching published Core exports, including
`@better-auth/core/utils/string` in the Kysely adapter and CLI generators.

### `pnpm-workspace.yaml` Catalog

After merging upstream, check that the catalog still includes everything `@btst` packages need.
Upstream sometimes removes catalog entries when they switch build tools. Currently required in the
default catalog that upstream may not include:

- `unbuild` — `@btst` packages use `unbuild` (upstream switched to `tsdown` in v1.5.x)
- `vitest` — listed separately in `catalogs.vitest` by upstream, but `@btst` packages reference the default `catalog:`

If `pnpm install` fails with `ERR_PNPM_CATALOG_ENTRY_NOT_FOUND_FOR_SPEC`, add the missing entry
back to the `catalog:` block in `pnpm-workspace.yaml`.

## Testing

### Test Coverage

- **Unit:** Field builder, schema transformation, plugin composition (`@btst/db`)
- **Integration (local):** CLI generation with SQLite, adapter functionality, field types (`@btst/cli`)
- **E2E (CI only):** CLI generation + migrations with live Postgres and MySQL (`@btst/cli`)
- **Compatibility:** Memory adapter, re-exports (`@btst/adapter-memory`)

### Local Testing

```bash
# All @btst tests (e2e tests will fail without databases — that is expected)
pnpm turbo test --filter="./packages/btst/*"

# Specific packages
pnpm turbo test --filter="@btst/db"
pnpm turbo test --filter="@btst/cli"
pnpm turbo test --filter="@btst/adapter-memory"

# Update snapshots after upstream sync changes generator output
cd packages/btst/cli && pnpm vitest run -u
```

### CI Tests (full suite)

CI (`btst-ci.yml`) runs on every PR touching `packages/btst/**` or `scripts/sync-upstream.ts`.
It provides live Postgres (port 5433) and MySQL (port 3307) for the e2e tests:

```bash
# CI equivalent (requires live databases)
pnpm turbo build --filter="./packages/btst/*"
DATABASE_URL_POSTGRES=postgresql://user:password@localhost:5433/better_auth \
DATABASE_URL_MYSQL=mysql://user:password@localhost:3307/better_auth \
pnpm turbo test --continue --filter="./packages/btst/*"
```

### What Passes Locally vs CI Only

| Test file | Local | CI |
|-----------|-------|----|
| `@btst/db` unit tests | ✅ | ✅ |
| `@btst/adapter-memory` tests | ✅ | ✅ |
| `@btst/cli` schema-conversion.test.ts | ✅ | ✅ |
| `@btst/cli` generate-all-orms.test.ts | ✅ (SQLite) | ✅ (all DBs) |
| `@btst/cli` adapter-upgrade.test.ts | PostgreSQL required for JSON arrays | ✅ |
| `@btst/cli` e2e-cli.test.ts | ❌ (no DB) | ✅ |

## Release Process

### Automated Release (Recommended)

**Prerequisites:** `NPM_TOKEN` in GitHub repository secrets.

1. Bump versions (all 8 packages together):
   ```bash
   # Edit each packages/btst/*/package.json:
   # "version": "2.1.0" (or next version)
   # peerDependencies: "better-auth": "1.6.16"
   # peerDependencies: "@better-auth/utils": "0.4.1"
   ```

2. Commit, push, and tag:
   ```bash
   git add packages/btst/*/package.json
   git commit -m "chore: bump @btst to v2.1.0"
   git push
   git tag btst-v2.1.0
   git push origin btst-v2.1.0
   ```

3. Create a GitHub Release from the `btst-v2.1.0` tag in the GitHub UI.

The `better-db-release.yml` workflow automatically:
- Builds all packages
- Copies README to each package
- Publishes to npm with the correct tag

**Tag → npm tag mapping:**
- `btst-v2.1.0` → `latest`
- `btst-v2.1.0-beta.1` → `beta`
- Supported: `alpha`, `beta`, `rc`, `canary`, `next`

### CLI-only Patch Release

When only `@btst/cli` changes, leave the database, plugin, and adapter package
versions unchanged. Tag the CLI version with the dedicated prefix, then dispatch
the existing trusted-publishing workflow with the `cli` scope:

```bash
git tag btst-cli-v2.2.4
git push origin btst-cli-v2.2.4
gh workflow run better-db-release.yml \
  -f release_tag=btst-cli-v2.2.4 \
  -f release_scope=cli
```

The CLI release plan rejects the cohort `btst-v*` prefix and any manifest other
than `@btst/cli`. The workflow builds dependencies as needed but packs and
publishes only `packages/btst/cli`.

### Manual Release

```bash
pnpm turbo build --filter="./packages/btst/*"

cd packages/btst/db && pnpm publish --access public --tag latest
cd packages/btst/cli && pnpm publish --access public --tag latest
cd packages/btst/plugins && pnpm publish --access public --tag latest
cd packages/btst/adapter-drizzle && pnpm publish --access public --tag latest
cd packages/btst/adapter-kysely && pnpm publish --access public --tag latest
cd packages/btst/adapter-memory && pnpm publish --access public --tag latest
cd packages/btst/adapter-mongodb && pnpm publish --access public --tag latest
cd packages/btst/adapter-prisma && pnpm publish --access public --tag latest
```

### Pre-Release Checklist

- [ ] For cohort releases, all `@btst` package versions bumped consistently
- [ ] For CLI-only releases, only `@btst/cli` version bumped
- [ ] `peerDependencies` version ranges updated
- [ ] `pnpm turbo build --filter="./packages/btst/*"` succeeds with no errors
- [ ] Local tests pass (`pnpm turbo test --filter="./packages/btst/*"`)
- [ ] Snapshot tests updated if generator output changed
- [ ] PR merged to `main`
- [ ] Git tag pushed

## README Management

All `@btst/*` packages share `packages/btst/README.md`:

- During release, the workflow copies it to each package directory
- Each `package.json` includes `"README.md"` in the `files` array
- Single source of truth for documentation

## Common Issues

| Issue | Cause | Solution |
|-------|-------|----------|
| `pnpm install` fails with `CATALOG_ENTRY_NOT_FOUND` | Upstream removed an entry from `pnpm-workspace.yaml` catalog | Add the missing entry (`unbuild`, `vitest`) back to the `catalog:` block |
| Build fails: `X is not exported by "kysely.ts"` | Upstream renamed a generator function | Update `src/generators/index.ts` to use the new name |
| Sync script fails: `Source directory not found` | Upstream restructured a package (e.g. moved kysely adapter) | Update the `from` path in `COPY_CONFIGS` in `scripts/sync-upstream.ts` |
| Snapshot test failures after sync | Generator output changed upstream | Run `cd packages/btst/cli && pnpm vitest run -u` to update snapshots |
| E2E tests fail locally | No live Postgres/MySQL | Expected; only runs fully in CI |

## Contributing

1. Follow wrapper pattern — don't duplicate logic
2. Test with `pnpm turbo test --filter="./packages/btst/*"` before pushing
3. Keep diffs small for easy syncing
4. Add integration tests for new features
5. Update this doc and `WEEKLY-SYNC-UPSTREAM.md` when the sync process changes
