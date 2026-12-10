// #181: the rooms of a whole-home plan (an inline SVG from wholeHomePlan) as targets. A mouse over a room tints it,
// outlines its real shape and names it (主臥・約 3.5 坪 →); a click opens it. A finger's first tap only shows the same
// highlight with a 進入主臥 button, so a stray tap does not leave the page; a second tap on the room, or the button,
// opens it. With `onArm`, the first tap hands the room to the page instead (it makes that room the selected one and
// draws the plan again with `armed` set to it), so the plan, the room list and the page's buttons name one room. Tab
// reaches each room with the same highlight as its focus ring, and Enter opens it. A room `describe` does not know
// (the hallway) gets nothing: no highlight, no pointer, no tab stop.
import { el } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
/**
 * `plan`: the SVG. `holder`: a positioned element around it (the zoom frame, when the plan zooms), which gets the label. `describe(id)`: {name, ping} for a
 * room that opens, else null. `onOpen(id)` opens a room. `bar`: where a tap's 進入… button goes, outside the plan; without one it waits at the
 * foot of the holder. `onArm(id)`: see above; `armed`: the room id a fresh plan starts armed on. Returns the plan.
 */
export function pickableRooms(plan, holder, {describe, onOpen, bar, onArm, armed: armedId}) {
  const rooms = new Map();
  for (const shape of plan.querySelectorAll('[data-plan-room]')) {
    const info = describe(shape.dataset.planRoom);
    if (!info) continue;
    rooms.set(shape, info);
    const size = info.ping ? '・約 ' + info.ping + ' 坪' : '';
    Object.entries({tabindex:'0', role:'button', 'data-plan-pickable':'', 'aria-label':'進入' + info.name + size}).forEach(([name, value]) => shape.setAttribute(name, value));
  }
  plan.removeAttribute('aria-hidden');
  // The rooms carry their names; the drawn names (the hallway's too) are for the eye only. readableLabels keeps this.
  plan.querySelector(':scope > g[pointer-events]')?.setAttribute('aria-hidden', 'true');
  plan.setAttribute('role', 'group');
  plan.setAttribute('aria-label', '整戶平面：選一間進入');

  // The outline is drawn above the walls, so the room's whole shape (an L included) shows, not only its open sides.
  const outline = document.createElementNS(SVG_NS, 'polygon');
  outline.setAttribute('class', 'plan-room-outline');
  outline.setAttribute('pointer-events', 'none');
  outline.setAttribute('vector-effect', 'non-scaling-stroke');
  outline.setAttribute('display', 'none');
  plan.append(outline);
  const tip = el('div', {class:'plan-room-tip', hidden:''});
  holder.append(tip);
  // A tap's button stays off the plan: on a phone the rooms are small, and a button over them would take the next tap
  // meant for the room beside it.
  const action = el('div', {class:'plan-room-action', hidden:''});
  (bar ?? holder).append(action);

  let current = null, armed = false, touch = false;
  const place = () => {
    if (!current || armed) return;
    const box = current.getBoundingClientRect(), frame = holder.getBoundingClientRect();
    const half = tip.offsetWidth / 2, height = tip.offsetHeight;
    const x = Math.min(frame.width - half - 4, Math.max(half + 4, box.left + box.width / 2 - frame.left));
    // Above the room when the frame has space for it, else below it, else just inside its top edge.
    const above = box.top - frame.top - height - 8, below = box.bottom - frame.top + 8;
    const y = above >= 4 ? above : below + height <= frame.height - 4 ? below : box.top - frame.top + 8;
    Object.assign(tip.style, {left:x + 'px', top:Math.max(4, y) + 'px', bottom:''});
  };
  const show = (shape, tapped = false) => {
    if (current !== shape) current?.removeAttribute('data-plan-hover');
    current = shape;
    armed = tapped;
    tip.hidden = action.hidden = true;
    if (!shape) {
      outline.setAttribute('display', 'none');
      tip.replaceChildren();
      action.replaceChildren();
      return;
    }
    const {name, ping} = rooms.get(shape);
    shape.setAttribute('data-plan-hover', '');
    outline.setAttribute('points', shape.getAttribute('points'));
    outline.removeAttribute('display');
    const size = ping ? '・約 ' + ping + ' 坪' : '';
    // A tap gets a button (the way in); the mouse and the keyboard get a label, since the room itself opens.
    if (tapped) {
      action.replaceChildren(el('button', {type:'button', class:'plan-room-enter', onclick:() => open(shape)}, '進入' + name + ' →'));
      action.hidden = false;
      return;
    }
    tip.replaceChildren(el('span', {}, name + size + ' →'));
    tip.hidden = false;
    place();
  };
  const open = shape => {
    const id = shape.dataset.planRoom;
    show(null);
    onOpen(id);
  };
  // The room under a point. A drag that pans the plan captures the pointer, so a click's own target can be the frame.
  const roomAt = (x, y) => {
    for (const node of document.elementsFromPoint(x, y)) {
      if (!plan.contains(node)) continue;
      if (node.matches('[data-plan-room], .home-plan-circulation')) return {shape:node, pickable:rooms.has(node)};
    }
    return null;
  };

  plan.addEventListener('pointerdown', event => { touch = event.pointerType !== 'mouse'; });
  plan.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const hit = roomAt(event.clientX, event.clientY);
    // Over a wall or a gap between rooms the highlight stays where it is, so it does not flicker between rooms.
    if (!hit) return;
    if (!hit.pickable) show(null);
    else if (hit.shape !== current) show(hit.shape);
  });
  plan.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !armed && document.activeElement !== current) show(null);
  });
  // On the holder: a plan that zooms captures the mouse on press (ui/plan-zoom.js), and the click then lands on the frame.
  holder.addEventListener('click', event => {
    if (action.contains(event.target)) return;
    const hit = roomAt(event.clientX, event.clientY);
    if (!hit?.pickable) {
      if (touch) show(null);
      return;
    }
    if (!touch || (armed && current === hit.shape)) open(hit.shape);
    else if (onArm) onArm(hit.shape.dataset.planRoom);
    else show(hit.shape, true);
  });
  // A tap anywhere off the plan and off its button lets go of the armed room. The listener goes with the plan.
  const leave = new AbortController();
  document.addEventListener('pointerdown', event => {
    if (!plan.isConnected) return leave.abort();
    if (armed && !holder.contains(event.target) && !action.contains(event.target)) show(null);
  }, {capture:true, signal:leave.signal});
  // A tap focuses the room it lands on: an armed room keeps its button through that.
  plan.addEventListener('focusin', event => { if (rooms.has(event.target) && !(armed && event.target === current)) show(event.target); });
  plan.addEventListener('focusout', event => {
    // Focus leaving the plan clears it, also when the mouse lit another room meanwhile.
    if (current && !armed && !holder.contains(event.relatedTarget)) show(null);
  });
  plan.addEventListener('keydown', event => {
    if (!rooms.has(event.target) || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    open(event.target);
  });
  // The plan zooms and pans with a transform (ui/plan-zoom.js): the label follows the room.
  if (typeof MutationObserver === 'function') new MutationObserver(place).observe(plan, {attributes:true, attributeFilter:['style']});
  plan.addEventListener('transitionend', place);
  const start = [...rooms.keys()].find(shape => shape.dataset.planRoom === armedId);
  if (start) show(start, true);
  return plan;
}
