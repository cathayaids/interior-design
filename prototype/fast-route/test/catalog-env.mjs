// Load the style-studio catalogue (and its preference model) the way the page does: as scripts that set window globals.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const dir = new URL('../../../docs/proposal/product-design/prototype/', import.meta.url);
export function loadCatalog() {
  const window = {};
  const context = vm.createContext({ window, console: { assert: (ok, msg) => { if (!ok) throw new Error(msg); }, log() {} } });
  vm.runInContext(readFileSync(new URL('catalog.js', dir), 'utf8'), context);
  vm.runInContext(readFileSync(new URL('reco.js', dir), 'utf8'), context);
  return { cat: window.HB_CATALOG, reco: window.HB_RECO };
}
