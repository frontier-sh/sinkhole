# Working on Sinkhole

Sinkhole is published to npm as `@frontiersh/sinkhole`. Installations depend on
that package and get updates as Dependabot pull requests, so a change only
reaches them once it's released. See the README's "Updating" section for how
installations work.

## Before finishing a branch: release it

As the last step before a branch is merged (opening or updating its pull
request, or when asked to wrap up, ship or close the branch):

1. Rebase on the latest `origin/main`.
2. Run `npm run release -- <level>`:
   - `patch`: bug fixes, copy and styling tweaks, internal refactors.
   - `minor`: new features, settings, API fields or D1 migrations, and any
     change that needs installations to edit their `wrangler.jsonc` (a new
     binding, a newer `compatibility_date` or flag, a Durable Object
     migration).
   - `major`: only when the user asks for it.
3. Commit `package.json`, `package-lock.json` and `template/package.json`
   together, e.g. `Release 0.3.0`.

Skip it when the branch changes nothing that ships in the package: only the
README, tests, `scripts/seed-emails.mjs`, `.github/` or `.rivets/`. The package
contains `dist/` (built from `src/` and `public/`), `migrations/`, `bin/` and
`template/`.

The script bumps the version on `origin/main`, so re-running it (after a
rebase, or to change the level) never bumps twice. If another branch released
first, the version files conflict on rebase: take `main`'s versions and run
the script again.

Merging to `main` does the rest: `.github/workflows/release.yml` publishes any
version that isn't on npm yet, then tags it and creates the GitHub release.
Never tag or `npm publish` by hand.

## Changing the Worker's config

A binding, Durable Object migration, `compatibility_date` or compatibility flag
added to `wrangler.jsonc` must be added to `template/wrangler.jsonc` too
(`test/cli.test.mjs` fails until they match). Then run `npm run types` to
regenerate `worker-configuration.d.ts`; `npm run typecheck` fails while it's
stale. A new required secret goes in `.dev.vars.example` (uncommented, so it's
typed and the Deploy button asks for it); an optional one goes there commented
out and in `src/bindings.ts`. Installations are told what to
add by `sinkhole check` when they update; spell out the change in the pull
request description, since it becomes the release notes.

The Worker is bundled into a single `dist/index.js` (`vite.config.ts` sets
`ssr.noExternal`), because installations run it from the package without
Sinkhole's dependencies installed. Keep it that way: the only import left in it
should be `cloudflare:workers`.

## Checks

`npm run typecheck` and `npm test` must pass.
