import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_CUSTOM_DAYS,
  MIN_CUSTOM_DAYS,
  clampCustomDays,
  computeExpiryDateISO,
  stepCustomDays,
} from './customDays.js';

test('clampCustomDays bounds values between 1 and 1095', () => {
  assert.equal(MIN_CUSTOM_DAYS, 1);
  assert.equal(MAX_CUSTOM_DAYS, 1095);
  assert.equal(clampCustomDays(0), 1);
  assert.equal(clampCustomDays(-5), 1);
  assert.equal(clampCustomDays('abc'), 1);
  assert.equal(clampCustomDays(365), 365);
  assert.equal(clampCustomDays('1095'), 1095);
  assert.equal(clampCustomDays(2000), 1095);
});

test('stepCustomDays handles -10, -1, +1, +10 steppers with clamping', () => {
  assert.equal(stepCustomDays(5, -10), 1);
  assert.equal(stepCustomDays(15, -10), 5);
  assert.equal(stepCustomDays(15, -1), 14);
  assert.equal(stepCustomDays(15, 1), 16);
  assert.equal(stepCustomDays(15, 10), 25);
  assert.equal(stepCustomDays(1090, 10), 1095);
});

test('computeExpiryDateISO computes today + customDays accurately', () => {
  const base = new Date(2026, 11, 7); // 2026-12-07
  assert.equal(computeExpiryDateISO(1, base), '2026-12-08');
  assert.equal(computeExpiryDateISO(30, base), '2027-01-06');
  assert.equal(computeExpiryDateISO(365, base), '2027-12-07');
  assert.equal(computeExpiryDateISO(1095, base), '2029-12-06');
});
