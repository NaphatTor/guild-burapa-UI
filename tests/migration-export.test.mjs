import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { prepareExport } from '../scripts/migration/prepare-export.mjs';

const record = (gameName, seeds, id = 'm1') => ({ id, gameName, nickname: '', active: true, seeds });
const snapshot = (members, flowers = []) => ({ schemaVersion: 1, kind: 'legacyStorageSnapshot', storage: {
  'guild-seed-v4-members': JSON.stringify(members), 'guild-seed-v4-extra-flowers': JSON.stringify(flowers) } });
test('starter export is pure and marks that no browser snapshot was read', () => {
  const members = [record('Fixture A', ['Rose'])], before = JSON.stringify(members);
  const output = prepareExport(members, ['Rose'], [], '2026-01-01T00:00:00Z');
  assert.equal(output.sources.browserSnapshots, 0); assert.equal(JSON.stringify(members), before);
  assert.deepEqual(output.memberSeeds, [{ gameName: 'Fixture A', flowerNames: ['Rose'] }]);
});
test('saved seed sets replace starter sets; extra members and collisions are preserved for API validation', () => {
  const output = prepareExport([record('Fixture A', ['Old'])], ['Old'], [snapshot([
    record('Fixture A', ['New']), record('Fixture B', ['Lily'], 'm1')
  ])]);
  assert.deepEqual(output.memberSeeds[0].flowerNames, ['New']); assert.equal(output.members.length, 2);
  assert.equal(output.members[0].legacyId, output.members[1].legacyId);
});
test('multiple snapshots retain different sets for importer union and do not silently drop invalid storage', () => {
  const output = prepareExport([], [], [snapshot([record('Fixture A', ['Rose'])]), snapshot([record('Fixture A', ['Lily'])])]);
  assert.equal(output.memberSeeds.length, 2);
  assert.throws(() => prepareExport([], [], [{ ...snapshot([]), storage: { 'guild-seed-v4-members': '{', 'guild-seed-v4-extra-flowers': '[]' } }]), /MALFORMED_JSON/);
  assert.throws(() => prepareExport([], [], [snapshot([{ ...record('A', []), unexpected: 'value' }])]), /UNKNOWN_MEMBER_FIELDS/);
});
test('missing browser data falls back explicitly without inventing an actual export', () => {
  const output = prepareExport([record('Fixture A', ['Rose'])], ['Rose'], [{ schemaVersion: 1, kind: 'legacyStorageSnapshot', storage: {
    'guild-seed-v4-members': null, 'guild-seed-v4-extra-flowers': null } }]);
  assert.equal(output.warnings.length, 3); assert.equal(output.members.length, 1);
});
test('browser helper exports only legacy keys without writing storage or contacting any network', async () => {
  const dom = new JSDOM('<html></html>', { url: 'http://legacy.local/', runScripts: 'outside-only' });
  const values = { 'guild-seed-v4-members': JSON.stringify([record('Fixture A', ['Rose'])]), 'guild-seed-v4-extra-flowers': '[]' };
  dom.window.localStorage.setItem('unrelated-auth-key', 'fixture-only');
  for (const [key, value] of Object.entries(values)) dom.window.localStorage.setItem(key, value);
  const before = JSON.stringify({ ...dom.window.localStorage }); let blob, clicked = false;
  dom.window.Blob = class { constructor(parts) { blob = JSON.parse(parts.join('')); } };
  dom.window.URL.createObjectURL = () => 'blob:fixture'; dom.window.URL.revokeObjectURL = () => {};
  dom.window.HTMLAnchorElement.prototype.click = () => { clicked = true; };
  dom.window.fetch = () => { throw Error('Network forbidden'); };
  dom.window.eval(await readFile('scripts/migration/export-browser.js', 'utf8'));
  assert.equal(clicked, true); assert.deepEqual(JSON.parse(JSON.stringify(blob.storage)), values);
  assert.equal(JSON.stringify({ ...dom.window.localStorage }), before); dom.window.close();
});
