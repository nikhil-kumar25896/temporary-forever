import assert from 'node:assert/strict';
import test from 'node:test';
import { ageAt } from '../lib/age.mjs';

const age = (start, end) => ageAt(Date.parse(start) / 1000, new Date(end));

test('anniversaries use completed UTC calendar years, including leap days', () => {
  assert.equal(age('2020-02-29','2021-02-27').ageLabel, '11 months');
  assert.equal(age('2020-02-29','2021-02-28').anniversaryLabel, 'Happy 1st birthday!');
  assert.equal(age('2003-10-12','2016-10-12').anniversaryLabel, 'Happy 13th birthday!');
  assert.equal(age('2003-10-12','2024-10-12').anniversaryLabel, 'Happy 21st birthday!');
});

test('new workarounds have day and month ages', () => {
  assert.equal(age('2026-01-31','2026-02-01').ageLabel, '1 day');
  assert.equal(age('2026-01-31','2026-02-28').ageLabel, '1 month');
  assert.equal(age('2026-01-31','2026-01-31').ageLabel, 'today');
  assert.equal(age('2026-02-02','2026-02-01').ageLabel, 'future-dated');
});
