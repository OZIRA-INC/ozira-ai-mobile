import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/localStore.js', import.meta.url), 'utf8');
const executable = source.replace(/^import .*\r?\n/gm, '').replace(/^export /gm, '');

test('account switch and logout remove departing conversation files and invalidate old work', async () => {
  const files = new Map([
    ['ozira-store.json', '{"conversations":{"legacy":{}}}'],
    ['ozira-account-accountA.json', '{"ownerId":"accountA","conversations":{"private":{"id":"private"}}}'],
    ['ozira-account-accountB.json', '{"ownerId":"accountB","conversations":{"own":{"id":"own"}}}'],
  ]);
  class File {
    constructor(_directory, name) { this.name = name; }
    get exists() { return files.has(this.name); }
    async text() { return files.get(this.name); }
    delete() { files.delete(this.name); }
  }

  const storage = new Function('File', 'Paths', `${executable}
    return { setConversationOwner, getCachedConversation, conversationSessionLease };
  `)(File, { document: { list: () => [...files.keys()].map(name => new File(null, name)) } });

  storage.setConversationOwner('accountA');
  assert.equal(files.has('ozira-store.json'), false);
  assert.equal((await storage.getCachedConversation('private')).id, 'private');
  assert.equal(files.has('ozira-account-accountB.json'), false, 'cold start discards caches for other accounts');
  const priorLease = storage.conversationSessionLease();

  storage.setConversationOwner('accountB');
  assert.equal(priorLease(), false);
  assert.equal(files.has('ozira-account-accountA.json'), false);
  assert.equal(await storage.getCachedConversation('private'), null);
  assert.equal(await storage.getCachedConversation('own'), null);

  storage.setConversationOwner(null);
  assert.equal(files.has('ozira-account-accountB.json'), false);
  await assert.rejects(storage.getCachedConversation('own'), { code: 'ACCOUNT_CHANGED' });
});
