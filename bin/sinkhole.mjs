#!/usr/bin/env node
// The `sinkhole` command, installed with the @frontiersh/sinkhole package.
//
//   sinkhole init      Create a new Sinkhole installation in a folder.
//   sinkhole check     Check wrangler.jsonc has everything this Sinkhole version needs.
//   sinkhole convert   Turn a fork of the Sinkhole repo into an installation
//                      that installs Sinkhole from npm.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  PACKAGE_NAME,
  checkConfig,
  convertInstallation,
  findWranglerConfig,
  initInstallation,
  packageVersion,
  parseJsonc,
} from './lib.mjs';

const USAGE = `sinkhole ${packageVersion()}

Usage:
  sinkhole init [dir]   Create a new Sinkhole installation (default: the current
                        folder): npx ${PACKAGE_NAME}@latest init my-sinkhole
  sinkhole check        Check wrangler.jsonc has every binding and setting this
                        version of Sinkhole needs. Runs before each build and deploy.
  sinkhole convert      Convert a fork of the Sinkhole repo into an installation
                        that installs Sinkhole as an npm package. Run it at the
                        repo root, on a branch: npx ${PACKAGE_NAME}@latest convert
`;

function check() {
  const root = process.cwd();
  const file = findWranglerConfig(root);
  if (!file) fail('No wrangler.jsonc found in this folder.');
  if (file.endsWith('.toml')) {
    console.warn('sinkhole check: wrangler.toml isn\'t checked; switch to wrangler.jsonc to have it checked.');
    return;
  }
  const problems = checkConfig(parseJsonc(fs.readFileSync(file, 'utf8')), root);
  if (problems.length === 0) {
    console.log(`sinkhole check: ${path.basename(file)} is ready for Sinkhole ${packageVersion()}.`);
    return;
  }
  console.error(`sinkhole check: ${path.basename(file)} needs changes for Sinkhole ${packageVersion()}:\n`);
  for (const problem of problems) console.error(`  - ${problem}\n`);
  process.exit(1);
}

function init(args) {
  const dir = args.find((a) => !a.startsWith('-')) ?? '.';
  try {
    initInstallation(dir);
  } catch (err) {
    fail(err.message);
  }
  const cd = dir === '.' ? '' : `cd ${dir}\n  `;
  console.log(`Created a Sinkhole ${packageVersion()} installation in ${path.resolve(dir)}.

Next:
  ${cd}npm install
  cp .dev.vars.example .dev.vars  # set DISABLE_AUTH=true to skip GitHub login locally
  npm run dev                     # local, at http://localhost:8787
  npx wrangler login && npm run deploy

Rename the Worker or its resources in wrangler.jsonc first if you like, and set
the GitHub OAuth secrets (see the README). Push the folder to GitHub and connect
it to Workers Builds to deploy on every push; then Dependabot keeps Sinkhole up
to date.`);
}

function convert(args) {
  const root = process.cwd();
  const force = args.includes('--force');
  const install = !args.includes('--no-install');

  let dirty = '';
  try {
    dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  } catch {
    if (!force) fail('This isn\'t a git repository. Pass --force to convert it anyway.');
  }
  if (dirty.trim() && !force) {
    fail('Your working tree has uncommitted changes. Commit or stash them first (or pass --force).');
  }
  if (!fs.existsSync(path.join(root, 'src', 'index.ts')) && !force) {
    fail('This doesn\'t look like a copy of Sinkhole (no src/index.ts). Pass --force to convert it anyway.');
  }

  let result;
  try {
    result = convertInstallation(root);
  } catch (err) {
    fail(err.message);
  }

  console.log(`Converted to ${PACKAGE_NAME}@${packageVersion()}.\n`);
  console.log('Removed (now provided by the package):');
  for (const rel of result.removed) console.log(`  ${rel}`);
  console.log('\nWrote:');
  for (const rel of result.written) console.log(`  ${rel}`);
  console.log('\nYour wrangler config keeps its names, IDs, vars and routes; only "main",');
  console.log('"assets.directory" and "migrations_dir" now point into the package.');
  if (result.compatibilityDate) {
    const { from, to } = result.compatibilityDate;
    console.log(`"compatibility_date" is raised from ${from} to ${to}, which this version needs.`);
  }

  if (result.problems.length) {
    console.log('\nStill to fix in your wrangler config (`npx sinkhole check` re-checks):');
    for (const problem of result.problems) console.log(`  - ${problem}`);
  }

  if (install) {
    console.log('\nInstalling...');
    execFileSync('npm', ['install'], { cwd: root, stdio: 'inherit' });
  }

  console.log(`
Next:
  git add -A && git commit -m "Install Sinkhole from npm"
  git push   # Workers Builds redeploys; already-applied D1 migrations are skipped

From now on, updates arrive as Dependabot pull requests that bump ${PACKAGE_NAME}.
If your repo is a GitHub fork, turn on Dependabot version updates in its
settings (forks have them off by default), and stop using "Sync fork": it would
merge Sinkhole's source back in.`);
}

function fail(message) {
  console.error(`sinkhole: ${message}`);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
switch (command) {
  case 'init':
    init(args);
    break;
  case 'check':
    check();
    break;
  case 'convert':
    convert(args);
    break;
  case '--version':
  case '-v':
    console.log(packageVersion());
    break;
  default:
    console.log(USAGE);
    if (command && command !== 'help' && command !== '--help' && command !== '-h') process.exit(1);
}
