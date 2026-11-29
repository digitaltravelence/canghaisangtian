import { MACHINE } from './catalog.js';

export type ProgressMetric = 'plots' | 'harvests' | 'income' | 'varieties' | 'bird' | 'pest';
export type Requirement = { metric: ProgressMetric; target: number } | { crop: number };

// The array indices match the saved crop IDs; CROP_ORDER defines their progression order.
export const CROP_REQUIREMENTS: readonly (readonly Requirement[])[] = [
  [], // Wheat
  [{ crop: 3 }, { metric: 'plots', target: 8 }], // Radish
  [{ crop: 1 }, { metric: 'plots', target: 10 }, { metric: 'income', target: 1400 }], // Corn
  [{ metric: 'harvests', target: 10 }], // Greens
  [{ crop: 2 }, { metric: 'plots', target: 14 }, { metric: 'harvests', target: 65 }, { metric: 'income', target: 3500 }] // Pumpkin
];

export const BIRD_EVENT_PLOTS = 8;
export const SEEDER_EXPANSION_PLOTS = 24;
export const MACHINE_REQUIREMENTS: Readonly<Record<number, readonly Requirement[]>> = {
  [MACHINE.harvest]: [{ metric: 'plots', target: 7 }, { metric: 'harvests', target: 18 }, { metric: 'varieties', target: 2 }],
  [MACHINE.water]: [{ metric: 'plots', target: 7 }, { metric: 'harvests', target: 22 }, { metric: 'varieties', target: 2 }],
  [MACHINE.bird]: [{ metric: 'plots', target: BIRD_EVENT_PLOTS }, { metric: 'bird', target: 1 }],
  [MACHINE.pest]: [{ metric: 'plots', target: 9 }, { metric: 'varieties', target: 3 }, { metric: 'pest', target: 1 }],
  [MACHINE.fertilizer]: [{ metric: 'plots', target: 10 }, { metric: 'harvests', target: 32 }, { metric: 'varieties', target: 3 }],
  [MACHINE.seeder]: [{ metric: 'plots', target: 8 }, { metric: 'harvests', target: 24 }, { metric: 'varieties', target: 3 }],
  [MACHINE.cultivator]: [{ metric: 'harvests', target: 5 }]
};

/** Marginal cost of the nth plot. The five free plots may be opened anywhere. */
export function plotPrice(number: number): number {
  if (number <= 5 || number > 36) return 0;
  const step = number - 6;
  return 120 + 25 * step + 5 * step * step;
}
