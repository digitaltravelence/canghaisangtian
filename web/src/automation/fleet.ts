import { CROPS } from '../data/catalog.js';
import type { Farm } from '../model/farm.js';
import { bed, fieldPoint, type Point } from './geometry.js';
import { CRUISE, Drone, FEED, FLIGHT_MODELS, HARVEST, LIFT, LOWER, SEED, smoothFlight, squaredDistance } from './drone.js';
import { SeederController } from './seeders.js';

export type DroneSound = 'sow' | 'reap' | 'pick' | 'fertilize' | 'water' | 'pest' | 'bird' | 'harvest-reward';
export class Fleet {
  readonly farm: Farm;
  readonly drones: Drone[] = [];
  private readonly counts = new Array<number>(7).fill(0);
  private readonly claims = new Array<Drone | null>(36).fill(null);
  private readonly seeders: SeederController;
  private readonly lastSound = new Map<DroneSound,number>();
  time = 0;
  onSound?: (name: DroneSound) => void;
  onHarvestNotice?: (message: string) => void;

  constructor(farm: Farm) {
    this.farm = farm;
    this.seeders = new SeederController(farm, this.claims, d => this.startWork(d));
    this.sync();
  }

  private patrolPoint(model: number, n: number): Point {
    const lane = n * 2.39996 + (model - HARVEST) * .94;
    const t = this.time * .078 + lane;
    return fieldPoint(9 * (.5 + .36 * Math.sin(t)), 4 * (.5 + .32 * Math.sin(t * .82 + lane * .54)));
  }
  private sync(): void {
    for (const model of FLIGHT_MODELS) {
      const count = this.farm.machineCount(model), previous = this.counts[model];
      if (count < previous) {
        for (let j = this.drones.length - 1; j >= 0; j--) {
          const d = this.drones[j];
          if (d.model === model && d.number >= count) {
            this.release(d);
            this.drones.splice(j, 1);
          }
        }
      }
      for (let n = previous; n < count; n++) {
        const d = new Drone(model, n, this.patrolPoint(model, n));
        if (model === SEED) this.seeders.restore(d);
        this.drones.push(d);
      }
      this.counts[model] = count;
    }
  }

  private eligible(d: Drone, plot: number, now: number, reserved: boolean): boolean {
    const p = this.farm.state.plots[plot], care = d.spec.care;
    if (!p.opened) return false;
    if (care !== 'none') {
      return reserved ? this.farm.careReservedBy(plot, care, d.owner, now) : this.farm.careAvailable(plot, care, now);
    }
    if (d.model === FEED) return p.careAlert === 'none' && this.farm.canFeed(plot, now);
    return p.cropId >= 0 && this.farm.left(plot, now) === 0;
  }
  private release(d: Drone): void {
    if (d.plot < 0) return;
    if (d.spec.care !== 'none') this.farm.releaseCare(d.plot, d.owner);
    if (this.claims[d.plot] === d) this.claims[d.plot] = null;
    d.plot = -1;
  }
  private lift(d: Drone, result: string): void {
    this.release(d);
    d.liftFrom = d.height;
    d.result = result;
    d.transition('lift');
  }
  private findJob(d: Drone, now: number, manual: number): void {
    if (d.model === FEED) {
      let supplies = this.farm.state.fertilizer;
      for (const other of this.drones) if (other.model === FEED && other.plot >= 0) supplies--;
      if (supplies <= 0) return;
    }
    let best = -1, nearest = Infinity;
    for (let i = 0; i < this.claims.length; i++) {
      if (this.claims[i] || i === manual || !this.eligible(d, i, now, false)) continue;
      const distance = squaredDistance(d, bed(i));
      if (distance < nearest) { best = i; nearest = distance; }
    }
    const care = d.spec.care;
    if (best < 0 || (care !== 'none' && !this.farm.tryReserveCare(best, care, d.owner, now))) return;
    const p = this.farm.state.plots[best];
    d.plot = best; d.crop = p.cropId; d.planted = p.planted;
    d.home = { x: d.x, y: d.y };
    d.transition('approach');
    this.claims[best] = d;
  }
  private settle(d: Drone, now: number): boolean {
    let result = '';
    if (this.eligible(d, d.plot, now, true)) {
      const care = d.spec.care;
      if (care !== 'none') {
        if (this.farm.finishCare(d.plot, care, d.owner, now)) {
          result = ({ pest:'已除虫', bird:'已驱鸟', water:'已浇水' })[care];
        }
      } else if (d.model === FEED) {
        if (this.farm.autoFeed(d.plot, now)) result = '已施肥';
      } else {
        const note = this.farm.harvestCareNote(d.plot, now);
        const qty = this.farm.harvest(d.plot, now);
        if (qty > 0) this.sound('harvest-reward');
        result = qty > 0 ? '+' + qty + ' ' + CROPS[d.crop].name : '绝收';
        if (note) this.onHarvestNotice?.('无人机收获 ' + qty + ' 份 · ' + note);
      }
    }
    if (result) this.farm.recordMachineWork(d.model);
    this.lift(d, result);
    return Boolean(result);
  }
  private sound(name: DroneSound): void {
    if (this.time - (this.lastSound.get(name) ?? -Infinity) < .34) return;
    this.lastSound.set(name,this.time);
    this.onSound?.(name);
  }
  private startWork(d: Drone): void {
    d.transition('work');
    if (d.model === HARVEST) this.sound(d.crop === 0 ? 'reap' : 'pick');
    if (d.spec.care === 'bird' || d.spec.care === 'pest') this.sound(d.spec.care);
    if (d.model === FEED) this.sound('fertilize');
    if (d.model === SEED) this.sound('sow');
  }

  /** The main loop can pass one elapsed frame; match the original cap + 30 Hz maximum step. */
  tick(seconds: number, now: number, manualPlot = -1): boolean {
    if (!(seconds > 0) || !Number.isFinite(seconds)) return false;
    const elapsed = Math.min(.2, seconds), steps = Math.ceil(elapsed * 30);
    let changed = false;
    for (let i = 0; i < steps; i++) {
      if (this.step(elapsed / steps, Math.floor(now), manualPlot)) changed = true;
    }
    return changed;
  }
  private step(elapsed: number, now: number, manual: number): boolean {
    this.time += elapsed;
    this.sync();
    this.seeders.prepare(this.drones, manual);
    this.claims.fill(null);
    for (const d of this.drones) {
      if (d.plot < 0) continue;
      if (d.model === SEED) { this.claims[d.plot] = d; continue; }
      const p = this.farm.state.plots[d.plot];
      if (p.cropId !== d.crop || p.planted !== d.planted ||
          (d.spec.care === 'none' && d.plot === manual) || !this.eligible(d, d.plot, now, true)) this.lift(d, '');
      else this.claims[d.plot] = d;
    }
    let changed = false;
    for (const d of this.drones) {
      // Advance the entire harvest cycle, including travel and cutting, at 1.4×.
      const dt = d.model === HARVEST ? elapsed * 1.4 : elapsed;
      d.age += dt;
      if (d.model === SEED) {
        if (this.seeders.update(d, dt, now, manual)) changed = true;
        continue;
      }
      switch (d.phase) {
        case 'patrol':
          d.flyTo(this.patrolPoint(d.model, d.number), dt, 25);
          d.searchIn -= dt;
          if (d.searchIn <= 0) { d.searchIn = .36 + (d.owner % 5) * .045; this.findJob(d, now, manual); }
          break;
        case 'approach':
          if (d.flyTo(bed(d.plot), dt)) d.transition('lower');
          break;
        case 'lower':
          d.bank *= Math.max(0, 1 - dt * 4);
          d.height = CRUISE + (d.spec.workHeight - CRUISE) * smoothFlight(d.age / LOWER);
          if (d.age >= LOWER) {
            if (d.spec.care === 'none' || this.farm.startCareWork(d.plot, d.spec.care, d.owner, now)) this.startWork(d);
            else this.lift(d, '');
          }
          break;
        case 'work':
          if (d.spec.care === 'water' && d.age >= d.spec.workSeconds * .16 && d.age - dt < d.spec.workSeconds * .16) this.sound('water');
          if (d.age >= d.spec.workSeconds && this.settle(d, now)) changed = true;
          break;
        case 'lift':
          d.height = d.liftFrom + (CRUISE - d.liftFrom) * smoothFlight(d.age / LIFT);
          if (d.age >= LIFT) { d.transition('return'); d.result = ''; }
          break;
        case 'return':
          if (d.flyTo(d.home, dt)) { d.transition('patrol'); d.searchIn = .12; }
          break;
      }
    }
    return changed;
  }

  plantBend(plot: number, tuft: number): number {
    const d = this.claims[plot];
    if (!d || (d.phase !== 'work' && d.phase !== 'lower')) return 0;
    let power = d.model === HARVEST ? 1 : .38;
    if (d.phase === 'lower') power *= .42 * smoothFlight(d.age / LOWER);
    return power * (3 * Math.sin(this.time * 13 + tuft * 1.7) + (1 - tuft) * 2);
  }
}
