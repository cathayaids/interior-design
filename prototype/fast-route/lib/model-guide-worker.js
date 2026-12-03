// One short-lived worker per requested guide set. PNG samples are lossless, top-down, grayscale.
const table = Uint32Array.from({length:256}, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n >>> 0;
});
function chunk(type, data) {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < bytes.length - 4; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  view.setUint32(bytes.length - 4, crc ^ 0xffffffff);
  return bytes;
}
async function grayPNG(width, height, bits, rows) {
  const header = new Uint8Array(13), fields = new DataView(header.buffer);
  fields.setUint32(0, width);
  fields.setUint32(4, height);
  header[8] = bits;
  const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  return new Blob([Uint8Array.of(137,80,78,71,13,10,26,10), chunk('IHDR',header),
    chunk('IDAT',compressed), chunk('IEND',new Uint8Array())], {type:'image/png'});
}

function faceNormal(u, v) {
  let x = u / 127.5 - 1, y = v / 127.5 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const oldX = x;
    x = Math.sign(x) * (1 - Math.abs(y));
    y = Math.sign(y) * (1 - Math.abs(oldX));
  }
  const length = Math.hypot(x,y,z);
  return [x/length,y/length,z/length];
}

export async function encodeGuideImages({pixels,width,height,near,far,projection}) {
  const depthRows = new Uint8Array(height * (1 + 2 * width));
  const inkRows = new Uint8Array(height * (1 + width));
  const normals = [];
  const code = i => pixels[i] * 256 + pixels[i+1];
  const normal = i => {
    const key = (pixels[i+2] << 8) | pixels[i+3];
    return normals[key] ??= faceNormal(pixels[i+2], pixels[i+3]);
  };
  const metres = q => far - (q - 1) / 65534 * (far - near);
  const stepX = 2 / (width * projection[0]), stepY = 2 / (height * projection[5]);
  // A plane seen obliquely has a steep depth gradient but no internal edge. Measure the neighbour's
  // separation from its tangent plane, accounting for off-centre projection as well as field of view.
  function boundary(i, j, dx, dy, rayX, rayY) {
    const a = code(i), b = code(j);
    if (!b) return true;
    const n = normal(i), m = normal(j);
    if (n[0]*m[0] + n[1]*m[1] + n[2]*m[2] < Math.cos(Math.PI/6)) return true;
    if (a <= b) return false; // draw an occlusion on its near side only
    const zB = metres(b);
    const gap = (zB-metres(a)) * (n[0]*rayX + n[1]*rayY - n[2]) + zB*(n[0]*dx + n[1]*dy);
    return Math.abs(gap) > Math.max(.02, 3*(far-near)/65534);
  }
  let hits = 0;
  for (let y=0; y<height; y++) {
    const row = height-1-y;
    const rayY = (2*(y+.5)/height-1 + projection[9]) / projection[5];
    for (let x=0; x<width; x++) {
      const i = 4*(y*width+x), d = row*(1+2*width)+1+2*x, l = row*(1+width)+1+x;
      depthRows[d] = pixels[i];
      depthRows[d+1] = pixels[i+1];
      const q = code(i);
      if (q) hits++;
      const rayX = (2*(x+.5)/width-1 + projection[8]) / projection[0];
      const edge = q && ((x>0 && boundary(i,i-4,-stepX,0,rayX,rayY)) ||
        (x+1<width && boundary(i,i+4,stepX,0,rayX,rayY)) ||
        (y>0 && boundary(i,i-4*width,0,-stepY,rayX,rayY)) ||
        (y+1<height && boundary(i,i+4*width,0,stepY,rayX,rayY)));
      inkRows[l] = edge ? 0 : 255;
    }
  }
  if (!hits) throw Error('no-guide-geometry');
  const [depth, lines] = await Promise.all([grayPNG(width,height,16,depthRows),grayPNG(width,height,8,inkRows)]);
  return {depth, lines};
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({data}) => {
    try { self.postMessage(await encodeGuideImages(data)); }
    catch (error) { self.postMessage({error:error.message}); }
  };
}
