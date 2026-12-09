import { atlas } from './asset-records.generated.js';
/** Baked furniture dimensions and thumbnails. The picker does not need the 3D engine. */
export const LIBRARY_DATA = new URL('../assets/library/', import.meta.url).href;

/** Thumbnail atlas generated from the furniture catalogue (AD-073); no fetch needed. */
export async function loadLibraryData(base = LIBRARY_DATA) {
  return { ...atlas, atlasUrl: base + atlas.atlas };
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
