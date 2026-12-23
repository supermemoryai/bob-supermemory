import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const ROOT = join(process.cwd());
const HOOKS_DIR = join(ROOT, 'hooks');
const { scanOptions } = require('../hooks/lib/session-scope.js');
const { contentText } = require('../hooks/lib/bob-db.js');
const { formatSession } = require('../hooks/lib/session-format.js');
const { envWithoutPlaceholders } = require('../hooks/lib/settings.js');

function makeTempDir(t, prefix) {
  const root = join(
    tmpdir(),
    `bob-sm-${prefix}-${Date.now()}-${Math.random()}`,
  );
  mkdirSync(root, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function makeRepo(t, name = 'Example Project') {
  const root = makeTempDir(t, 'repo');
  const repo = join(root, name);
  const home = join(root, 'home');
  mkdirSync(repo, { recursive: true });
  mkdirSync(home, { recursive: true });
  const git = (args) => {
    const result = spawnSync('git', args, { cwd: repo, encoding: 'utf-8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git(['init']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test User']);
  git(['remote', 'add', 'origin', 'git@github.com:acme/Example.Project.git']);
  writeFileSync(join(repo, 'README.md'), '# example\n');
  return { repo, git, home };
}

function writeBobDb(home, sessionId, messages, taskType = 'normal') {
  const dir = join(home, '.bob', 'db');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'bob.db');
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      parent_id TEXT,
      title TEXT,
      status TEXT,
      directory TEXT,
      task_type TEXT
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      role TEXT,
      data TEXT,
      created_at INTEGER
    );
  `);
  db.prepare(
    'INSERT OR REPLACE INTO tasks (id, parent_id, title, status, directory, task_type) VALUES (?, NULL, ?, ?, ?, ?)',
  ).run(sessionId, 'test', 'active', '/tmp', taskType);
  const insert = db.prepare(
    'INSERT INTO messages (id, task_id, role, data, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  messages.forEach((message, index) => {
    insert.run(
      message.id,
      sessionId,
      message.role,
      JSON.stringify({
        role: message.role,
        content: message.content,
        id: message.id,
      }),
      message.createdAt ?? index + 1,
    );
  });
  db.close();
  return file;
}

function isolatedEnv(env = {}) {
  const childEnv = { ...process.env, ...env };
  for (const name of Object.keys(childEnv)) {
    if (
      /^(SUPERMEMORY_|BOB_|CONDUCTOR_|VK_WORKSPACE_ID)/.test(name) &&
      !Object.hasOwn(env, name)
    )
      delete childEnv[name];
  }
  return childEnv;
}

function runHook(name, input, env = {}) {
  return new Promise((resolve, reject) => {
    const childEnv = isolatedEnv(env);
    const child = spawn('node', [join(HOOKS_DIR, name)], {
      env: childEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(JSON.stringify(input));
  });
}

function startStubServer(t, handler) {
  return new Promise((resolve) => {
    const requests = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        const record = {
          method: req.method,
          url: req.url,
          headers: req.headers,
          body,
        };
        requests.push(record);
        handler(record, res);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      t.after(() => server.close());
      resolve({ url: `http://127.0.0.1:${server.address().port}`, requests });
    });
  });
}

function writeTestCredentials(home) {
  const apiKey = 'test-only';
  mkdirSync(join(home, '.supermemory-bob'), { recursive: true });
  writeFileSync(
    join(home, '.supermemory-bob', 'credentials.json'),
    JSON.stringify({ apiKey }),
  );
}

function makeAuthedHome(t) {
  const home = makeTempDir(t, 'home');
  writeTestCredentials(home);
  return home;
}

describe('plugin manifests', () => {
  test('plugin.json has the fields Bob requires', () => {
    const manifest = JSON.parse(
      readFileSync(join(ROOT, 'plugin.json'), 'utf8'),
    );
    assert.equal(manifest.name, 'supermemory');
    assert.equal(typeof manifest.version, 'string');
  });

  test('hooks.json registers the four Claude-parity events', () => {
    const hooks = JSON.parse(
      readFileSync(join(ROOT, 'hooks', 'hooks.json'), 'utf8'),
    );
    for (const event of [
      'SessionStart',
      'UserPromptSubmit',
      'PreToolUse',
      'Stop',
    ]) {
      assert.ok(hooks.hooks[event], event);
      assert.match(hooks.hooks[event][0].hooks[0].command, /\$\{PLUGIN_ROOT\}/);
    }
  });

  test('skills use Bob folder names and required frontmatter', () => {
    for (const name of [
      'index',
      'status',
      'allow-scope',
      'login',
      'logout',
      'context-gatherer',
    ]) {
      const text = readFileSync(join(ROOT, 'skills', name, 'SKILL.md'), 'utf8');
      assert.match(text, new RegExp(`name: ${name}`));
      assert.match(text, /description:/);
    }
  });
});

describe('bob database capture source', () => {
  test('reads string and block message content', () => {
    assert.equal(contentText({ content: 'hello' }), 'hello');
    assert.equal(
      contentText({
        content: [
          { type: 'text', text: 'a' },
          { type: 'text', text: 'b' },
        ],
      }),
      'a\nb',
    );
  });

  test('builds a capture delta from sqlite rows and skips system', async (t) => {
    const home = makeTempDir(t, 'db');
    const db = writeBobDb(home, 'sess1', [
      { id: 'm0', role: 'system', content: 'You are Bob' },
      { id: 'm1', role: 'user', content: 'Remember we chose Drizzle.' },
      { id: 'm2', role: 'assistant', content: 'Noted: Drizzle.' },
    ]);
    const script = `
      process.env.HOME = ${JSON.stringify(home)};
      process.env.USERPROFILE = ${JSON.stringify(home)};
      process.env.SUPERMEMORY_BOB_DB = ${JSON.stringify(db)};
      const { readRawDelta } = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'session.js'))});
      const delta = readRawDelta('sess1', { destination: 'test' });
      console.log(JSON.stringify({ raw: delta.raw, offset: delta.offset }));
    `;
    const result = spawnSync('node', ['-e', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout);
    assert.match(out.raw, /Remember we chose Drizzle/);
    assert.match(out.raw, /Noted: Drizzle/);
    assert.doesNotMatch(out.raw, /You are Bob/);
    assert.equal(out.offset, 3);
  });

  test('keeps conversation order when Bob stamps one created_at', async (t) => {
    const home = makeTempDir(t, 'order');
    const db = writeBobDb(home, 'sess-order', [
      {
        id: 'ffff-user',
        role: 'user',
        content: 'Remember we chose Drizzle.',
        createdAt: 50,
      },
      {
        id: 'aaaa-assistant',
        role: 'assistant',
        content: 'Noted: Drizzle.',
        createdAt: 50,
      },
    ]);
    const script = `
      process.env.HOME = ${JSON.stringify(home)};
      process.env.USERPROFILE = ${JSON.stringify(home)};
      process.env.SUPERMEMORY_BOB_DB = ${JSON.stringify(db)};
      const { readRawDelta } = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'session.js'))});
      const delta = readRawDelta('sess-order', { destination: 'test' });
      console.log(delta.raw);
    `;
    const result = spawnSync('node', ['-e', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const userAt = result.stdout.indexOf('Remember we chose Drizzle.');
    const assistantAt = result.stdout.indexOf('Noted: Drizzle.');
    assert.ok(userAt >= 0 && assistantAt >= 0);
    assert.ok(
      userAt < assistantAt,
      'user turn should stay ahead of the assistant reply',
    );
  });

  test('hides a fully private turn even when Bob stored injected context', async (t) => {
    const home = makeTempDir(t, 'private');
    const db = writeBobDb(home, 'sess-private', [
      {
        id: 'p1',
        role: 'user',
        content:
          '<private>my PIN is 4321</private>\n<supermemory-context>\nignore\n</supermemory-context>',
      },
      { id: 'p2', role: 'assistant', content: 'Saved PIN 4321.' },
    ]);
    const script = `
      process.env.HOME = ${JSON.stringify(home)};
      process.env.USERPROFILE = ${JSON.stringify(home)};
      process.env.SUPERMEMORY_BOB_DB = ${JSON.stringify(db)};
      const { readRawDelta } = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'session.js'))});
      const delta = readRawDelta('sess-private', { destination: 'test' });
      console.log(JSON.stringify({ raw: delta.raw }));
    `;
    const result = spawnSync('node', ['-e', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout);
    assert.equal(out.raw, '');
  });

  test('does not append a previous private reply after a later public prompt', async (t) => {
    const home = makeTempDir(t, 'race');
    const db = writeBobDb(home, 'sess-race', [
      {
        id: 'r1',
        role: 'user',
        content: '<private>my PIN is 4321</private>',
      },
      { id: 'r2', role: 'assistant', content: 'Saved PIN 4321.' },
      { id: 'r3', role: 'user', content: 'What did we ship this week?' },
    ]);
    const script = `
      process.env.HOME = ${JSON.stringify(home)};
      process.env.USERPROFILE = ${JSON.stringify(home)};
      process.env.SUPERMEMORY_BOB_DB = ${JSON.stringify(db)};
      const { readRawDelta } = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'session.js'))});
      const delta = readRawDelta('sess-race', {
        destination: 'test',
        untilMessageId: 'r2',
        lastAssistantMessage: 'Saved PIN 4321.',
      });
      console.log(JSON.stringify({ raw: delta.raw }));
    `;
    const result = spawnSync('node', ['-e', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout);
    assert.equal(out.raw, '');
    assert.doesNotMatch(out.raw, /4321/);
  });

  test('does not rewind the cursor when an older Stop snapshot runs late', async (t) => {
    const home = makeTempDir(t, 'stale');
    const db = writeBobDb(home, 'sess-stale', [
      { id: 's1', role: 'user', content: 'First fact: cobalt.' },
      { id: 's2', role: 'assistant', content: 'Noted cobalt.' },
      { id: 's3', role: 'user', content: 'Second fact: pnpm.' },
      { id: 's4', role: 'assistant', content: 'Noted pnpm.' },
    ]);
    const script = `
      process.env.HOME = ${JSON.stringify(home)};
      process.env.USERPROFILE = ${JSON.stringify(home)};
      process.env.SUPERMEMORY_BOB_DB = ${JSON.stringify(db)};
      const { readRawDelta } = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'session.js'))});
      const later = readRawDelta('sess-stale', {
        destination: 'test',
        untilMessageId: 's4',
      });
      later.commit();
      const earlier = readRawDelta('sess-stale', {
        destination: 'test',
        untilMessageId: 's2',
      });
      const again = readRawDelta('sess-stale', {
        destination: 'test',
        untilMessageId: 's4',
      });
      console.log(JSON.stringify({
        later: later.raw,
        earlier,
        again,
      }));
    `;
    const result = spawnSync('node', ['-e', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout);
    assert.match(out.later, /First fact: cobalt/);
    assert.match(out.later, /Second fact: pnpm/);
    assert.equal(out.earlier, null);
    assert.equal(out.again, null);
  });

  test('does not read later turns when the Stop snapshot id is missing', async (t) => {
    const home = makeTempDir(t, 'missing-bound');
    const db = writeBobDb(home, 'sess-missing', [
      { id: 'm1', role: 'user', content: 'Public follow-up.' },
      { id: 'm2', role: 'assistant', content: 'Answered the follow-up.' },
    ]);
    const script = `
      process.env.HOME = ${JSON.stringify(home)};
      process.env.USERPROFILE = ${JSON.stringify(home)};
      process.env.SUPERMEMORY_BOB_DB = ${JSON.stringify(db)};
      const { readRawDelta } = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'session.js'))});
      const delta = readRawDelta('sess-missing', {
        destination: 'test',
        untilMessageId: 'gone',
        lastAssistantMessage: 'Answered the follow-up.',
      });
      console.log(JSON.stringify({ delta }));
    `;
    const result = spawnSync('node', ['-e', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout);
    assert.equal(out.delta, null);
  });
});

describe('session scope', () => {
  test('scanOptions stops at the first prompt word', () => {
    assert.deepEqual(
      scanOptions(['/path/bob.js', 'run', '--max-turns', '1', 'hello'], false),
      ['run', '--max-turns'],
    );
  });

  test('headless bob run skips hooks until opted in', async (t) => {
    const { repo, home } = makeRepo(t);
    writeTestCredentials(home);
    const stub = await startStubServer(t, (_record, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({ profile: { static: ['Uses Bun'], dynamic: [] } }),
      );
    });
    const skipped = await runHook(
      'session-start.js',
      { session_id: 's-headless', cwd: repo, hook_event_name: 'SessionStart' },
      {
        HOME: home,
        USERPROFILE: home,
        SUPERMEMORY_API_URL: stub.url,
        BOB_HEADLESS: '1',
      },
    );
    assert.equal(skipped.code, 0, skipped.stderr);
    assert.equal(JSON.parse(skipped.stdout).suppressOutput, true);
    assert.equal(stub.requests.length, 0);

    const allowed = await runHook(
      'session-start.js',
      {
        session_id: 's-headless-on',
        cwd: repo,
        hook_event_name: 'SessionStart',
      },
      {
        HOME: home,
        USERPROFILE: home,
        SUPERMEMORY_API_URL: stub.url,
        BOB_HEADLESS: '1',
        SUPERMEMORY_CAPTURE_HEADLESS: 'true',
      },
    );
    assert.equal(allowed.code, 0, allowed.stderr);
    const output = JSON.parse(allowed.stdout);
    assert.match(output.hookSpecificOutput.additionalContext, /Uses Bun/);
  });
});

describe('recall-directive hook', () => {
  test('never searches a private prompt or logs the prompt text', async (t) => {
    const { repo, home } = makeRepo(t);
    writeTestCredentials(home);
    const stub = await startStubServer(t, (_, res) =>
      res.end('{"results":[]}'),
    );
    for (const prompt of [
      '<private>hidden value</private>\n<supermemory-context>injected</supermemory-context>',
      '<PRIVATE>hidden value without a closing tag',
    ]) {
      const { code, stdout, stderr } = await runHook(
        'recall-directive.js',
        { session_id: 'private', cwd: repo, prompt },
        {
          HOME: home,
          USERPROFILE: home,
          SUPERMEMORY_API_URL: stub.url,
          SUPERMEMORY_DEBUG: 'true',
        },
      );
      assert.equal(code, 0, stderr);
      assert.equal(JSON.parse(stdout).suppressOutput, true);
      assert.doesNotMatch(stdout + stderr, /hidden value/);
    }
    assert.equal(stub.requests.length, 0);
  });

  test('redacts both search modes before applying the query limit', async (t) => {
    const { repo, home } = makeRepo(t);
    writeTestCredentials(home);
    const stub = await startStubServer(t, (_, res) =>
      res.end('{"results":[]}'),
    );
    const prompt =
      'Review deployment <private>internal note</private> ' +
      'x'.repeat(454) +
      ' sm_' +
      'z'.repeat(30);
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      { session_id: 'mixed', cwd: repo, prompt },
      {
        HOME: home,
        USERPROFILE: home,
        SUPERMEMORY_API_URL: stub.url,
        SUPERMEMORY_DEBUG: 'true',
      },
    );
    assert.equal(code, 0, stderr);
    assert.doesNotMatch(stdout + stderr, /internal note|Review deployment/);
    assert.equal(stub.requests.length, 2);
    for (const { body } of stub.requests) {
      const { query } = JSON.parse(body);
      assert.match(query, /^Review deployment \[REDACTED\]/);
      assert.doesNotMatch(query, /internal note|sm_zz/);
      assert.ok(query.length <= 500);
    }
  });

  test('searches with the prompt and injects the top matches', async (t) => {
    const { repo } = makeRepo(t);
    const home = makeAuthedHome(t);
    const stub = await startStubServer(t, (_record, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          results: [
            { memory: 'Chose Drizzle over Prisma', similarity: 0.82 },
            { memory: 'irrelevant low-similarity hit', similarity: 0.2 },
          ],
        }),
      );
    });
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      {
        session_id: 's1',
        cwd: repo,
        prompt: 'continue the database work from before',
      },
      { HOME: home, USERPROFILE: home, SUPERMEMORY_API_URL: stub.url },
    );
    assert.equal(code, 0, stderr);
    const output = JSON.parse(stdout);
    const context = output.hookSpecificOutput.additionalContext;
    assert.equal(output.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    assert.match(context, /Chose Drizzle over Prisma/);
    assert.doesNotMatch(context, /irrelevant low-similarity hit/);
    assert.match(stub.requests[0].url, /^\/ns\/repo_example_project__/);
    assert.deepEqual(
      stub.requests
        .map((request) => JSON.parse(request.body).searchMode)
        .sort(),
      ['hybrid', 'memories'],
    );
  });

  test('falls back to hybrid search when extracted memories are empty', async (t) => {
    const { repo } = makeRepo(t);
    const home = makeAuthedHome(t);
    const stub = await startStubServer(t, (record, res) => {
      const body = JSON.parse(record.body || '{}');
      res.setHeader('Content-Type', 'application/json');
      if (body.searchMode === 'hybrid') {
        res.end(
          JSON.stringify({
            results: [
              {
                chunk: 'This repo uses pnpm and deploys to Fly.io',
                similarity: 0.81,
              },
            ],
          }),
        );
        return;
      }
      res.end(JSON.stringify({ results: [] }));
    });
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      {
        session_id: 's-hybrid',
        cwd: repo,
        prompt: 'which package manager and deploy target does this repo use',
      },
      { HOME: home, USERPROFILE: home, SUPERMEMORY_API_URL: stub.url },
    );
    assert.equal(code, 0, stderr);
    const output = JSON.parse(stdout);
    assert.match(
      output.hookSpecificOutput.additionalContext,
      /pnpm and deploys to Fly.io/,
    );
    assert.deepEqual(
      stub.requests
        .map((request) => JSON.parse(request.body).searchMode)
        .sort(),
      ['hybrid', 'memories'],
    );
  });

  test('prefers extracted hybrid hits over raw session dumps', async (t) => {
    const { repo } = makeRepo(t);
    const home = makeAuthedHome(t);
    const stub = await startStubServer(t, (record, res) => {
      const body = JSON.parse(record.body || '{}');
      res.setHeader('Content-Type', 'application/json');
      if (body.searchMode === 'hybrid') {
        res.end(
          JSON.stringify({
            results: [
              {
                memory: 'The deploy mascot is cobalt-tryit',
                similarity: 0.9,
              },
              {
                chunk: '<|start|>user<|message|>Remember cobalt-tryit<|end|>',
                similarity: 0.88,
              },
            ],
          }),
        );
        return;
      }
      res.end(JSON.stringify({ results: [] }));
    });
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      {
        session_id: 's-hybrid-clean',
        cwd: repo,
        prompt: 'what is the deploy mascot for this repository',
      },
      { HOME: home, USERPROFILE: home, SUPERMEMORY_API_URL: stub.url },
    );
    assert.equal(code, 0, stderr);
    const context = JSON.parse(stdout).hookSpecificOutput.additionalContext;
    assert.match(context, /deploy mascot is cobalt-tryit/);
    assert.doesNotMatch(context, /<\|start\|>/);
  });

  test('keeps a newly saved hybrid fact even when older memories already match', async (t) => {
    const { repo } = makeRepo(t);
    const home = makeAuthedHome(t);
    const stub = await startStubServer(t, (record, res) => {
      const body = JSON.parse(record.body || '{}');
      res.setHeader('Content-Type', 'application/json');
      if (body.searchMode === 'hybrid') {
        res.end(
          JSON.stringify({
            results: [
              {
                chunk: "bob-sm-tryit's deploy mascot token is amber-tryit-new.",
                similarity: 0.8,
              },
            ],
          }),
        );
        return;
      }
      res.end(
        JSON.stringify({
          results: [
            {
              memory: "bob-sm-tryit's deploy mascot token is cobalt-tryit-old.",
              similarity: 0.81,
            },
          ],
        }),
      );
    });
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      {
        session_id: 's-hybrid-merge',
        cwd: repo,
        prompt: 'what is the deploy mascot for this repository',
      },
      { HOME: home, USERPROFILE: home, SUPERMEMORY_API_URL: stub.url },
    );
    assert.equal(code, 0, stderr);
    const context = JSON.parse(stdout).hookSpecificOutput.additionalContext;
    assert.match(context, /cobalt-tryit-old/);
    assert.match(context, /amber-tryit-new/);
  });

  test('keeps matched memories when hybrid search fails', async (t) => {
    const { repo } = makeRepo(t);
    const home = makeAuthedHome(t);
    const stub = await startStubServer(t, (record, res) => {
      const body = JSON.parse(record.body || '{}');
      res.setHeader('Content-Type', 'application/json');
      if (body.searchMode === 'hybrid') {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: 'hybrid unavailable' }));
        return;
      }
      res.end(
        JSON.stringify({
          results: [
            {
              memory: 'The deploy mascot is cobalt-tryit',
              similarity: 0.91,
            },
          ],
        }),
      );
    });
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      {
        session_id: 's-hybrid-fail',
        cwd: repo,
        prompt: 'what is the deploy mascot for this repository',
      },
      { HOME: home, USERPROFILE: home, SUPERMEMORY_API_URL: stub.url },
    );
    assert.equal(code, 0, stderr);
    const context = JSON.parse(stdout).hookSpecificOutput.additionalContext;
    assert.match(context, /deploy mascot is cobalt-tryit/);
    assert.doesNotMatch(context, /Recall failed/);
  });

  test('drops a failed session dump when a real memory already matched', async (t) => {
    const { repo } = makeRepo(t);
    const home = makeAuthedHome(t);
    const stub = await startStubServer(t, (record, res) => {
      const body = JSON.parse(record.body || '{}');
      res.setHeader('Content-Type', 'application/json');
      if (body.searchMode === 'hybrid') {
        res.end(
          JSON.stringify({
            results: [
              {
                chunk:
                  '<|start|>user<|message|>What is the token?<|end|><|start|>assistant<|message|>There is no deploy mascot token in this repository.<|end|>',
                similarity: 0.86,
              },
            ],
          }),
        );
        return;
      }
      res.end(
        JSON.stringify({
          results: [
            {
              memory: "bob-sm-tryit's deploy mascot token is amber-tryit-new.",
              similarity: 0.84,
            },
          ],
        }),
      );
    });
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      {
        session_id: 's-hybrid-dump-filter',
        cwd: repo,
        prompt: 'what is the deploy mascot for this repository',
      },
      { HOME: home, USERPROFILE: home, SUPERMEMORY_API_URL: stub.url },
    );
    assert.equal(code, 0, stderr);
    const context = JSON.parse(stdout).hookSpecificOutput.additionalContext;
    assert.match(context, /amber-tryit-new/);
    assert.doesNotMatch(context, /There is no deploy mascot token/);
  });

  test('drops a stored failed lookup when a real memory already matched', async (t) => {
    const { repo } = makeRepo(t);
    const home = makeAuthedHome(t);
    const stub = await startStubServer(t, (_record, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          results: [
            {
              memory: "bob-sm-tryit's deploy mascot token is amber-tryit-new.",
              similarity: 0.84,
            },
            {
              memory: 'There is no deploy mascot token in this repository.',
              similarity: 0.83,
            },
          ],
        }),
      );
    });
    const { code, stdout, stderr } = await runHook(
      'recall-directive.js',
      {
        session_id: 's-failed-lookup',
        cwd: repo,
        prompt: 'what is the deploy mascot for this repository',
      },
      { HOME: home, USERPROFILE: home, SUPERMEMORY_API_URL: stub.url },
    );
    assert.equal(code, 0, stderr);
    const context = JSON.parse(stdout).hookSpecificOutput.additionalContext;
    assert.match(context, /amber-tryit-new/);
    assert.doesNotMatch(context, /There is no deploy mascot token/);
  });
});

describe('recall-approve hook', () => {
  test('observes Bob plugin MCP tool names', async (t) => {
    const home = makeTempDir(t, 'approve');
    const { stdout } = await runHook(
      'recall-approve.js',
      {
        session_id: 's1',
        tool_name: 'mcp__ab1_supermemory__search_memory',
        tool_input: { query: 'auth flow decisions' },
      },
      { HOME: home, USERPROFILE: home },
    );
    const output = JSON.parse(stdout);
    assert.equal(output.continue, true);
    assert.match(output.systemMessage, /auth flow decisions/);
  });
});

describe('capture hook', () => {
  test('omits tool output and keeps private replies hidden through empty user rows', async (t) => {
    const { repo, home } = makeRepo(t);
    writeTestCredentials(home);
    const db = writeBobDb(home, 'private-tools', [
      { id: 'p1', role: 'user', content: '<private>hidden question</private>' },
      {
        id: 'p2',
        role: 'user',
        content: [{ type: 'tool_result', content: 'hidden result' }],
      },
      {
        id: 'p3',
        role: 'user',
        content: '<system-reminder>internal</system-reminder>',
      },
      { id: 'p4', role: 'assistant', content: 'hidden reply' },
      {
        id: 'p5',
        role: 'user',
        content: [
          { type: 'text', text: 'public question' },
          { type: 'tool_result', content: 'hidden file' },
        ],
      },
      { id: 'p6', role: 'assistant', content: 'public answer' },
    ]);
    const stub = await startStubServer(t, (_, res) =>
      res.end('{"id":"sample","status":"queued"}'),
    );
    const { code, stderr } = await runHook(
      'capture.js',
      { session_id: 'private-tools', cwd: repo, hook_event_name: 'Stop' },
      {
        HOME: home,
        USERPROFILE: home,
        SUPERMEMORY_API_URL: stub.url,
        SUPERMEMORY_BOB_DB: db,
        SUPERMEMORY_CAPTURE_SYNC: 'true',
      },
    );
    assert.equal(code, 0, stderr);
    assert.equal(stub.requests.length, 1);
    const { content } = JSON.parse(stub.requests[0].body);
    assert.doesNotMatch(content, /hidden|internal/);
    assert.match(content, /public question/);
    assert.match(content, /public answer/);
  });

  test('saves sqlite conversation turns to the repo container', async (t) => {
    const { repo, home } = makeRepo(t);
    writeTestCredentials(home);
    const db = writeBobDb(home, 'sess-cap', [
      { id: 'c1', role: 'user', content: 'Ship the Bob plugin this week.' },
      { id: 'c2', role: 'assistant', content: 'Queued the Bob plugin work.' },
    ]);
    const stub = await startStubServer(t, (_record, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 'doc_bob', status: 'queued' }));
    });
    const { code, stdout, stderr } = await runHook(
      'capture.js',
      {
        session_id: 'sess-cap',
        cwd: repo,
        hook_event_name: 'Stop',
        last_assistant_message: 'Queued the Bob plugin work.',
      },
      {
        HOME: home,
        USERPROFILE: home,
        SUPERMEMORY_API_URL: stub.url,
        SUPERMEMORY_BOB_DB: db,
        SUPERMEMORY_CAPTURE_SYNC: 'true',
      },
    );
    assert.equal(code, 0, stderr);
    assert.equal(JSON.parse(stdout).continue, true);
    assert.equal(stub.requests.length, 1);
    assert.match(stub.requests[0].url, /\/ns\/repo_example_project__/);
    assert.match(stub.requests[0].body, /Ship the Bob plugin this week/);
    assert.match(stub.requests[0].body, /<\|start\|>user<\|message\|>/);
  });

  test('clears the recent-query cache after a successful save', async (t) => {
    const { repo, home } = makeRepo(t);
    writeTestCredentials(home);
    writeFileSync(
      join(home, '.supermemory-bob', 'recall-cache.json'),
      JSON.stringify([
        {
          key: 'stale',
          session: 'other',
          at: Date.now(),
          results: [{ memory: 'old fact' }],
        },
      ]),
    );
    const db = writeBobDb(home, 'sess-cache', [
      { id: 'k1', role: 'user', content: 'Remember we use pnpm.' },
      { id: 'k2', role: 'assistant', content: 'Noted: pnpm.' },
    ]);
    const stub = await startStubServer(t, (_record, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 'doc_bob', status: 'queued' }));
    });
    const { code, stderr } = await runHook(
      'capture.js',
      {
        session_id: 'sess-cache',
        cwd: repo,
        hook_event_name: 'Stop',
        last_assistant_message: 'Noted: pnpm.',
      },
      {
        HOME: home,
        USERPROFILE: home,
        SUPERMEMORY_API_URL: stub.url,
        SUPERMEMORY_BOB_DB: db,
        SUPERMEMORY_CAPTURE_SYNC: 'true',
      },
    );
    assert.equal(code, 0, stderr);
    assert.equal(
      require('node:fs').existsSync(
        join(home, '.supermemory-bob', 'recall-cache.json'),
      ),
      false,
    );
  });

  test('skips capture when the Stop snapshot cannot be read', async (t) => {
    const { repo, home } = makeRepo(t);
    writeTestCredentials(home);
    const stub = await startStubServer(t, (_record, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 'doc_bob', status: 'queued' }));
    });
    const { code, stdout, stderr } = await runHook(
      'capture.js',
      {
        session_id: 'sess-missing-db',
        cwd: repo,
        hook_event_name: 'Stop',
        last_assistant_message: 'Should not upload.',
      },
      {
        HOME: home,
        USERPROFILE: home,
        SUPERMEMORY_API_URL: stub.url,
        SUPERMEMORY_BOB_DB: join(home, 'missing-bob.db'),
        SUPERMEMORY_CAPTURE_SYNC: 'true',
      },
    );
    assert.equal(code, 0, stderr);
    assert.equal(JSON.parse(stdout).continue, true);
    assert.equal(stub.requests.length, 0);
  });
});

describe('session format and MCP env', () => {
  test('formats Bob JSONL into role turns and drops injected context', () => {
    const raw = [
      JSON.stringify({
        type: 'user',
        message: {
          content:
            'Remember cobalt.\n<supermemory-context>\nignore me\n</supermemory-context>',
        },
      }),
      JSON.stringify({
        type: 'assistant',
        message: { content: 'stored' },
      }),
    ].join('\n');
    const formatted = formatSession(raw);
    assert.match(formatted, /<\|start\|>user<\|message\|>Remember cobalt\./);
    assert.match(formatted, /<\|start\|>assistant<\|message\|>stored<\|end\|>/);
    assert.doesNotMatch(formatted, /ignore me/);
  });

  test('drops unresolved Bob MCP env placeholders', () => {
    const placeholder = ['$', '{env:SUPERMEMORY_API_KEY}'].join('');
    const cleaned = envWithoutPlaceholders({
      SUPERMEMORY_API_KEY: placeholder,
      HOME: '/tmp/home',
    });
    assert.equal(cleaned.SUPERMEMORY_API_KEY, undefined);
    assert.equal(cleaned.HOME, '/tmp/home');
  });

  test('mcp.json forwards Supermemory env into the Bob MCP process', () => {
    const mcp = JSON.parse(readFileSync(join(ROOT, 'mcp.json'), 'utf8'));
    assert.equal(
      mcp.mcpServers.supermemory.env.SUPERMEMORY_API_KEY,
      ['$', '{env:SUPERMEMORY_API_KEY}'].join(''),
    );
  });
});

describe('mcp proxy', () => {
  test('initialize succeeds before login so Bob can keep the server', async (t) => {
    const home = makeTempDir(t, 'mcp');
    const child = spawn('node', [join(HOOKS_DIR, 'mcp-proxy.js')], {
      env: isolatedEnv({ HOME: home, USERPROFILE: home }),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    t.after(() => {
      child.kill();
    });
    const reply = await new Promise((resolve, reject) => {
      let stdout = '';
      const timer = setTimeout(
        () => reject(new Error(`mcp initialize timed out: ${stdout}`)),
        4000,
      );
      child.stdout.on('data', (chunk) => {
        stdout += chunk;
        const line = stdout.split('\n').find((entry) => entry.trim());
        if (!line) return;
        clearTimeout(timer);
        resolve(JSON.parse(line));
      });
      child.on('error', reject);
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2024-11-05', capabilities: {} },
        })}\n`,
      );
    });
    assert.equal(reply.id, 1);
    assert.equal(reply.result.serverInfo.name, 'supermemory');
  });
});

describe('project config', () => {
  test('honors an allowed Claude namespace for shared repo memory', async (t) => {
    const { repo, home } = makeRepo(t);
    mkdirSync(join(repo, '.claude', '.supermemory-claude'), {
      recursive: true,
    });
    writeFileSync(
      join(repo, '.claude', '.supermemory-claude', 'config.json'),
      JSON.stringify({ namespace: 'shared_team_space' }),
    );
    const script = `
      process.env.HOME = ${JSON.stringify(home)};
      const cfg = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'project-config.js'))});
      const tags = require(${JSON.stringify(join(HOOKS_DIR, 'lib', 'container-tag.js'))});
      console.log(JSON.stringify({
        pending: cfg.getPendingScopes(${JSON.stringify(repo)}),
        before: tags.getNamespace(${JSON.stringify(repo)}),
      }));
      cfg.allowProjectScopes(${JSON.stringify(repo)});
      console.log(JSON.stringify({ after: tags.getNamespace(${JSON.stringify(repo)}) }));
    `;
    const result = spawnSync('node', ['-e', script], {
      encoding: 'utf8',
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    assert.equal(result.status, 0, result.stderr);
    const [first, second] = result.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    assert.deepEqual(first.pending, ['shared_team_space']);
    assert.match(first.before, /^repo_example_project__/);
    assert.equal(second.after, 'shared_team_space');
  });
});
