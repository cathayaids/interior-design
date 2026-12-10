// Finishes on the live view without rebuilding the room: preview a colour or a scanned material on a wall, the floor,
// the ceiling, cabinet doors / tops / handles or one piece of furniture, and keep the ones the homeowner applied.
// A target is a surface tag from scene.js (userData.surface) or a furniture key (one keyed pivot).
import * as T from 'three';
import { STUDIO_BASE } from './model-library.js';

/** Surfaces the live view knows, in the order a panel would list them. */
export const SURFACES = ['wall:north', 'wall:west', 'wall:east', 'wall:south', 'floor', 'ceiling', 'cabinet:door', 'cabinet:top', 'cabinet:handle'];
export const isSurface = (target) => SURFACES.includes(target) || /^(wall|floor|ceiling|column):/.test(target ?? '');
/**
 * Order of application: groups first, then single surfaces, then one side of a wall — so `wall:north` lays the base
 * and `wall:w3:left` overrides it (import-design.md §5.2a).
 */
export const specificity = (target) => (/^wall:(north|west|east|south)$/.test(target) || target === 'floor' || target === 'ceiling' ? 0
  : /^wall:[^:]+:(left|right)$/.test(target) ? 2 : 1);

/**
 * Accepts the catalogue's own entries ({n, c, tex?, rep?}), {color, tex?, roughness?, name?} or a '#hex' string.
 * @returns {{color:string|null, tex:string|null, roughness:number|null, name:string|null}|null}
 */
export function normalizeSpec(spec) {
  if (!spec) return null;
  if (typeof spec === 'string') return /^#[0-9a-f]{3,8}$/i.test(spec) ? { color: spec, tex: null, roughness: null, name: null } : null;
  const color = spec.color ?? spec.c ?? null, tex = spec.tex ?? null;
  if (!color && !tex) return null;
  return { color, tex, roughness: Number.isFinite(spec.roughness) ? spec.roughness : null, name: spec.name ?? spec.n ?? null };
}

const ORDER = ['fabric', 'cabinet', 'wood', 'paint', 'stone', 'metal'];
/**
 * Which meshes of a piece a recolour paints: its fabric if it has any, otherwise its cabinet finish, wood, … and for an
 * unlabelled scanned model the material that covers the most triangles.
 */
export function paintableMeshes(meshes) {
  const roleOf = (m) => [m.material].flat()[0]?.userData?.role;
  for (const role of ORDER) {
    const hit = meshes.filter((m) => roleOf(m) === role);
    if (hit.length) return hit;
  }
  const weight = new Map();
  for (const m of meshes) {
    const mat = [m.material].flat()[0];
    const tris = (m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) / 3;
    weight.set(mat, (weight.get(mat) ?? 0) + tris);
  }
  const top = [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return meshes.filter((m) => [m.material].flat()[0] === top);
}

/**
 * @param {{textures?:string, request?:()=>void, loader?:{load:Function}}} opts textures: folder with <id>/{diff,nor,rough}.webp
 */
export function createPainter({ textures = `${STUDIO_BASE}textures/`, request = () => {}, loader } = {}) {
  const texLoader = loader ?? new T.TextureLoader();
  const texCache = new Map();          // id → {diff, nor, rough}
  const pristine = new WeakMap();      // material → how it looked when built
  let previewOf = [];                  // [{mesh, i, base}]: what a slot held before the preview
  const previewClones = new Map();     // base material → its preview copy
  let applied = {};                    // target → spec (kept)
  let previewing = {};                 // target → spec (shown on top, until cleared)

  const scanned = (id) => {
    if (!texCache.has(id)) {
      // an id ('plank_flooring_04') under the textures folder, or a full folder URL from the page
      const folder = id.includes('/') ? id.replace(/\/?$/, '/') : `${textures}${id}/`;
      const load = (kind, srgb) => {
        const t = texLoader.load(`${folder}${kind}.webp`, () => request(), undefined, () => {});
        t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
        if (srgb) t.colorSpace = T.SRGBColorSpace;
        return t;
      };
      texCache.set(id, { diff: load('diff', true), nor: load('nor'), rough: load('rough') });
    }
    return texCache.get(id);
  };
  const snapshot = (m) => {
    if (!pristine.has(m)) pristine.set(m, { color: m.color.clone(), map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, roughness: m.roughness });
    return pristine.get(m);
  };
  const restore = (m) => {
    const p = pristine.get(m);
    if (!p) return;
    m.color.copy(p.color); m.map = p.map; m.normalMap = p.normalMap; m.roughnessMap = p.roughnessMap; m.roughness = p.roughness;
    m.needsUpdate = true;
  };
  /** Paint one material: a colour keeps the surface's relief (bump / normal) and drops its colour map; a scan replaces all maps.
   *  A `pattern` map is the piece's own look, not a finish (石英石's grains, #188): a colour tints it instead. */
  const paint = (m, raw) => {
    const spec = normalizeSpec(raw);
    if (!spec) return;
    const p = snapshot(m);
    const shade = m.userData.role === 'carcass' ? 0.9 : 1;   // a cabinet's body stays a shade darker than its doors
    if (spec.tex) {
      const t = scanned(spec.tex);
      m.map = t.diff; m.normalMap = t.nor; m.roughnessMap = t.rough; m.roughness = 1;
      m.color.set('#ffffff').multiplyScalar(shade);
    } else {
      m.map = m.userData.pattern ? p.map : null; m.normalMap = p.normalMap; m.roughnessMap = p.roughnessMap;
      m.color.set(spec.color).multiplyScalar(shade);
      m.roughness = spec.roughness ?? p.roughness;
    }
    m.needsUpdate = true;
  };

  /**
   * Material slots a target paints: {mesh, i} where i is the index into a multi-material mesh (a wall's left face,
   * right face) or null. Surfaces match their key or an alias (wall:north on a wall's room face, 'floor' on floor:<room>).
   */
  const slotsFor = (room, target) => {
    const out = [];
    if (!room?.scene || !target) return out;
    if (isSurface(target)) {
      room.scene.traverse((o) => {
        if (!o.isMesh) return;
        const ud = o.userData;
        if (Array.isArray(o.material) && ud.faceSurfaces) {
          ud.faceSurfaces.forEach((key, i) => { if (key === target || ud.faceAliases?.[i]?.includes(target)) out.push({ mesh: o, i }); });
        } else if (ud.surface === target || ud.aliases?.includes(target)) out.push({ mesh: o, i: null });
      });
      return out;
    }
    const pivot = room.pieces?.get(target);
    if (!pivot) return out;
    const meshes = [];
    pivot.traverse((o) => { if (o.isMesh && !o.userData.surface) meshes.push(o); });
    return paintableMeshes(meshes).map((mesh) => ({ mesh, i: null }));
  };
  const get = ({ mesh, i }) => (i === null ? mesh.material : mesh.material[i]);
  const put = ({ mesh, i }, m) => { if (i === null) mesh.material = m; else mesh.material[i] = m; };
  /** Meshes that a target paints (each once). */
  const meshesFor = (room, target) => [...new Set(slotsFor(room, target).map((s) => s.mesh))];
  /** A piece's materials are shared with other pieces until it is painted once: give it its own copies first. */
  const own = (room, target, slots) => {
    if (isSurface(target)) return slots;
    const copies = new Map();
    for (const slot of slots) {
      const m = get(slot);
      if (m.userData.ownedBy === target) continue;
      if (!copies.has(m)) { const c = m.clone(); c.userData = { ...m.userData, ownedBy: target }; copies.set(m, c); }
      put(slot, copies.get(m));
      slot.mesh.userData.ownMaterial = true;   // freed with the room even when the geometry is a shared scan
    }
    return slots;
  };
  const byOrder = (map) => Object.entries(map).sort((a, b) => specificity(a[0]) - specificity(b[0]));

  const showPreview = (room) => {
    // put every slot back first, then lay the current previews on top (groups first, sides last)
    for (const p of previewOf.reverse()) put(p, p.base);
    previewOf = [];
    const keep = new Set();
    for (const [target, spec] of byOrder(previewing)) {
      for (const slot of slotsFor(room, target)) {
        const current = get(slot), base = previewOf.find((p) => p.mesh === slot.mesh && p.i === slot.i)?.base ?? current;
        let copy = previewClones.get(base);
        if (!copy) { copy = base.clone(); copy.userData = { ...base.userData }; pristine.set(copy, pristine.get(base) ?? { color: base.color.clone(), map: base.map, normalMap: base.normalMap, roughnessMap: base.roughnessMap, roughness: base.roughness }); previewClones.set(base, copy); }
        paint(copy, spec);
        if (current === base) previewOf.push({ ...slot, base });
        put(slot, copy);
        keep.add(base);
      }
    }
    for (const [base, copy] of previewClones) if (!keep.has(base)) { copy.dispose(); previewClones.delete(base); }
  };

  return {
    meshesFor,
    slotsFor,
    /** Show `map` ({target: spec}) on top of the applied finishes. Replaces the previous preview. */
    preview(room, map) { previewing = Object.fromEntries(Object.entries(map ?? {}).filter(([, s]) => normalizeSpec(s))); showPreview(room); request(); },
    clearPreview(room) { previewing = {}; showPreview(room); request(); },
    previewing: () => ({ ...previewing }),
    /** The finishes the room keeps ({target: spec}); targets no longer listed go back to how they were built. */
    set(room, map) {
      const next = Object.fromEntries(Object.entries(map ?? {}).filter(([, s]) => normalizeSpec(s)));
      const previews = previewing;
      previewing = {}; showPreview(room);
      // a slot that loses a target is restored first, then every target is laid again from the broadest to the most specific
      for (const target of Object.keys(applied)) if (!(target in next)) for (const slot of slotsFor(room, target)) restore(get(slot));
      for (const [target] of byOrder(next)) for (const slot of slotsFor(room, target)) restore(get(slot));
      for (const [target, spec] of byOrder(next)) for (const slot of own(room, target, slotsFor(room, target))) paint(get(slot), spec);
      applied = next;
      previewing = previews; showPreview(room);
      request();
    },
    applied: () => ({ ...applied }),
    /** The room was rebuilt: its materials are new, so lay the kept finishes and the preview again. */
    rebuilt(room) { previewOf = []; for (const copy of previewClones.values()) copy.dispose(); previewClones.clear(); const keep = applied; applied = {}; this.set(room, keep); },
    /** Live GPU-side objects this painter holds (for leak checks). */
    held: () => ({ previewMaterials: previewClones.size, textures: texCache.size * 3 }),
    dispose() {
      for (const p of previewOf.reverse()) put(p, p.base);
      previewOf = [];
      for (const copy of previewClones.values()) copy.dispose();
      previewClones.clear();
      for (const t of texCache.values()) { t.diff.dispose(); t.nor.dispose(); t.rough.dispose(); }
      texCache.clear();
    },
  };
}
