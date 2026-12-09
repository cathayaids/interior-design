// AD-113 (AD-047 §1.2, step 1): the DOM helpers every page uses. No state, no routing: the lowest layer (ui/).

// Keep Chinese words and measurements together while preserving the original copy.
export const proseSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-Hant', {granularity:'word'}) : null;
export function proseParts(text) {
  if (typeof text !== 'string' || !/[一-龥]/u.test(text)) return [text];
  const parts = text.split(/(\d+(?:[.,]\d+)*(?:\s*[×–～]\s*\d+(?:\.\d+)?)*\s*(?:公分|公尺|毫米|平方公尺|萬元|萬|坪|張|件|組|天|秒|mm|cm|%))/gu);
  return parts.flatMap((part, index) => {
    if (!part) return [];
    if (index % 2) return [el('span', {class:'text-unit'}, part)];
    if (!proseSegmenter) return [part];
    return Array.from(proseSegmenter.segment(part), ({segment, isWordLike}) =>
      isWordLike && segment.length > 1 ? el('span', {class:'text-unit'}, segment) : segment);
  });
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value != null && value !== false) node.setAttribute(key, value);
  });
  const content = children.flat().filter(value => value != null && value !== false);
  node.append(...(tag === 'p' ? content.flatMap(proseParts) : content));
  return node;
}

export function svg(html) {
  const wrap = document.createElement('span');
  wrap.innerHTML = html.trim();
  return wrap.firstElementChild;
}

export const button = (name, click, pressed, className = '') => el('button', {type:'button',class:className,onclick:click,
  ...(pressed == null ? {} : {'aria-pressed':String(Boolean(pressed))})}, name);
export const pill = (text, tone = 'linen') => el('span', {class:'pill ' + tone}, text);
export const picker = (label, attrs, fn, className = 'button picker pill-btn') => el('label', {class:className}, label,
  el('input', {type:'file','aria-label':label,...attrs,onchange:fn}));
export const actions = (...children) => el('div', {class:'actions'}, ...children);
export const stack = (...children) => el('div', {class:'stack'}, ...children);
