/* 割草 · 画质与触屏适配（V0.1.1.2）
   - 画质三档：auto（默认）/ high / low；
   - 自动判断：检测到软件渲染（SwiftShader / llvmpipe 等）或触屏设备时自动用 low，其余 high；
   - 低画质：关阴影、草叶实例密度 ×0.6（逻辑株数/收益/平衡不变）、像素比上限 1；
   - 高画质：阴影开、密度 ×1、像素比上限 2。 */
export const QUALITY_MODES = [
  { id: 'auto', name: '自动', desc: '推荐：软件渲染或触屏设备自动用低画质，其余高画质' },
  { id: 'high', name: '高',   desc: '阴影开、全密度草叶，适合独立显卡或较新的电脑' },
  { id: 'low',  name: '低',   desc: '关阴影、草叶密度 -40%、像素比限制 1，适合手机与低配电脑' }
];

export const QUALITY_DEFAULT = 'auto';

export function normalizeQuality(v) {
  return (v === 'high' || v === 'low' || v === 'auto') ? v : QUALITY_DEFAULT;
}

export function isTouchDevice() {
  try {
    if (typeof window === 'undefined') return false;
    const mm = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return !!(mm || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0));
  } catch (e) { return false; }
}

/* 自动画质：softwareGL 为真（SwiftShader/llvmpipe/软件 GPU）或触屏 → low，否则 high */
export function detectAutoQuality(softwareGL) {
  if (softwareGL) return 'low';
  if (isTouchDevice()) return 'low';
  return 'high';
}

/* setting: 'auto' | 'high' | 'low'；返回实际生效的 'high' | 'low' */
export function resolveQuality(setting, { softwareGL = false } = {}) {
  const s = normalizeQuality(setting);
  if (s === 'auto') return detectAutoQuality(softwareGL);
  return s;
}

export function qualityParams(q) {
  if (q === 'low') {
    return { id: 'low', densityMul: 0.6, shadows: false, pixelRatioCap: 1, particles: 0.6, windDetail: false };
  }
  return { id: 'high', densityMul: 1, shadows: true, pixelRatioCap: 2, particles: 1, windDetail: true };
}

/* 给 body 打标记（quality-low / quality-high / touch），CSS 和调试用 */
export function applyQualityClass(q) {
  try {
    if (typeof document === 'undefined' || !document.body) return;
    const b = document.body;
    b.classList.toggle('quality-low', q === 'low');
    b.classList.toggle('quality-high', q !== 'low');
    b.classList.toggle('touch', isTouchDevice());
    b.dataset.quality = q;
  } catch (e) {}
}
