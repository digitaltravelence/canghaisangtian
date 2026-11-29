export interface Crop {
  name: string; seconds: number; yield: number; seedCost: number;
  cashPrice: number; starPrice: number;
}
export const CROPS: readonly Crop[] = [
  {name:'小麦', seconds:48, yield:4, seedCost:6, cashPrice:5, starPrice:2},
  {name:'萝卜', seconds:120, yield:8, seedCost:26, cashPrice:9, starPrice:4},
  {name:'玉米', seconds:210, yield:12, seedCost:45, cashPrice:12, starPrice:6},
  {name:'青菜', seconds:60, yield:6, seedCost:12, cashPrice:6, starPrice:3},
  {name:'南瓜', seconds:300, yield:18, seedCost:80, cashPrice:16, starPrice:8}
];
export const CROP_ORDER = [0,3,1,2,4] as const;
export const MACHINE = { bird:0, cultivator:1, harvest:2, pest:3, water:4, fertilizer:5, seeder:6 } as const;
export const MACHINES = [
  {name:'驱鸟无人机',cost:80,limit:2}, {name:'种子培育仪',cost:55,limit:3},
  {name:'采收无人机',cost:100,limit:8}, {name:'治虫无人机',cost:140,limit:2},
  {name:'浇水无人机',cost:110,limit:6}, {name:'施肥无人机',cost:150,limit:3},
  {name:'播种无人机',cost:200,limit:8}
] as const;
export const FIELD_MACHINES = [2,0,3,5,4,6] as const;
export const CATCHES = [
  {name:'银鳞沙丁鱼',rarity:'常见',isFish:true,price:4,weight:46,caption:''},
  {name:'珊瑚鲈',rarity:'少见',isFish:true,price:8,weight:28,caption:''},
  {name:'灯笼鮟鱇',rarity:'稀有',isFish:true,price:16,weight:10,caption:''},
  {name:'海水过滤器',rarity:'稀有',isFish:false,price:2,weight:10,caption:'保留海盐风味'},
  {name:'电鳗发电机',rarity:'珍稀',isFish:false,price:5,weight:5,caption:'电鳗今日调休'},
  {name:'潮汐八音盒',rarity:'传说',isFish:false,price:15,weight:1,caption:'只唱退潮曲'}
] as const;
export function rollCatch(random:()=>number = Math.random): number {
  let roll = Math.floor(random()*100);
  for(let i=0; i<CATCHES.length; i++) {
    roll -= CATCHES[i].weight;
    if(roll<0)return i;
  }
  return CATCHES.length-1;
}
export const FERTILIZER_ITEM=5, FIRST_CATCH_ITEM=6, FERTILIZER_PRICE=4, MAX_TRADE=200;
export const INT_MAX=2147483647, DOTNET_EPOCH_SECONDS=62135596800;
