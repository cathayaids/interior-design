// #178: the app's sans font stack for every plan drawing. A plan shown as an <img> gets no page fonts, and a bare
// `sans-serif` can still pick a serif CJK face, so each SVG names the CJK sans faces itself (macOS, Android/Linux,
// Windows). No double quotes: it goes inside XML attributes as it is.
export const PLAN_FONT = "-apple-system,BlinkMacSystemFont,'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif";
