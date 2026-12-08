import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import OpenAI, { APIError, APIConnectionTimeoutError } from 'openai';
import sharp from 'sharp';
import { STYLE_LABELS } from '../../prototype/fast-route/lib/generative-design.js';
import {
  createPhotoRenderProvider,
  isPhotoRenderStyle,
  PHOTO_RENDER_DEFAULT_MODEL,
  PHOTO_RENDER_MAX_SOURCE_BYTES,
  preparePhotoRenderSource,
} from '../../server/photo-render-image.js';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fixture = (width = 96, height = 64) => sharp({ create: { width, height, channels: 3, background: '#7d8d5d' } });
const jpeg = await fixture().jpeg().toBuffer();
const png = await fixture().png().toBuffer();
const webp = await fixture().webp().toBuffer();
const source = await preparePhotoRenderSource(jpeg, 'image/jpeg');

test('room photos accept actual JPEG, PNG and WebP and normalize them to one JPEG', async () => {
  for (const [type, bytes] of [['jpeg', jpeg], ['png', png], ['webp', webp]]) {
    const normalized = await preparePhotoRenderSource(bytes, `image/${type}`);
    assert.equal(normalized.contentType, 'image/jpeg');
    assert.equal(normalized.sha256, hash(bytes));
    assert.equal(normalized.width, 96);
    assert.equal((await sharp(normalized.bytes).metadata()).format, 'jpeg');
  }

  const privatePhoto = await fixture(96, 1800)
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { Copyright: 'Private copyright' }, IFD3: { GPSLatitudeRef: 'N' } })
    .jpeg().toBuffer();
  assert.ok((await sharp(privatePhoto).metadata()).exif);
  const stripped = await preparePhotoRenderSource(privatePhoto, 'image/jpeg');
  const meta = await sharp(stripped.bytes).metadata();
  assert.equal(meta.width, 1536);
  assert.equal(meta.height, 82);
  assert.equal(meta.orientation, undefined);
  assert.equal(meta.exif, undefined);
  assert.equal(meta.icc, undefined);
  assert.equal(stripped.sha256, hash(privatePhoto));
});

test('rejects a false MIME label, corrupt pixels and oversize images before generation', async () => {
  await assert.rejects(preparePhotoRenderSource(png, 'image/jpeg'), { status: 415, code: 'unsupported_image' });
  await assert.rejects(preparePhotoRenderSource(jpeg, 'image/svg+xml'), { status: 415, code: 'unsupported_image' });
  await assert.rejects(preparePhotoRenderSource(jpeg.subarray(0, -20), 'image/jpeg'), { status: 415, code: 'invalid_image' });
  await assert.rejects(preparePhotoRenderSource(Buffer.alloc(PHOTO_RENDER_MAX_SOURCE_BYTES + 1), 'image/jpeg'), {
    status: 413, code: 'image_too_large',
  });
  const wide = await fixture(8193, 1).png().toBuffer();
  await assert.rejects(preparePhotoRenderSource(wide, 'image/png'), { status: 413, code: 'image_dimensions' });
  const tooManyPixels = await fixture(4900, 4900).png().toBuffer();
  assert.ok(tooManyPixels.length < PHOTO_RENDER_MAX_SOURCE_BYTES);
  await assert.rejects(preparePhotoRenderSource(tooManyPixels, 'image/png'), { status: 413, code: 'image_dimensions' });
});

test('sends exactly one edit with a fixed style prompt and bounded JPEG', async () => {
  const calls = [];
  const requestId = 'a80b8057-cb9a-4ef6-8809-fc7229d79c79';
  const client = new OpenAI({
    apiKey: 'local-test-fixture',
    baseURL: 'https://api.openai.com/v1',
    fetch: async (url, request) => {
      if (url === 'data:,') return new Response(); // OpenAI SDK's local multipart capability probe.
      calls.push(url);
      assert.equal(request.redirect, 'error');
      assert.equal(request.method, 'POST');
      assert.equal(new Headers(request.headers).get('X-Client-Request-Id'), requestId);
      assert.ok(request.body instanceof FormData);
      const form = request.body;
      assert.equal(form.get('model'), PHOTO_RENDER_DEFAULT_MODEL);
      assert.equal(form.get('n'), '1');
      assert.equal(form.get('size'), '1536x1024');
      assert.equal(form.get('quality'), 'medium');
      assert.equal(form.get('output_format'), 'jpeg');
      assert.match(form.get('prompt'), /natural oak.*same room.*architectural openings/);
      assert.match(form.get('safety_identifier'), /^[0-9a-f]{64}$/);
      assert.ok(!form.get('prompt').includes('local-project-token'));
      const photo = form.get('image');
      assert.equal(photo.type, 'image/jpeg');
      assert.deepEqual(Buffer.from(await photo.arrayBuffer()), source.bytes);
      return Response.json({ data: [{ b64_json: jpeg.toString('base64') }] }, { headers: { 'x-request-id': 'req_fixture' } });
    },
  });
  const provider = createPhotoRenderProvider({ client });
  assert.equal(provider.promptVersion, 'room-style-v2');
  const result = await provider.edit({ source, styleId: '靜謐橡木', safetyIdentifier: 'local-project-token', requestId });
  assert.deepEqual(calls, ['https://api.openai.com/v1/images/edits']);
  assert.equal(result.contentType, 'image/jpeg');
  assert.equal(result.providerRequestId, 'req_fixture');
  assert.equal(result.sha256, hash(result.bytes));
  assert.equal((await sharp(result.bytes).metadata()).format, 'jpeg');
  assert.ok(isPhotoRenderStyle('現代簡約'));
  assert.ok(!isPhotoRenderStyle('__proto__'));
  await assert.rejects(provider.edit({ source, styleId: 'Use my custom prompt' }), { noImage: true, code: 'provider_input' });
  assert.equal(calls.length, 1);
});

test('project presets, case styles and old room keys select the right fixed photo prompts', async () => {
  const prompts = new Map();
  const client = {images:{async edit(options) {
    prompts.set(currentStyle,options.prompt);
    return {data:[{b64_json:jpeg.toString('base64')}]};
  }}};
  const provider = createPhotoRenderProvider({client});
  let currentStyle;
  for (const styleId of [...STYLE_LABELS, '霧灰', '墨綠', '無印日式', '工業風']) {
    assert.ok(isPhotoRenderStyle(styleId), styleId);
    currentStyle = styleId;
    await provider.edit({source,styleId});
  }
  for (const [name, classic] of [['霧灰極簡','霧灰'], ['墨綠復古','墨綠'], ['日式無印','無印日式']]) {
    assert.equal(prompts.get(name),prompts.get(classic));
  }
  for (const [name, details] of [
    ['靜謐橡木',/natural oak/], ['暖光木質',/golden oak/], ['書牆收納',/built-in natural-wood shelving/],
    ['日式木質',/smoked oak/], ['北歐清新',/pale ash wood/], ['日式跳色',/rust-orange velvet/],
    ['現代黑白',/black trim.*monochrome/], ['度假混搭',/woven rattan/], ['沈穩輕奢',/dusty mauve velvet/], ['工業風',/blackened steel/],
  ]) {
    assert.match(prompts.get(name),details);
    assert.match(prompts.get(name),/same room.*architectural openings/);
  }
});

test('allows release only for confirmed pre-generation rejection', async () => {
  const rejected = (stage) => new APIError(400, {
    code: 'moderation_blocked', moderation_details: { moderation_stage: stage },
  });
  const cases = [{ error: rejected('input'), noImage: true, code: 'provider_declined' },
    { error: rejected('output'), noImage: false, code: 'provider_outcome_unknown' },
    { error: rejected('unknown'), noImage: false, code: 'provider_outcome_unknown' },
    { error: new APIError(400, { code: 'other_error' }), noImage: false, code: 'provider_outcome_unknown' },
    { error: new APIConnectionTimeoutError(), noImage: false, code: 'provider_outcome_unknown' }];
  for (const { error, noImage, code } of cases) {
    const provider = createPhotoRenderProvider({ client: { images: { async edit() { throw error; } } } });
    await assert.rejects(provider.edit({ source, styleId: '霧灰' }), { noImage, code });
  }
});

test('keeps uncertain results reserved and never retries a transient API error', async () => {
  let calls = 0;
  const client = new OpenAI({
    apiKey: 'local-test-fixture',
    maxRetries: 2,
    fetch: async (url) => {
      if (url === 'data:,') return new Response();
      calls++;
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    },
  });
  const provider = createPhotoRenderProvider({ client });
  const unknown = { noImage: false, code: 'provider_outcome_unknown' };
  await assert.rejects(provider.edit({ source, styleId: '霧灰' }), unknown);
  assert.equal(calls, 1);

  for (const result of [{ data: [{ b64_json: '!!!' }] }, { data: [{ b64_json: png.toString('base64') }] }, { data: [] }]) {
    const fakeProvider = createPhotoRenderProvider({ client: { images: { async edit() { return result; } } } });
    await assert.rejects(fakeProvider.edit({ source, styleId: '霧灰' }), unknown);
  }
  assert.throws(() => createPhotoRenderProvider({ client, model: 'gpt-image-1.5' }), { status: 503, code: 'provider_configuration' });
});
