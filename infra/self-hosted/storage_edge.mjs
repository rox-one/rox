/**
 * Cloudflare Worker that serves files kept in R2 under the app's own address.
 *
 * It stands in for `storage-routes.caddy` when file bytes live in R2: links
 * keep their `/local-storage/` and `/static-file/file/` form, which installed
 * apps are limited to, while the bytes skip the server. It holds no key. A
 * signed link is checked by R2, a CloudFront-style one by `storage_gate.py` on
 * the server, and a static file is read by its unguessable id through a
 * binding, so neither bucket is public.
 *
 * Environment: STORAGE_URL (R2's S3 endpoint, without a path) and the
 * STATIC_FILES binding. Never log a request: a signed link is a credential.
 */

const SIGNED_PREFIX = '/local-storage/';
const STATIC_FILE = /^\/static-file\/(file\/[A-Za-z0-9_-]+)$/;
const SIGNED_METHODS = new Set(['GET', 'HEAD', 'PUT', 'OPTIONS']);

/** Everything storage reads; a cookie or the app's token must not reach it. */
const FORWARDED_HEADERS = [
  'access-control-request-headers',
  'access-control-request-method',
  'cache-control',
  'content-disposition',
  'content-encoding',
  'content-length',
  'content-md5',
  'content-type',
  'if-match',
  'if-modified-since',
  'if-none-match',
  'if-range',
  'if-unmodified-since',
  'origin',
  'range',
];

// The same rule as infra/packages/shared/src/file_host_response.ts, which
// explains it; storage_edge.test.mjs compares the two.
const INLINE_TYPES = new Set([
  'application/pdf',
  'image/avif',
  'image/bmp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/tiff',
  'image/vnd.microsoft.icon',
  'image/webp',
  'image/x-icon',
]);
const ESSENCE = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/;
const SANDBOX = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const STATIC_SANDBOX =
  "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";

/** A header a browser reads as plain ASCII, or null. */
function plain(value) {
  return value === null || /[^\t\x20-\x7e]/.test(value) ? null : value;
}

function showsInline(contentType) {
  const value = plain(contentType)?.toLowerCase();
  if (value === undefined || value.includes(',')) return false;
  const essence = value.split(';')[0].replace(/^[ \t]+|[ \t]+$/g, '');
  if (!ESSENCE.test(essence)) return false;
  return INLINE_TYPES.has(essence) || /^(audio|video)\//.test(essence);
}

/** The stored file name kept, whatever type the disposition had. */
function asAttachment(disposition) {
  const params = plain(disposition)?.match(/;.*$/)?.[0];
  return `attachment${params ?? ''}`;
}

/** Sets what keeps a stored file from running as a page of the app. */
export function guardFile(status, headers) {
  if (status >= 300 && status < 400) return;
  headers.set('x-content-type-options', 'nosniff');
  if (showsInline(headers.get('content-type'))) return;
  headers.set('content-security-policy', SANDBOX);
  if (status < 300) {
    headers.set(
      'content-disposition',
      asAttachment(headers.get('content-disposition'))
    );
  }
}

function refused(status) {
  return new Response(null, { status });
}

async function signedLink(request, url, env) {
  // A signed link names its key; without one nothing would be checked.
  if (!url.searchParams.get('X-Amz-Credential')) {
    // The gate on the server answers with a signed link, or refuses.
    return url.searchParams.get('Key-Pair-Id') ? fetch(request) : refused(403);
  }
  if (!SIGNED_METHODS.has(request.method)) return refused(405);

  const headers = new Headers();
  for (const [name, value] of request.headers) {
    if (FORWARDED_HEADERS.includes(name) || name.startsWith('x-amz-')) {
      headers.set(name, value);
    }
  }
  const reads = request.method === 'GET' || request.method === 'HEAD';
  const path = url.pathname.slice(SIGNED_PREFIX.length - 1);
  const answer = await fetch(`${env.STORAGE_URL}${path}${url.search}`, {
    method: request.method,
    headers,
    body: request.body,
    redirect: 'manual',
    // A cached answer would outlive the link it was given for. On an upload
    // the option adds a Cache-Control header that storage keeps with the file.
    ...(reads && { cache: 'no-store' }),
  });
  const response = new Response(answer.body, answer);
  if (reads) guardFile(response.status, response.headers);
  return response;
}

/** `Content-Range` and length of the part of a file R2 answered with. */
function rangeOf(object) {
  const { size, range } = object;
  const length = range.suffix ?? range.length ?? size - (range.offset ?? 0);
  const offset = range.suffix ? size - range.suffix : (range.offset ?? 0);
  return { offset, length: Math.min(length, size - offset) };
}

/**
 * Lets the desktop and mobile apps, which are another origin, read the bytes.
 * Anyone with the id can, and no cookie changes the answer.
 */
function allowReading(request, headers) {
  const origin = request.headers.get('origin');
  headers.set('vary', 'Origin');
  if (origin === null) return;
  headers.set('access-control-allow-origin', origin);
  headers.set('access-control-allow-credentials', 'true');
  headers.set(
    'access-control-expose-headers',
    'Content-Length, Content-Range, Content-Type, ETag, Last-Modified'
  );
}

/** R2's error for a range that starts past the end of the file. */
function isUnsatisfiable(error) {
  return String(error?.message).includes('(10039)');
}

/** Whether `If-Range` names another version than the one in the bucket. */
function replacedSince(ifRange, object) {
  return (
    ifRange !== null &&
    ifRange !== object.httpEtag &&
    ifRange !== object.uploaded.toUTCString()
  );
}

/** The file, or the part asked for; `isPart` says which. */
async function readFile(request, key, env) {
  if (request.method === 'HEAD') {
    return { object: await env.STATIC_FILES.head(key) };
  }
  const options = { onlyIf: request.headers };
  if (!request.headers.has('range')) {
    return { object: await env.STATIC_FILES.get(key, options) };
  }
  const ifRange = request.headers.get('if-range');
  // R2 ignores If-Range. A start past the end of a file that got shorter is an
  // error, so the version is compared before the part is read.
  const stored = ifRange && (await env.STATIC_FILES.head(key));
  if (stored && replacedSince(ifRange, stored)) {
    return { object: await env.STATIC_FILES.get(key, options) };
  }
  options.range = request.headers;
  return { object: await env.STATIC_FILES.get(key, options), isPart: true };
}

async function staticFile(request, key, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return refused(404);
  }
  let object;
  let isPart;
  try {
    ({ object, isPart } = await readFile(request, key, env));
  } catch (error) {
    if (isUnsatisfiable(error)) return refused(416);
    throw error;
  }
  if (object === null) return refused(404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('last-modified', object.uploaded.toUTCString());
  headers.set('accept-ranges', 'bytes');
  headers.set('content-security-policy', STATIC_SANDBOX);
  headers.set('x-content-type-options', 'nosniff');
  allowReading(request, headers);
  if (request.method === 'HEAD') {
    headers.set('content-length', String(object.size));
    return new Response(null, { headers });
  }
  if (!('body' in object)) {
    const cached =
      request.headers.has('if-none-match') ||
      request.headers.has('if-modified-since');
    return new Response(null, { status: cached ? 304 : 412, headers });
  }
  if (!isPart || !object.range) {
    return new Response(object.body, { headers });
  }
  const { offset, length } = rangeOf(object);
  headers.set(
    'content-range',
    `bytes ${offset}-${offset + length - 1}/${object.size}`
  );
  return new Response(object.body, { status: 206, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(SIGNED_PREFIX)) {
      return signedLink(request, url, env);
    }
    const key = url.pathname.match(STATIC_FILE)?.[1];
    return key ? staticFile(request, key, env) : fetch(request);
  },
};
