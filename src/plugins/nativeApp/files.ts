import { callNative, getNativeInfo, subscribeToNative } from './bridge';

type FileSource = { name: string; type?: string; url?: string; blob?: Blob };

const CHUNK_SIZE = 512 * 1024;
const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4',
  mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', pdf: 'application/pdf',
  zip: 'application/zip', txt: 'text/plain', apk: 'application/vnd.android.package-archive',
};

// The other side writes one file at a time
let queue: Promise<unknown> = Promise.resolve();

/** Returns the folder where the file is now */
export function saveFile(file: FileSource) {
  return enqueue(() => send(file));
}

export function shareFiles(files: File[], text?: string) {
  return enqueue(async () => {
    for (let index = 0; index < files.length; index++) {
      await send({ name: files[index].name, type: files[index].type, blob: files[index] }, {
        index, text, isForSharing: true, isLast: index === files.length - 1,
      });
    }
  });
}

function enqueue<T>(task: () => Promise<T>) {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
}

async function send({ name, type, url, blob }: FileSource, options?: Record<string, unknown>) {
  const response = blob ? new Response(blob) : await fetch(url!);
  if (!response.ok || !response.body) throw new Error('No content');
  const extension = name.split('.').pop()!.toLowerCase();
  const contentType = [type, response.headers.get('content-type')?.split(';')[0]].find((item) => (
    item && item !== 'application/octet-stream' && item.includes('/')
  )) || TYPES[extension];

  const reader = response.body.getReader();
  if (!await exchange(() => callNative('file', {
    ...options, name: withExtension(name, contentType), type: contentType || 'application/octet-stream',
  }))) {
    callNative('fileEnd', { isFailed: true });
    throw new Error('No room');
  }

  let isFailed = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (let start = 0; start < value.length; start += CHUNK_SIZE) {
        const chunk = value.slice(start, start + CHUNK_SIZE);
        if (!await exchange(() => sendChunk(chunk))) throw new Error('No room');
      }
    }
  } catch {
    isFailed = true;
  }
  const folder = await exchange(() => callNative('fileEnd', { isFailed }), 'fileDone');
  if (folder === false) throw new Error('Not saved');
  return String(folder);
}

function sendChunk(chunk: Uint8Array<ArrayBuffer>) {
  if (getNativeInfo().canSendBuffers) {
    window.mgBridge!.postMessage(chunk.buffer);
    return;
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < chunk.length; i += step) binary += String.fromCharCode(...chunk.subarray(i, i + step));
  callNative('fileText', { data: btoa(binary) });
}

function exchange(request: NoneToVoidFunction, answer = 'fileNext') {
  return new Promise<string | boolean>((resolve) => {
    const unsubscribe = subscribeToNative(answer, ({ value }) => {
      unsubscribe();
      resolve(value);
    });
    request();
  });
}

function withExtension(name: string, type?: string) {
  if (/\.\w{1,8}$/.test(name) || !type) return name;
  const extension = Object.entries(TYPES).find(([, value]) => value === type)?.[0];
  return extension ? `${name}.${extension}` : name;
}
