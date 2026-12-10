// AD-113 (AD-047 §1.2, step 1): the brand mark, Liang and the interface icons (ui/).
import { el, proseParts, svg } from './dom.js';

export const brandMark = (size = 30) => svg(`<svg width="${size}" height="${size}" viewBox="0 0 200 200" aria-hidden="true"><rect x="8" y="8" width="184" height="184" rx="40" fill="#1F1D1A"/><path d="M100 28v26" stroke="#D6D1C8" stroke-width="3"/><path d="M68 116a32 32 0 0 0 64 0Z" fill="#FFFBD6"/><path d="M100 52C66 52 44 80 41 116H159C156 80 134 52 100 52Z" fill="#F6F4EF"/></svg>`);
export const liangSvg = (size = 30, dark = false) => svg(dark
  ? `<svg class="liang-icon" width="${size}" height="${size}" viewBox="-6 -6 212 212" aria-hidden="true"><circle cx="100" cy="118" r="84" fill="#FFFFFF" opacity="0.12"/><path d="M100 -6v46" stroke="#D6D1C8" stroke-width="3"/><path d="M62 113a38 38 0 0 0 76 0Z" fill="#FFFFFF"/><path d="M100 44C60 44 34 76 30 113H170C166 76 140 44 100 44Z" fill="#C9A77C"/></svg>`
  : `<svg class="liang-icon" width="${size}" height="${size}" viewBox="-6 -6 212 212" aria-hidden="true"><circle cx="100" cy="118" r="84" fill="#F6F4EF" opacity="0.7"/><path d="M100 -6v46" stroke="#1B2118" stroke-width="3"/><path d="M62 113a38 38 0 0 0 76 0Z" fill="#FFFBD6"/><path d="M100 44C60 44 34 76 30 113H170C166 76 140 44 100 44Z" fill="#1F1D1A"/><circle cx="85.5" cy="130" r="4" fill="#29251F"/><circle cx="114.5" cy="130" r="4" fill="#29251F"/></svg>`);

export const ic = (paths, size = 18) => svg(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`);
export const IC = {
  upload: () => ic('<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>', 20),
  camera: () => ic('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 20),
  arrow: () => ic('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>', 16),
  lock: (s = 16) => ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', s),
  shield: () => ic('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>', 16),
  compass: () => ic('<circle cx="12" cy="12" r="9"/><path d="m15 9-2 5-4 1 2-5z"/>', 16),
  help: () => ic('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7"/><path d="M12 17h.01"/>', 16),
  list: () => ic('<path d="M5 6h14"/><path d="M5 12h14"/><path d="M5 18h9"/>', 18),
  compare: () => ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 3v18"/>', 18),
  plus: () => ic('<path d="M12 5v14M5 12h14"/>', 18),
  check: () => ic('<path d="m5 12 5 5 9-10"/>', 16),
  pen: () => ic('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 20),
  sofa: () => ic('<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><path d="M3 13a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v5H3z"/><path d="M6 18v2M18 18v2"/>', 20),
  folder: () => ic('<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>', 20),
  mic: () => ic('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>', 19),
  home: () => ic('<path d="M4 11l8-7 8 7v9H4z"/><path d="M12 15v2"/>', 18),
  user: () => ic('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 18),
  menu: () => ic('<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>', 18),
  grid: () => ic('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>', 18),
  cube: () => ic('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/>', 18),
  heart: () => ic('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', 18),
  chat: () => ic('<path d="M4 5h16v11H9l-5 4z"/>', 18),
  bell: () => ic('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>', 18),
  resize: () => ic('<path d="M4 9V4h5"/><path d="M20 15v5h-5"/><path d="M4 4l6 6"/><path d="M20 20l-6-6"/>', 18),
  swap: () => ic('<path d="M4 8h13"/><path d="m14 4 4 4-4 4"/><path d="M20 16H7"/><path d="m10 12-4 4 4 4"/>', 18),
  palette: () => ic('<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.1-.9-1.5-.9-2.5 0-1 .8-1.8 1.9-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>', 18),
  rotate: () => ic('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>', 18),
  copy: () => ic('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', 18),
  eye: () => ic('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 18),
  eyeOff: () => ic('<path d="M3 3l18 18"/><path d="M10.6 5.1A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1"/><path d="M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>', 18),
  unlock: () => ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>', 18),
  trash: () => ic('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>', 18),
  close: () => ic('<path d="M6 6l12 12M18 6 6 18"/>', 18),
  undo: () => ic('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', 18),
  redo: () => ic('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>', 18),
  more: () => ic('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>', 18),
  check: () => ic('<path d="m5 12 5 5 9-10"/>', 16),
  expand: () => ic('<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>', 18),
  clock: () => ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 18),
  ruler: () => ic('<path d="M3 17 17 3l4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>', 18),
  // G3–G7 (12/05 boards): the four account destinations and the invite link.
  users: () => ic('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>', 18),
  card: () => ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/>', 18),
  gear: () => ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>', 18),
  link: () => ic('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', 18),
};

export const liangBubble = (...content) => el('div', {class:'liang-bubble'}, liangSvg(30), el('span', {}, ...content.flatMap(proseParts)));
