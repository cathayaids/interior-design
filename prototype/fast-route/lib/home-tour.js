// #236 自動導覽: a walk through the accepted home at eye height, from the front door through every room and back.
// It is loaded only when the owner taps the button (oak.js imports it on demand). The path comes from tour-path.js
// (pure, unit-tested); this module builds the home with full-height walls and ceilings, walks the camera along that
// path, and can record the walk on the device (MediaRecorder: MP4 where the browser makes it, otherwise WebM).
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { STYLES } from './taste.js';
import { loadHomeAssets, assetNames, catalogModelNames } from './scene.js';
import { createModelLibrary } from './model-library.js';
import { buildHomeOverview, isSoftwareRenderer } from './home3d.js';
import { planTour } from './tour-path.js';

export const EYE = 1.5;            // metres: the camera's height
const PITCH = -0.25;               // a slight look down, as a person walking does
const ASSET_WAIT = 8000;           // ms to wait for scanned materials before the walk starts with the drawn ones
const SLOW_FRAME = 1000 / 26;      // ms: frames slower than this for a second lower the quality one step

/** Floor footprints of the furniture the walk must keep clear of: rugs and anything hung above head height stay out. */
export function furnitureObstacles(model) {
  const obstacles = [], box = new T.Box3();
  model.updateMatrixWorld(true);
  for (const group of model.children) {
    if (!group.name?.startsWith('furniture:')) continue;
    // each piece's own pivot (its meshes are hidden once merged, but still measured); the merged draw meshes span
    // many pieces at once and say nothing about where one stands
    for (const piece of group.children) {
      if (piece.name.startsWith('merged')) continue;
      box.setFromObject(piece);
      if (box.isEmpty() || box.max.y < 0.08 || box.min.y > 1.8) continue;
      obstacles.push({height: box.max.y, x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z});
    }
  }
  return obstacles;
}

/**
 * The best format this browser records in: H.264 MP4 (Safari, Chrome) before WebM. A bare video/mp4 comes last: a
 * Chromium without H.264 puts VP9 in it, which the default players on Mac and iPhone do not open.
 */
export function videoFormat(supports = type => globalThis.MediaRecorder?.isTypeSupported?.(type)) {
  for (const type of ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']) {
    if (supports(type)) return {type, extension: type.startsWith('video/mp4') ? 'mp4' : 'webm'};
  }
  return null;
}

const LOGO = [
  ['M8 48a40 40 0 0 1 40-40h104a40 40 0 0 1 40 40v104a40 40 0 0 1-40 40H48a40 40 0 0 1-40-40Z', '#1F1D1A'],
  ['M68 116a32 32 0 0 0 64 0Z', '#FFFBD6'],
  ['M100 52C66 52 44 80 41 116H159C156 80 134 52 100 52Z', '#F6F4EF'],
];

/** The corner marks every recorded frame carries: the 示意 label, the logo, and the room's name while it pauses. */
function drawMarks(context, width, height, label) {
  const unit = height / 720;
  const pad = 20 * unit;
  context.save();
  context.font = `600 ${15 * unit}px system-ui, -apple-system, "PingFang TC", "Noto Sans TC", sans-serif`;
  context.textBaseline = 'middle';
  // 示意, top left
  const tag = '示意';
  const tagWidth = context.measureText(tag).width + 20 * unit;
  context.fillStyle = 'rgba(31, 29, 26, 0.72)';
  context.beginPath();
  context.roundRect(pad, pad, tagWidth, 30 * unit, 12 * unit);
  context.fill();
  context.fillStyle = '#ffffff';
  context.fillText(tag, pad + 10 * unit, pad + 15 * unit);
  // logo and name, bottom right
  const mark = 34 * unit;
  context.font = `600 ${16 * unit}px system-ui, -apple-system, "PingFang TC", "Noto Sans TC", sans-serif`;
  const name = '空間設計';
  const nameWidth = context.measureText(name).width;
  const x = width - pad - nameWidth - 8 * unit - mark, y = height - pad - mark;
  context.save();
  context.translate(x, y);
  context.scale(mark / 200, mark / 200);
  for (const [path, fill] of LOGO) { context.fillStyle = fill; context.fill(new Path2D(path)); }
  context.restore();
  context.fillStyle = 'rgba(255, 255, 255, 0.94)';
  context.shadowColor = 'rgba(0, 0, 0, 0.45)';
  context.shadowBlur = 6 * unit;
  context.fillText(name, x + mark + 8 * unit, y + mark / 2);
  // the room's name while the walk pauses in it, bottom left
  if (label) {
    context.font = `600 ${18 * unit}px system-ui, -apple-system, "PingFang TC", "Noto Sans TC", sans-serif`;
    context.fillText(label, pad, height - pad - mark / 2);
  }
  context.restore();
}

/**
 * Mount the walk-through over `container` (the whole-home view's box). Options: the same lookForRoom, sizeForRoom,
 * materialsForRoom and selectableRoomIds as mountHome3D, plus onStop() (a tap or drag ended it), onEnd() and hidden (reduced motion).
 * Returns null when there is no WebGL or no walkable path, else {plan, ready, play, stop, record, frame, stats, dispose}.
 */
export function mountHomeTour(container, home, options = {}) {
  if (!home?.rooms?.length) return null;
  let renderer;
  try { renderer = new T.WebGLRenderer({antialias: true}); } catch { return null; }
  if (!renderer.getContext?.()) { renderer.dispose(); return null; }
  const coarse = globalThis.matchMedia?.('(pointer: coarse), (max-width: 720px)')?.matches ?? false;
  const software = isSoftwareRenderer(renderer.getContext());
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor('#efe9df', 1);

  const scene = new T.Scene();
  scene.background = new T.Color('#efe9df');
  const pmrem = new T.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment();
  const environment = pmrem.fromScene(roomEnvironment, 0.04);
  roomEnvironment.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.55;
  // Inside, under a ceiling, the day sun reaches only through the windows; the soft sky fill and the room lights carry it.
  const hemi = new T.HemisphereLight('#fffaf2', '#a39582', 0.75);
  const sun = new T.DirectionalLight('#fff1dc', 2.6);
  sun.castShadow = !software;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(hemi, sun, sun.target);
  let hdri = null, disposed = false;
  if (!software) new EXRLoader().loadAsync(new URL('../assets/env/apartment.exr', import.meta.url).href).then(texture => {
    if (disposed) { texture.dispose(); return; }
    texture.mapping = T.EquirectangularReflectionMapping;
    const generator = new T.PMREMGenerator(renderer);
    hdri = generator.fromEquirectangular(texture);
    generator.dispose();
    texture.dispose();
    scene.environment = hdri.texture;
  }).catch(() => {});

  const selectables = options.selectableRoomIds == null ? null : new Set(options.selectableRoomIds);
  const looks = new Map(home.rooms.map(room => [room.id, options.lookForRoom?.(room) ?? STYLES.muji]));
  const sizes = new Map(home.rooms.filter(room => room.type !== '走道' && (!selectables || selectables.has(room.id)))
    .map(room => [room.id, options.sizeForRoom?.(room)]));
  let assets = null;
  const overview = buildHomeOverview(home, {selectableRoomIds: options.selectableRoomIds, materialsForRoom: options.materialsForRoom,
    lookForRoom: room => looks.get(room.id), sizeForRoom: room => sizes.get(room.id), assetsForRoom: () => assets,
    cut: Infinity, ceilings: true});
  overview.setSelectedRoom(null);
  // the lamps' halos are drawn over everything (no depth test) for the view from above: inside they would glow
  // through the walls, so the tour keeps the light and the pools on the floor and leaves the halos out
  const halos = overview.model.getObjectByName('lamp-halos');
  const setLamps = level => { overview.setLamps(level); if (halos) halos.visible = false; };
  setLamps(0.45);
  scene.add(overview.model);
  const center = overview.bounds.getCenter(new T.Vector3());
  const span = overview.bounds.getSize(new T.Vector3()).length();
  sun.position.copy(center).add(new T.Vector3(-0.55, 1, 0.42).normalize().multiplyScalar(span));
  sun.target.position.copy(center);
  Object.assign(sun.shadow.camera, {left: -span / 2, right: span / 2, top: span / 2, bottom: -span / 2, near: 0.1, far: span * 2});
  sun.shadow.camera.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;

  const plan = planTour(home, {obstacles: furnitureObstacles(overview.model)});
  if (!plan.ok) {
    overview.dispose();
    environment.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    return null;
  }

  const camera = new T.PerspectiveCamera(69, 16 / 9, 0.05, 60);
  camera.rotation.order = 'YXZ';
  const pose = t => {
    const at = plan.at(t);
    camera.position.set(at.x, EYE, at.z);
    // the plan's yaw turns from −z towards +x; three's turns the other way round
    camera.rotation.set(PITCH - 0.26 * (at.tilt ?? 0), -at.yaw, 0);
    return at;
  };

  const canvas = renderer.domElement;
  canvas.className = 'home-tour-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block',
    objectFit: 'cover', borderRadius: 'inherit', touchAction: 'none', zIndex: '3'});
  // reduced motion: the walk is drawn only into the recording, never moved on screen
  if (options.hidden) canvas.style.opacity = '0';
  const caption = document.createElement('p');
  caption.className = 'home-tour-room';
  caption.setAttribute('aria-live', 'polite');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.append(canvas, caption);

  // Quality steps, highest first; a slow second moves one step down and it never climbs back during the walk.
  const ratioCap = Math.min(globalThis.devicePixelRatio || 1, coarse ? 1.5 : 1.75);
  const steps = [{ratio: ratioCap, shadows: !software}, {ratio: Math.min(ratioCap, 1.25), shadows: !software}, {ratio: 1, shadows: false}, {ratio: 0.75, shadows: false}];
  let quality = software ? 2 : 0;
  let size = {width: 1, height: 1};
  let recording = null;
  const applySize = () => {
    const {ratio, shadows} = steps[quality];
    renderer.shadowMap.enabled = shadows;
    sun.castShadow = shadows;
    if (recording) {
      renderer.setPixelRatio(1);
      renderer.setSize(recording.width, recording.height, false);
      camera.aspect = recording.width / recording.height;
    } else {
      renderer.setPixelRatio(ratio);
      renderer.setSize(size.width, size.height, false);
      camera.aspect = size.width / size.height;
    }
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  };
  const resize = () => {
    const {width, height} = container.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    size = {width, height};
    applySize();
    if (!playing) draw(clock);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const stats = {frames: 0, slowFrames: 0, quality, firstFrameMs: null, assets: false};
  const mountedAt = performance.now();
  let clock = 0, label = null;
  function draw(t) {
    const at = pose(t);
    renderer.render(scene, camera);
    stats.frames += 1;
    if (stats.firstFrameMs === null) stats.firstFrameMs = Math.round(performance.now() - mountedAt);
    if (at.label !== label) {
      label = at.label;
      caption.textContent = label ?? '';
      caption.hidden = !label || Boolean(options.hidden);
    }
    if (recording) {
      const {context, width, height} = recording;
      context.drawImage(canvas, 0, 0, width, height);
      drawMarks(context, width, height, label);
    }
    return at;
  }

  // Scanned floors, walls and models, as the whole-home view shows them; the walk waits for them a few seconds at most.
  const library = createModelLibrary();
  const ready = (async () => {
    const uniqueLooks = [...new Map(home.rooms.filter(room => room.type !== '走道').map(room => {
      const look = looks.get(room.id);
      return [JSON.stringify(assetNames(look)), look];
    })).values()];
    const roomSizes = [...sizes.values()];
    const catalogModels = catalogModelNames(roomSizes.flatMap(item => item?.curatedItems ?? item?.edits?.curatedItems ?? []));
    const libraryIds = [...new Set(roomSizes.flatMap(item => (item?.edits?.added ?? []).map(added => added.model)))].filter(id => id && library.has(id));
    const found = await Promise.race([
      loadHomeAssets(uniqueLooks, catalogModels, libraryIds, library, () => !disposed).catch(() => null),
      new Promise(resolve => setTimeout(resolve, ASSET_WAIT, null)),
    ]);
    if (disposed || !found || ![found.models, found.tex, found.library].some(records => Object.keys(records).length)) return;
    assets = found;
    for (const room of home.rooms) if (room.type !== '走道') overview.applyRoomAssets(room.id, found);
    setLamps(0.45);
    renderer.shadowMap.needsUpdate = true;
    stats.assets = true;
  })().then(() => { if (!disposed && !playing) draw(clock); });

  let playing = false, frame = null, last = 0, slowSince = null, finish = null;
  const tick = now => {
    frame = null;
    if (!playing) return;
    // the page moved on without stopping the walk: let its graphics go
    if (!container.isConnected) { dispose(); return; }
    const elapsed = now - last;
    last = now;
    clock = Math.min(plan.duration, clock + Math.min(elapsed, 100) / 1000);
    // a long run of slow frames lowers the quality instead of stuttering through the walk (not while recording:
    // the file's frames are as long as they take, and its resolution is fixed)
    if (!recording && elapsed > SLOW_FRAME && quality < steps.length - 1) {
      stats.slowFrames += 1;
      slowSince ??= now;
      if (now - slowSince > 1000) { quality += 1; stats.quality = quality; slowSince = null; applySize(); }
    } else slowSince = null;
    draw(clock);
    if (clock >= plan.duration) { end(); return; }
    frame = requestAnimationFrame(tick);
  };
  const halt = () => {
    playing = false;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  function end() {
    halt();
    const done = finish;
    finish = null;
    done?.();
    if (!recording) options.onEnd?.();
  }
  /** Walk from the door (or on from where it stopped); resolves when the walk reaches the door again or is stopped. */
  function play({from = clock >= plan.duration ? 0 : clock} = {}) {
    if (disposed) return Promise.resolve();
    halt();
    clock = from;
    playing = true;
    last = performance.now();
    return new Promise(resolve => {
      const previous = finish;
      finish = () => { previous?.(); resolve(); };
      frame = requestAnimationFrame(tick);
    });
  }
  function stop() {
    if (!playing) return;
    halt();
    const done = finish;
    finish = null;
    done?.();
  }

  // Any tap or drag on the walk stops it and hands the view back.
  const onPointer = event => {
    if (recording) return;
    event.preventDefault();
    stop();
    options.onStop?.();
  };
  canvas.addEventListener('pointerdown', onPointer);
  canvas.addEventListener('wheel', onPointer, {passive: false});

  /**
   * Record one walk from the door to a video on this device. Resolves {blob, type, extension, width, height, seconds}.
   * 1080p on a desktop, 720p on a phone; ~7 Mb/s keeps a 20 s 1080p file near 18 MB.
   */
  async function record({onProgress} = {}) {
    const format = videoFormat();
    if (!format || !HTMLCanvasElement.prototype.captureStream) throw new Error('unsupported');
    await ready;
    if (disposed) throw new Error('lost');
    const [width, height] = coarse ? [1280, 720] : [1920, 1080];
    const sheet = document.createElement('canvas');
    sheet.width = width;
    sheet.height = height;
    const context = sheet.getContext('2d');
    recording = {context, width, height};
    const before = quality;
    quality = Math.min(quality, 1);
    applySize();
    draw(0);
    const stream = sheet.captureStream(30), chunks = [];
    let recorder = null, progress = null;
    try {
      // Leave headroom for the container and frames recorded during a slow render.
      const budget = Math.floor(22_000_000 * 8 / Math.max(plan.duration, 1));
      const videoBitsPerSecond = Math.min(coarse ? 4_000_000 : 7_000_000, budget);
      recorder = new MediaRecorder(stream, {mimeType: format.type, videoBitsPerSecond});
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      const stopped = new Promise(resolve => { recorder.onstop = resolve; });
      progress = onProgress ? setInterval(() => onProgress(Math.min(1, clock / plan.duration)), 250) : null;
      recorder.start(1000);
      await play({from: 0});
      if (recorder.state !== 'inactive') { recorder.stop(); await stopped; }
    } finally {
      clearInterval(progress);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      for (const track of stream.getTracks()) track.stop();
      recording = null;
      if (!disposed) { quality = before; applySize(); }
    }
    // the walk was cut short (the page left, the graphics card gave out): no half a video
    if (disposed || clock < plan.duration) throw new Error('lost');
    const blob = new Blob(chunks, {type: format.type.split(';')[0]});
    return {blob, type: blob.type, extension: format.extension, width, height, seconds: plan.duration};
  }

  /** One still of the walk at `t` seconds, as a data URL (frame strips and tests). */
  function still(t, type = 'image/jpeg') {
    halt();
    clock = Math.max(0, Math.min(plan.duration, t));
    renderer.shadowMap.needsUpdate = true;
    draw(clock);
    return canvas.toDataURL(type, 0.85);
  }

  const onLost = event => { event.preventDefault(); dispose(); options.onContextLost?.(); };
  canvas.addEventListener('webglcontextlost', onLost);
  function dispose() {
    if (disposed) return;
    disposed = true;
    halt();
    const done = finish;
    finish = null;
    done?.();
    observer.disconnect();
    canvas.removeEventListener('pointerdown', onPointer);
    canvas.removeEventListener('wheel', onPointer);
    canvas.removeEventListener('webglcontextlost', onLost);
    overview.dispose();
    library.dispose();
    hdri?.dispose();
    environment.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    caption.remove();
    if (globalThis.homeTour?.plan === plan) delete globalThis.homeTour;
  }
  resize();
  const api = {
    plan, ready, play, stop, record, still, dispose,
    playing: () => playing,
    stats: () => ({...stats, ready: stats.frames > 0, tier: software ? 'software' : coarse ? 'phone' : 'desktop',
      pixelRatio: renderer.getPixelRatio(), duration: plan.duration, stops: plan.stops.map(stop => stop.label), clock}),
  };
  globalThis.homeTour = api;
  return api;
}
