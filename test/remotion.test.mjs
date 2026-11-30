import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkId, parseCompositions, usesRemotion } from '../lib/remotion.mjs';
import { readyUrl } from '../lib/studio.mjs';

test('parseCompositions reads the ids on the last line', () => {
  assert.deepEqual(parseCompositions('Got Headless Shell\nLogo Title HelloWorld\n'), ['Logo', 'Title', 'HelloWorld']);
  assert.deepEqual(parseCompositions(''), []);
});

test('usesRemotion looks at dependencies and devDependencies', () => {
  assert.equal(usesRemotion({ dependencies: { remotion: '4' } }), true);
  assert.equal(usesRemotion({ devDependencies: { '@remotion/cli': '4' } }), true);
  assert.equal(usesRemotion({ dependencies: { react: '19' } }), false);
  assert.equal(usesRemotion(null), false);
});

test('checkId refuses anything that is not a composition id', () => {
  assert.equal(checkId('Hello-World_2'), 'Hello-World_2');
  assert.throws(() => checkId('a; rm -rf ~'));
  assert.throws(() => checkId('../x'));
  assert.throws(() => checkId(''));
});

test('readyUrl finds the local URL in Studio\'s output', () => {
  assert.equal(readyUrl('Server ready - Local: http://localhost:3001, Network: http://192.168.2.1:3001'), 'http://localhost:3001');
  assert.equal(readyUrl('Server ready - Local: \u001b[4mhttp://localhost:3998\u001b[24m, Network: x'), 'http://localhost:3998');
  assert.equal(readyUrl('Building...'), null);
});
