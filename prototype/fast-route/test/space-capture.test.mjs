import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSpaceCapture } from '../lib/space-capture.js';

const WIDTH = 64, HEIGHT = 48;
const patterns = [
  x => x < 32,
  (_, y) => y < 24,
  (x, y) => (x < 32) !== (y < 24),
  x => x % 16 < 8,
  (_, y) => y % 12 < 6,
  (x, y) => (x % 16 < 8) !== (y % 12 < 6),
  x => x < 48,
];
function pixels(colorAt, {alpha = 255} = {}) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const light = colorAt(x, y);
    data.set([light, light, light, alpha], (y * WIDTH + x) * 4);
  }
  return {width:WIDTH, height:HEIGHT, data};
}
const view = (number, exposure = 0) => pixels((x, y) => (patterns[number](x, y) ? 95 : 194) + exposure);
const imageFile = bytes => new Blob([new Uint8Array(bytes)], {type:'image/png'});

function captureWorld() {
  const states = new Map(), media = new Map(), requests = [];
  let at = 1000, id = 0, mode = null;
  const key = (project, room) => JSON.stringify([project, room]);
  const commit = async request => {
    const {snapshot, previousRevision, attachment} = request;
    requests.push(request);
    if (mode === 'failed') throw new Error('Storage quota');
    if (typeof mode === 'function') await mode();
    const scope = key(snapshot.projectId, snapshot.roomId);
    if (previousRevision !== (states.get(scope)?.revision ?? 0)) return 'conflict';
    if (attachment && media.has(attachment.id)) return 'unavailable';
    if (attachment) media.set(attachment.id, attachment);
    states.set(scope, structuredClone(snapshot));
    return true;
  };
  return {
    states, media, requests, options:{projectId:'demo-1', roomId:'room-1', commit, now:() => at,
      createMediaId:() => 'original-' + ++id},
    stored(project = 'demo-1', room = 'room-1') { return states.get(key(project, room)); },
    clock(next) { at = next; },
    fail(next) { mode = next; },
  };
}

const settle = (capture, frame, start) => {
  for (const elapsed of [0, 100, 200, 300]) capture.observe(frame, {at:start + elapsed});
  return capture.status();
};

test('取景依真實樣本判別曝光、畫面變動和穩定，停止更新後不可沿用舊畫面', async () => {
  const w = captureWorld(), capture = createSpaceCapture(w.options);
  assert.equal(capture.observe(view(0), {at:0}).phase, 'idle');
  assert.equal((await capture.addFrame(imageFile([1]), {imageData:view(0)})).reason, 'not-capturing');
  assert.equal((await capture.start()).status.quality, 'awaiting-frame');

  const dark = capture.observe(pixels(() => 25), {at:0});
  assert.equal(dark.quality, 'dark');
  assert.equal(dark.metrics.meanLuma, 25);
  assert.equal(dark.metrics.darkFraction, 1);
  assert.equal(capture.observe(pixels(() => 250), {at:100}).quality, 'overexposed');
  assert.equal(capture.observe(pixels(() => 170, {alpha:0}), {at:200}).quality, 'low-coverage');
  assert.equal(capture.observe(null, {at:300}).quality, 'invalid-frame');
  assert.equal(capture.status().metrics, null);

  assert.equal(capture.observe(view(0), {at:400}).quality, 'hold-still');
  assert.equal(capture.observe(view(1), {at:500}).quality, 'moving');
  assert.equal(capture.observe(view(1), {at:580}).quality, 'hold-still');
  assert.equal(capture.observe(view(1), {at:800}).quality, 'ready');
  assert.equal(capture.observe(view(2), {at:810}).quality, 'ready', 'one early sample cannot advance the time gate');
  assert.equal((await capture.addFrame(imageFile([1]), {imageData:view(2)})).reason, 'moving', 'the saved frame must match the last stable view');
  w.clock(2301);
  assert.equal(capture.status().quality, 'awaiting-frame');
  assert.equal((await capture.addFrame(imageFile([2]), {imageData:view(1)})).reason, 'awaiting-frame');
  assert.equal(capture.snapshot().frames.length, 0);
});

test('低速累積位移與隔很久的同畫面皆需重新穩住', async () => {
  const capture = createSpaceCapture(captureWorld().options);
  await capture.start();
  const flat = value => pixels(() => value);
  for (const [index, light] of [130, 134, 139].entries()) {
    assert.equal(capture.observe(flat(light), {at:index * 100}).quality, 'hold-still');
  }
  assert.equal(capture.observe(flat(144), {at:300}).quality, 'moving');
  assert.equal(capture.observe(flat(144), {at:1000}).quality, 'hold-still');
  assert.equal(capture.observe(flat(144), {at:1800}).quality, 'hold-still');
  assert.equal(capture.status().canCapture, false);
});

test('保存原始 Blob，攔下同畫面和相同位元組，再增加新畫面', async () => {
  const w = captureWorld(), capture = createSpaceCapture(w.options);
  await capture.start();
  assert.equal(settle(capture, view(0), 0).canCapture, true);
  const original = imageFile([137,80,78,71,44,255]);
  const accepted = await capture.addFrame(original, {imageData:view(0), name:'書房.png'});
  assert.equal(accepted.ok, true);
  assert.equal(accepted.status.count, 1);
  assert.equal(accepted.status.quality, 'duplicate');
  const [frame] = accepted.snapshot.frames;
  const stored = [...w.media.values()][0];
  assert.equal(stored.blob, original);
  assert.deepEqual([...new Uint8Array(await stored.blob.arrayBuffer())], [137,80,78,71,44,255]);
  assert.equal(stored.shotId, frame.shotId);
  assert.equal(frame.name, '書房.png');
  assert.deepEqual(w.stored(), JSON.parse(JSON.stringify(accepted.snapshot)));
  assert.equal(JSON.stringify(accepted.snapshot).includes(stored.id), false, 'a shot stays linked after a local ID remap');

  assert.equal((await capture.addFrame(imageFile([3]), {imageData:view(0, 20), source:'file'})).reason, 'duplicate');
  const bytesAgain = await capture.addFrame(original, {imageData:view(1), source:'file'});
  assert.equal(bytesAgain.reason, 'duplicate');
  assert.equal(w.media.size, 1);
  assert.equal(w.requests.length, 2, 'neither type of duplicate writes to disk');

  assert.equal(settle(capture, view(1), 400).canCapture, true);
  const second = await capture.addFrame(imageFile([4]), {imageData:view(1)});
  assert.equal(second.status.count, 2);
  assert.equal(w.media.size, 2);
  accepted.snapshot.frames[0].signature.fill(0);
  assert.ok(capture.snapshot().frames[0].signature.some(value => value > 0), 'the public JSON is a copy');
});

test('中斷重開需由同房明確續拍，選檔仍受品質和張數檢查', async () => {
  const w = captureWorld(), initial = createSpaceCapture(w.options);
  await initial.start();
  assert.equal((await initial.addFrame(imageFile([1]), {imageData:view(0), source:'file'})).ok, true);
  const beforeClose = JSON.stringify(w.stored());
  const reopened = createSpaceCapture({...w.options, saved:beforeClose});
  assert.equal(reopened.status().phase, 'paused');
  assert.equal(reopened.status().count, 1);
  assert.equal((await reopened.addFrame(imageFile([2]), {imageData:view(1), source:'file'})).reason, 'not-capturing');
  assert.equal((await reopened.start()).reason, 'already-started');

  const wrongRoom = createSpaceCapture({...w.options, roomId:'room-2', saved:beforeClose});
  const wrongProject = createSpaceCapture({...w.options, projectId:'demo-2', saved:beforeClose});
  assert.equal((await wrongRoom.resume()).reason, 'invalid-snapshot');
  assert.equal((await wrongProject.start()).reason, 'invalid-snapshot');
  assert.equal(w.states.size, 1);

  const other = createSpaceCapture({...w.options, roomId:'room-2'});
  await other.start();
  assert.equal(other.status().count, 0);
  assert.equal((await other.addFrame(imageFile([1]), {imageData:view(0), source:'file'})).ok, true, 'the same file can belong to another room');

  assert.equal((await reopened.resume()).status.canAddFile, true);
  assert.equal(reopened.status().canCapture, false, 'a restored capture needs new live observations');
  assert.equal((await reopened.finish()).reason, 'too-few-frames');
  assert.equal((await reopened.addFrame(imageFile([9]), {imageData:pixels(() => 15), source:'file'})).reason, 'dark');
  assert.equal((await reopened.pause()).status.phase, 'paused');
  assert.equal(w.stored().phase, 'paused');
  await reopened.resume();
  for (let i = 1; i < 6; i++) {
    assert.equal((await reopened.addFrame(imageFile([i + 1]), {imageData:view(i), source:'file'})).ok, true);
  }
  assert.equal(reopened.status().quality, 'full');
  assert.equal((await reopened.addFrame(imageFile([7]), {imageData:view(6), source:'file'})).reason, 'full');
  assert.equal((await reopened.finish()).status.phase, 'complete');
  assert.equal(w.stored().frames.length, 6);
  assert.equal((await reopened.resume()).reason, 'not-paused');
});

test('儲存失敗可原樣重試，保存期間不計入重複點擊或其他分頁舊版', async () => {
  const w = captureWorld(), capture = createSpaceCapture(w.options);
  await capture.start();
  const next = imageFile([1,2,3]);
  const options = {imageData:view(0), source:'file'};
  w.fail('failed');
  const failed = await capture.addFrame(next, options);
  assert.equal(failed.reason, 'storage-error');
  assert.equal(failed.status.error, 'storage-error');
  assert.equal(capture.status().count, 0);
  assert.equal(w.stored().revision, 1);
  assert.equal(w.media.size, 0);
  let finishWrite;
  const hold = new Promise(resolve => {finishWrite = resolve;});
  w.fail(() => hold);
  const first = capture.addFrame(next, options);
  assert.equal(capture.status().busy, true);
  assert.equal((await capture.addFrame(next, options)).reason, 'busy');
  assert.equal((await capture.pause()).reason, 'busy');
  assert.equal(capture.status().count, 0);
  finishWrite();
  const committed = await first;
  w.fail(null);
  assert.equal(committed.status.count, 1);
  assert.equal(committed.status.error, null);
  assert.equal(w.media.size, 1);
  assert.equal([...w.media.values()][0].blob, next);

  const stale = createSpaceCapture({...w.options, saved:w.stored()});
  await capture.pause();
  const collision = await stale.resume();
  assert.equal(collision.reason, 'conflict');
  assert.equal(collision.status.phase, 'paused');
  assert.equal(w.stored().frames.length, 1);
});
