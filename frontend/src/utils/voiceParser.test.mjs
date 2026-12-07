import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeGujaratiDigits, parseSpokenDays } from './voiceParser.js';

test('normalizeGujaratiDigits converts Gujarati numerals to ASCII', () => {
  assert.equal(normalizeGujaratiDigits('૪૫ દિવસ'), '45 દિવસ');
  assert.equal(normalizeGujaratiDigits('૩૬૫'), '365');
});

test('parseSpokenDays parses Hinglish, Gujarati, and English day phrases', () => {
  assert.equal(parseSpokenDays('45 divas'), 45);
  assert.equal(parseSpokenDays('45 દિવસ'), 45);
  assert.equal(parseSpokenDays('૪૫ દિવસ'), 45);
  assert.equal(parseSpokenDays('10 days mate'), 10);
  assert.equal(parseSpokenDays('365'), 365);
  assert.equal(parseSpokenDays('2000 divas'), 1095); // clamped to 1095
});

test('parseSpokenDays parses Gujarati/Hinglish word durations', () => {
  assert.equal(parseSpokenDays('એક મહિનો'), 30);
  assert.equal(parseSpokenDays('ek mahino'), 30);
  assert.equal(parseSpokenDays('એક વર્ષ'), 365);
  assert.equal(parseSpokenDays('બે વર્ષ'), 730);
  assert.equal(parseSpokenDays('પિસ્તાલીસ દિવસ'), 45);
  assert.equal(parseSpokenDays('hello world'), null);
});
