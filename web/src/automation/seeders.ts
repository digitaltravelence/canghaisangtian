import type { Farm } from '../model/farm.js';
import { CROPS } from '../data/catalog.js';
import type { SeedFlight } from '../model/types.js';
import { bed, seedDockPoint } from './geometry.js';
import { CRUISE, Drone, LIFT, LOWER, PARK_HEIGHT, SEED, TRANSFER, smoothFlight, squaredDistance } from './drone.js';

/** Bays reserve serials during loading. The inventory moves only at the end of the animation. */
export class SeederController {
  private readonly available: Drone[] = [];
  private readonly reserved = new Set<number>();
  private readonly farm: Farm;
  private readonly claims: (Drone | null)[];
  private readonly onWork: (drone: Drone) => void;

  constructor(farm: Farm, claims: (Drone | null)[], onWork: (drone: Drone) => void) {
    this.farm = farm;
    this.claims = claims;
    this.onWork = onWork;
  }

  restore(d: Drone): void {
    const f = this.farm.state.seederFlights[d.number];
    d.home = seedDockPoint(d.number);
    d.x = d.home.x;
    d.y = d.home.y;
    d.height = PARK_HEIGHT;
    d.phase = 'parked';
    if (!f) return;
    if (f.hasPosition) { d.x = f.groundX; d.y = f.groundY; d.height = f.height; }
    if (f.cargo.length) {
      d.plot = f.targetPlot;
      d.seedReturning = f.returning;
      d.phase = f.returning ? 'return' : (d.plot < 0 ? 'staged' : 'approach');
    } else if (squaredDistance(d, d.home) > 1 || Math.abs(d.height - PARK_HEIGHT) > 1) {
      d.seedReturning = true;
      d.phase = 'return';
    } else {
      d.x = d.home.x;
      d.y = d.home.y;
      d.height = PARK_HEIGHT;
    }
  }

  private emptyPlots(manual: number): number {
    let count = 0;
    this.farm.state.plots.forEach((plot, i) => {
      if (i !== manual && plot.opened && plot.cropId < 0) count++;
    });
    return count;
  }

  prepare(drones: readonly Drone[], manual: number): void {
    const s = this.farm.state;
    if (!s.seederFlights.length) return;
    const beds = s.autoSowEnabled ? this.emptyPlots(manual) : 0;
    this.available.length = 0;
    this.reserved.clear();
    let dispatch = false;
    for (const d of drones) {
      if (d.model !== SEED) continue;
      if (d.loading) {
        for (let i = d.loading.length - 1; i >= 0; i--) {
          const order = d.loading[i];
          if (order <= s.lastSownOrder || order - s.lastSownOrder > beds || !this.farm.warehouseBag(order)) {
            d.loading.splice(i, 1);
          } else this.reserved.add(order);
        }
        if (!d.loading.length) { d.loading = null; d.park(); }
      }
      if (d.phase !== 'parked' || d.seedReturning || s.seederFlights[d.number].cargo.length) continue;
      this.available.push(d);
      if (d.searchIn <= 0) dispatch = true;
    }
    if (!dispatch || this.farm.warehouseSeedsForBeds(beds) <= this.reserved.size) return;
    let turn = -1;
    for (const lot of s.seedWarehouse) {
      const first = lot.firstOrder - s.lastSownOrder;
      if (first > beds) break;
      const count = Math.min(lot.quantity, beds - first + 1);
      for (let j = 0; j < count; j++) {
        const order = lot.firstOrder + j;
        if (this.reserved.has(order)) continue;
        if (turn < 0) turn = (order - 1) % this.available.length;
        const d = this.available[turn];
        if (!d.loading) { d.loading = []; d.transition('transfer'); }
        d.loading.push(order);
        turn = (turn + 1) % this.available.length;
      }
    }
  }

  private closest(d: Drone, f: SeedFlight, manual: number): number {
    // Later shipments may fly ahead, but may not claim the only remaining bed of an older bag.
    if (f.cargo[0].firstOrder - this.farm.state.lastSownOrder > this.emptyPlots(manual)) return -1;
    let best = -1, nearest = Infinity;
    this.farm.state.plots.forEach((p, i) => {
      if (i === manual || !p.opened || p.cropId >= 0 || (this.claims[i] && this.claims[i] !== d)) return;
      const distance = squaredDistance(d, bed(i));
      if (distance < nearest) { best = i; nearest = distance; }
    });
    return best;
  }

  private target(d: Drone, f: SeedFlight, plot: number): void {
    if (d.plot >= 0 && this.claims[d.plot] === d) this.claims[d.plot] = null;
    d.plot = f.targetPlot = plot;
    if (plot >= 0) this.claims[plot] = d;
  }

  private goHome(d: Drone, f: SeedFlight): void {
    this.target(d, f, -1);
    this.farm.beginSeederReturn(d.number);
    d.seedReturning = true;
    d.result = '';
    d.transition('return');
  }

  update(d: Drone, dt: number, now: number, manual: number): boolean {
    const s = this.farm.state, f = s.seederFlights[d.number];
    let changed = false;
    const departing = d.phase !== 'return' && d.phase !== 'docking' && d.phase !== 'transfer';
    if (f.cargo.length && departing) {
      const targetTaken = d.plot >= 0 && (!s.plots[d.plot].opened || s.plots[d.plot].cropId >= 0);
      if (f.returning || !s.autoSowEnabled || targetTaken || f.cargo[0].firstOrder - s.lastSownOrder > this.emptyPlots(-1)) {
        this.goHome(d, f);
        changed = true;
      } else if (d.plot >= 0 && this.claims[d.plot] !== d) {
        // Recover a duplicated target from a historical save.
        this.target(d, f, -1);
        d.transition('staged');
        changed = true;
      }
    }
    switch (d.phase) {
      case 'parked':
        d.searchIn = Math.max(0, d.searchIn - dt);
        break;
      case 'return':
        if (d.flyTo(d.home, dt)) { d.liftFrom = d.height; d.transition('docking'); }
        else d.height = Math.min(CRUISE, d.height + dt * 72);
        break;
      case 'docking':
        d.bank *= Math.max(0, 1 - dt * 5);
        d.height = d.liftFrom + (PARK_HEIGHT - d.liftFrom) * smoothFlight(d.age / .65);
        if (d.age >= .65) {
          if (f.cargo.length) d.transition('transfer');
          else d.park();
        }
        break;
      case 'transfer':
        if (d.age < TRANSFER) break;
        if (d.seedReturning || f.returning) {
          if (f.returning && this.farm.unloadSeeder(d.number) > 0) changed = true;
          d.park();
        } else {
          if (d.loading && this.farm.loadSeedOrders(d.number, d.loading)) {
            d.transition('staged');
            changed = true;
          } else d.park();
          d.loading = null;
        }
        break;
      case 'staged':
      case 'approach': {
        if (!f.cargo.length) { this.goHome(d, f); break; }
        const next = d.plot >= 0 && d.plot === manual ? d.plot : this.closest(d, f, manual);
        if (d.plot !== next) { this.target(d, f, next); changed = true; }
        d.height = Math.min(CRUISE, d.height + dt * 72);
        if (next < 0) { d.transition('staged'); d.flyTo(d.home, dt); }
        else {
          if (d.phase !== 'approach') d.transition('approach');
          if (d.flyTo(bed(next), dt)) { d.liftFrom = d.height; d.transition('lower'); }
        }
        break;
      }
      case 'lower':
      case 'awaitOrder':
      case 'work': {
        if (d.plot === manual && d.phase !== 'lower') {
          if (d.phase === 'work') d.transition('awaitOrder');
          break;
        }
        if (d.plot !== manual && !this.farm.isNextSeeder(d.number) && this.closest(d, f, manual) < 0) {
          this.target(d, f, -1); d.transition('staged'); changed = true;
        } else if (d.phase === 'lower') {
          d.bank *= Math.max(0, 1 - dt * 4);
          d.height = d.liftFrom + (d.spec.workHeight - d.liftFrom) * smoothFlight(d.age / LOWER);
          if (d.age >= LOWER) d.transition('awaitOrder');
        } else if (d.phase === 'awaitOrder') {
          if (this.farm.canPlantSeeder(d.number, d.plot)) this.onWork(d);
        } else if (d.age >= d.spec.workSeconds) {
          const crop = f.cargo[0].cropId;
          if (this.farm.plantSeeder(d.number, d.plot, now)) {
            this.target(d, f, -1);
            this.farm.recordMachineWork(SEED);
            d.liftFrom = d.height;
            d.result = '已播' + CROPS[crop].name;
            d.transition('lift');
            changed = true;
          } else if (!this.farm.isNextSeeder(d.number)) d.transition('awaitOrder');
          else { this.goHome(d, f); changed = true; }
        }
        break;
      }
      case 'lift':
        d.height = d.liftFrom + (CRUISE - d.liftFrom) * smoothFlight(d.age / LIFT);
        if (d.age >= LIFT) {
          d.result = '';
          if (f.cargo.length) d.transition('staged');
          else this.goHome(d, f);
        }
        break;
    }
    f.groundX = d.x; f.groundY = d.y; f.height = d.height; f.hasPosition = true;
    return changed;
  }
}
