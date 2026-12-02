import { strict as assert } from 'node:assert';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import sharp from 'sharp';
import { createPhotoRenderHandler } from '../../api/photo-render.js';
import { DEFAULT_TEST_URL, resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { createPhotoRenderStore } from '../../server/photo-render-store.js';

const databaseName = `interior_photo_render_${randomBytes(6).toString('hex')}_test`;
const testUrl = new URL(process.env.TEST_DATABASE_URL || DEFAULT_TEST_URL);
testUrl.pathname = `/${databaseName}`;
const adminUrl = new URL('/postgres', testUrl);
const auth = () => randomBytes(32).toString('base64url');
const hash = (data, encoding = 'hex') => createHash('sha256').update(data).digest(encoding);
const runningEnv = {
  PHOTO_RENDER_ENABLED: '1',
  PHOTO_RENDER_DAILY_LIMIT: '500',
  PHOTO_RENDER_REGISTRATION_DAILY_LIMIT: '500',
};
const styleId = '靜謐橡木';

let databaseAvailable = true;
try {
  await resetTestDatabase(testUrl.href);
} catch (error) {
  if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT') throw error;
  databaseAvailable = false;
  console.log(`# skipped: no local test database (${error.code})`);
}

async function serve(handler) {
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (chunks.length) Object.defineProperty(req, 'body', {
        get: () => JSON.parse(Buffer.concat(chunks).toString('utf8')),
      });
      if (req.headers['x-test-drop-response'] === '1') {
        res.end = () => req.socket.destroy();
      }
      await handler(req, res);
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
    async call(action, { ownerKey, body, params, headers = {} } = {}) {
      const url = new URL('/api/photo-render', origin);
      url.search = new URLSearchParams({ action, ...params });
      return fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: origin }),
          ...(ownerKey ? { Authorization: `Bearer ${ownerKey}` } : {}),
          ...headers,
        },
        body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
    },
  };
}

async function readJson(response, code) {
  const json = await response.json();
  assert.equal(response.status, code, JSON.stringify(json));
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  return json;
}

async function sample(background) {
  return sharp({ create: { width: 48, height: 40, channels: 3, background } }).jpeg().toBuffer();
}

describe('photo render HTTP with independent Postgres connections', { skip: !databaseAvailable }, () => {
  const pools = [];
  const servers = [];
  let image, secondImage, output, calls;
  let primary, secondary, secondStore;
  let edit;

  function instance(store, env = runningEnv) {
    return createPhotoRenderHandler({
      env, store,
      makeProvider: () => ({
        model: 'fixture-model',
        promptVersion: 'fixture-v1',
        async edit(input) {
          calls.push(input);
          assert.equal(input.source.contentType, 'image/jpeg');
          if (edit) await edit(input);
          return { bytes: output, contentType: 'image/jpeg' };
        },
      }),
    });
  }

  before(async () => {
    [image, secondImage, output] = await Promise.all([sample('#b5966d'), sample('#6f5238'), sample('#8e9c7e')]);
    pools.push(new pg.Pool({ connectionString: testUrl.href }), new pg.Pool({ connectionString: testUrl.href }));
    secondStore = createPhotoRenderStore({ pool: pools[1] });
    primary = await serve(instance(createPhotoRenderStore({ pool: pools[0] })));
    servers.push(primary);
    secondary = await serve(instance(secondStore));
    servers.push(secondary);
  });

  after(async () => {
    await Promise.all(servers.map((server) => server.close()));
    await Promise.all(pools.map((pool) => pool.end()));
    const client = new pg.Client({ connectionString: adminUrl.href });
    await client.connect();
    try {
      await client.query(`drop database ${databaseName}`);
    } finally {
      await client.end();
    }
  });

  async function register(api = primary, overrides = {}) {
    const { ownerKey = auth(), ...body } = overrides;
    const source = { roomId: 'living', mediaId: 'photo_1', sourceSha256: hash(image), ...body };
    if (!source.projectId && !source.importId) source.importId = randomUUID();
    const { projectId } = await readJson(await api.call('register', { ownerKey, body: source }), 200);
    return { ownerKey, params: { projectId, roomId: source.roomId }, mediaId: source.mediaId };
  }

  function payload(room, actionToken, overrides = {}) {
    return {
      ownerKey: room.ownerKey,
      body: {
        ...room.params, mediaId: room.mediaId, actionToken, styleId,
        contentType: 'image/jpeg', data: image.toString('base64'), ...overrides,
      },
    };
  }

  test('default off and an unacknowledged reservation both fail closed', async () => {
    calls = [];
    const off = await serve(instance(secondStore, {}));
    servers.push(off);
    assert.deepEqual(await readJson(await off.call('availability'), 200), { enabled: false });
    assert.equal((await readJson(await off.call('register', { body: {} }), 404)).error, 'disabled');
    assert.deepEqual(await readJson(await primary.call('availability'), 200), { enabled: true });
    assert.equal((await readJson(await primary.call('register', { ownerKey: auth(), body: '{' }), 400)).error, 'input');

    const room = await register();
    const { actionToken } = await readJson(await primary.call('status', room), 200);
    const request = payload(room, actionToken);
    const missingBudget = await serve(instance(secondStore, { ...runningEnv, PHOTO_RENDER_DAILY_LIMIT: undefined }));
    servers.push(missingBudget);
    assert.equal((await readJson(await missingBudget.call('generate', request), 503)).error, 'unavailable');
    const before = await readJson(await secondary.call('status', room), 200);
    assert.equal(before.remaining, 3);
    assert.equal(before.actionToken, actionToken);

    const lostCommitAck = await serve(instance({
      ...secondStore,
      async reserve(input) {
        await secondStore.reserve(input);
        throw new Error('commit acknowledgement lost');
      },
    }));
    servers.push(lostCommitAck);
    assert.equal((await readJson(await lostCommitAck.call('generate', request), 503)).error, 'unavailable');
    const replay = await readJson(await primary.call('generate', request), 202);
    assert.equal(replay.request.state, 'dispatching');
    assert.equal(replay.remaining, 2);
    assert.equal(replay.actionToken, null);
    assert.equal(calls.length, 0);
  });

  test('binds a smaller upload to its original, and replays it while new work is paused', async () => {
    calls = [];
    const ownerKey = auth();
    const input = { ownerKey, importId: randomUUID(), sourceSha256: hash(image), uploadSha256: hash(secondImage) };
    const room = await register(primary, input);
    const { actionToken } = await readJson(await primary.call('status', room), 200);
    assert.equal((await readJson(await secondary.call('generate', payload(room, actionToken)), 409)).error, 'source_mismatch');
    assert.equal(calls.length, 0);
    const generation = payload(room, actionToken, { data: secondImage.toString('base64') });
    const success = await readJson(await secondary.call('generate', generation), 200);
    assert.equal(success.request.state, 'succeeded');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].source.sha256, hash(secondImage));

    const paused = await serve(instance(secondStore, {
      PHOTO_RENDER_ENABLED: '1', PHOTO_RENDER_PAUSED: '1',
    }));
    servers.push(paused);
    assert.deepEqual(await readJson(await paused.call('availability'), 200), { enabled: true, paused: true });
    assert.deepEqual(await register(paused, input), room);
    assert.deepEqual(await readJson(await paused.call('generate', generation), 200), success);
    const fresh = payload(room, success.actionToken, { data: secondImage.toString('base64') });
    assert.equal((await readJson(await paused.call('generate', fresh), 503)).error, 'unavailable');
    assert.equal(calls.length, 1);
  });

  test('concurrent tabs register and submit the same ticket once, then retrieve its result', async () => {
    calls = [];
    const identity = { ownerKey: auth(), importId: randomUUID() };
    const [a, b] = await Promise.all([register(primary, identity), register(secondary, identity)]);
    assert.deepEqual(a, b);
    const [first, second] = await Promise.all([
      readJson(await primary.call('status', a), 200), readJson(await secondary.call('status', b), 200),
    ]);
    assert.equal(first.actionToken, second.actionToken);
    const request = payload(a, first.actionToken);
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    let editing = false;
    edit = async () => {
      editing = true;
      started.resolve();
      await finish.promise;
    };
    const generation = primary.call('generate', request);
    try {
      await Promise.race([
        started.promise,
        generation.then(async (response) => {
          if (!editing) assert.fail(`response before edit: ${response.status} ${await response.text()}`);
        }),
      ]);
      const replays = await Promise.all(Array.from({ length: 19 }, (_, index) => {
        const api = index % 2 ? primary : secondary;
        return api.call('generate', request).then((response) => readJson(response, 202));
      }));
      const { requestId } = replays[0].request;
      for (const replay of replays) {
        assert.equal(replay.request.requestId, requestId);
        assert.equal(replay.request.state, 'dispatching');
        assert.equal(replay.remaining, 2);
        assert.equal(replay.actionToken, null);
      }
      const conflict = await readJson(await secondary.call('generate', payload(a, first.actionToken, { styleId: '霧灰' })), 409);
      assert.equal(conflict.error, 'request_conflict');
      assert.equal(calls.length, 1);
    } finally {
      edit = undefined;
      finish.resolve();
    }
    const { request: complete, remaining } = await readJson(await generation, 200);
    assert.equal(complete.state, 'succeeded');
    assert.equal(remaining, 2);
    assert.equal(calls[0].source.sha256, hash(image));
    assert.equal(calls[0].styleId, styleId);
    const response = await secondary.call('result', { ...a, params: { ...a.params, requestId: complete.requestId } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.equal(response.headers.get('content-digest'), `sha-256=:${hash(output, 'base64')}:`);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), output);
  });

  test('three new tickets use up one room while an independent room retains capacity', async () => {
    calls = [];
    const room = await register();
    const other = await register(secondary, { ...room.params, roomId: 'bedroom', ownerKey: room.ownerKey });
    const completed = [];
    let status = await readJson(await primary.call('status', room), 200);
    for (let i = 0; i < 3; i++) {
      const ticket = status.actionToken;
      status = await readJson(await secondary.call('generate', payload(room, ticket)), 200);
      assert.equal(status.remaining, 2 - i);
      completed.push({ ticket, requestId: status.request.requestId });
    }
    assert.equal(status.actionToken, null);
    assert.equal(new Set(completed.map(({ requestId }) => requestId)).size, 3);
    const limit = await readJson(await primary.call('generate', payload(room, randomUUID(), { styleId: '霧灰' })), 429);
    assert.equal(limit.error, 'room_limit');
    const replay = await readJson(await primary.call('generate', payload(room, completed[0].ticket)), 200);
    assert.equal(replay.request.requestId, completed[0].requestId);
    assert.equal(calls.length, 3);
    const otherStatus = await readJson(await secondary.call('status', other), 200);
    assert.equal(otherStatus.remaining, 3);
    const otherResult = await readJson(await primary.call('generate', payload(other, otherStatus.actionToken)), 200);
    assert.equal(otherResult.remaining, 2);
    assert.equal(calls.length, 4);
  });

  test('authorizes exact origin, project, room, source file and result', async () => {
    calls = [];
    const room = await register();
    const other = await register();
    const { actionToken } = await readJson(await primary.call('status', room), 200);
    const generate = payload(room, actionToken);
    const badOrigin = { Origin: 'https://example.invalid' };
    assert.equal((await readJson(await primary.call('generate', { ...generate, headers: badOrigin }), 403)).error, 'origin');
    await readJson(await primary.call('status', { params: room.params }), 401);
    await readJson(await primary.call('generate', { ...generate, ownerKey: other.ownerKey }), 404);
    await readJson(await primary.call('generate', payload(room, actionToken, { roomId: 'other_room' })), 404);
    assert.equal((await readJson(await primary.call('generate', payload(room, actionToken, { data: secondImage.toString('base64') })), 409)).error, 'source_mismatch');
    await readJson(await primary.call('generate', payload(room, actionToken, { contentType: 'image/png' })), 415);
    await readJson(await primary.call('generate', payload(room, actionToken, { data: Buffer.alloc(2 * 1024 * 1024 + 1).toString('base64') })), 413);
    assert.equal(calls.length, 0);
    const { request } = await readJson(await primary.call('generate', generate), 200);
    await readJson(await secondary.call('result', { ownerKey: other.ownerKey, params: { ...room.params, requestId: request.requestId } }), 404);
    await readJson(await secondary.call('result', { ...other, params: { ...other.params, requestId: request.requestId } }), 404);
    assert.equal(calls.length, 1);
  });

  test('an ambiguous provider failure stays reserved and a disconnected client can recover a different result', async () => {
    calls = [];
    const room = await register();
    const { actionToken } = await readJson(await primary.call('status', room), 200);
    edit = () => { throw new Error('ambiguous provider timeout'); };
    let uncertain;
    try {
      uncertain = await readJson(await primary.call('generate', payload(room, actionToken)), 202);
    } finally {
      edit = undefined;
    }
    assert.equal(uncertain.request.state, 'uncertain');
    assert.equal(uncertain.remaining, 2);
    assert.equal(uncertain.actionToken, null);
    const sameRequest = await readJson(await secondary.call('generate', payload(room, actionToken)), 202);
    assert.equal(sameRequest.request.requestId, uncertain.request.requestId);
    const blocked = await readJson(await secondary.call('generate', payload(room, randomUUID())), 409);
    assert.equal(blocked.error, 'stale_action');
    assert.equal(calls.length, 1);

    const recovery = await register();
    const next = await readJson(await primary.call('status', recovery), 200);
    await assert.rejects(primary.call('generate', {
      ...payload(recovery, next.actionToken), headers: { 'x-test-drop-response': '1' },
    }), { name: 'TypeError' });
    const reopened = await readJson(await secondary.call('status', recovery), 200);
    assert.equal(reopened.remaining, 2);
    assert.equal(reopened.requests[0].state, 'succeeded');
    const imageResponse = await secondary.call('result', {
      ...recovery, params: { ...recovery.params, requestId: reopened.requests[0].requestId },
    });
    assert.equal(imageResponse.status, 200);
    assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), output);
    assert.equal(calls.length, 2);
  });
});
