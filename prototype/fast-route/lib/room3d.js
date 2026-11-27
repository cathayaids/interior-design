// Real-time room preview (Three.js, WebGL). Built to look good and stay light:
//  - demand rendering: a frame is drawn only when the camera or the look changes
//  - while dragging: plain pass at a lower pixel ratio; once settled: full detail + ambient occlusion
//  - one shadow map, rendered once (the scene is static)
//  - procedural materials, one 100KB HDRI for reflections; everything is disposed on unmount
// This module is loaded lazily (dynamic import) so the first screen never pays for it.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRenderScheduler } from './render-scheduler.js';
import { buildScene, loadAssets, loadCatalogModels, loadRoomShell } from './scene.js';

import { movableObjects, roomEntry, roomLayout, ROOM as DEFAULT_ROOM } from './layout.js';
// Camera set-ups for the default room; scaled with the room so a bigger room still fits the frame.
const TARGET = [-0.35, 0.85, -0.2];
export const VIEWS = { A: [5.9, 3.6, 6.2], B: [1.2, 2.2, 8.2], C: [7.8, 4.8, 2.4] };

let hdri = null; // decoded once, reused by every mount
const loadHDRI = () => (hdri ??= new EXRLoader().loadAsync(new URL('../assets/env/apartment.exr', import.meta.url).href)
  .then((t) => { t.mapping = T.EquirectangularReflectionMapping; return t; }));

/**
 * Mount an interactive room into `container`.
 * @param {HTMLElement} container
 * @param {object} look one entry of STYLES (possibly edited)
 * @param {'A'|'B'|'C'} view
 * @param {{w:number, d:number, h:number}} size room size in metres
 * @returns {{setView:(v:'A'|'B'|'C')=>void, update:(look:object, size:object)=>void, dispose:()=>void, stats:()=>object}}
 *   update 換一個設計或尺寸：同一個 canvas、同一個 renderer，只重建場景並把鏡頭移到新的大小（舞台全程不重掛）
 */
/** Start downloading a look's furniture and materials ahead of time (cached for the session). */
export const preload = (look) => { loadAssets(look).catch(() => {}); loadHDRI().catch(() => {}); };

const DEFAULT_ZOOM_INDEX = 1;
const DAYLIGHT = {
  morning: {color:'#ffe1b2', sun:2.6, sky:0.55, env:0.48, x:-0.4, y:0.75},
  noon: {color:'#fff0d6', sun:3.2, sky:0.65, env:0.55, x:0.3, y:1.2},
  evening: {color:'#ffab6c', sun:1.8, sky:0.45, env:0.36, x:1.5, y:0.55},
  night: {color:'#9eb8ee', sun:0.13, sky:0.24, env:0.13, x:0.55, y:0.9},
};

function basicRoom(look, size) {
  const scene = new T.Scene();
  const sun = new T.DirectionalLight('#fff2df',2.2);
  scene.add(sun, new T.HemisphereLight('#ffffff','#d3c8b2',1.6));
  sun.position.set(2,5,-4);
  const {w,d,h} = size;
  const {window,cabinet,layout} = roomLayout(size);
  const pieces = [];
  const box = (sx,sy,sz,x,y,z,color) => {
    if (sx <= 0 || sy <= 0 || sz <= 0) return;
    const piece = new T.Mesh(new T.BoxGeometry(sx,sy,sz),new T.MeshStandardMaterial({color}));
    piece.position.set(x,y,z);
    scene.add(piece);
    pieces.push(piece);
  };
  box(w,.1,d,0,-.05,0,look.floor);
  box(.1,h,d,-w/2,h/2,0,look.wall);
  const back = (left,right,height,y) => box(right-left,height,.1,(left+right)/2,y,-d/2,look.wall);
  if (window.none) back(-w/2,w/2,h,h/2);
  else {
    back(-w/2,window.x0,h,h/2);
    back(window.x1,w/2,h,h/2);
    back(window.x0,window.x1,window.y0,window.y0/2);
    back(window.x0,window.x1,h-window.y1,(h+window.y1)/2);
  }
  if (!layout.noCabinet) box(cabinet.x1-cabinet.x0,2,cabinet.depth,(cabinet.x0+cabinet.x1)/2,1,-d/2+cabinet.depth/2,look.cabinet);
  for (const [item,height,color] of [[layout.sofa,.79,look.sofa],[layout.chair,.74,look.chairFabric],
    [layout.table,.36,look.woodAccent],[layout.sideboard,.65,look.cabinet],
    ...(layout.fixtures ?? []).map(piece => [piece,.76,look.woodAccent])]) {
    if (item) box(item.sx,height,item.sz,item.x,height/2,item.z,color);
  }
  return {scene,sun,dispose() { for (const piece of pieces) {piece.geometry.dispose();piece.material.dispose();} }};
}

export function mountRoom3D(container, look, view = 'A', size = DEFAULT_ROOM, onContextLost, initialZoomIndex = DEFAULT_ZOOM_INDEX, experience = null) {
  const reference = Boolean(size.reference);
  const walking = experience?.mode === 'walk';
  let lightTime = experience?.time ?? 'noon';
  let lightsOn = experience?.lightsOn ?? false;
  const scaleOf = (sz) => Math.max(sz.w / DEFAULT_ROOM.w, sz.d / DEFAULT_ROOM.d, sz.h / DEFAULT_ROOM.h, 0.7);
  let f = scaleOf(size), gen = 0;
  const viewPos = (v) => new T.Vector3(...VIEWS[v]).multiplyScalar(f * (experience ? 1.1 : 1));
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  const adapter = reference && gl.getExtension('WEBGL_debug_renderer_info');
  const software = adapter && /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL));
  renderer.setClearColor(0x000000, 0);   // 背景透明：舞台的底色直接透出來，不被色調處理洗灰
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // static scene: render the shadow map once
  // phones and low-core machines get a lighter settled frame so it never stutters
  const lite = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) <= 4;
  const dpr = (moving) => Math.min(window.devicePixelRatio || 1, software ? 0.8 : moving ? 1 : reference ? 1.25 : lite ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr(false));
  container.prepend(renderer.domElement);

  // the room appears as soon as its furniture models and materials are in (cached after the first time)
  let room = null, env = null, ready = false, drag = null;
  const stage = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 1, 0.1, 60 * f);
  const zoomSteps = [0.8, 1, 1.25, 1.5];
  let zoomIndex = T.MathUtils.clamp(initialZoomIndex, 0, zoomSteps.length - 1);
  camera.zoom = walking ? 1 : zoomSteps[zoomIndex];
  camera.updateProjectionMatrix();
  camera.position.copy(viewPos(view));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...TARGET).multiplyScalar(f);
  Object.assign(controls, { enableDamping: false, enablePan: false, enableZoom: false, rotateSpeed: 0.6,
    minAzimuthAngle: 0.06, maxAzimuthAngle: 1.42, minPolarAngle: 0.8, maxPolarAngle: 1.45 });
  controls.update();
  controls.enabled = !walking;
  renderer.domElement.tabIndex = experience ? 0 : -1;
  renderer.domElement.setAttribute('aria-label', walking ? '第一人稱空間，使用 WASD 移動' : '3D 空間');
  const forward = new T.Vector3();
  const right = new T.Vector3();
  let yaw = 0, pitch = -0.1;
  const orient = () => {
    forward.set(Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(-forward.z, 0, forward.x);
    camera.lookAt(camera.position.clone().addScaledVector(forward, Math.cos(pitch)).add(new T.Vector3(0, Math.sin(pitch), 0)));
    experience?.onPose?.(camera.position.x, camera.position.z, T.MathUtils.radToDeg(yaw));
  };
  const geometry = walking ? roomLayout(size) : null;
  const footprints = geometry ? [
    geometry.layout.sofa, geometry.layout.table, geometry.layout.chair, geometry.layout.bed, geometry.layout.sideboard,
    geometry.layout.nightA, geometry.layout.nightB,
    ...(geometry.layout.fixtures ?? []).filter(piece => piece.t !== 'upper'),
    ...(!geometry.layout.noCabinet ? [{
      x:(geometry.cabinet.x0 + geometry.cabinet.x1) / 2, z:-size.d / 2 + geometry.cabinet.depth / 2,
      sx:geometry.cabinet.x1 - geometry.cabinet.x0, sz:geometry.cabinet.depth,
    }] : []),
  ].filter(Boolean) : [];
  const clear = (x, z) => Math.abs(x) <= size.w / 2 - 0.18 && Math.abs(z) <= size.d / 2 - 0.18
    && !footprints.some(piece => Math.abs(x - piece.x) < piece.sx / 2 + 0.08 && Math.abs(z - piece.z) < piece.sz / 2 + 0.08);
  if (walking) {
    const {start:entryStart, end:entryEnd} = roomEntry(size.d, size.openKitchen);
    const depths = [0.43, 0.35, 0.22, 0.08, -0.08, -0.22, -0.35, -0.43];
    const widths = [0.4, 0.32, 0.18, 0, -0.18, -0.36, -0.43];
    const windowCenter = (geometry.window.x0 + geometry.window.x1) / 2;
    const targetX = geometry.layout.sofa ? windowCenter * 0.27 - size.w * 0.17 : windowCenter * 0.65;
    const targetZ = -size.d * 0.43;
    const candidates = [[size.w / 2 - Math.min(0.72, size.w * 0.18), (entryStart + entryEnd) / 2],
      ...depths.flatMap(z => widths.map(x => [x * size.w, z * size.d]))];
    let start, bestClearance = -1;
    for (const [x, z] of candidates) {
      if (!clear(x, z)) continue;
      const distance = Math.hypot(targetX - x, targetZ - z);
      let clearance = 0;
      // Check the path immediately ahead of the lens before preferring the entry.
      for (let i = 1; i <= 30; i++) {
        const ahead = i * 0.05;
        if (ahead >= distance || !clear(x + (targetX - x) * ahead / distance, z + (targetZ - z) * ahead / distance)) break;
        clearance = ahead;
      }
      if (clearance > bestClearance) {
        start = [x, z];
        bestClearance = clearance;
      }
      if (clearance >= 1.5) break;
    }
    start ??= [0, 0];
    const eye = Math.min(1.6, size.h - 0.35);
    yaw = Math.atan2(targetX - start[0], start[1] - targetZ);
    pitch = Math.atan2(0.88 - eye, Math.max(1, Math.hypot(targetX - start[0], targetZ - start[1])));
    camera.position.set(start[0], eye, start[1]);
    orient();
  }

  // Run the cutaway directly so switching rooms stays responsive, even in software WebGL.
  let composer, renderPass, ao;
  if (!reference) {
    composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: lite ? 2 : 4 }));
    renderPass = new RenderPass(stage, camera);
    composer.addPass(renderPass);
    ao = new GTAOPass(stage, camera, 1, 1);
    ao.blendIntensity = 0.9;
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: lite ? 8 : 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: lite ? 8 : 16 });
    composer.addPass(ao);
    composer.addPass(new OutputPass());
  }

  let frames = 0, disposed = false, tween = null, moving = false;
  const roomCorner = new T.Vector3();
  const fitOrbit = () => {
    if (experience?.mode !== 'orbit') return;
    let fit = 1;
    if (camera.aspect < 1) {
      camera.updateMatrixWorld();
      const vertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      const halfWidth = size.w / 2 + 0.18;
      const halfDepth = size.d / 2 + 0.18;
      for (const x of [-halfWidth, halfWidth]) {
        for (const y of [-0.18, size.h + 0.18]) {
          for (const z of [-halfDepth, halfDepth]) {
            roomCorner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
            const halfHeight = -roomCorner.z * vertical;
            const extent = Math.max(Math.abs(roomCorner.x) / camera.aspect, Math.abs(roomCorner.y));
            fit = Math.min(fit, 0.90 * halfHeight / extent);
          }
        }
      }
    }
    const zoom = fit * zoomSteps[zoomIndex];
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
  };
  let afterRoomFrame;
  const scheduler = createRenderScheduler({
    draw: () => {
      if (disposed || gl.isContextLost()) return;
      fitOrbit();
      room?.cutaway?.(camera.position);
      if (moving || !room || !composer) renderer.render(room?.scene ?? stage, camera); else composer.render();
      frames += 1;
      const onFrame = afterRoomFrame;
      afterRoomFrame = undefined;
      onFrame?.();
    },
    onInteraction: (m) => { moving = m; renderer.setPixelRatio(dpr(m)); if (!m) composer?.setPixelRatio(dpr(false)); },
  });
  controls.addEventListener('start', () => { tween = null; scheduler.start(); });
  controls.addEventListener('change', scheduler.request);
  controls.addEventListener('end', scheduler.end);

  const paintLight = () => {
    if (!room || !experience) return;
    const preset = DAYLIGHT[lightTime];
    const sun = room.sun;
    sun.color.set(preset.color);
    sun.intensity = size.windowType === '無窗' ? 0 : preset.sun;
    const scale = 1 + Math.max(size.w, size.d) / 8;
    sun.position.set(sun.target.position.x + preset.x * 4 * scale, preset.y * 4 * scale, sun.target.position.z - 8 * scale);
    room.scene.environmentIntensity = preset.env;
    if (room.windowGlow) {
      room.windowGlow.color.set(lightTime === 'night' ? '#302a25' : preset.color).lerp(new T.Color('#fff'), lightTime === 'night' ? 0 : 0.80);
      room.windowGlow.emissive.copy(room.windowGlow.color);
      const nightMap = lightTime === 'night' ? room.windowNight : null;
      if (room.windowGlow.emissiveMap !== nightMap) {
        room.windowGlow.emissiveMap = nightMap;
        room.windowGlow.needsUpdate = true;
      }
      if (nightMap) room.windowGlow.emissive.set('#ffffff');
      room.windowGlow.emissiveIntensity = lightTime === 'night' ? 0.72 : lightTime === 'evening' ? 0.64 : 0.98;
    }
    for (const object of room.scene.children) {
      if (object.isHemisphereLight) object.intensity = preset.sky;
      if (object.isPointLight) {
        object.userData.installedIntensity ??= object.intensity;
        object.intensity = lightsOn ? object.userData.installedIntensity * 3 : 0;
      }
    }
    renderer.shadowMap.needsUpdate = true;
    scheduler.request();
  };

  const moveToward = (x, z) => {
    const dx = x - camera.position.x;
    const dz = z - camera.position.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    for (let n = 0; n < steps; n++) {
      const nextX = camera.position.x + dx / steps;
      const nextZ = camera.position.z + dz / steps;
      if (!clear(nextX, nextZ)) break;
      camera.position.x = nextX;
      camera.position.z = nextZ;
    }
    orient();
    scheduler.request();
  };
  const walk = (direction) => {
    if (!walking) return;
    const vector = {forward, back:forward.clone().negate(), left:right.clone().negate(), right}[direction];
    if (vector) moveToward(camera.position.x + vector.x * 0.28, camera.position.z + vector.z * 0.28);
  };
  const canvas = renderer.domElement;
  if (walking) {
    let pointer;
    canvas.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(event.pointerId);
      pointer = {x:event.clientX, y:event.clientY, moved:false};
    });
    canvas.addEventListener('pointermove', event => {
      if (!pointer || !event.isPrimary) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (!pointer.moved && Math.hypot(dx, dy) < 4) return;
      pointer = {x:event.clientX, y:event.clientY, moved:true};
      yaw += dx * 0.006;
      pitch = T.MathUtils.clamp(pitch + dy * 0.006, -1.35, 1.35);
      orient();
      scheduler.request();
    });
    canvas.addEventListener('pointerup', event => {
      if (!event.isPrimary) return;
      if (pointer && !pointer.moved) {
        const rect = canvas.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
        const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
        if (hit && clear(hit.x, hit.z)) moveToward(hit.x, hit.z);
      }
      pointer = undefined;
    });
    canvas.addEventListener('pointercancel', () => { pointer = undefined; });
    canvas.addEventListener('keydown', event => {
      const direction = {w:'forward', s:'back', a:'left', d:'right', ArrowUp:'forward', ArrowDown:'back', ArrowLeft:'left', ArrowRight:'right'}[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (direction && !event.altKey && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        walk(direction);
      }
    });
  }

  // First frame right away with the hand-built room; swap in the scanned furniture when it has arrived
  // (usually already cached, because the swipe screen preloads it).
  const show = (assets, final = true, basic = false) => {
    if (disposed) return;
    cancelDrag();
    room?.dispose();
    room = basic ? basicRoom(look,size) : buildScene(look, { assets, size, closed:walking, softDaylight:walking || (experience && look.name === '靜謐橡木' && size.space === '客廳'),
      quietOak:Boolean(experience && look.name === '靜謐橡木' && size.space === '客廳') });
    if (lite || reference) room.sun.shadow.mapSize.set(1024, 1024);
    room.scene.environmentIntensity = 0.55;
    room.scene.environment = env;
    if (composer) {
      renderPass.scene = room.scene;
      ao.scene = room.scene;
    }
    renderer.shadowMap.needsUpdate = true;
    paintLight();
    if (final) { ready = true; container.dataset.ready = 'true'; }
    scheduler.request();
  };
  // Only pay for the stand-in when the real assets are not already cached.
  const standIn = reference ? undefined : setTimeout(() => { if (!room && !size.roomRef) show(null, false); }, 120);
  const load = () => {
    const mine = ++gen;
    const catalogItems = size.curatedItems;
    if (software && !size.roomRef) {
      show(null);
      if (!catalogItems?.length) return;
    }
    const baseAssets = software ? null : loadAssets(look).catch(() => null);
    const roomShell = size.roomRef ? loadRoomShell(size.roomRef) : null;
    Promise.all([baseAssets, loadCatalogModels(catalogItems), roomShell]).then(([base, products, loadedRoom]) => {
      clearTimeout(standIn);
      if (disposed || mine !== gen) return;
      const assets = {
        mean: base?.mean ?? {},
        tex: base?.tex ?? {},
        models: { ...base?.models, ...products },
        roomShell: loadedRoom,
      };
      show(assets);
    }).catch(() => {
      if (!disposed && mine === gen) onContextLost?.();
    });
  };
  const showBasicFirst = onFrame => {
    const generation = ++gen;
    afterRoomFrame = onFrame;
    show(null,true,true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!disposed && gen === generation) load();
    }));
  };
  if (experience?.quickStart && !walking && !size.roomRef) showBasicFirst();
  else load();
  if (!software) loadHDRI().then((t) => {
    if (disposed || gl.isContextLost()) return;
    const pmrem = new T.PMREMGenerator(renderer);
    env = pmrem.fromEquirectangular(t).texture;
    pmrem.dispose();
    if (room) { room.scene.environment = env; scheduler.request(); }
  }).catch(() => {});

  const resize = new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    // keep the whole room in frame on tall, narrow screens
    camera.fov = Math.min(62, (2 * Math.atan(Math.tan(T.MathUtils.degToRad(16)) * Math.max(1, 1.3 / camera.aspect)) * 180) / Math.PI);
    if (walking) {
      const verticalForWideView = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(35)) / camera.aspect));
      camera.fov = Math.max(54, verticalForWideView);
    }
    camera.updateProjectionMatrix();
    scheduler.request();
  });
  resize.observe(container);
  renderer.shadowMap.needsUpdate = true;
  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (!disposed) onContextLost?.();
  });

  let current = view;
  const flyTo = (to, ms) => {
      const from = camera.position.clone(), t0 = performance.now();
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const mine = tween = {};
      scheduler.start();
      const step = (now) => {
        if (disposed || tween !== mine) return;
        const t = reduced ? 1 : Math.min(1, (now - t0) / ms), q = t * t * (3 - 2 * t);
        camera.position.lerpVectors(from, to, q);
        controls.update();
        scheduler.request();
        if (t < 1) requestAnimationFrame(step); else scheduler.end();
      };
      requestAnimationFrame(step);
  };
  function setZoomIndex(index) {
    zoomIndex = T.MathUtils.clamp(index, 0, zoomSteps.length - 1);
    camera.zoom = zoomSteps[zoomIndex];
    camera.updateProjectionMatrix();
    scheduler.request();
  }
  function pointerRay(clientX, clientY) {
    const { left, top, width, height } = renderer.domElement.getBoundingClientRect();
    if (!width || !height) return null;
    camera.updateMatrixWorld();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2 * (clientX - left) / width - 1,
      1 - 2 * (clientY - top) / height), camera);
    return ray;
  }
  function furnitureHit(x, y) {
    if (!ready || !room?.furnitureParts.size) return null;
    const ray = pointerRay(x, y);
    if (!ray) return null;
    room.scene.updateMatrixWorld(true);
    for (const hit of ray.intersectObjects(room.scene.children, true)) {
      if (!hit.object.isMesh) continue;
      let root = hit.object;
      let visible = root.visible;
      while (root.parent && root.parent !== room.scene) {
        root = root.parent;
        visible &&= root.visible;
      }
      if (visible) return { key: room.furnitureParts.get(root), point: hit.point };
    }
    return null;
  }
  function cancelDrag(keep = false) {
    if (!drag) return;
    if (!keep) for (const { part, origin } of drag.nodes) part.position.copy(origin);
    drag = null;
    controls.enabled = !walking;
    renderer.shadowMap.needsUpdate = true;
    scheduler.end();
    scheduler.request();
  }
  return {
    pickFurniture(x, y) {
      return furnitureHit(x, y)?.key ?? null;
    },
    beginDrag(x, y) {
      if (walking || drag) return null;
      const hit = furnitureHit(x, y);
      const object = movableObjects(roomLayout(size).layout).get(hit?.key);
      if (!object) return null;
      const nodes = [...room.furnitureParts].filter(([, key]) => key === hit.key)
        .map(([part]) => ({ part, origin: part.position.clone() }));
      drag = { hit, nodes, item: object.item,
        plane: new T.Plane(new T.Vector3(0, 1, 0), -hit.point.y) };
      controls.enabled = false;
      tween = null;
      scheduler.start();
      return hit.key;
    },
    previewDrag(x, y) {
      if (!drag) return null;
      const point = pointerRay(x, y)?.ray.intersectPlane(drag.plane, new T.Vector3());
      if (!point) return null;
      const dx = point.x - drag.hit.point.x, dz = point.z - drag.hit.point.z;
      if (Math.abs(dx) > 100 || Math.abs(dz) > 100) return null;
      for (const { part, origin } of drag.nodes) {
        part.position.set(origin.x + dx, origin.y, origin.z + dz);
      }
      renderer.shadowMap.needsUpdate = true;
      scheduler.request();
      return { x: drag.item.x + dx, z: drag.item.z + dz };
    },
    finishDrag: cancelDrag,
    walk,
    steer(side, front, distance) {
      if (!walking || Math.hypot(side, front) < 0.12 || distance <= 0) return;
      moveToward(camera.position.x + (right.x * side + forward.x * front) * distance,
        camera.position.z + (right.z * side + forward.z * front) * distance);
    },
    setLighting(time, on) { lightTime = time; lightsOn = on; paintLight(); },
    zoomBy(delta) {
      if (delta) setZoomIndex(zoomIndex + delta);
      return { index: zoomIndex, factor: zoomSteps[zoomIndex], atMin: zoomIndex === 0, atMax: zoomIndex === zoomSteps.length - 1 };
    },
    resetZoom() { setZoomIndex(DEFAULT_ZOOM_INDEX); },
    setView(v) { current = v; flyTo(viewPos(v), 520); },
    update(nextLook, nextSize, onFrame) {
      afterRoomFrame = undefined;
      cancelDrag();
      ready = false;
      const resized = nextSize.w !== size.w || nextSize.d !== size.d || nextSize.h !== size.h;
      look = nextLook; size = nextSize;
      if (resized) {                      // 房間變大變小：鏡頭跟著拉遠或拉近，讓整個房間留在畫面裡
        f = scaleOf(size);
        camera.far = 60 * f; camera.updateProjectionMatrix();
        controls.target.set(...TARGET).multiplyScalar(f);
        flyTo(viewPos(current), 600);
      }
      if (onFrame && !walking && !size.roomRef) showBasicFirst(onFrame);
      else {
        if (!walking) afterRoomFrame = onFrame;
        load();
      }
    },
    stats: () => ({ ready, size, frames, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio() }),
    dispose() {
      if (disposed) return;
      disposed = true; clearTimeout(standIn);
      scheduler.cancel(); resize.disconnect(); controls.dispose(); room?.dispose();
      env?.dispose();
      composer?.dispose(); ao?.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
}
