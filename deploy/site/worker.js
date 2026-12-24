// Gives out Mirokogram from GitHub Pages at an address of its own, for Cloudflare Workers.
//
// The page on GitHub keeps working beside it. Accounts and settings live in the browser under each address apart, so
// nobody has to move. New versions appear here by themselves. Nothing is written down, and messages don't pass here:
// the app talks to Telegram directly.

const SOURCE = 'https://denandr2010-design.github.io/mirokogram';
// The name of such a file changes together with its content
const RE_HASHED = /-[\w-]{8}\.(js|css|woff2|svg|png|jpe?g|webp|avif|tgs|bin|json|wasm)$/;
const REQUEST_HEADERS = ['accept', 'accept-language', 'if-modified-since', 'if-none-match', 'if-range', 'range'];
const HIDDEN_HEADERS = [
  'server', 'via', 'x-cache', 'x-cache-hits', 'x-fastly-request-id', 'x-github-request-id', 'x-github-edge-region',
  'x-proxy-cache', 'x-served-by', 'x-timer',
];

export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const { pathname, search } = new URL(request.url);
    const headers = new Headers();
    REQUEST_HEADERS.forEach((name) => {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    });
    const original = await fetch(`${SOURCE}${pathname}${search}`, {
      method: request.method, headers, redirect: 'manual',
    });

    const response = new Response(original.body, original);
    HIDDEN_HEADERS.forEach((name) => response.headers.delete(name));
    // `no-transform` keeps scripts of Cloudflare's own analytics out of the page
    response.headers.set('cache-control', original.ok && RE_HASHED.test(pathname)
      ? 'public, max-age=31536000, immutable' : 'max-age=600, no-transform');
    const location = original.headers.get('location');
    if (location?.startsWith(SOURCE)) response.headers.set('location', location.slice(SOURCE.length) || '/');
    return response;
  },
};
