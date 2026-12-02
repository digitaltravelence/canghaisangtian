export type CareKind = 'none' | 'water' | 'pest' | 'bird';

export interface Plot {
  opened: boolean;
  cropId: number;
  planted: number;
  watered: boolean;
  premium: boolean;
  fertilized: boolean;
  legacyYieldBonus: number;
  careAlert: CareKind;
  careTried: number;
  careLesson: boolean;
  finalCareWarning: boolean;
  severeCareRisk: boolean;
  terminalCareRisk: boolean;
  careThreat: number;
  careLoss: number;
  lossCause: CareKind;
  frozenYield: number;
  frozenBaseYield: number;
  alertSeconds: number;
  careOwner: number;
  careExecuting: boolean;
}

export interface SeedBatch { cropId: number; quantity: number; readyAt: number }
export interface WarehouseLot {
  batchOrder: number;
  firstOrder: number;
  cropId: number;
  quantity: number;
  premium: boolean;
}
export interface SeedFlight {
  cargo: WarehouseLot[];
  targetPlot: number;
  returning: boolean;
  hasPosition: boolean;
  groundX: number;
  groundY: number;
  height: number;
}
export interface FarmSettings {
  master: number;
  masterOn: boolean;
  music: number;
  effects: number;
  musicOn: boolean;
  effectsOn: boolean;
  toolHintSeen: boolean;
}
export function defaultSettings(): FarmSettings {
  return { master:100, masterOn:true, music:100, effects:100, musicOn:true, effectsOn:true, toolHintSeen:false };
}
export interface FarmState {
  saveVersion: 6;
  settings: FarmSettings;
  lifetimeCashIncome: number;
  unlockedCropMask: number;
  unlockedMachineMask: number;
  beginning: number;
  timeBonus: number;
  cash: number;
  starCredits: number;
  fertilizer: number;
  harvestCount: number;
  hasHarvested: boolean;
  hasTraveled: boolean;
  legacyCropMask: number;
  legacySeedCatalog: boolean;
  hasChasedBird: boolean;
  hasClearedPests: boolean;
  careLessons: number;
  seeds: number[];
  stock: number[];
  premiumSeeds: number[];
  catchStock: number[];
  catchDiscovered: boolean[];
  plots: Plot[];
  machineCounts: number[];
  cultivationBatches: SeedBatch[];
  seedWarehouse: WarehouseLot[];
  seederFlights: SeedFlight[];
  nextSeedOrder: number;
  lastSownOrder: number;
  /** Absolute Windows serial = seedOrderBase + local serial. Only present after importing very large serials. */
  seedOrderBase?: string;
  autoSowEnabled: boolean;
  automationWorkMask: number;
}

export function emptyPlot(): Plot {
  return { opened:false, cropId:-1, planted:0, watered:false, premium:false, fertilized:false,
    legacyYieldBonus:0, careAlert:'none', careTried:0, careLesson:false, finalCareWarning:false,
    severeCareRisk:false, terminalCareRisk:false, careThreat:0, careLoss:0, lossCause:'none',
    frozenYield:-1, frozenBaseYield:0, alertSeconds:0, careOwner:0, careExecuting:false };
}
export const emptyBatch = (): SeedBatch => ({cropId:-1, quantity:0, readyAt:0});
export const emptyFlight = (): SeedFlight => ({cargo:[], targetPlot:-1, returning:false,
  hasPosition:false, groundX:0, groundY:0, height:0});
export const lotCount = (lots: readonly WarehouseLot[]): number => lots.reduce((n,l)=>n+l.quantity,0);
export function newState(now = Math.floor(Date.now()/1000)): FarmState {
  return {
    saveVersion:6, settings:defaultSettings(), lifetimeCashIncome:0, unlockedCropMask:1, unlockedMachineMask:0,
    beginning:now, timeBonus:0, cash:40, starCredits:0, fertilizer:2,
    harvestCount:0, hasHarvested:false, hasTraveled:false, legacyCropMask:0, legacySeedCatalog:false,
    hasChasedBird:false, hasClearedPests:false, careLessons:0, seeds:[5,0,0,0,0], stock:[0,0,0,0,0],
    premiumSeeds:[0,0,0,0,0], catchStock:Array(6).fill(0), catchDiscovered:Array(6).fill(false),
    plots:Array.from({length:36},emptyPlot), machineCounts:Array(7).fill(0), cultivationBatches:[],
    seedWarehouse:[], seederFlights:[], nextSeedOrder:1, lastSownOrder:0, autoSowEnabled:false,
    automationWorkMask:0
  };
}
