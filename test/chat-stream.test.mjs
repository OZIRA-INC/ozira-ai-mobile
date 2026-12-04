import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/chatStream.js', import.meta.url));
const { readChatStream } = await import(`data:text/javascript;base64,${source.toString('base64')}`);
const event = (kind, data) => Buffer.from(`event: ${kind}\ndata: ${JSON.stringify(data)}\n\n`);

test('native reader emits split UTF-8 text before the canonical reply', async () => {
  let controller;
  const body = new ReadableStream({ start(value) { controller = value; } });
  let notify;
  const delivered = new Promise(resolve => { notify = resolve; });
  const result = readChatStream(body, notify);
  const first = event('delta', { text: 'Hi ☀' });
  const cut = first.indexOf(Buffer.from('☀')) + 1;
  controller.enqueue(first.subarray(0, cut));
  controller.enqueue(first.subarray(cut));
  assert.equal(await delivered, 'Hi ☀');
  controller.enqueue(event('result', { reply: 'Final', credits: 2 }));
  controller.close();
  assert.deepEqual(await result, { reply: 'Final', credits: 2 });
});

test('a closed partial stream is an error', async () => {
  const body = new ReadableStream({ start(controller) {
    controller.enqueue(event('delta', { text: 'partial' }));
    controller.close();
  } });
  await assert.rejects(readChatStream(body, () => {}), /ended before completion/);
});
