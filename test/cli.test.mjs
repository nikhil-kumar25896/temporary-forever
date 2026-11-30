import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/temporary-forever.mjs', import.meta.url));
const env = { ...process.env, NO_COLOR: '1', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull };

function invoke(command, args, cwd, extraEnv = {}) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...env, ...extraEnv } });
  if (result.error) throw result.error;
  return result;
}

function success(result) {
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

function git(cwd, args, extraEnv) {
  return success(invoke('git', args, cwd, extraEnv)).trim();
}

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'temporary-forever-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const repo = join(directory, 'fixture');
  mkdirSync(repo);
  git(repo, ['init', '--quiet']);
  git(repo, ['config', 'user.name', 'Test Fixture']);
  git(repo, ['config', 'user.email', 'fixture@example.invalid']);
  git(repo, ['config', 'core.precomposeunicode', 'true']);
  return { directory, repo };
}

function commit(repo, authorDate, committerDate = authorDate) {
  git(repo, ['add', '.']);
  git(repo, ['commit', '--quiet', '-m', 'Update fixture'], {
    GIT_AUTHOR_DATE: authorDate,
    GIT_COMMITTER_DATE: committerDate,
  });
  return git(repo, ['rev-parse', 'HEAD']);
}

function run(cwd, ...args) {
  return invoke(process.execPath, [cli, ...args], cwd);
}

test('ranks committed comment lines by blame age and leaves working files alone', (t) => {
  const { repo, directory } = fixture(t);
  const name = 'src/old fixes (café) #1.js';
  const path = join(repo, name);
  mkdirSync(join(repo, 'src'));
  const baseline = [
    'const example = "// TODO: example inside a string";',
    'const timeout = 40; // TODO: remove after the switchover',
  ].join('\n') + '\n';
  writeFileSync(path, baseline);
  const oldDate = '2015-04-19T09:00:00Z';
  const oldCommit = commit(repo, oldDate, '2018-05-20T12:00:00Z');
  writeFileSync(path, baseline + '// Temporary workaround for the second queue\n');
  commit(repo, '2021-07-03T01:00:00Z');

  writeFileSync(path, '// TODO: only in the working tree\n');
  writeFileSync(join(repo, 'untracked.js'), '// TODO: untracked work\n');
  const before = git(repo, ['status', '--porcelain=v1']);

  const report = JSON.parse(success(run(directory, repo, '--json')));
  assert.deepEqual(report.findings.map(({ path, line }) => [path, line]), [[name, 2], [name, 3]]);
  const first = report.findings[0];
  assert.match(first.comment, /remove after the switchover/);
  assert.equal(first.timestamp, Date.parse(oldDate) / 1000);
  assert.ok(first.commit.length >= 7 && oldCommit.startsWith(first.commit));
  assert.ok(first.ageLabel.length > 0);
  assert.ok(first.anniversaryLabel.length > 0);
  assert.match(first.committedDate, /2015/);

  const limited = JSON.parse(success(run(join(repo, 'src'), '--json', '--limit', '1')));
  assert.deepEqual(limited.findings, [first]);
  const text = success(run(directory, repo, '--limit', '1'));
  assert.ok(text.includes(name + ':2'));
  assert.match(text, /remove after the switchover/);
  assert.equal(git(repo, ['status', '--porcelain=v1']), before);
  assert.equal(readFileSync(path, 'utf8'), '// TODO: only in the working tree\n');
});

test('empty history and a commit without matching source comments both return an empty list', (t) => {
  const { repo } = fixture(t);
  assert.deepEqual(JSON.parse(success(run(repo, '--json'))).findings, []);
  writeFileSync(join(repo, 'README.md'), 'A TODO in ordinary documentation.\n');
  writeFileSync(join(repo, 'main.js'), 'export const temporary = 1;\n');
  commit(repo, '2020-01-01T12:00:00Z');
  assert.deepEqual(JSON.parse(success(run(repo, '--json'))).findings, []);
});

test('demo exports a shareable PNG and preserves an existing output file on retry', (t) => {
  const { directory } = fixture(t);
  const path = join(directory, 'birthday card.png');
  success(run(directory, '--demo', '--card', path));
  const png = readFileSync(path);
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.ok(png.readUInt32BE(16) >= 600 && png.readUInt32BE(20) >= 300);

  const original = 'An existing file at the chosen path';
  writeFileSync(path, original);
  assert.notEqual(run(directory, '--demo', '--card', path).status, 0);
  assert.equal(readFileSync(path, 'utf8'), original);
});

test('explains usage on request and rejects invalid limits and non-repositories', (t) => {
  const { directory, repo } = fixture(t);
  assert.match(success(run(directory, '--help')), /--card/);
  for (const args of [[repo, '--limit', '0'], [repo, '--limit', '2a'], [directory]]) {
    const result = run(directory, ...args);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.trim().length > 0);
  }
});
