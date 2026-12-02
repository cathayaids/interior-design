/** Baked furniture dimensions and thumbnails. The picker does not need the 3D engine. */
export const LIBRARY_DATA = new URL('../assets/library/', import.meta.url).href;
let dataJob = null;

export function loadLibraryData(base = LIBRARY_DATA, fetchImpl = globalThis.fetch) {
  dataJob ??= fetchImpl(`${base}library.json`).then(response => response.ok ? response.json() : null)
    .then(data => data && {...data, atlasUrl:`${base}${data.atlas}`}).catch(() => null);
  return dataJob;
}

export function thumbnailStyle(data, id, px = 96) {
  const item = data?.items?.[id];
  if (!item) return null;
  const rows = Math.ceil(Object.keys(data.items).length / data.cols);
  const col = item.cell % data.cols, row = Math.floor(item.cell / data.cols);
  return {
    backgroundImage:`url("${data.atlasUrl}")`,
    backgroundSize:`${data.cols * px}px ${rows * px}px`,
    backgroundPosition:`-${col * px}px -${row * px}px`,
    width:`${px}px`, height:`${px}px`,
  };
}
