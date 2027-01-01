// A relay between Telegram and the push services of phones, for Cloudflare Workers.
//
// Push services take a message only with a signature of the key that an app was subscribed with. Telegram signs
// messages of its own sites only, so here they get our signature. Their content stays encrypted for the phone: neither
// Cloudflare nor this code can read it, and nothing is written down.
//
// Needs a KV namespace bound as KEYS. The key pair is made on the first request and never leaves it, the public half is
// given out at /key.
//
// Limits live in the memory of one machine of Cloudflare, so they stop a flood rather than count exactly.

const STORE_KEY = 'vapid';
const APP_URL = 'https://denandr2010-design.github.io/mirokogram/';
const PUSH_HOSTS = [
  /(^|\.)push\.apple\.com$/, /^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/,
];
const MAX_BODY_SIZE = 8192;
const MAX_TEST_DELAY = 20;
const DEFAULT_TTL = '2419200';
const TOKEN_PERIOD = 6 * 60 * 60;
const LIMIT_PERIOD = 60 * 1000;
// A busy phone gets a few messages a second at most
const MAX_MESSAGES = 240;
const MAX_TESTS = 6;
const MAX_COUNTERS = 5000;
const CORS_HEADERS = { 'Access-Control-Allow-Origin': '*' };

let keysPromise;

export default {
  async fetch(request, env, context) {
    const { pathname, searchParams } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/key') return reply(200, (await getKeys(env, true)).publicKey);
    if (request.method !== 'POST' || !pathname.startsWith('/w/')) return reply(404, 'Not found');

    const endpoint = readEndpoint(pathname.slice(3));
    if (!endpoint) return reply(400, 'Unknown push service');
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_SIZE) return reply(413, 'Too large');

    // Telegram sends for everyone from a few addresses, so only tests are counted by the address
    const isLimited = body.byteLength ? getIsLimited(endpoint.href, MAX_MESSAGES)
      : getIsLimited(`test ${request.headers.get('CF-Connecting-IP')}`, MAX_TESTS);
    if (isLimited) return reply(429, 'Too many requests');

    // An empty message is a test: it comes late, so that there is time to leave the app
    const delay = Math.min(Number(searchParams.get('delay')) || 0, MAX_TEST_DELAY);
    if (delay && !body.byteLength) {
      const { promise, resolve } = Promise.withResolvers();
      setTimeout(resolve, delay * 1000);
      context.waitUntil(promise.then(() => send(endpoint, request.headers, body, env)));
      return reply(202, 'Wait');
    }

    const response = await send(endpoint, request.headers, body, env);
    // Telegram forgets a phone by the code of an endpoint that is gone
    return reply(response.status, response.ok ? 'Sent' : await response.text());
  },
};

const counters = new Map();

function getIsLimited(key, max) {
  const now = Date.now();
  let counter = counters.get(key);
  if (!counter || now - counter.startedAt > LIMIT_PERIOD) {
    if (counters.size >= MAX_COUNTERS) counters.clear();
    counter = { startedAt: now, count: 0 };
    counters.set(key, counter);
  }
  return ++counter.count > max;
}

async function send(endpoint, original, body, env) {
  const headers = {
    Authorization: await buildAuthorization(endpoint.origin, env),
    TTL: original.get('TTL') || DEFAULT_TTL,
    Urgency: original.get('Urgency') || 'high',
  };
  if (original.has('Topic')) headers.Topic = original.get('Topic');
  if (body.byteLength) {
    headers['Content-Type'] = 'application/octet-stream';
    headers['Content-Encoding'] = original.get('Content-Encoding') || 'aesgcm';
    if (original.has('Encryption')) headers.Encryption = original.get('Encryption');
    // The key of the sender's signature, if there is one, goes together with that signature
    const dhKey = original.get('Crypto-Key')?.split(/[;,]/).find((part) => part.trim().startsWith('dh='));
    if (dhKey) headers['Crypto-Key'] = dhKey.trim();
  }
  return fetch(endpoint.href, {
    method: 'POST', headers, body: body.byteLength ? body : undefined, redirect: 'manual',
  });
}

function readEndpoint(encoded) {
  try {
    const url = new URL(new TextDecoder().decode(fromBase64Url(encoded)));
    const isKnown = PUSH_HOSTS.some((host) => host.test(url.hostname));
    return url.protocol === 'https:' && !url.port && !url.username && isKnown ? url : undefined;
  } catch {
    return undefined;
  }
}

// Only /key makes them, so that two places of the world don't make a pair each when messages come
function getKeys(env, canCreate) {
  keysPromise ||= loadKeys(env, canCreate).catch((err) => {
    keysPromise = undefined;
    throw err;
  });
  return keysPromise;
}

async function loadKeys({ KEYS }, canCreate) {
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
  let stored = await KEYS.get(STORE_KEY, 'json');
  if (!stored) {
    if (!canCreate) throw new Error('Open /key first');
    const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
    stored = {
      privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
      publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    };
    await KEYS.put(STORE_KEY, JSON.stringify(stored));
  }
  return {
    publicKey: stored.publicKey,
    privateKey: await crypto.subtle.importKey('jwk', stored.privateKey, algorithm, false, ['sign']),
  };
}

const authorizations = new Map();

async function buildAuthorization(origin, env) {
  // Apple asks to use a token for a while rather than to make one for every message
  const period = Math.floor(Date.now() / 1000 / TOKEN_PERIOD);
  const cached = authorizations.get(origin);
  if (cached?.period === period) return cached.value;

  const { privateKey, publicKey } = await getKeys(env);
  const encode = (value) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
  const claims = { aud: origin, exp: (period + 2) * TOKEN_PERIOD, sub: APP_URL };
  const content = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode(claims)}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(content),
  );
  const value = `vapid t=${content}.${toBase64Url(new Uint8Array(signature))}, k=${publicKey}`;
  authorizations.set(origin, { period, value });
  return value;
}

function reply(status, text) {
  return new Response(text, { status, headers: CORS_HEADERS });
}

function toBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromBase64Url(text) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
}
