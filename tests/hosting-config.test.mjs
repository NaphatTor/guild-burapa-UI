import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import browserslist from 'browserslist';

const config = JSON.parse(await readFile('firebase.json', 'utf8'));
const rules = config.hosting.headers ?? [];
const all = rules.find((r) => r.source === '**');
const header = (key) => all?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

test('Production browser targets retain older iOS Safari compatibility', () => {
  const targets = browserslist();
  assert.ok(targets.some((target) => /^ios_saf 15\./.test(target)), 'Include iOS Safari 15 to preserve the older syntax output');
  assert.ok(targets.some((target) => /^ios_saf 16\./.test(target)), 'Include iOS Safari 16 for iPhone X');
});

test('Hosting sends baseline security headers on every path', () => {
  assert.ok(all, 'a "**" headers rule must exist');
  assert.equal(header('X-Content-Type-Options'), 'nosniff');
  assert.equal(header('X-Frame-Options'), 'DENY');
  assert.equal(header('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.match(header('Permissions-Policy') ?? '', /camera=\(\)/);
});

test('Hosting keeps the SPA rewrite and serves only the built app', () => {
  assert.equal(config.hosting.public, 'dist/guild-seed-finder/browser');
  assert.deepEqual(config.hosting.rewrites, [{ source: '**', destination: '/index.html' }]);
});

test('Hosting config has no emulator or non-Hosting section that could widen access', () => {
  assert.deepEqual(Object.keys(config), ['hosting']);
});
