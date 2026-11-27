// Lets the 3D modules (scene.js, room3d.js) load under `node --test`: maps the bare `three` specifiers to the
// vendored build (as the page's import map does) and stubs the bits of the DOM that building a scene touches.
// Nothing is drawn; tests inspect the scene graph and the pure helpers.
import { registerHooks } from 'node:module';

const vendor = new URL('../vendor/', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return next(vendor + 'three.module.min.js', context);
    if (specifier.startsWith('three/addons/')) return next(vendor + specifier.slice('three/'.length), context);
    return next(specifier, context);
  },
});

// A 2D context that accepts every call; gradients come back as the same stub.
const noop = new Proxy(function () {}, {
  get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : noop),
  set: () => true,
  apply: () => noop,
});
globalThis.document ??= {
  createElement: (tag) => (tag === 'canvas' ? { width: 0, height: 0, style: {}, getContext: () => noop } : { style: {} }),
  createElementNS: (_ns, tag) => globalThis.document.createElement(tag),
};
