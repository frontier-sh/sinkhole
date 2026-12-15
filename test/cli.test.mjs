import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  INSTALL_PATHS,
  LEGACY_PATHS,
  PACKAGE_NAME,
  checkConfig,
  convertInstallation,
  initInstallation,
  packageVersion,
  parseJsonc,
  raiseCompatibilityDateText,
  rewriteConfigText,
  templateConfig,
} from '../bin/lib.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('parseJsonc handles comments, trailing commas and comment-like strings', () => {
  const parsed = parseJsonc(`{
    // line comment
    "url": "https://example.com/*not a comment*/", /* block */
    "list": [1, 2,],
  }`);
  assert.deepEqual(parsed, { url: 'https://example.com/*not a comment*/', list: [1, 2] });
});

test('the template passes its own check', () => {
  assert.deepEqual(checkConfig(templateConfig(), '/install'), []);
});

test("the template needs the same bindings and settings as Sinkhole's own config", () => {
  // Adding a binding to wrangler.jsonc without adding it to the template would
  // ship a Sinkhole that installations can't run; this keeps them together.
  const own = parseJsonc(read('wrangler.jsonc'));
  const asInstalled = {
    ...own,
    main: INSTALL_PATHS.main,
    assets: { ...own.assets, directory: INSTALL_PATHS.assets },
    d1_databases: own.d1_databases.map((d) =>
      d.binding === 'DB' ? { ...d, migrations_dir: INSTALL_PATHS.migrations } : d,
    ),
  };
  assert.deepEqual(checkConfig(asInstalled, '/install'), []);
  assert.deepEqual(checkConfig(templateConfig(), '/install', own), []);
  assert.equal(templateConfig().compatibility_date, own.compatibility_date);
});

test('the template depends on the version being published', () => {
  const pkg = JSON.parse(read('template/package.json'));
  assert.equal(pkg.dependencies[PACKAGE_NAME], packageVersion());
});

test('the package ships what the template points at', () => {
  const { files } = JSON.parse(read('package.json'));
  for (const target of Object.values(INSTALL_PATHS)) {
    const rel = target.slice(`node_modules/${PACKAGE_NAME}/`.length);
    assert.ok(files.includes(rel), `package.json "files" includes ${rel}`);
  }
});

test('the built Worker is self-contained', { skip: !fs.existsSync(path.join(ROOT, 'dist/index.js')) && 'not built' }, () => {
  // Installations run dist/index.js from the package without Sinkhole's
  // dependencies installed, so it may import only what the runtime provides.
  const imports = [...read('dist/index.js').matchAll(/^import\b[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.deepEqual(imports.filter((m) => !m.startsWith('cloudflare:')), []);
});

test('check reports renamed resources as fine, but missing bindings and old settings', () => {
  const config = templateConfig();
  config.name = 'acme-sinkhole';
  config.d1_databases[0].database_name = 'acme-db';
  config.d1_databases[0].database_id = '00000000-0000-0000-0000-000000000000';
  config.r2_buckets[0].bucket_name = 'acme-attachments';
  config.routes = [{ pattern: 'mail.acme.dev', custom_domain: true }];
  assert.deepEqual(checkConfig(config, '/install'), []);

  config.r2_buckets = [];
  config.migrations = [];
  config.compatibility_date = '2024-01-01';
  const problems = checkConfig(config, '/install');
  assert.equal(problems.length, 3);
  assert.match(problems.join('\n'), /compatibility_date/);
  assert.match(problems.join('\n'), /"r2_buckets"[\s\S]*"binding": "ATTACHMENTS"/);
  assert.match(problems.join('\n'), /Durable Object migration[\s\S]*"tag": "v1"/);
});

test('check reports a missing Durable Object binding', () => {
  const config = templateConfig();
  delete config.durable_objects;
  const problems = checkConfig(config, '/install');
  assert.equal(problems.length, 1);
  assert.match(problems[0], /durable_objects\.bindings[\s\S]*"name": "REALTIME"/);
});

test('check accepts equivalent paths and rejects paths outside the package', () => {
  const config = templateConfig();
  config.main = `./${INSTALL_PATHS.main}`;
  assert.deepEqual(checkConfig(config, '/install'), []);
  config.main = './dist/index.js';
  config.assets.directory = './dist/assets';
  config.d1_databases[0].migrations_dir = 'migrations';
  assert.equal(checkConfig(config, '/install').length, 3);
});

test('a newly required binding is reported with the entry to add', () => {
  const required = templateConfig();
  required.kv_namespaces = [{ binding: 'CACHE' }];
  const problems = checkConfig(templateConfig(), '/install', required);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /kv_namespaces[\s\S]*"binding": "CACHE"/);
});

test('rewriteConfigText repoints paths and keeps comments and custom values', () => {
  const before = read('wrangler.jsonc')
    .replace('"name": "sinkhole"', '"name": "acme-sinkhole"')
    .replace('"database_name": "sinkhole-db",', '"database_name": "sinkhole-db",\n\t\t\t// mine\n\t\t\t"database_id": "abc",');
  const after = rewriteConfigText(before);
  const config = parseJsonc(after);
  assert.equal(config.name, 'acme-sinkhole');
  assert.equal(config.d1_databases[0].database_id, 'abc');
  assert.match(after, /\/\/ mine/);
  assert.deepEqual(checkConfig(config, '/install'), []);
});

test('raiseCompatibilityDateText only ever raises the date', () => {
  const text = '{\n  // date\n  "compatibility_date": "2026-02-24",\n  "name": "x"\n}';
  const raised = raiseCompatibilityDateText(text, '2026-12-08');
  assert.equal(raised.from, '2026-02-24');
  assert.equal(raised.text, text.replace('2026-02-24', '2026-12-08'));
  assert.deepEqual(raiseCompatibilityDateText(raised.text, '2026-06-01'), { text: raised.text, from: null });
});

test('convertInstallation turns a fork into a package install', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinkhole-convert-'));
  try {
    // A fork-based installation: Sinkhole's files plus a customised config.
    for (const rel of ['src/index.ts', 'migrations/0001_initial_schema.sql', 'public/logo.png', 'scripts/seed-emails.mjs', 'tsconfig.json']) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), '');
    }
    fs.writeFileSync(path.join(dir, 'notes.md'), 'mine');
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), read('AGENTS.md'));
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# My own notes\n');
    fs.writeFileSync(path.join(dir, 'package.json'), read('package.json'));
    fs.writeFileSync(
      path.join(dir, 'wrangler.jsonc'),
      read('wrangler.jsonc').replace('"name": "sinkhole"', '"name": "acme-sinkhole"'),
    );

    const result = convertInstallation(dir, { version: '9.9.9' });

    assert.deepEqual(result.problems, []);
    assert.equal(result.compatibilityDate, null);
    assert.ok(result.removed.includes('src') && result.removed.includes('public'));
    for (const rel of LEGACY_PATHS) assert.ok(!fs.existsSync(path.join(dir, rel)), `${rel} removed`);
    assert.ok(!fs.existsSync(path.join(dir, 'AGENTS.md')), "Sinkhole's AGENTS.md removed");
    assert.equal(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'), '# My own notes\n');
    assert.equal(fs.readFileSync(path.join(dir, 'notes.md'), 'utf8'), 'mine');
    assert.ok(fs.existsSync(path.join(dir, '.github/dependabot.yml')));

    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    assert.equal(pkg.name, 'acme-sinkhole');
    assert.equal(pkg.dependencies[PACKAGE_NAME], '9.9.9');
    assert.match(pkg.scripts.deploy, /sinkhole check && wrangler d1 migrations apply DB --remote && wrangler deploy/);

    const config = parseJsonc(fs.readFileSync(path.join(dir, 'wrangler.jsonc'), 'utf8'));
    assert.equal(config.name, 'acme-sinkhole');
    assert.equal(config.main, INSTALL_PATHS.main);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('convertInstallation handles a fork made before Sinkhole was a package', () => {
  // The config forks have today: "./"-prefixed paths and an empty database_id.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinkhole-convert-old-'));
  try {
    fs.writeFileSync(
      path.join(dir, 'wrangler.jsonc'),
      `{
\t"name": "sinkhole",
\t"compatibility_date": "2026-02-24",
\t"main": "./dist/index.js",
\t"d1_databases": [
\t\t{
\t\t\t"binding": "DB",
\t\t\t"database_name": "sinkhole-db",
\t\t\t// Replace with your database_id from \`wrangler d1 create sinkhole-db\`
\t\t\t"database_id": "1234",
\t\t\t"migrations_dir": "migrations"
\t\t}
\t],
\t"r2_buckets": [{ "binding": "ATTACHMENTS", "bucket_name": "sinkhole-attachments" }],
\t"durable_objects": { "bindings": [{ "name": "REALTIME", "class_name": "RealtimeServer" }] },
\t"migrations": [{ "tag": "v1", "new_classes": ["RealtimeServer"] }],
\t"assets": { "directory": "./dist/assets" }
}
`,
    );
    const result = convertInstallation(dir, { version: '9.9.9' });
    assert.deepEqual(result.problems, []);
    const required = templateConfig().compatibility_date;
    assert.deepEqual(result.compatibilityDate, { from: '2026-02-24', to: required });
    const config = parseJsonc(fs.readFileSync(path.join(dir, 'wrangler.jsonc'), 'utf8'));
    assert.equal(config.compatibility_date, required);
    assert.equal(config.d1_databases[0].database_id, '1234');
    assert.deepEqual(checkConfig(config, dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('initInstallation creates a ready-to-install installation', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sinkhole-init-')), 'acme-sinkhole');
  try {
    initInstallation(dir, { version: '9.9.9' });
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    assert.equal(pkg.name, 'acme-sinkhole');
    assert.equal(pkg.dependencies[PACKAGE_NAME], '9.9.9');
    for (const rel of ['wrangler.jsonc', '.gitignore', '.dev.vars.example', 'README.md', '.github/dependabot.yml']) {
      assert.ok(fs.existsSync(path.join(dir, rel)), rel);
    }
    assert.deepEqual(checkConfig(parseJsonc(fs.readFileSync(path.join(dir, 'wrangler.jsonc'), 'utf8')), dir), []);
    assert.throws(() => initInstallation(dir), /isn't empty/);
  } finally {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  }
});
