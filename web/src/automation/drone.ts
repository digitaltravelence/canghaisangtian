import type { CareKind } from '../model/types.js';
import { MACHINE } from '../data/catalog.js';
import type { Point } from './geometry.js';

/** Machine IDs are part of the original save format; 1 is a stationary cultivator. */
export const { bird: BIRD, harvest: HARVEST, pest: PEST, water: WATER, fertilizer: FEED, seeder: SEED } = MACHINE;
export const FLIGHT_MODELS = [PEST, BIRD, WATER, HARVEST, FEED, SEED] as const;
export const CRUISE = 79, PARK_HEIGHT = 11, LOWER = .9, LIFT = 1.08, TRANSFER = .95;
export type Phase = 'patrol' | 'approach' | 'lower' | 'work' | 'lift' | 'return'
  | 'parked' | 'docking' | 'transfer' | 'staged' | 'awaitOrder';
type FlightSpec = { width: number; workHeight: number; speed: number; workSeconds: number; care: CareKind };
const SPECS: Record<number, FlightSpec> = {
  [BIRD]: { width: 48, workHeight: 55, speed: 155, workSeconds: 2.4, care: 'bird' },
  [HARVEST]: { width: 51, workHeight: 44, speed: 107, workSeconds: 2.65, care: 'none' },
  [PEST]: { width: 44, workHeight: 44, speed: 155, workSeconds: 2.1, care: 'pest' },
  [WATER]: { width: 50, workHeight: 46, speed: 140, workSeconds: 2.3, care: 'water' },
  [FEED]: { width: 46, workHeight: 34, speed: 112, workSeconds: 1.95, care: 'none' },
  [SEED]: { width: 42, workHeight: 29, speed: 112, workSeconds: 1.8, care: 'none' },
};

export function smoothFlight(p: number): number {
  p = Math.max(0, Math.min(1, p));
  return p * p * (3 - 2 * p);
}
export function squaredDistance(from: Point, to: Point): number {
  return (from.x - to.x) ** 2 + (from.y - to.y) ** 2;
}

export class Drone {
  readonly owner: number;
  readonly model: number;
  readonly number: number;
  readonly spec: FlightSpec;
  x: number;
  y: number;
  home: Point;
  height = CRUISE;
  liftFrom = CRUISE;
  bank = 0;
  age = 0;
  searchIn: number;
  plot = -1;
  crop = -1;
  planted = 0;
  result = '';
  phase: Phase = 'patrol';
  seedReturning = false;
  loading: number[] | null = null;

  constructor(model: number, number: number, home: Point) {
    this.model = model;
    this.number = number;
    this.owner = 1 + model * 36 + number;
    this.spec = SPECS[model];
    this.home = home;
    this.x = home.x;
    this.y = home.y;
    this.searchIn = .08 + (this.owner % 6) * .047;
  }
  get width(): number { return this.spec.width; }
  get resting(): boolean { return this.phase === 'parked' || this.phase === 'transfer'; }
  get airFraction(): number {
    return Math.max(0, Math.min(1, (this.height - PARK_HEIGHT) / (this.spec.workHeight - PARK_HEIGHT)));
  }
  transition(phase: Phase): void { this.phase = phase; this.age = 0; }
  flyTo(to: Point, dt: number, speed = this.spec.speed): boolean {
    const dx = to.x - this.x, dy = to.y - this.y, distance = Math.hypot(dx, dy);
    const step = Math.min(distance, Math.min(speed, 20 + distance * 1.25) * dt);
    const nx = distance > .01 ? dx / distance : 0;
    this.bank += (nx * Math.min(8, distance * .17) - this.bank) * Math.min(1, dt * 4);
    if (step >= distance) { this.x = to.x; this.y = to.y; return true; }
    this.x += nx * step;
    this.y += dy / distance * step;
    return false;
  }
  park(): void {
    this.seedReturning = false;
    this.height = PARK_HEIGHT;
    this.bank = 0;
    this.searchIn = .35;
    this.transition('parked');
  }
}
