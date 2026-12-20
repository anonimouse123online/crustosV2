import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MutationObserver, QueryClient } from '@tanstack/query-core';

test('Daily Check mutation hook does not pass a dependency array as its QueryClient', async () => {
  assert.throws(() => new MutationObserver([], {}), /defaultMutationOptions is not a function/);
  assert.doesNotThrow(() => new MutationObserver(new QueryClient(), {}));

  const source = await readFile(new URL('./InventoryChecks.jsx', import.meta.url), 'utf8');
  const mutationStart = source.indexOf('const saveMutation = useMutation(');
  const mutationEnd = source.indexOf('const todaysChecks', mutationStart);
  assert.notEqual(mutationStart, -1, 'Daily Check save mutation should exist');
  assert.notEqual(mutationEnd, -1, 'Daily Check save mutation should have a clear end');
  const mutationCall = source.slice(mutationStart, mutationEnd);
  assert.match(mutationCall, /\n  \}\);/);
  assert.doesNotMatch(mutationCall, /\n  \},\s*\[/);
});
