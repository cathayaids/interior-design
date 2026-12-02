// Before the model draws the layout, show which rooms and uses the brief now calls for.
const escape = text => String(text).replace(/[&<>"']/g, character =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const roomTypes = new Set(['客廳','餐廳','廚房']);

function roomDetails(room, preferences, household) {
  if (room.kind === '書房') return '書桌・工作';
  if (room.kind === '廚房' && preferences.has('開放式廚房')) return '開放式';
  if (room.kind === '餐廳') return preferences.has('大餐桌') || /^2 大 [2-9] 小/.test(household) ? '六人餐桌' : '用餐';
  if (room.kind === '客廳' && preferences.has('養寵物')) return '預留寵物活動';
  if (room.name === '小孩房') return '小孩睡眠與活動';
  if (room.kind === '儲藏室' || room.name === '更衣室') return '收納';
  return room.w && room.d ? room.w + ' × ' + room.d + ' m' : '';
}

const symbols = {
  客廳:'<rect x="20" y="29" width="37" height="18" rx="4"/><rect x="20" y="24" width="37" height="8" rx="4"/><rect x="61" y="32" width="18" height="12" rx="3"/>',
  餐廳:'<rect x="32" y="28" width="35" height="20" rx="4"/><rect x="37" y="21" width="8" height="5" rx="2"/><rect x="54" y="21" width="8" height="5" rx="2"/><rect x="37" y="50" width="8" height="5" rx="2"/><rect x="54" y="50" width="8" height="5" rx="2"/>',
  廚房:'<path d="M23 24h50v10H34v17H23z"/><circle cx="64" cy="29" r="3"/><circle cx="54" cy="29" r="3"/>',
  臥室:'<rect x="31" y="22" width="38" height="31" rx="4"/><rect x="36" y="26" width="13" height="7" rx="2"/><rect x="51" y="26" width="13" height="7" rx="2"/>',
  書房:'<rect x="27" y="25" width="46" height="16" rx="2"/><rect x="44" y="43" width="12" height="11" rx="4"/><rect x="43" y="29" width="14" height="6" rx="2"/>',
  衛浴:'<rect x="26" y="23" width="22" height="30" rx="3"/><circle cx="63" cy="42" r="9"/><path d="M56 25h14v7H56z"/>',
  儲藏室:'<rect x="25" y="27" width="50" height="22" rx="3"/><path d="M42 27v22M58 27v22"/>',
};

export function briefDiagram(rooms, {household = '', areaPing, preferences = []} = {}) {
  if (!rooms.length) return '';
  const musts = new Set(preferences);
  const order = [...rooms.filter(room => roomTypes.has(room.kind)),...rooms.filter(room => !roomTypes.has(room.kind))];
  const columns = rooms.length <= 2 ? rooms.length : rooms.length <= 4 ? 2 : 3;
  const width = columns * 130;
  const height = Math.ceil(rooms.length / columns) * 88 + 32;
  const note = ['需求草圖・尺寸待生成',household,areaPing ? '約 ' + areaPing + ' 坪' : ''].filter(Boolean).join('　');
  const shapes = order.map((room,index) => {
    const details = roomDetails(room,musts,household);
    const x = index % columns * 130 + 15, y = Math.floor(index / columns) * 88 + 6;
    const name = escape(room.name.slice(0,10));
    const planned = room.kind === '廚房' && musts.has('開放式廚房');
    return `<g transform="translate(${x} ${y})">
    <rect width="99" height="77" rx="7" stroke="var(--oak)" fill="var(--linen)" ${planned ? 'stroke-dasharray="5 4"' : ''}/>
    <text x="49.5" y="17" text-anchor="middle" font-size="11" fill="var(--ink)">${name}</text>
    <g fill="var(--paper)" stroke="var(--oak)" stroke-width="1.4">${symbols[room.kind] ?? ''}</g>
    <text x="49.5" y="69" text-anchor="middle" font-size="8.5" fill="var(--ink)">${escape(details)}</text>
    </g>`;
  });
  return `<svg class="brief-diagram" width="100%" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(note)}">
  ${shapes.join('')}<text x="${width / 2}" y="${height - 10}" text-anchor="middle" font-size="9" fill="var(--ink)" ${note.length > width / 9 ? `textLength="${width - 14}" lengthAdjust="spacingAndGlyphs"` : ''}>${escape(note)}</text></svg>`;
}
