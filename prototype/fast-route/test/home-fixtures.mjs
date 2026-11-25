// Test-only stand-in for the HomeModel side of import-design.md §5.2a until lib/home-model.js lands:
// load a fixture and make the `size` the 3D view receives for one room (see home-size.mjs).
import { readFileSync } from 'node:fs';
export { inscribedRect, shapeSize } from './home-size.mjs';

export const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/home/${name}.v1.json`, import.meta.url), 'utf8'));
