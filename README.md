# Sinkhole

A zero-infrastructure email trap for local development or staging environments. Runs as a Cloudflare Worker with D1 storage and a built-in web UI. Emails are POSTed over HTTP - no SMTP server needed.

Sinkhole ships as an npm package, [`@frontiersh/sinkhole`](https://www.npmjs.com/package/@frontiersh/sinkhole): your repo holds only your Cloudflare config, and updates arrive as one-line Dependabot pull requests.

![Sinkhole's web UI](https://static.frontier.sh/projects/sinkhole/screenshots/screen2.jpeg)

Pair with the [sinkhole-laravel](https://github.com/frontier-sh/sinkhole-laravel) package to capture all outgoing mail from your Laravel app.

## Setup

An installation of Sinkhole is a small repo of its own: `wrangler.jsonc` (your Worker and resource names), a `package.json` that depends on `@frontiersh/sinkhole`, and a Dependabot config. You don't fork this repo.

### 1. Create a GitHub OAuth App

People sign in to Sinkhole with GitHub. Go to [github.com/settings/developers](https://github.com/settings/developers) and create an OAuth App:

- **Authorization callback URL:** `https://sinkhole.<your-workers-subdomain>.workers.dev/auth/github/callback` (use your own Worker name if you rename it)

Note the Client ID and Client Secret.

### 2. Deploy to Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/frontier-sh/sinkhole/tree/main/template)

Click the button. Cloudflare reads the [installation template](template/) and, in one flow:

- creates a private repo on your GitHub account holding just your config,
- asks for the secrets: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `GITHUB_ALLOWED_ORG` (the GitHub organization whose members can sign in),
- auto-provisions the D1 database and R2 bucket,
- sets up Workers Builds so every push to your repo redeploys automatically, and
- deploys the Worker.

<details>
<summary>Prefer the CLI?</summary>

```sh
npx @frontiersh/sinkhole@latest init my-sinkhole
cd my-sinkhole
npm install
npx wrangler login
npm run deploy   # Cloudflare auto-provisions D1 and R2 on first deploy

npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put GITHUB_ALLOWED_ORG     # e.g. your-org
```

Push the folder to a GitHub repo, then connect Workers Builds for auto-deploy: in the dashboard go to **Workers & Pages > sinkhole > Settings > Builds**, click **Connect**, and select your repo (build command `npm run build`, deploy command `npm run deploy`).
</details>

To restrict sign-in to a specific team instead of the whole org:

```sh
npx wrangler secret put GITHUB_ALLOWED_TEAM    # e.g. your-org/your-team
```

### Custom domain (optional)

Add it in the Cloudflare dashboard under **Workers & Pages > sinkhole > Settings > Domains & Routes**, or add a [`routes`](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) entry to your `wrangler.jsonc`. That file is yours; updating Sinkhole never touches it. Update your GitHub OAuth App's callback URL to match.

## Updating

Your installation depends on the `@frontiersh/sinkhole` npm package, which holds all of Sinkhole: the built Worker, its static assets and its D1 migrations. Your repo holds only `wrangler.jsonc` and `package.json`, so there's nothing to merge.

When a new version is published, Dependabot opens a pull request that changes only `package.json` and `package-lock.json`. Merge it however you like (squash is fine). Workers Builds then runs `npm run deploy`, which applies any new D1 migrations and deploys the new version. To update by hand instead, run `npm install @frontiersh/sinkhole@latest` and push.

Every build runs `sinkhole check` first. It compares your `wrangler.jsonc` with what the new version needs (bindings, Durable Object migrations, compatibility date and flags). If something is missing, the build fails before deploying, with the exact entry to add, and your live Worker keeps running the previous version.

### Moving from a fork

Installations made before Sinkhole became a package are forks of this repo, updated by syncing the fork. Switch one over once; after that, updates are the Dependabot pull requests above.

You'll need a local clone of your fork with a clean working tree, Node.js 22 or later, and its config in `wrangler.jsonc` or `wrangler.json`.

1. **Convert it on a branch**, at the root of your clone:

   ```sh
   git checkout -b sinkhole-package
   npx @frontiersh/sinkhole@latest convert
   ```

   This deletes Sinkhole's files (`src/`, `migrations/`, `public/`, `scripts/` and so on), writes a `package.json` that depends on the package, adds the Dependabot config and runs `npm install`. In your `wrangler.jsonc` it changes only `main`, `assets.directory` and `migrations_dir`, which now point into `node_modules/@frontiersh/sinkhole/`, and raises `compatibility_date` if it's older than the package needs. Everything else stays as it was, including comments: worker and resource names, `database_id` and routes. If you'd changed Sinkhole's own code, those changes go with `src/`; they stay in your git history.

2. **Check it.** `npm run build` runs `sinkhole check`, which should say your config is ready. To see which D1 migrations the first deploy will run, use `npx wrangler d1 migrations list DB --remote` (after `npx wrangler login`). D1 tracks applied migrations by file name and the package ships the same files, so only migrations newer than your last sync are listed.

3. **Check your Workers Builds commands.** In the dashboard, under **Workers & Pages > *your worker* > Settings > Builds**, the build command must be `npm run build` and the deploy command `npm run deploy`. Otherwise new migrations won't run and `sinkhole check` is skipped.

4. **Commit, push and merge**:

   ```sh
   git add -A && git commit -m "Install Sinkhole from npm"
   git push -u origin sinkhole-package
   ```

   Open a pull request and merge it; Workers Builds deploys it. If you deploy from your machine instead of Workers Builds, run `npm run deploy` after merging.

5. **Turn on Dependabot.** GitHub leaves Dependabot version updates off on forks: enable them under your repo's **Settings > Advanced Security > Dependabot version updates**. From now on, don't use GitHub's **Sync fork** button, which would merge Sinkhole's source back in.

## Local development

This section is for working on Sinkhole itself, in this repo. To run your own installation locally, use `npm run dev` in it.

```sh
npm install
cp .dev.vars.example .dev.vars   # fill in your values
npm run db:migrate
npm run dev
```

To skip GitHub OAuth during local development, add this to your `.dev.vars`:

```
DISABLE_AUTH=true
```

> **Warning:** Never set `DISABLE_AUTH` in production. It bypasses all authentication.

`npm run typecheck` and `npm test` must pass. The Worker's types (`worker-configuration.d.ts`) are generated from `wrangler.jsonc` and `.dev.vars.example`: run `npm run types` after changing either. The tests cover the `sinkhole` CLI in [`bin/`](bin/), which ships in the package alongside the built Worker, the migrations and the [installation template](template/).

### Releasing (maintainers)

On a branch, run `npm run release -- patch` (or `minor`, `major`, or an exact version such as `0.2.0`), then commit and merge it. Coding agents do this when they finish a branch; see [AGENTS.md](AGENTS.md). This sets the version in `package.json` and pins it in `template/package.json`. When a version that isn't on npm yet lands on `main`, [`.github/workflows/release.yml`](.github/workflows/release.yml) runs the typecheck and tests, publishes the package to npm with provenance, and tags it with a GitHub release whose notes list the merged pull requests. Publishing uses npm trusted publishing or an `NPM_TOKEN` secret. There's no tag to push by hand.

If you add a binding, a Durable Object migration or raise the compatibility date in `wrangler.jsonc`, make the same change in `template/wrangler.jsonc`; a test fails until they match. Installations are told what to add by `sinkhole check`, so mention it in the release notes too.

## Laravel integration

Install the companion package in your Laravel app:

```sh
composer require frontier-sh/sinkhole
```

Add to `config/mail.php`:

```php
'sinkhole' => [
    'transport' => 'sinkhole',
    'endpoint'  => env('SINKHOLE_ENDPOINT'),
    'api_key'   => env('SINKHOLE_API_KEY'),
    'channel'   => env('SINKHOLE_CHANNEL', 'default'),
],
```

Set your staging `.env`:

```env
MAIL_MAILER=sinkhole
SINKHOLE_ENDPOINT=https://your-worker.workers.dev
SINKHOLE_API_KEY=your-api-key
SINKHOLE_CHANNEL=staging
```
