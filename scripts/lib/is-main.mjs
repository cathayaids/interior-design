// AD-121: is this module the script node was started with (`node path/to/script.mjs`)?
//
// Node loads the main module from its real path (symlinks resolved), but process.argv[1] keeps the path as typed. A
// plain comparison of import.meta.url with argv[1] is false when the script is started through a symlink (on macOS
// /tmp → /private/tmp; a linked checkout or image folder), and the script then exits 0 having done nothing. Both
// sides are resolved to real paths here.
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const real = (path) => { try { return realpathSync(path); } catch { return resolve(path); } };

/** isMain(import.meta.url): true when this module is the script node was started with. */
export function isMain(moduleUrl, argv1 = process.argv[1]) {
  if (!argv1) return false;
  return real(resolve(argv1)) === real(fileURLToPath(moduleUrl));
}
