import AES from '@cryptography/aes';

// Reads ZIP archives, also the ones closed with a password: with the old cipher of ZIP and with AES of WinZip

export type ZipEntry = { name: string; data: Uint8Array };

type EntryInfo = {
  name: string;
  flags: number;
  method: number;
  crc: number;
  time: number;
  packedSize: number;
  size: number;
  offset: number;
  extra: Uint8Array;
};

export class ZipPasswordError extends Error {}

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const END_SIZE = 22;
const MAX_COMMENT_SIZE = 65535;
const MAX_ENTRY_SIZE = 64 * 1024 * 1024;
const ENCRYPTED_FLAG = 1;
const LATE_SIZE_FLAG = 8;
const AES_METHOD = 99;
const AES_EXTRA_ID = 0x9901;
const AES_CHECK_SIZE = 2;
const AES_AUTH_SIZE = 10;
const AES_ITERATIONS = 1000;
const OLD_HEADER_SIZE = 12;
const BLOCK_SIZE = 16;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

export async function unzip(file: Blob, password: string, filter: (name: string) => boolean) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries: ZipEntry[] = [];
  for (const info of readDirectory(bytes)) {
    if (info.name.endsWith('/') || info.size > MAX_ENTRY_SIZE || !filter(info.name)) continue;
    entries.push({ name: info.name, data: await readEntry(bytes, info, password) });
  }
  return entries;
}

function readDirectory(bytes: Uint8Array) {
  const view = getView(bytes);
  let end = bytes.length - END_SIZE;
  while (end >= 0 && view.getUint32(end, true) !== END_SIGNATURE) {
    end--;
    if (end < bytes.length - END_SIZE - MAX_COMMENT_SIZE) end = -1;
  }
  if (end < 0) throw new Error('Not a ZIP archive');

  const entries: EntryInfo[] = [];
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count && view.getUint32(at, true) === ENTRY_SIGNATURE; i++) {
    const nameSize = view.getUint16(at + 28, true);
    const extraSize = view.getUint16(at + 30, true);
    const nameAt = at + 46;
    entries.push({
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      time: view.getUint16(at + 12, true),
      crc: view.getUint32(at + 16, true),
      packedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
      name: new TextDecoder().decode(bytes.subarray(nameAt, nameAt + nameSize)),
      extra: bytes.subarray(nameAt + nameSize, nameAt + nameSize + extraSize),
    });
    at = nameAt + nameSize + extraSize + view.getUint16(at + 32, true);
  }
  return entries;
}

async function readEntry(bytes: Uint8Array, info: EntryInfo, password: string) {
  const view = getView(bytes);
  const start = info.offset + 30 + view.getUint16(info.offset + 26, true) + view.getUint16(info.offset + 28, true);
  let packed = bytes.slice(start, start + info.packedSize);
  let { method } = info;

  if (info.flags & ENCRYPTED_FLAG) {
    if (!password) throw new ZipPasswordError();
    if (method === AES_METHOD) {
      const { strength, realMethod } = readAesInfo(info.extra);
      method = realMethod;
      packed = await decryptAes(packed, password, strength);
    } else {
      packed = decryptOld(packed, password, info.flags & LATE_SIZE_FLAG ? info.time >>> 8 : info.crc >>> 24);
    }
  }

  if (method === 0) return packed;
  if (method !== 8) throw new Error('Unknown compression');
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  try {
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (err) {
    // The old cipher checks a single byte, so a wrong password may get through and give garbage
    if (info.flags & ENCRYPTED_FLAG) throw new ZipPasswordError();
    throw err;
  }
}

function decryptOld(bytes: Uint8Array<ArrayBuffer>, password: string, check: number) {
  let [a, b, c] = [0x12345678, 0x23456789, 0x34567890];
  const update = (byte: number) => {
    a = CRC_TABLE[(a ^ byte) & 0xff] ^ (a >>> 8);
    b = (Math.imul(b + (a & 0xff), 134775813) + 1) | 0;
    c = CRC_TABLE[(c ^ (b >>> 24)) & 0xff] ^ (c >>> 8);
  };
  new TextEncoder().encode(password).forEach(update);

  const result = bytes.map((byte) => {
    const key = (c | 2) & 0xffff;
    const plain = byte ^ (((key * (key ^ 1)) >>> 8) & 0xff);
    update(plain);
    return plain;
  });
  if (result[OLD_HEADER_SIZE - 1] !== check) throw new ZipPasswordError();
  return result.slice(OLD_HEADER_SIZE);
}

function readAesInfo(extra: Uint8Array) {
  const view = getView(extra);
  for (let at = 0; at + 4 <= extra.length; at += 4 + view.getUint16(at + 2, true)) {
    if (view.getUint16(at, true) !== AES_EXTRA_ID) continue;
    return { strength: extra[at + 8], realMethod: view.getUint16(at + 9, true) };
  }
  throw new Error('Unknown encryption');
}

async function decryptAes(bytes: Uint8Array<ArrayBuffer>, password: string, strength: number) {
  const saltSize = 4 + strength * 4;
  const keySize = 8 + strength * 8;
  const passwordBytes = new TextEncoder().encode(password);
  const base = await crypto.subtle.importKey('raw', passwordBytes, 'PBKDF2', false, ['deriveBits']);
  const derived = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-1', salt: bytes.slice(0, saltSize), iterations: AES_ITERATIONS,
  }, base, (keySize * 2 + AES_CHECK_SIZE) * 8));
  if (derived[keySize * 2] !== bytes[saltSize] || derived[keySize * 2 + 1] !== bytes[saltSize + 1]) {
    throw new ZipPasswordError();
  }

  // The counter of WinZip goes from its first byte, which the browser can't do itself
  const cipher = new AES(toWords(derived.subarray(0, keySize)));
  const data = bytes.slice(saltSize + AES_CHECK_SIZE, bytes.length - AES_AUTH_SIZE);
  const counter = new Uint8Array(BLOCK_SIZE);
  for (let at = 0; at < data.length; at += BLOCK_SIZE) {
    for (let i = 0; i < BLOCK_SIZE; i++) {
      counter[i] = (counter[i] + 1) & 0xff;
      if (counter[i]) break;
    }
    const block = cipher.encrypt(toWords(counter));
    for (let i = 0; i < BLOCK_SIZE && at + i < data.length; i++) data[at + i] ^= block[i >> 2] >>> (24 - (i % 4) * 8);
  }
  return data;
}

function toWords(bytes: Uint8Array) {
  const view = getView(bytes);
  return Uint32Array.from({ length: bytes.length / 4 }, (_, index) => view.getUint32(index * 4));
}

function getView(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
