// 手機指南針 → 大門朝向。純函式，事件綁定在頁面。
//
// 用磁北，不校正到真北：傳統羅盤讀的就是磁北，現場師傅量的也是磁北，
// 這樣結果才對得上（台灣磁偏角約 -4.5°，各派是否校正說法不一，待覆核）。
// 量法：站在大門內往外看，手機平放，上緣朝門外。

/** 八個大約方位與中線度數。選這個只能確定八宅的宅卦，飛星要量到度數。 */
export const ROUGH_DIRECTIONS = [
  ['北', 0], ['東北', 45], ['東', 90], ['東南', 135], ['南', 180], ['西南', 225], ['西', 270], ['西北', 315],
];

const wrap = deg => ((deg % 360) + 360) % 360;

/**
 * 一筆 deviceorientation 事件 → 手機上緣朝向的磁北度數；讀不到指南針時回傳 null。
 * iOS 給 webkitCompassHeading（順時針）；其他瀏覽器在 deviceorientationabsolute
 * 給 alpha（逆時針）。screenAngle 是螢幕旋轉角度（直拿為 0）。
 */
export function headingFrom(event, screenAngle = 0) {
  if (Number.isFinite(event.webkitCompassHeading)) return wrap(event.webkitCompassHeading + screenAngle);
  if (event.absolute && Number.isFinite(event.alpha)) return wrap(360 - event.alpha + screenAngle);
  return null;
}

/** 兩個角度相差幾度（0–180）。 */
export const angleGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * 讀數要穩定才採用：最近 holdMs 內的讀數都在 tolerance 度內，回傳它們的圓形平均
 * （四捨五入到 0.5°）；還沒穩定時 value 為 null。
 */
export function steadyReader({ holdMs = 1500, tolerance = 3 } = {}) {
  let readings = [];
  return function push(heading, time) {
    readings.push([heading, time]);
    readings = readings.filter(([, t]) => time - t <= holdMs);
    const span = time - readings[0][1];
    const x = readings.reduce((sum, [h]) => sum + Math.cos(h * Math.PI / 180), 0);
    const y = readings.reduce((sum, [h]) => sum + Math.sin(h * Math.PI / 180), 0);
    const mean = wrap(Math.atan2(y, x) * 180 / Math.PI);
    const steady = span >= holdMs * 0.9 && readings.every(([h]) => angleGap(h, mean) <= tolerance);
    return { current: heading, value: steady ? wrap(Math.round(mean * 2) / 2) : null };
  };
}
