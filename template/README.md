# Sinkhole

This repo deploys [Sinkhole](https://github.com/frontier-sh/sinkhole), a zero-infrastructure email trap for development and staging, to Cloudflare Workers.

Sinkhole comes from the [`@frontiersh/sinkhole`](https://www.npmjs.com/package/@frontiersh/sinkhole) npm package. This repo only holds your configuration:

| File | What it's for |
|------|---------------|
| `wrangler.jsonc` | Your Worker's name, D1 database, R2 bucket and routes. Yours to edit. |
| `package.json` | Which Sinkhole version you run. |
| `.github/dependabot.yml` | Opens a pull request when a new Sinkhole version ships. |

Secrets (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_ALLOWED_ORG` and optionally `GITHUB_ALLOWED_TEAM`) live on the Worker, not in this repo: set them with `npx wrangler secret put <NAME>`.

## Updating Sinkhole

Dependabot opens a pull request when a new version is published. It changes only `package.json` and `package-lock.json`, so merge it however you like. Workers Builds redeploys, and `npm run deploy` applies any new database migrations first.

To update by hand instead:

```sh
npm install @frontiersh/sinkhole@latest
git commit -am "Update Sinkhole" && git push
```

Every build runs `sinkhole check` first. If a new version needs a binding or setting that `wrangler.jsonc` doesn't have, the build stops before deploying and says exactly what to add. Your live Worker keeps running the previous version until you add it.

## Local development

```sh
npm install
cp .dev.vars.example .dev.vars   # set DISABLE_AUTH=true to skip GitHub sign-in locally
npm run dev
```

## Setup, configuration and the Laravel integration

See [Sinkhole's README](https://github.com/frontier-sh/sinkhole#readme).
