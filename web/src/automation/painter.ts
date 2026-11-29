import { lotCount, type WarehouseLot } from '../model/types.js';
import { DepotArt, oval, type FleetArt } from './depot-art.js';
import { CRUISE, Drone, HARVEST, SEED, TRANSFER, smoothFlight, squaredDistance } from './drone.js';
import type { Fleet } from './fleet.js';
import { seedDockPoint } from './geometry.js';

type Ctx = CanvasRenderingContext2D;
const rotorLeftX = [.241, 0, .230, .235, .225, .226, .228];
const rotorRightX = [.794, 0, .790, .778, .779, .787, .796];
const rotorLeftY = [.087, 0, .082, .085, .068, .072, .077];
const rotorRightY = [.094, 0, .082, .087, .068, .072, .084];

function socketContact(d: Drone): number {
  return smoothFlight(1 - squaredDistance(d, d.home) / 100) * smoothFlight(1 - (d.height - 11) / 11);
}
function seederScale(d: Drone, contact: number): number {
  return .60 + .40 * d.airFraction + (d.number < 4 ? .27 * contact : 0);
}
function rotor(ctx: Ctx, x: number, y: number, radius: number, spin: number): void {
  const dx = Math.cos(spin) * radius, dy = Math.sin(spin) * radius * .32;
  ctx.beginPath(); ctx.moveTo(x - dx, y - dy); ctx.lineTo(x + dx, y + dy); ctx.stroke();
}
function treatment(ctx: Ctx, d: Drone, nozzle: number): void {
  const u = Math.min(1, d.age / d.spec.workSeconds);
  const water = d.spec.care === 'water', bird = d.spec.care === 'bird';
  const color = water ? '#b9eff4' : bird ? '#ffe3a0' : '#bde5aa';
  ctx.globalAlpha = .73 * smoothFlight(u / .22) * smoothFlight((1 - u) / .20);
  oval(ctx, 0, nozzle - .1, 2.6, 1.9, color);
  ctx.strokeStyle = color; ctx.lineCap = 'round';
  if (bird) {
    for (let k = 0; k < 3; k++) {
      const t = (u - .14 - k * .18) / .42;
      if (t <= 0 || t >= 1) continue;
      const r = 5 + 28 * smoothFlight(t);
      ctx.globalAlpha = .75 * Math.sin(Math.PI * t); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, nozzle + r * .255, r, r * .475, 0, .42, 2.72); ctx.stroke();
    }
  } else {
    const count = water ? 28 : 15;
    for (let k = 0; k < count; k++) {
      const t = (u - (.16 + .48 * k / (count - 1))) / .31;
      if (t <= 0 || t >= 1) continue;
      const spread = Math.sin(k * 2.4);
      ctx.globalAlpha = .82 * Math.sin(Math.PI * t);
      if (water) {
        const x = spread * (2 + 13 * t), y = nozzle + 25 * t * t;
        ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + spread * .85, y + 1 + 3 * t); ctx.stroke();
      } else {
        const x = spread * (1 - t) * 20 + Math.sin(t * Math.PI * 2 + k) * 3 * (1 - t);
        oval(ctx, x, nozzle + 24 * (1 - smoothFlight(t)), 1.7, 1.2, color);
      }
    }
  }
  ctx.globalAlpha = 1;
}
function work(ctx: Ctx, d: Drone, height: number): void {
  const nozzle = height * .36;
  if (d.spec.care !== 'none') { treatment(ctx, d, nozzle); return; }
  if (d.model === HARVEST) {
    ctx.strokeStyle = '#dfeada'; ctx.lineWidth = 2;
    for (const sign of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(sign * (7 + Math.sin(d.age * 8.2 + d.owner) * 4), nozzle + 4.5, 9, 4.5, 0, .42, 2.69); ctx.stroke();
    }
    for (let k = 0; k < 6; k++) {
      const p = (d.age * 1.4 + k * .17) % 1;
      oval(ctx, (1 - p) * Math.sin(k * 3.8 + d.owner) * 23, nozzle + 17 * (1 - p), 1.6, 1, k % 2 ? '#eee8aa' : '#ffd681');
    }
    return;
  }
  const sowing = d.model === SEED;
  for (let k = 0; k < (sowing ? 3 : 8); k++) {
    const p = (d.age * (sowing ? 1.35 : 1.8) + k * (sowing ? .34 : .13)) % 1;
    const x = Math.sin(k * 2.3 + d.age * 3) * p * (sowing ? 5 : 16), y = nozzle + p * p * 22;
    oval(ctx, x, y, 1.8, 1.4, sowing ? '#6f4723' : '#e2ad59');
    oval(ctx, x - .5, y - .4, .48, .6, '#fbd88f');
  }
}

export class FleetPainter {
  private readonly depot: DepotArt;
  private seedMask?: ImageData;
  constructor(private readonly art: FleetArt) { this.depot = new DepotArt(art); }

  drawDepot(ctx: Ctx, seederCount: number): void { this.depot.draw(ctx, seederCount); }
  drawShadows(ctx: Ctx, fleet: Fleet): void {
    ctx.save();
    for (const d of fleet.drones) {
      if (d.model === SEED) oval(ctx, d.x, d.y, 9 + 7 * d.airFraction, 3, 'rgba(58,51,29,.19)');
      else {
        const proximity = (CRUISE - d.height) / (CRUISE - d.spec.workHeight);
        const rx = d.width * .37 + proximity * 5, ry = 6 + proximity * 2;
        oval(ctx, d.x, d.y + 3, rx + 3, ry + 3, 'rgba(59,59,36,.12)');
        oval(ctx, d.x, d.y + .5, rx, ry - 1.5, 'rgba(58,51,29,.18)');
      }
    }
    ctx.restore();
  }
  private freight(ctx: Ctx, d: Drone, h: number, fleet: Fleet): void {
    const f = fleet.farm.state.seederFlights[d.number];
    if (d.phase !== 'transfer') {
      const next = f.cargo[0];
      if (next) ctx.drawImage(this.art.seed(next.cropId, next.premium), -7, h * .29 - 3, 14, 14);
      return;
    }
    const count = f.returning ? lotCount(f.cargo) : d.loading?.length ?? 0;
    if (!count) return;
    const steps = Math.min(count, 36), duration = Math.min(1, 1.65 / steps), progress = d.age / TRANSFER;
    const hub = d.number < 4 ? 0 : 4 + Math.floor((d.number - 4) / 4) * 4;
    const side = (seedDockPoint(hub).x + seedDockPoint(hub + 1).x) / 2 >= d.home.x ? 1 : -1;
    for (let j = 0; j < steps; j++) {
      const start = steps === 1 ? 0 : (1 - duration) * j / (steps - 1);
      if (progress < start || progress > start + duration) continue;
      let index = steps === 1 ? 0 : Math.floor(j * (count - 1) / (steps - 1));
      let lot: WarehouseLot | null | undefined;
      if (f.returning) {
        for (const carried of f.cargo) {
          if (index < carried.quantity) { lot = carried; break; }
          index -= carried.quantity;
        }
      } else if (d.loading) lot = fleet.farm.warehouseBag(d.loading[index]);
      if (!lot) continue;
      let p = smoothFlight((progress - start) / duration);
      if (f.returning) p = 1 - p;
      const arc = Math.sin(Math.PI * p), size = 17 + arc * 5;
      const x = side * (1 - p) * d.width * .67, y = h * .07 - arc * 25;
      ctx.drawImage(this.art.seed(lot.cropId, lot.premium), x - size / 2, y - size / 2, size, size);
    }
  }
  drawDrone(ctx: Ctx, fleet: Fleet, d: Drone): void {
    const seed = d.model === SEED, contact = seed ? socketContact(d) : 0;
    const bob = Math.sin(fleet.time * 3.3 + d.owner * 2.1) * (d.phase === 'work' ? .65 : 1.55) * (seed ? d.airFraction : 1);
    const x = d.x, y = d.y - d.height + bob + (seed && d.number >= 4 ? contact * 3 : 0);
    const body = this.art.machine(d.model), h = d.width * body.height / body.width;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(d.bank * Math.PI / 180);
    if (seed) { const scale = seederScale(d, contact); ctx.scale(scale, scale); }
    if (d.phase === 'work') work(ctx, d, h);
    ctx.drawImage(body, -d.width / 2, -h / 2, d.width, h);
    if (!seed || !d.resting) {
      const spin = fleet.time * 29 + d.owner;
      ctx.strokeStyle = 'rgba(229,245,213,.78)'; ctx.lineWidth = 1.25;
      rotor(ctx, (rotorLeftX[d.model] - .5) * d.width, (rotorLeftY[d.model] - .5) * h, d.width * .104, spin);
      rotor(ctx, (rotorRightX[d.model] - .5) * d.width, (rotorRightY[d.model] - .5) * h, d.width * .104, -spin + 1);
    }
    if (seed) {
      this.freight(ctx, d, h, fleet);
      if (d.resting) {
        const radius = 2.5 + .9 * Math.sin(fleet.time * 2.15 + d.number);
        oval(ctx, d.width * .16, h * .10, radius, radius, 'rgba(118,174,100,.68)');
        oval(ctx, d.width * .16, h * .10, 1.3, 1.3, '#f6fac3');
      }
    }
    ctx.restore();
    ctx.save();
    if (contact > 0) this.depot.lip(ctx, d.number, contact);
    if (d.result && d.phase === 'lift') {
      ctx.font = 'bold 12px sans-serif';
      const w = ctx.measureText(d.result).width + 12, top = y - h / 2 - 20;
      ctx.fillStyle = '#3a392b'; ctx.fillRect(x - w / 2, top, w, 17);
      ctx.fillStyle = '#ffd681'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(d.result, x, top + 8.5);
    }
    ctx.restore();
  }
  drawDrones(ctx: Ctx, fleet: Fleet): void {
    for (const d of fleet.drones) this.drawDrone(ctx, fleet, d);
  }
  depotContains(x: number, y: number, fleet: Fleet): boolean {
    if (this.depot.contains(x, y, fleet.farm.machineCount(SEED))) return true;
    if (!fleet.farm.machineCount(SEED)) return false;
    for (const d of fleet.drones) {
      if (d.model !== SEED || !d.resting) continue;
      const img = this.art.machine(SEED);
      const w = d.width * seederScale(d, 1), h = w * img.height / img.width;
      const u = (x - d.x) / w + .5, v = (y - (d.y - d.height + (d.number < 4 ? 0 : 3))) / h + .5;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      if (!this.seedMask) {
        const canvas = document.createElement('canvas');
        canvas.width = img.width; canvas.height = img.height;
        const c = canvas.getContext('2d');
        if (!c) continue;
        c.drawImage(img, 0, 0); this.seedMask = c.getImageData(0, 0, img.width, img.height);
      }
      if (this.seedMask.data[(Math.floor(v * img.height) * img.width + Math.floor(u * img.width)) * 4 + 3] > 80) return true;
    }
    return false;
  }
}
