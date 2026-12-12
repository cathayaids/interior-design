// #178: zoom and pan for a plan drawing. A trackpad pinch (or ctrl + wheel) zooms at the pointer, and so does the wheel
// once zoomed or when the page has nothing to scroll; a drag pans once zoomed, two fingers pinch on a phone, and the
// + / − / 適合畫面 buttons do the same from the keyboard. The drawing itself only gets a CSS transform, so it keeps its
// own element (and its src and alt). 適合畫面 goes back to the first view.
import { el } from './dom.js';
import { IC } from './icons.js';

const MIN = 1, MAX = 6, STEP = 1.5;
// The view of each plan, by page, project and room: a page drawn again (a filter, a picked finding) keeps it.
const views = new Map();

/**
 * Makes `target` zoomable inside `viewport` (which must clip it) and returns the controls to place on the stage.
 * The viewport gets data-plan-zoom, and data-plan-zoomed while the view is not the first one.
 */
export function planZoom(viewport, target, {key = '', className = ''} = {}) {
  let view = views.get(key) ?? {s:1, x:0, y:0};
  const level = el('output', {class:'plan-zoom-level', 'aria-label':'平面縮放比例', 'aria-live':'off'}, '100%');
  const zoomOut = el('button', {type:'button', 'aria-label':'縮小平面', onclick:() => zoomAt(view.s / STEP, null, true)}, '−');
  const zoomIn = el('button', {type:'button', 'aria-label':'放大平面', onclick:() => zoomAt(view.s * STEP, null, true)}, '+');
  // On a phone the word gives way to the icon (the stage's own label shares the row); the name stays for a screen reader.
  const fit = el('button', {type:'button', class:'plan-zoom-fit', 'aria-label':'適合畫面', onclick:() => show({s:1, x:0, y:0}, true)}, IC.expand(), el('span', {}, '適合畫面'));
  const controls = el('div', {class:('plan-zoom ' + className).trim(), role:'group', 'aria-label':'平面縮放'}, zoomOut, level, zoomIn, fit);

  // The drawing's box before the transform, from its layout (not its on-screen box, which is mid-animation after a
  // button): its centre in the page, its size, and the part the picture fills (object-fit:contain leaves bands).
  const box = () => {
    const a = aspect(), sized = (w, h) => ({w, h, dw:a ? Math.min(w, h * a) : w, dh:a ? Math.min(h, w / a) : h});
    // An inline SVG has no offset box (#240 F1: a pinch got NaN and the browser dropped the transform). Its on-screen
    // box less the transform it shows now (mid-animation too: both are read at the same moment) is the laid-out box:
    // the transform scales about the centre, so only its translation moves the centre.
    if (target.offsetWidth === undefined) {
      const r = target.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(target).transform === 'none' ? undefined : getComputedStyle(target).transform);
      return {cx:r.left + r.width / 2 - m.e, cy:r.top + r.height / 2 - m.f, ...sized(target.clientWidth, target.clientHeight)};
    }
    const parent = target.offsetParent, p = parent?.getBoundingClientRect() ?? {left:0, top:0};
    const w = target.offsetWidth, h = target.offsetHeight;
    return {cx:p.left + (parent?.clientLeft ?? 0) + target.offsetLeft + w / 2, cy:p.top + (parent?.clientTop ?? 0) + target.offsetTop + h / 2, ...sized(w, h)};
  };
  // The drawing's own shape: the viewBox of an SVG (inline or a picture's), else the picture's size.
  let shape = null;
  const aspect = () => {
    // An inline SVG drawing: its own viewBox.
    const vb = target.viewBox?.baseVal;
    if (vb?.width && vb.height) return vb.width / vb.height;
    const src = target.currentSrc || target.src || '';
    if (shape?.src !== src) {
      const vb = src.startsWith('data:image/svg+xml') && decodeURIComponent(src).match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
      shape = {src, ratio:vb ? vb[1] / vb[2] : target.naturalWidth && target.naturalHeight ? target.naturalWidth / target.naturalHeight : null};
    }
    return shape.ratio;
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function show(next, animate = false) {
    const s = Math.min(MAX, Math.max(MIN, next.s));
    const {w, h, dw, dh} = box();
    // The drawing may move until its edge meets the frame's, so none of it is out of reach and no empty band opens.
    // Not laid out yet (built before it is attached): the kept view stays as it is until the next frame.
    const limitX = w ? Math.max(0, (s * dw - w) / 2) : Infinity, limitY = h ? Math.max(0, (s * dh - h) / 2) : Infinity;
    view = {s, x:Math.min(limitX, Math.max(-limitX, next.x)), y:Math.min(limitY, Math.max(-limitY, next.y))};
    if (s === 1) view = {s:1, x:0, y:0};
    views.set(key, view);
    target.style.transition = animate && !still.matches ? 'transform .18s ease-out' : 'none';
    target.style.transformOrigin = 'center';
    target.style.transform = view.s === 1 ? '' : `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
    level.textContent = Math.round(view.s * 100) + '%';
    const focused = document.activeElement;
    zoomOut.disabled = view.s <= MIN;
    zoomIn.disabled = view.s >= MAX;
    fit.disabled = view.s === 1;
    // A button that turns off under the keyboard would drop focus to the page: it moves to the one that still works.
    if (focused?.disabled && [zoomOut, zoomIn, fit].includes(focused)) (zoomIn.disabled ? zoomOut : zoomIn).focus({preventScroll:true});
    viewport.toggleAttribute('data-plan-zoomed', view.s > 1);
    viewport.dataset.planZoom = view.s.toFixed(2);
  }
  // Zooms to `s` keeping a page point still; with no point, the middle of the frame stays.
  function zoomAt(s, point, animate = false) {
    const {cx, cy} = box();
    const next = Math.min(MAX, Math.max(MIN, s));
    const [qx, qy] = point ? [point[0] - cx, point[1] - cy] : [0, 0];
    const ratio = next / view.s;
    show({s:next, x:qx - (qx - view.x) * ratio, y:qy - (qy - view.y) * ratio}, animate);
  }

  // Whether a wheel here would scroll something: the page, or a panel around the plan.
  const scrolls = () => {
    for (let node = viewport.parentElement; node && node !== document.body; node = node.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 1) return true;
    }
    return document.documentElement.scrollHeight > innerHeight + 1;
  };
  viewport.addEventListener('wheel', event => {
    // At its first view a plain wheel keeps scrolling the page past the plan; a pinch (ctrlKey) always zooms.
    if (view.s <= MIN && !event.ctrlKey && scrolls()) return;
    event.preventDefault();
    // A trackpad pinch comes as a wheel with ctrlKey and small steps.
    const speed = event.ctrlKey ? 0.01 : event.deltaMode === 1 ? 0.05 : 0.002;
    zoomAt(view.s * Math.exp(-event.deltaY * speed), [event.clientX, event.clientY]);
  }, {passive:false});

  const pointers = new Map();
  let gesture = null;
  let moved = false;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return {d:Math.hypot(a.x - b.x, a.y - b.y), mx:(a.x + b.x) / 2, my:(a.y + b.y) / 2};
  };
  const start = () => {
    if (pointers.size === 2) {
      const {d, mx, my} = spread();
      gesture = {kind:'pinch', d, mx, my, view:{...view}};
    } else if (pointers.size === 1) {
      const [p] = pointers.values();
      gesture = {kind:'pan', x:p.x, y:p.y, view:{...view}};
    } else gesture = null;
  };
  viewport.addEventListener('pointerdown', event => {
    moved = false;
    if (event.target.closest('button, a, input, select, .plan-zoom')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    // One finger on a plan at its first view scrolls the page; a mouse or a second finger takes the gesture.
    if (pointers.size === 2 || view.s > 1 || event.pointerType === 'mouse') viewport.setPointerCapture?.(event.pointerId);
    start();
  });
  viewport.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    pointers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    if (gesture.kind === 'pinch' && pointers.size === 2) {
      const {d, mx, my} = spread();
      const s = Math.min(MAX, Math.max(MIN, gesture.view.s * d / Math.max(1, gesture.d)));
      const {cx, cy} = box();
      const qx = gesture.mx - cx, qy = gesture.my - cy, ratio = s / gesture.view.s;
      show({s, x:qx - (qx - gesture.view.x) * ratio + (mx - gesture.mx), y:qy - (qy - gesture.view.y) * ratio + (my - gesture.my)});
      moved = true;
      event.preventDefault();
    } else if (gesture.kind === 'pan' && gesture.view.s > 1) {
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      show({s:gesture.view.s, x:gesture.view.x + dx, y:gesture.view.y + dy});
      event.preventDefault();
    }
  });
  const end = event => {
    if (!pointers.delete(event.pointerId)) return;
    start();
  };
  viewport.addEventListener('pointerup', end);
  viewport.addEventListener('pointercancel', end);
  // A drag that moved the drawing is not a click on what lies under it (the zoom buttons always take their click).
  viewport.addEventListener('click', event => {
    if (moved && !event.target.closest('.plan-zoom')) { event.preventDefault(); event.stopPropagation(); }
    moved = false;
  }, true);
  // A frame that changes size (a turned phone, a closed panel) keeps the drawing within its new edges.
  // A frame dropped by a redraw lets go of its observer.
  if (typeof ResizeObserver === 'function') {
    // The work waits for the next frame: changing the page inside the observer's call makes WebKit report a loop.
    const frame = new ResizeObserver(() => requestAnimationFrame(() => viewport.isConnected ? view.s > 1 && show(view) : frame.disconnect()));
    frame.observe(viewport);
  }

  // A dragged picture would start the browser's own image drag and cancel the pan.
  target.draggable = false;
  target.addEventListener('dragstart', event => event.preventDefault());
  viewport.setAttribute('data-plan-zoom', '1.00');
  // The first transform needs the laid-out box: once attached, show the kept view.
  requestAnimationFrame(() => show(view));
  show(view);
  return controls;
}

/**
 * Labels that read on a phone (AESTHETIC-BAR: at least 11 px): `build(floor)` draws the plan with no label under `floor`
 * drawing units. Once the picture is laid out, the floor is what `min` CSS px comes to at its fitted size, and the
 * picture is drawn with it. Only a phone-width screen gets the floor; a larger one keeps the plain drawing, where a small
 * frame such as a thumbnail is a preview, not the place to read the plan. The margins grow with the labels, which shrinks
 * the fit a little, so the floor settles in a few rounds. Returns the redraw, for a plan whose content changed.
 */
/** The plans drawn with `readablePlan` that still hold their listeners. */
const livePlans = new Set();

export function readablePlan(img, build, min = 11) {
  let floor = 0;
  const phone = matchMedia('(max-width: 720px)');
  const viewBox = markup => markup.match(/viewBox="([^"]+)"/)[1].trim().split(/[\s,]+/).map(Number);
  const draw = () => {
    const w = img.clientWidth, h = img.clientHeight;
    floor = 0;
    if (w && h && phone.matches) {
      for (let round = 0; round < 6; round++) {
        const [, , vw, vh] = viewBox(build(floor));
        const next = min / Math.min(w / vw, h / vh);
        const settled = Math.abs(next - floor) < 0.005 * next;
        floor = next;
        if (settled) break;
      }
    }
    const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(build(floor));
    if (img.getAttribute('src') !== src) img.src = src;
  };
  draw();
  // A page redraw drops the picture, and its listeners must go with it, or they pile up (and keep old pictures alive)
  // across redraws. An observer's first call comes in the frame after the render: a picture not on the page by then is
  // never shown (整戶 and 環景 build a plan they leave out), and one shown and since removed is gone. A picture removed
  // while hidden gets no call at all, so the next plan drawn lets go of it.
  for (const plan of livePlans) plan.prune();
  let seen = false;
  const changed = () => { if (!img.isConnected) return stop(); seen = true; draw(); };
  // A new picture can change the image's size, so a redraw inside the observer's call would make WebKit report a loop
  // ("ResizeObserver loop completed with undelivered notifications"). The redraw waits for the next frame, and only a
  // real change of size redraws.
  let size = '', queued = false;
  const resized = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const next = img.clientWidth + 'x' + img.clientHeight;
      if (next === size && img.isConnected) return;
      size = next;
      changed();
    });
  };
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(resized) : null;
  const plan = {prune: () => seen && !img.isConnected && stop()};
  const stop = () => { sized?.disconnect(); phone.removeEventListener?.('change', changed); livePlans.delete(plan); };
  livePlans.add(plan);
  sized?.observe(img);
  phone.addEventListener?.('change', changed);
  return draw;
}


/**
 * #181: readablePlan for an inline SVG plan whose rooms take the mouse (ui/plan-rooms.js). Redrawing the whole plan would
 * drop the rooms' handlers, so only its label layer (`<g pointer-events="none">`) is swapped for one drawn by `build(floor)`
 * at the phone floor, a frame after the plan is laid out and when its size changes. Off the page, the observer lets go.
 */
export function readableLabels(plan, build, min = 11) {
  if (typeof ResizeObserver !== 'function') return;
  const phone = matchMedia('(max-width: 720px)');
  let size = '';
  const draw = () => {
    const w = plan.clientWidth, h = plan.clientHeight, box = plan.viewBox.baseVal;
    const key = w + 'x' + h + phone.matches;
    if (!w || !h || !box?.width || key === size) return;
    size = key;
    const floor = phone.matches ? min / Math.min(w / box.width, h / box.height) : 0;
    const next = new DOMParser().parseFromString(build(floor), 'image/svg+xml').querySelector('svg > g[pointer-events]');
    const old = plan.querySelector(':scope > g[pointer-events]');
    if (!next || !old) return;
    if (old.hasAttribute('aria-hidden')) next.setAttribute('aria-hidden', old.getAttribute('aria-hidden'));
    old.replaceWith(document.importNode(next, true));
  };
  const sized = new ResizeObserver(() => plan.isConnected ? requestAnimationFrame(draw) : sized.disconnect());
  sized.observe(plan);
}
