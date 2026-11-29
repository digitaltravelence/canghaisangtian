export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }

export function fieldPoint(column: number, row: number): Point {
  return { x: 152 + 84 * column - 30 * row, y: 309 + 51 * row };
}

const beds = Array.from({ length: 36 }, (_, i) => fieldPoint(i % 9 + .5, Math.floor(i / 9) + .5));
export function bed(plot: number): Point { return beds[plot]; }

const mainBays: readonly Point[] = [
  { x: 891, y: 565 }, { x: 958, y: 565 }, { x: 856, y: 529 }, { x: 991, y: 529 },
];
export function seedDockPoint(unit: number): Point {
  if (unit < 4) return mainBays[unit];
  const pod = Math.floor((unit - 4) / 4), bay = (unit - 4) % 4;
  return {
    x: 1047 + 62 * Math.floor(pod / 2) + (bay % 2 === 0 ? -14 : 14),
    y: 514 + 63 * (pod % 2) + (bay < 2 ? -10 : 10),
  };
}

export const depotGeometry = {
  frame: { x: 820, y: 457, width: 452, height: 172 },
  core: { x: 890, y: 469, width: 68, height: 94 },
  deck: { x: 825, y: 506, width: 198, height: 85 },
  label: { x: 883, y: 594, width: 80, height: 29 },
  door: { x: 977, y: 604 },
} as const;

export function expansionDeck(first: number): Rect {
  const near = seedDockPoint(first), far = seedDockPoint(first + 3);
  return { x: near.x - 17, y: near.y - 12, width: far.x - near.x + 34, height: far.y - near.y + 28 };
}

export function cradleRect(unit: number): Rect {
  const at = seedDockPoint(unit), width = unit < 4 ? 51 : 29, height = width * .56;
  return { x: at.x - width / 2, y: at.y - height * .51, width, height };
}
