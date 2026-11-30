import { execFile, spawn } from 'node:child_process';
import { basename, extname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const marker = /\b(?:TODO|FIXME|temporary|temp\s+(?:fix|hack|workaround)|work[ -]?around|(?:remove|delete)\s+(?:after|once|when))\b/i;
// This cheap prefilter is deliberately broader than the final comment check.
const grepPattern = 'todo|fixme|temporary|temp[[:space:]]|work[ -]?around|(remove|delete)[[:space:]]';
const ignoredDirs = new Set(['node_modules', 'vendor', 'third_party', 'dist', 'build', 'target', 'coverage', '.venv', '.next', '.cache']);
const syntax = new Map();
function register(extensions, line, block, quotes, triple = false) {
  for (const extension of extensions.split(' ')) syntax.set(extension, { line, block, quotes, triple });
}
register('js jsx mjs cjs ts tsx mts cts go', '//', ['/*', '*/'], '"\'`');
register('c h cc cpp cxx hh hpp cs java kt kts scala swift rs dart proto scss less', '//', ['/*', '*/'], '"\'');
register('css', null, ['/*', '*/'], '"\'');
register('py pyi', '#', null, '"\'', true);
register('rb sh bash zsh fish yaml yml toml conf tf tfvars dockerfile makefile', '#', null, '"\'');
register('sql', '--', ['/*', '*/'], '"\'');
register('html htm xml svg', null, ['<!--', '-->'], '"\'');

function syntaxFor(file) {
  const parts = file.toLowerCase().split('/');
  const name = parts.pop();
  if (parts.some(part => ignoredDirs.has(part)) || /\.(?:min|bundle|generated|g)\./.test(name)) return null;
  if (/^(dockerfile|makefile)(?:\.|$)/.test(name)) return syntax.get('dockerfile');
  return syntax.get(extname(name).slice(1));
}

async function git(cwd, args) {
  const { stdout } = await exec('git', ['--no-pager', ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

// Consume large blobs and blame output one line at a time.
async function gitLines(cwd, args, visit) {
  const child = spawn('git', ['--no-pager', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let errorText = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { errorText += chunk; });
  const done = new Promise((ok, fail) => {
    child.on('error', fail);
    child.on('close', (code, signal) => code === 0 ? ok() : fail(new Error(errorText.trim() || `Git exited with ${signal || code}`)));
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  try {
    await Promise.all([done, (async () => {
      let lineNumber = 0;
      for await (const line of lines) visit(line, ++lineNumber);
    })()]);
  } finally {
    lines.close();
    if (child.exitCode === null && !child.signalCode) child.kill();
  }
}

// Recognize delimiters in their language context and skip quoted examples.
function collectComments(language, onComment) {
  let inBlock = false;
  let quote = '';
  return (line, lineNumber) => {
    let i = 0;
    while (i < line.length) {
      if (inBlock) {
        const end = line.indexOf(language.block[1], i);
        const body = line.slice(i, end < 0 ? undefined : end).replace(/^\s*\*\s?/, '').trim();
        if (marker.test(body)) onComment(lineNumber, body);
        if (end < 0) return;
        inBlock = false;
        i = end + language.block[1].length;
      } else if (quote) {
        if (line[i] === '\\') i += 2;
        else if (line.startsWith(quote, i)) {
          i += quote.length;
          quote = '';
        } else i++;
      } else if (language.line && line.startsWith(language.line, i)) {
        const body = line.slice(i + language.line.length).trim();
        if (marker.test(body)) onComment(lineNumber, body);
        return;
      } else if (language.block && line.startsWith(language.block[0], i)) {
        i += language.block[0].length;
        inBlock = true;
      } else if (language.quotes.includes(line[i])) {
        const delimiter = line[i];
        quote = language.triple && line.startsWith(delimiter.repeat(3), i) ? delimiter.repeat(3) : delimiter;
        i += quote.length;
      } else {
        i++;
      }
    }
    if (quote.length === 1 && quote !== '`' && !line.endsWith('\\')) quote = '';
  };
}

async function dateComments(cwd, revision, path, comments) {
  const ranges = [];
  for (const line of comments.keys()) {
    const last = ranges.at(-1);
    if (last && line === last.end + 1) last.end = line;
    else ranges.push({ start: line, end: line });
  }
  // Dense files are cheaper to blame in full and can exceed command-line limits.
  const args = ['blame', '--root', '--porcelain', '--no-textconv'];
  if (ranges.length <= 64) {
    for (const { start, end } of ranges) args.push('-L', `${start},${end}`);
  }
  args.push(revision, '--', path);
  const dates = new Map();
  const findings = [];
  let commit;
  let line;
  await gitLines(cwd, args, row => {
    const header = /^([0-9a-f]{40,64}) \d+ (\d+)(?: \d+)?$/.exec(row);
    if (header) {
      commit = header[1];
      line = Number(header[2]);
    } else if (row.startsWith('author-time ')) {
      dates.set(commit, Number(row.slice('author-time '.length)));
    } else if (row.startsWith('\t') && comments.has(line)) {
      const timestamp = dates.get(commit);
      if (!Number.isFinite(timestamp)) throw new Error(`Missing blame date for ${path}, line ${line}`);
      findings.push({ path, line, comment: comments.get(line), timestamp, commit });
    }
  });
  return findings;
}

export async function scanRepository(repoPath = '.') {
  const cwd = (await git(resolve(repoPath), ['rev-parse', '--show-toplevel'])).replace(/\n$/, '');
  const repository = basename(cwd);
  let revision;
  try {
    revision = (await git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'])).trim();
  } catch (error) {
    if (error.code === 1) return { repository, findings: [] };
    throw error;
  }

  let hits;
  try {
    hits = await git(cwd, ['grep', '--no-color', '--no-textconv', '--no-recurse-submodules', '-Iilz', '-E', '-e', grepPattern, revision, '--']);
  } catch (error) {
    if (error.code === 1) return { repository, findings: [] };
    throw error;
  }

  const findings = [];
  for (const hit of hits.split('\0')) {
    if (!hit) continue;
    const path = hit.slice(revision.length + 1); // git grep prefixes each path with "<tree>:".
    const language = syntaxFor(path);
    if (!language) continue;
    const comments = new Map();
    await gitLines(cwd, ['cat-file', 'blob', `${revision}:${path}`], collectComments(language, (line, comment) => {
      if (!comments.has(line)) comments.set(line, comment);
    }));
    if (comments.size) {
      for (const finding of await dateComments(cwd, revision, path, comments)) findings.push(finding);
    }
  }
  findings.sort((a, b) => a.timestamp - b.timestamp || (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line));
  return { repository, findings };
}
