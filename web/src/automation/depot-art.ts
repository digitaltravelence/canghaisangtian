import { cradleRect, depotGeometry, expansionDeck, seedDockPoint, type Rect } from './geometry.js';

export type ImageAsset = HTMLCanvasElement | HTMLImageElement;
export interface FleetArt {
  machine(model: number): ImageAsset;
  seed(crop: number, premium: boolean): ImageAsset;
  readonly depot: ImageAsset;
  readonly cradle: ImageAsset;
  readonly deck: ImageAsset;
}
type Ctx = CanvasRenderingContext2D;

export function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

function drawRect(ctx: Ctx, img: ImageAsset, rect: Rect): void {
  ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height);
}

function pipe(ctx: Ctx, x: number, y: number, mx: number, my: number, ex: number, ey: number, width: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(mx, y, mx, my, ex, ey);
  ctx.lineCap = 'round';
  ctx.lineWidth = width + 2; ctx.strokeStyle = '#60482d'; ctx.stroke();
  ctx.lineWidth = width; ctx.strokeStyle = '#d7a74e'; ctx.stroke();
  ctx.lineWidth = width * .49; ctx.strokeStyle = '#739451'; ctx.stroke();
}

function bayNumber(ctx: Ctx, n: number, slot: Rect): void {
  const x = slot.x + slot.width / 2, y = slot.y + slot.height - 8.5;
  ctx.fillStyle = '#56653d'; ctx.fillRect(x - 6, y, 12, 8.6);
  ctx.font = 'bold 8px sans-serif'; ctx.fillStyle = '#fff3d2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n + 1), x, y + 4.6);
}

/** Baked once per four acquired berths. The same alpha mask serves the field hit test. */
export class DepotArt {
  private capacity = 0;
  private image?: HTMLCanvasElement;
  private mask?: Uint8ClampedArray;
  constructor(private readonly art: FleetArt) {}

  private bay(ctx: Ctx, n: number): void {
    const slot = cradleRect(n);
    drawRect(ctx, this.art.cradle, slot);
    if (n < 4) bayNumber(ctx, n, slot);
  }
  private render(count: number): void {
    const capacity = Math.max(4, Math.ceil(count / 4) * 4);
    if (this.capacity === capacity && this.image) return;
    this.capacity = capacity;
    const frame = depotGeometry.frame;
    const image = document.createElement('canvas');
    image.width = frame.width * 2; image.height = frame.height * 2;
    const ctx = image.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.scale(2, 2); ctx.translate(-frame.x, -frame.y);
    if (capacity > 4) {
      const last = expansionDeck(capacity - 4);
      pipe(ctx, 986, 549, 1002, 549, last.x + last.width * .5 + 3, 549, 7);
      for (let first = 4; first < capacity; first += 8) {
        const back = expansionDeck(first), x = back.x + back.width * .5, bottom = back.y + back.height;
        pipe(ctx, x, 549, x, bottom, x, bottom - 6, 5);
        if (first + 4 < capacity) {
          const top = expansionDeck(first + 4).y;
          pipe(ctx, x, 549, x, top, x, top + 6, 5);
        }
        oval(ctx, x, 549, 5, 5, '#72572d');
        oval(ctx, x, 548.5, 4, 3.5, '#e8bc68');
        oval(ctx, x, 548.25, 2, 1.75, '#629b79');
      }
    }
    oval(ctx, 923.5, 575.5, 93.5, 16.5, 'rgba(56,54,30,.25)');
    drawRect(ctx, this.art.deck, depotGeometry.deck);
    for (let i = 0; i < 4; i++) {
      const at = seedDockPoint(i);
      pipe(ctx, 925, 542, (at.x + 925) / 2 + (at.x < 925 ? -5 : 5), at.y - 5, at.x, at.y + 1, 5);
    }
    this.bay(ctx, 2); this.bay(ctx, 3);
    drawRect(ctx, this.art.depot, depotGeometry.core);
    this.bay(ctx, 0); this.bay(ctx, 1);
    for (let first = 4; first < capacity; first += 4) {
      const pad = expansionDeck(first), x = pad.x + pad.width * .5, y = pad.y + pad.height * .48;
      oval(ctx, x + 1, pad.y + pad.height * .825, pad.width / 2, pad.height * .275, 'rgba(49,48,24,.19)');
      drawRect(ctx, this.art.deck, pad);
      oval(ctx, x, y, 4, 4, '#71572f'); oval(ctx, x, y - .5, 3, 3, '#dfb75e');
      oval(ctx, x, y - .7, 1.4, 1.4, '#77c6ab');
      for (let i = first; i < first + 4; i++) this.bay(ctx, i);
    }
    this.image = image;
    this.mask = ctx.getImageData(0, 0, image.width, image.height).data;
  }
  draw(ctx: Ctx, count: number): void {
    if (!count) return;
    this.render(count);
    if (this.image) drawRect(ctx, this.image, depotGeometry.frame);
  }
  contains(x: number, y: number, count: number): boolean {
    if (!count) return false;
    const label = depotGeometry.label;
    if (x >= label.x && x < label.x + label.width && y >= label.y && y < label.y + label.height) return true;
    this.render(count);
    const f = depotGeometry.frame;
    if (!this.mask || x < f.x || y < f.y || x >= f.x + f.width || y >= f.y + f.height) return false;
    const index = Math.floor((y - f.y) * 2) * f.width * 2 + Math.floor((x - f.x) * 2);
    return this.mask[index * 4 + 3] >= 150;
  }
  lip(ctx: Ctx, unit: number, contact: number): void {
    const rect = cradleRect(unit), at = seedDockPoint(unit), img = this.art.cradle;
    ctx.drawImage(img, 0, img.height * .58, img.width, img.height * .42,
      rect.x, rect.y + rect.height * .58, rect.width, rect.height * .42);
    const reach = rect.width * (.30 - .12 * contact);
    for (const sign of [-1, 1]) {
      oval(ctx, at.x + sign * reach, at.y + 1, 2.2, 1.5, '#78532b');
      oval(ctx, at.x + sign * reach, at.y - .1, 1.6, .9, '#f8ce79');
    }
    if (unit < 4) bayNumber(ctx, unit, rect);
  }
}
