#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { link, open, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs, stripVTControlCharacters } from 'node:util';
import { ageAt } from '../lib/age.mjs';
import { renderCard } from '../lib/card.mjs';
import { scanRepository } from '../lib/scan.mjs';

const help = `Temporary Forever · birthday cards for aging workarounds

Usage: temporary-forever [repository] [options]
       temporary-forever --demo [options]

Scan the current checkout's committed HEAD. An omitted repository means the
current directory. Dates are the last touch reported by Git blame.

  --limit N         Show the oldest N matches (default: 5)
  --card FILE.png   Export the oldest match as a birthday card to a new file
  --json            Print the findings as JSON
  --demo            Try a fictional six-year-old workaround
  -h, --help        Show this help
`;

const demo = {
  repository: 'checkout-service',
  findings: [{
    path: 'src/payments/retry.js',
    line: 42,
    comment: 'TODO: remove after the weekend migration.',
    timestamp: Date.UTC(2020, 11, 1) / 1000,
    commit: 'decaf42',
  }],
};

function printable(text) {
  return stripVTControlCharacters(text).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
    (char) => '\\u{' + char.codePointAt(0).toString(16) + '}');
}

function printReport({ repository, findings }) {
  console.log('TEMPORARY FOREVER  /  ' + printable(repository));
  if (!findings.length) {
    console.log('No matching workaround comments in the committed source.');
    return;
  }
  const [oldest, ...others] = findings;
  console.log('\n    i i i     ' + oldest.anniversaryLabel);
  console.log('   [~~~~~]    “' + printable(oldest.comment) + '”');
  console.log('   [_____]    ' + printable(oldest.path) + ':' + oldest.line);
  console.log('\nLast touched ' + oldest.committedDate + ' · ' + oldest.commit.slice(0, 8));
  if (others.length) console.log('\nAlso still here');
  for (const finding of others) {
    console.log('  ' + finding.ageLabel + '  ' + printable(finding.path) + ':' + finding.line + '  ' + printable(finding.comment));
  }
}

async function exportCard(file, data) {
  const destination = resolve(file);
  const temporary = join(dirname(destination), '.temporary-forever-' + randomUUID() + '.tmp');
  const bytes = renderCard(data);
  const handle = await open(temporary, 'wx');
  // Link the completed image into place only if the requested name is free.
  try {
    try {
      await handle.writeFile(bytes);
    } finally {
      await handle.close();
    }
    await link(temporary, destination);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('File already exists. Choose a new card filename: ' + file);
    throw error;
  } finally {
    await unlink(temporary);
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      limit: { type: 'string', default: '5' },
      card: { type: 'string' },
      json: { type: 'boolean' },
      demo: { type: 'boolean' },
    },
  });
  if (values.help) return console.log(help);
  if (positionals.length > 1 || (values.demo && positionals.length)) throw new Error('Choose one repository, or use --demo on its own.');
  const limit = Number(values.limit);
  if (!/^\d+$/.test(values.limit) || !Number.isSafeInteger(limit) || limit < 1) throw new Error('--limit needs a positive whole number.');
  if (values.card !== undefined && !/\.png$/i.test(values.card)) throw new Error('--card needs a filename ending in .png.');

  const now = values.demo ? new Date('2026-12-01T12:00:00Z') : new Date();
  const scanned = values.demo ? demo : await scanRepository(positionals[0] || '.');
  const findings = scanned.findings.slice(0, limit).map(item => ({ ...item, ...ageAt(item.timestamp, now) }));
  const report = { repository: scanned.repository, findings };
  if (values.card && findings.length) {
    await exportCard(values.card, { repository: scanned.repository, ...findings[0] });
    console.error('Card saved to ' + printable(resolve(values.card)));
  }
  if (values.demo && !values.json) console.log('Fictional demo · 2026-12-01\n');
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report);
}

main().catch(error => {
  console.error('temporary-forever: ' + printable(error.message));
  process.exitCode = 1;
});
