// node --test infra/self-hosted/storage_edge.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import worker, { guardFile } from './storage_edge.mjs';

const APP = 'https://app.example.com';
const STORAGE_URL = 'https://account.r2.example.com';
const SIGNED = 'X-Amz-Credential=id%2Fscope&X-Amz-Signature=a%2Fb';

/** Runs the worker with a stand-in for the network; returns answer and calls. */
async function run(path, { init, answer, files } = {}) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (target, options) => {
    calls.push({ target: target.url ?? target, ...options });
    return answer?.() ?? new Response('ok');
  };
  try {
    const request = new Request(`${APP}${path}`, init);
    const env = { STORAGE_URL, STATIC_FILES: files };
    return { response: await worker.fetch(request, env), calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}

/** A bucket with one 10-byte PNG, which answers the way R2's binding does. */
function bucket(seen = []) {
  const file = {
    size: 10,
    httpEtag: '"e"',
    uploaded: new Date(0),
    writeHttpMetadata: (headers) => headers.set('content-type', 'image/png'),
  };
  const has = (key) => seen.push(key) && key === 'file/id-1';
  return {
    head: async (key) => (has(key) ? file : null),
    get: async (key, { range, onlyIf }) => {
      if (!has(key)) return null;
      if (onlyIf.has('if-none-match')) return file;
      const asked = range?.get('range');
      if (asked === 'bytes=10-') {
        throw new Error('get: The requested range is not satisfiable (10039)');
      }
      const answers = {
        'bytes=2-4': { offset: 2, length: 3 },
        'bytes=-3': { suffix: 3 },
        'bytes=8-': { offset: 8 },
      };
      return { ...file, body: 'bytes', range: asked && answers[asked] };
    },
  };
}

test('a signed link goes to storage with its path and query untouched', async () => {
  const path = '/doc-storage/macro%7Ca%40example.com/a%20b%2F1';
  const { calls } = await run(`/local-storage${path}?${SIGNED}`);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].target, `${STORAGE_URL}${path}?${SIGNED}`);
  assert.equal(calls[0].redirect, 'manual');
  assert.equal(calls[0].cache, 'no-store');
});

test('storage never sees who is signed in', async () => {
  const { calls } = await run(`/local-storage/b/k?${SIGNED}`, {
    init: {
      headers: {
        authorization: 'Bearer app-token',
        cookie: 'session=1',
        range: 'bytes=0-1',
        'x-amz-checksum-sha256': 'sum',
        'x-forwarded-for': '192.0.2.1',
      },
    },
  });
  assert.deepEqual([...calls[0].headers.keys()].sort(), [
    'range',
    'x-amz-checksum-sha256',
  ]);
});

test('an upload answer is passed on as storage gave it', async () => {
  const { response, calls } = await run(`/local-storage/b/k?${SIGNED}`, {
    init: { method: 'PUT', body: 'file' },
    answer: () => new Response(null, { status: 200, headers: { etag: '"1"' } }),
  });
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].cache, undefined);
  assert.equal(response.headers.get('etag'), '"1"');
  assert.equal(response.headers.get('content-disposition'), null);
});

test('only what links are signed for reaches storage', async () => {
  for (const method of ['DELETE', 'POST']) {
    const { response, calls } = await run(`/local-storage/b/k?${SIGNED}`, {
      init: { method },
    });
    assert.deepEqual([response.status, calls.length], [405, 0]);
  }
});

test('a link nobody signed is refused without asking storage', async () => {
  for (const query of ['', '?X-Amz-Credential=', '?x=1', '?Key-Pair-Id=']) {
    const { response, calls } = await run(`/local-storage/b/k${query}`);
    assert.deepEqual([response.status, calls.length], [403, 0], query);
  }
});

test('a CloudFront-style link is checked by the gate on the server', async () => {
  const path = '/local-storage/b/k?Expires=1&Signature=s&Key-Pair-Id=k';
  const { response, calls } = await run(path, {
    answer: () =>
      new Response(null, { status: 302, headers: { location: '/next' } }),
  });
  assert.equal(calls[0].target, `${APP}${path}`);
  assert.equal(response.headers.get('location'), '/next');
});

test('the rest of the app is left to the server', async () => {
  const { calls } = await run('/static-file/api/file');
  assert.equal(calls[0].target, `${APP}/static-file/api/file`);
});

test('a static file is read by its id and never runs as a page', async () => {
  const { response, calls } = await run('/static-file/file/id-1?size=32', {
    files: bucket(),
  });
  assert.equal(calls.length, 0);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.match(response.headers.get('content-security-policy'), /^sandbox;/);
});

test('the apps, another origin, can read a static file', async () => {
  const origin = 'tauri://localhost';
  const { response } = await run('/static-file/file/id-1', {
    init: { headers: { origin } },
    files: bucket(),
  });
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.equal(response.headers.get('vary'), 'Origin');
});

test('nothing but one file by id is read from the bucket', async () => {
  const seen = [];
  for (const path of ['', 'id-1/x', '..%2Fother', 'id%2D1']) {
    await run(`/static-file/file/${path}`, { files: bucket(seen) });
  }
  assert.deepEqual(seen, []);
  const missing = await run('/static-file/file/id-2', { files: bucket() });
  assert.equal(missing.response.status, 404);
  const put = await run('/static-file/file/id-1', {
    init: { method: 'PUT', body: 'x' },
    files: bucket(),
  });
  assert.equal(put.response.status, 404);
});

test('part of a static file is answered as a part', async () => {
  const expected = {
    'bytes=2-4': 'bytes 2-4/10',
    'bytes=-3': 'bytes 7-9/10',
    'bytes=8-': 'bytes 8-9/10',
  };
  for (const [range, contentRange] of Object.entries(expected)) {
    const { response } = await run('/static-file/file/id-1', {
      init: { headers: { range } },
      files: bucket(),
    });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-range'), contentRange);
  }
  const past = await run('/static-file/file/id-1', {
    init: { headers: { range: 'bytes=10-' } },
    files: bucket(),
  });
  assert.equal(past.response.status, 416);
});

test('a download goes on only while the file is the same', async () => {
  const resume = async (ifRange, range = 'bytes=2-4') =>
    (
      await run('/static-file/file/id-1', {
        init: { headers: { range, 'if-range': ifRange } },
        files: bucket(),
      })
    ).response;
  assert.equal((await resume('"e"')).status, 206);
  assert.equal((await resume(new Date(0).toUTCString())).status, 206);
  for (const range of ['bytes=2-4', 'bytes=10-']) {
    const whole = await resume('"older"', range);
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get('content-range'), null);
  }
});

test('an unchanged static file is not sent again', async () => {
  const { response } = await run('/static-file/file/id-1', {
    init: { headers: { 'if-none-match': '"e"' } },
    files: bucket(),
  });
  assert.equal(response.status, 304);
});

test('a stored file opens or downloads exactly as behind the CDN', () => {
  const source = readFileSync(
    new URL('../packages/shared/src/file_host_response.ts', import.meta.url),
    'utf8'
  ).match(/FILE_HOST_RESPONSE_FUNCTION = (`[\s\S]*`);/)[1];
  const cdn = vm.runInNewContext(`${vm.runInNewContext(source)}; handler`);
  const types = [
    'image/png',
    'image/svg+xml',
    'IMAGE/PNG; charset=x',
    'video/mp4,text/html',
    'audio/ogg',
    'audio/',
    'text/html',
    'application/pdf ',
    '',
    null,
  ];
  const dispositions = [null, 'inline; filename="a.html"', 'attachment'];
  for (const status of [200, 206, 302, 304]) {
    for (const type of types) {
      for (const disposition of dispositions) {
        const given = {
          ...(type !== null && { 'content-type': type }),
          ...(disposition !== null && { 'content-disposition': disposition }),
        };
        const ours = new Headers(given);
        guardFile(status, ours);
        const event = Object.fromEntries(
          Object.entries(given).map(([name, value]) => [name, { value }])
        );
        const theirs = new Headers(
          Object.entries(
            cdn({ response: { statusCode: status, headers: event } }).headers
          ).map(([name, { value }]) => [name, value])
        );
        assert.deepEqual([...ours], [...theirs], `${status} ${type}`);
      }
    }
  }
});
