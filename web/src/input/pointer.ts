import type { Point } from '../character/player.js';

interface InputTarget {
  point(x: number, y: number): Point;
  press(point: Point): void; release(point: Point): void; drag(point: Point): void;
  hover(point?: Point): void; cancel(): void; drop(): void;
  zoom(factor: number, center: Point): void; pan(dx: number, dy: number): void;
}
export function connectPointer(canvas: HTMLCanvasElement, target: InputTarget) {
  const contacts = new Map<number, Point>();
  let navigating = false;
  let distance = 0;
  let center: Point | undefined;
  let touchStart: Point | undefined;
  const position = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
  const coords = (e: PointerEvent) => target.point(e.clientX, e.clientY);
  const pair = () => {
    const [a, b] = [...contacts.values()];
    return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.button === 2) return;
    e.preventDefault(); canvas.focus({preventScroll: true});
    canvas.setPointerCapture(e.pointerId); contacts.set(e.pointerId, position(e));
    if (contacts.size >= 2) {
      navigating = true; touchStart = undefined; target.cancel(); const v = pair(); distance = v.distance; center = v.center;
    } else if (e.button === 1 || e.shiftKey) { navigating = true; center = position(e); }
    else { navigating = false; touchStart = e.pointerType==='touch' ? position(e) : undefined; target.press(coords(e)); }
  });
  canvas.addEventListener('pointermove', e => {
    if (!contacts.has(e.pointerId)) { if (e.pointerType !== 'touch') target.hover(coords(e)); return; }
    contacts.set(e.pointerId, position(e));
    if (navigating && contacts.size >= 2) {
      const v = pair();
      if (center) target.pan(v.center.x - center.x, v.center.y - center.y);
      target.zoom(v.distance / distance, target.point(v.center.x, v.center.y));
      distance = v.distance; center = v.center;
    } else if (navigating) {
      if (center) target.pan(e.clientX - center.x, e.clientY - center.y);
      center = position(e);
    } else {
      if(touchStart && Math.hypot(e.clientX-touchStart.x,e.clientY-touchStart.y)<9)return;
      touchStart=undefined; target.drag(coords(e));
    }
  });
  function end(e: PointerEvent, cancelled: boolean) {
    if (!contacts.has(e.pointerId)) return;
    contacts.delete(e.pointerId);
    if (cancelled) target.cancel();
    else if (!navigating) target.release(coords(e));
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    center = [...contacts.values()][0];
    if (!contacts.size) { navigating = false; target.hover(e.pointerType === 'touch' ? undefined : coords(e)); }
  }
  canvas.addEventListener('pointerup', e => end(e, false));
  canvas.addEventListener('pointercancel', e => end(e, true));
  canvas.addEventListener('lostpointercapture', e => end(e, true));
  canvas.addEventListener('pointerleave', () => { if (!contacts.size) target.hover(); });
  window.addEventListener('blur', () => { contacts.clear(); navigating = false; target.cancel(); });
  canvas.addEventListener('contextmenu', e => { e.preventDefault(); target.drop(); });
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); target.zoom(Math.exp(-Math.max(-200, Math.min(200, e.deltaY)) * .002), target.point(e.clientX, e.clientY));
  }, { passive: false });
}
