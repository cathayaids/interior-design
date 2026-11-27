import { roomRegistry } from './room-registry.js';
import { curationRequest, readCuration, moveCuration, slotLabels } from './curation.js';

const twd = new Intl.NumberFormat('zh-TW', { style: 'currency', currency: 'TWD', maximumFractionDigits: 0 });
const money = amount => twd.format(amount);
function wallThumbnail(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['cdn.polyhaven.com', 'ambientcg.com'].includes(url.hostname)
      && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function curationSummary(h, result) {
  const quote = result.furnitureQuote;
  const wall = result.wallMaterial;
  const room = result.room;
  const thumbnail = wallThumbnail(wall?.previewUrl);
  const floor = roomRegistry[room.roomRef]?.layout.floor;
  const clip = floor ? `;clip-path:polygon(${floor.map(([x,z]) => `${50+100*x/room.width}% ${50+100*z/room.depth}%`).join(',')})` : '';
  const outline = h('div', { class: 'curation-plan', 'aria-hidden': 'true',
    style: `aspect-ratio:${room.width}/${room.depth}${clip}` },
  ...quote.items.map(({ placement: p, slotId }) => h('span', {
    style: `left:${50 + 100 * (p.x - p.sx / 2) / room.width}%;top:${50 + 100 * (p.z - p.sz / 2) / room.depth}%;width:${100 * p.sx / room.width}%;height:${100 * p.sz / room.depth}%`,
  }, slotLabels[slotId])));
  return h('div', { class: 'curation-summary' },
    result.styleSet ? h('h3', {}, result.styleSet.name) : null, outline,
    h('ul', { class: 'items' }, ...quote.items.map(item => h('li', {},
      h('b', {}, `${slotLabels[item.slotId]}・${item.name}`),
      h('span', { class: 'amt' }, money(item.subtotalTwd)),
      h('small', {}, item.variant))),
    ...Object.entries(slotLabels).filter(([id]) => !quote.items.some(item => item.slotId === id))
      .map(([id, label]) => h('li', {}, h('b', {}, label),
        h('small', {}, result.unfilledFurniture?.find(item => item.slotId === id)?.reason ?? '範例擺位無可用空間')))),
    h('p', {}, `家具測試小計 ${money(quote.totalTwd)}`),
    thumbnail ? h('img', { src: thumbnail, alt: `${wall.name}材質縮圖`, width: 80, height: 80,
      loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
    h('p', { class: 'note' }, wall ? `牆面試搭・${wall.name}（價格待核）` : '本次未選牆材'),
    h('p', { class: 'note' }, result.room?.roomRef ? '依房間模型的牆線、柱位及門扇範圍檢查。家具及牆材供試搭。' : '擺位圖依範例門向與固定物繪製，現場尺寸與動線待核對。家具及牆材供試搭。'));
}

export function curationPanel({ h, input, saved, onSave, onRemove, fetchResult = fetch }) {
  const budget = h('input', { type: 'number', required: true, min: 1, max: 1000000,
    value: saved?.furnitureQuote?.budgetTwd ?? 35000, inputmode: 'numeric' });
  const wall = h('select', {}, ...['自然搭配', '暖白', '灰色'].map(value => h('option', { value }, value)));
  wall.value = saved?.wallTags?.[0] ?? '自然搭配';
  const status = h('p', { class: 'note', role: 'status' });
  const output = h('div');
  const submit = h('button', { class: 'cta', type: 'submit' }, '找符合的風格套組');
  const form = h('form', { class: 'curation-fields' }, h('label', {}, '家具預算（新台幣）', budget),
    h('label', {}, '牆面色系', wall), submit);
  const panel = h('section', { class: 'tweak', 'aria-label': '空間選物' }, h('b', {}, '空間選物'), form, status, output);
  let attempt = 0;
  const move = (id, dx, dz) => {
    const result = moveCuration(saved, input, id, dx, dz);
    if (result) onSave(result);
    else status.textContent = '這個位置會碰到家具、牆面或避讓區。';
  };
  const adjustments = () => h('details', {}, h('summary', {}, '微調家具位置（每次 10 公分）'),
    ...Object.entries(slotLabels).map(([id, label]) => h('div', { class: 'chips' }, h('b', {}, label),
      ...[['左', -0.1, 0], ['右', 0.1, 0], ['上', 0, -0.1], ['下', 0, 0.1]].map(([direction, dx, dz]) =>
        h('button', { class: 'chip', type: 'button', 'aria-label': label + '往' + direction,
          onclick: () => move(id, dx, dz) }, direction)))));
  const showSaved = () => {
    output.replaceChildren(...(saved ? [h('p', {}, '已儲存的搭配'), curationSummary(h, saved), ...(saved.styleSet ? [adjustments()] : []),
      h('button', { class: 'chip', type: 'button', onclick: onRemove }, '移除已儲存搭配')] : []));
  };
  showSaved();
  form.addEventListener('input', () => {
    attempt += 1;
    submit.disabled = false;
    status.textContent = '';
    showSaved();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const current = ++attempt;
    const payload = { ...input, budgetTwd: budget.valueAsNumber, wall: wall.value };
    submit.disabled = true;
    status.textContent = '正在檢查已發布套組…';
    showSaved();
    try {
      const response = await fetchResult('/api/curate-space', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(25000),
      });
      if (!panel.isConnected || current !== attempt) return;
      if (response.status === 503) {
        status.textContent = '選物服務目前未開放。';
        return;
      }
      if (!response.ok) throw new Error('Selection failed');
      const data = await response.json();
      const request = curationRequest(payload);
      if (!panel.isConnected || current !== attempt) return;
      if (!Array.isArray(data.options)) throw new Error('Invalid selection');
      const options = data.options.map(result => readCuration(result, request));
      if (options.some(result => !result)) throw new Error('Invalid selection');
      if (!options.length) {
        status.textContent = '目前沒有符合的套組。' + (Array.isArray(data.reasons) ? data.reasons.join('、') : '');
        return;
      }
      status.textContent = '確認擺位和小計後，可採用整套家具。';
      output.replaceChildren(...options.map(result => h('section', {}, curationSummary(h, result),
        h('button', { class: 'cta', type: 'button', onclick: () => onSave(result) }, '採用這套家具'))),
        h('button', { class: 'chip', type: 'button', onclick: () => { showSaved(); status.textContent = ''; } }, '取消預覽'));
    } catch {
      if (panel.isConnected && current === attempt) status.textContent = '這次未能產生搭配，請再試一次。';
    } finally {
      if (current === attempt) submit.disabled = false;
    }
  });
  return panel;
}
