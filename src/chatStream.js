// Read the shared /api/chat SSE protocol using Expo's native response stream.
// Decode complete lines so split multibyte characters survive even on runtimes
// that only support complete-buffer TextDecoder calls.
const MAX_EVENT_BYTES = 512 * 1024;

export async function readChatStream(body, onDelta) {
  if (!body?.getReader) throw new Error('Chat stream body is unavailable.');
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let line = [];
  let type = '';
  let payload = '';
  let done = false;
  try {
    for (;;) {
      const chunk = await reader.read();
      done = chunk.done;
      if (done) throw new Error('The streamed reply ended before completion.');
      for (const byte of chunk.value) {
        if (byte !== 10) {
          line.push(byte);
          if (line.length + payload.length > MAX_EVENT_BYTES) throw new Error('Chat stream event is too large.');
          continue;
        }
        const field = decoder.decode(Uint8Array.from(line)).replace(/\r$/, '');
        line = [];
        if (field.startsWith('event: ')) type = field.slice(7);
        else if (field.startsWith('data: ')) payload = field.slice(6);
        else if (field === '') {
          if (payload) {
            const data = JSON.parse(payload);
            if (type === 'delta') {
              if (typeof data?.text !== 'string') throw new Error('Invalid chat stream delta.');
              onDelta(data.text);
            } else if (type === 'result') {
              if (typeof data?.reply !== 'string') throw new Error('Invalid chat stream result.');
              return data;
            } else if (type === 'error') {
              throw Object.assign(new Error(data?.error || 'The streamed reply failed.'), { code: data?.code });
            }
          }
          type = '';
          payload = '';
        }
      }
    }
  } finally {
    if (!done) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
