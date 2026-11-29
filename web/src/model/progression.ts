import { CROPS, CROP_ORDER, MACHINES } from '../data/catalog.js';
import { CROP_REQUIREMENTS, MACHINE_REQUIREMENTS, type ProgressMetric, type Requirement } from '../data/progression.js';
import type { FarmState } from './types.js';

export function countCropTypes(mask: number): number {
  return CROP_ORDER.filter(id => (mask & (1 << id)) !== 0).length;
}

function metrics(state: FarmState): Record<ProgressMetric, number> {
  return {
    plots: state.plots.reduce((count, plot) => count + Number(plot.opened), 0),
    harvests: state.harvestCount,
    income: state.lifetimeCashIncome,
    varieties: countCropTypes(state.unlockedCropMask),
    bird: Number(state.hasChasedBird),
    pest: Number(state.hasClearedPests)
  };
}

/** Pure calculation: preserve existing unlocks and resolve seed prerequisites before machines. */
export function progressionMasks(state: FarmState): Pick<FarmState, 'unlockedCropMask' | 'unlockedMachineMask'> {
  let { unlockedCropMask, unlockedMachineMask } = state;
  const current = metrics(state);
  const met = (requirement: Requirement) => 'crop' in requirement
    ? Boolean(unlockedCropMask & (1 << requirement.crop))
    : current[requirement.metric] >= requirement.target;
  for (const id of CROP_ORDER) {
    if (CROP_REQUIREMENTS[id].every(met)) unlockedCropMask |= 1 << id;
  }
  current.varieties = countCropTypes(unlockedCropMask);
  for (let id = 0; id < MACHINES.length; id++) {
    if (MACHINE_REQUIREMENTS[id].every(met)) unlockedMachineMask |= 1 << id;
  }
  return { unlockedCropMask, unlockedMachineMask };
}

const labels: Record<ProgressMetric, string> = {
  plots: '已开垦田块', harvests: '累计收割次数', income: '累计现钱收入',
  varieties: '已解锁种子种类', bird: '手动赶鸟', pest: '手动除虫'
};

export function requirementHint(state: FarmState, requirements: readonly Requirement[]): string {
  const current = metrics(state);
  return requirements.map(requirement => {
    if ('crop' in requirement) {
      const unlocked = Boolean(state.unlockedCropMask & (1 << requirement.crop));
      return CROPS[requirement.crop].name + '种子' + (unlocked ? '已解锁' : '待解锁');
    }
    return labels[requirement.metric] + ' ' + current[requirement.metric] + '/' + requirement.target;
  }).join(' · ');
}
