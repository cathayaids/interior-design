// AD-113 step 1: the wireframe's DOM helpers and icons (prototype/wireframe/ui/), moved out of oak.js unchanged.
// A small stand-in for the DOM records what the helpers build: tag, attributes, listeners and children.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.listeners = {}; this.children = []; this.html = ''; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  append(...nodes) { this.children.push(...nodes); }
  set innerHTML(html) { this.html = html; }
  get firstElementChild() { const svg = new Node('svg'); svg.markup = this.html; return svg; }
}
globalThis.document = { createElement: tag => new Node(tag) };
const { actions, button, el, picker, pill, proseParts, stack, svg } = await import('../../wireframe/ui/dom.js');
const { brandMark, IC, ic, liangBubble, liangSvg } = await import('../../wireframe/ui/icons.js');
const text = node => typeof node === 'string' ? node : node.children.map(text).join('');

test('el sets attributes, skips null and false, wires on* listeners and flattens children', () => {
  const click = () => {};
  const node = el('div', {class:'a', hidden:false, title:null, 'aria-label':'x', onclick:click}, 'one', [null, 'two', false], undefined);
  assert.equal(node.tag, 'div');
  assert.deepEqual(node.attrs, {class:'a', 'aria-label':'x'});
  assert.deepEqual(node.listeners, {click:[click]});
  assert.deepEqual(node.children, ['one', 'two']);
});

test('a paragraph keeps Chinese words and measurements together; other tags leave the text as it is', () => {
  const p = el('p', {}, '沙發寬 210 公分，報價 26–46 萬');
  const units = p.children.filter(child => typeof child !== 'string').map(text);
  assert.ok(units.includes('210 公分'), JSON.stringify(units));
  assert.ok(units.includes('26–46 萬'), JSON.stringify(units));
  assert.equal(text(p), '沙發寬 210 公分，報價 26–46 萬');
  assert.deepEqual(el('span', {}, '沙發寬 210 公分').children, ['沙發寬 210 公分']);
  assert.deepEqual(proseParts('plain English'), ['plain English']);
  assert.deepEqual(proseParts(42), [42]);
});

test('button, pill, picker, actions and stack build the same markup as before', () => {
  const click = () => {};
  const plain = button('好了', click);
  assert.deepEqual([plain.tag, plain.attrs, plain.children, plain.listeners.click], ['button', {type:'button', class:''}, ['好了'], [click]]);
  assert.equal(button('平面', click, true, 'seg').attrs['aria-pressed'], 'true');
  assert.equal(button('平面', click, 0).attrs['aria-pressed'], 'false');
  assert.deepEqual(pill('付費', 'red').attrs, {class:'pill red'});
  assert.deepEqual(pill('待補').attrs, {class:'pill linen'});
  const file = picker('上傳照片', {accept:'image/*'}, click);
  assert.equal(file.tag, 'label');
  assert.equal(file.attrs.class, 'button picker pill-btn');
  const input = file.children[1];
  assert.deepEqual([input.tag, input.attrs, input.listeners.change], ['input', {type:'file', 'aria-label':'上傳照片', accept:'image/*'}, [click]]);
  assert.deepEqual(actions('a').attrs, {class:'actions'});
  assert.deepEqual(stack('a', 'b').children, ['a', 'b']);
});

test('svg parses markup; icons and the brand marks come at the asked size', () => {
  assert.equal(svg('  <svg></svg> ').markup, '<svg></svg>');
  assert.match(ic('<path/>').markup, /width="18" height="18"/);
  assert.match(IC.upload().markup, /width="20"/);
  assert.match(IC.lock(24).markup, /width="24"/);
  for (const [name, make] of Object.entries(IC)) assert.match(make().markup, /^<svg [^>]*aria-hidden="true">/, name);
  assert.match(brandMark().markup, /width="30"/);
  assert.notEqual(liangSvg(30, true).markup, liangSvg(30).markup, 'dark and light Liang differ');
  const bubble = liangBubble('你好 2 坪');
  assert.equal(bubble.attrs.class, 'liang-bubble');
  assert.equal(text(bubble.children[1]), '你好 2 坪');
});
