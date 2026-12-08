// Phone guards + safe camera zoom, shared by the squishy and ball pages.
// The page itself never zooms (no double-tap / pinch zoom, no text selection or long-press menus);
// only the 3D view zooms, with a two-finger pinch on empty space or the mouse wheel, inside a safe range.

const editable = el => el && el.closest && el.closest('input,textarea,[contenteditable="true"]');
const stop = e => { if (!editable(e.target)) e.preventDefault(); };

// iOS Safari / Chrome: pinch-zoom of the page arrives as gesture* events
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
// two fingers anywhere must never zoom the page
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
// double-tap zoom fallback (touch-action: manipulation handles most browsers)
let lastTouchEnd = 0;
document.addEventListener('touchend', e => { const now = Date.now(); if (now - lastTouchEnd < 320 && !editable(e.target) && e.cancelable) e.preventDefault(); lastTouchEnd = now; }, { passive: false });
document.addEventListener('dblclick', stop, { passive: false });
// no text selection / "Copy · Search" callout while squeezing
document.addEventListener('selectstart', stop);
document.addEventListener('contextmenu', stop);

/**
 * Pinch / wheel zoom for a canvas.
 * @param canvas      the WebGL canvas
 * @param canPinch    () => bool: false while a finger is squeezing, so a two-hand squeeze never zooms
 * @param min,max     zoom factor range relative to the auto-fit distance (<1 = closer)
 */
export function makeZoom(canvas, { canPinch = () => true, min = .78, max = 1.3 } = {}) {
  const Z = { k: 1, pinching: false, min, max };
  const pts = new Map(); let d0 = 0, k0 = 1;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const clampK = k => Math.min(Z.max, Math.max(Z.min, k));
  canvas.addEventListener('pointerdown', e => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && canPinch()) { Z.pinching = true; d0 = dist(); k0 = Z.k; }
  });
  canvas.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Z.pinching && pts.size === 2 && d0 > 10) Z.k = clampK(k0 * d0 / Math.max(10, dist()));
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) Z.pinching = false; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); Z.k = clampK(Z.k * Math.exp(e.deltaY * .0012)); }, { passive: false });
  return Z;
}
