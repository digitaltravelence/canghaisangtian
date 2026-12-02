import { rollCatch } from '../data/catalog.js';
import type { Sound } from '../audio/mixer.js';

export type FishingPhase = 'idle' | 'cast' | 'wait' | 'bite' | 'haul' | 'caught' | 'missed';
export class Rod {
  phase: FishingPhase = 'idle';
  age = 0;
  lastCatch = -1;
  reason = '';
  private wait = 0;
  constructor(private sound: (name: Sound) => void, private land: (id: number) => boolean,
              private random: () => number = Math.random) {}
  reset() { this.phase = 'idle'; this.age = 0; this.lastCatch = -1; this.reason = ''; }
  use() {
    if (['idle', 'caught', 'missed'].includes(this.phase)) {
      this.reset(); this.phase = 'cast'; this.wait = 3.5 + 3.5 * this.random(); this.sound('cast'); return;
    }
    if (this.phase === 'wait') { this.phase = 'missed'; this.age = 0; this.reason = '提早了一点'; return; }
    if (this.phase === 'bite') {
      const id = rollCatch(this.random);
      if (this.land(id)) { this.phase = 'haul'; this.lastCatch = id; this.sound('fish-catch'); }
      else { this.phase = 'missed'; this.reason = '这种钓获的背包格已满'; }
      this.age = 0;
    }
  }
  tick(dt: number) {
    this.age += dt;
    if (this.phase === 'cast' && this.age >= .8) {
      this.age -= .8; this.phase = 'wait'; this.sound('float-splash');
    }
    if (this.phase === 'wait' && this.age >= this.wait) {
      this.age -= this.wait; this.phase = 'bite'; this.sound('bite');
    }
    if (this.phase === 'bite' && this.age >= 3.5) {
      this.phase = 'missed'; this.age = 0; this.reason = '鱼松口游走了';
    }
    if (this.phase === 'haul' && this.age >= .85) { this.phase = 'caught'; this.age -= .85; }
  }
}
