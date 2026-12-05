import { atlasFrames } from './atlas.js';

export const actionSounds = [
  'till', 'sow', 'water', 'fertilize', 'reap', 'pick', 'uproot', 'pest', 'bird',
  'harvest-reward', 'ui-click', 'unlock', 'trade', 'purchase', 'travel',
  'deposit', 'incubate', 'collect-seeds', 'sleep', 'cast', 'float-splash', 'bite', 'fish-catch',
] as const;
export type ActionSound = typeof actionSounds[number];
export type AudioClip = ActionSound | 'pasture' | 'farm-music' | 'drone-flight';

const artwork: Record<string, string[]> = {
  scenes: ['farm', 'house', 'port', 'coral-cottage', 'tech-workshop', 'harbor-salvager'],
  farming: ['farmer', 'items', 'spade', 'watering-can', 'soil', 'turf', 'plants', 'ripe-wheat', 'garden-crops', 'harvest-glove'],
  automation: ['seed-depot', 'seed-cradle', 'seed-bay-deck', 'field-fleet'],
  fishing: ['fishing-bay', 'fishing-skiff', 'fishing-catches'],
  'scene-motion': ['clear-sky', 'farm-open-sky', 'farm-sky-window', 'farm-clouds', 'farm-shadow-field',
    'harbor-motion', 'reef-fish', 'cottage-bot', 'window-valley', 'room-sky',
    'flight-window', 'window-flowers', 'trailing-vine', 'curtain-left', 'curtain-right',
    'farm-plant-underlay', 'farm-plant-parts'],
};
export type IconKind = 'tool' | 'seed' | 'premium' | 'crop' | 'machine' | 'catch';
export function surface(width: number, height: number): HTMLCanvasElement {
  const node = document.createElement('canvas');
  node.width = width;
  node.height = height;
  return node;
}
export function context(canvas: HTMLCanvasElement, read = false): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', {willReadFrequently: read});
  if (!ctx) throw new Error('此浏览器无法创建 2D 游戏画布。');
  return ctx;
}

function slice(image: HTMLImageElement, x: number, y: number, w: number, h: number,
               width = w, height = h): HTMLCanvasElement {
  const node = surface(width, height);
  const g = context(node);
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, x, y, w, h, 0, 0, width, height);
  return node;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('画面资源加载失败：' + url));
    image.src = url;
  });
}

function makePacket(plant: HTMLCanvasElement, id: number, premium: boolean): HTMLCanvasElement {
  const node = surface(80, 80);
  const g = context(node);
  const band = ['#cd9635', '#bd5753', '#6d9343', '#448d5f', '#cd6f30'][id];
  g.save();
  g.translate(42, 37);
  g.rotate(11 * Math.PI / 180);
  g.fillStyle = '#ffe9b8';
  g.strokeStyle = '#664827';
  g.lineWidth = 2.7;
  const paper = new Path2D('M-24 -31 L23 -31 L22 31 L-23 31 Z');
  g.fill(paper);
  g.stroke(paper);
  g.fillStyle = band;
  g.fillRect(-22, -29, 43, 8);
  g.fillRect(-21, 20, 41, 7);
  const scale = Math.min(39 / plant.width, 38 / plant.height);
  g.drawImage(plant, -plant.width * scale / 2, -19 + (38 - plant.height * scale) / 2,
    plant.width * scale, plant.height * scale);
  g.restore();
  g.beginPath();
  g.ellipse(13, 67, 6, 4, 0, 0, Math.PI * 2);
  g.fillStyle = band;
  g.fill();
  g.strokeStyle = '#664827';
  g.lineWidth = 2;
  g.stroke();
  if (premium) {
    g.beginPath();
    g.arc(57.5, 56.5, 13.5, 0, Math.PI * 2);
    g.fillStyle = '#f8ce69';
    g.fill();
    g.stroke();
    g.fillStyle = '#94651f';
    g.fill(new Path2D('M57.5 45 L60 54 L66 56.5 L60 59 L57.5 68 L55 59 L49 56.5 L55 54 Z'));
  }
  return node;
}

export class Assets {
  private readonly images = new Map<string, HTMLImageElement>();
  private readonly sheets = new Map<string, HTMLCanvasElement[]>();
  private readonly masks = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>();
  private readonly uri = new Map<string, string>();
  private readonly audioFiles = new Map<AudioClip, Promise<ArrayBuffer>>();
  private loading?: Promise<void>;
  private seeds: HTMLCanvasElement[][] = [];
  private tools: HTMLCanvasElement[] = [];
  private catches: HTMLCanvasElement[] = [];
  constructor(private readonly base = './assets/', readonly hasFarmMusic = false) {}
  private path(file: string): string { return this.base.replace(/\/?$/, '/') + file; }
  audioUrl(name: AudioClip): string { return this.path('audio/' + name + (name === 'farm-music' ? '.mp3' : '.wav')); }
  audioBytes(name: AudioClip): Promise<ArrayBuffer> {
    let entry = this.audioFiles.get(name);
    if (!entry) {
      entry = fetch(this.audioUrl(name)).then(response => {
        if (!response.ok) throw new Error('音频加载失败：' + name);
        return response.arrayBuffer();
      }).catch(error => { this.audioFiles.delete(name); throw error; });
      this.audioFiles.set(name, entry);
    }
    return entry;
  }
  load(onProgress?: (done: number, total: number) => void): Promise<void> {
    if (this.loading) return this.loading;
    const files = Object.entries(artwork).flatMap(([group, names]) => names.map(name => ({group, name})));
    let done = 0;
    this.loading = Promise.all(files.map(async ({group, name}) => {
      if (!this.images.has(name)) {
        const extension = name === 'fishing-bay' ? '.jpg' : '.png';
        this.images.set(name, await loadImage(this.path('art/' + group + '/' + name + extension)));
      }
      onProgress?.(++done, files.length);
    })).then(() => {
      for (const [name, frames] of Object.entries(atlasFrames)) {
        const image = this.image(name);
        this.sheets.set(name, frames.map(([x,y,w,h,dw,dh]) => slice(image,x,y,w,h,dw,dh)));
      }
      this.seeds = [false, true].map(premium => Array.from({length:5},
        (_, crop) => makePacket(this.plant(crop, 2), crop, premium)));
      const items = this.sheets.get('items')!;
      const icon = (name: string) => { const i = this.image(name); return slice(i,0,0,i.width,i.height); };
      this.tools = [icon('spade'), items[1], icon('watering-can'), items[2], items[3], items[4],
        items[5], items[6], this.frame('harvest-glove',0), this.frame('harvest-glove',1)];
      const sheet = this.image('fishing-catches');
      this.catches = Array.from({length:6}, (_, i) => slice(sheet, i%3*160, Math.floor(i/3)*160,160,160));
    }).catch(error => { this.loading = undefined; throw error; });
    return this.loading;
  }
  image(name: string): HTMLImageElement {
    const result = this.images.get(name);
    if (!result) throw new Error('未载入美术资源：' + name);
    return result;
  }
  private frame(name: string, i: number): HTMLCanvasElement { return this.sheets.get(name)![i]; }
  plant(id: number, stage: number) { return id < 3 ? this.frame('plants',id*3+stage) : this.frame('garden-crops',(id-3)*3+stage); }
  ripeWheat(row: number) { return this.frame('ripe-wheat',row); }
  farmer(back: boolean, pose: number) { return this.frame('farmer',(back ? 3 : 0) + pose); }
  machine(id: number) { return this.frame('field-fleet',id); }
  get soil() { return this.frame('soil',0); }
  get depot() { return this.image('seed-depot'); }
  get cradle() { return this.image('seed-cradle'); }
  get deck() { return this.image('seed-bay-deck'); }
  seed(id: number, premium = false) { return this.seeds[premium ? 1 : 0][id]; }
  tool(id: number) { return this.tools[id]; }
  catch(id: number) { return this.catches[id]; }
  sprite(kind: IconKind, id: number): HTMLCanvasElement {
    if (kind === 'tool') return this.tool(id);
    if (kind === 'crop') return this.plant(id,2);
    if (kind === 'machine') return this.machine(id);
    if (kind === 'catch') return this.catch(id);
    return this.seed(id,kind === 'premium');
  }
  icon(kind: IconKind, id: number): string {
    const key=kind + id;
    let value=this.uri.get(key);
    if (!value) { value=this.sprite(kind,id).toDataURL(); this.uri.set(key,value); }
    return value;
  }
  cursor(kind: IconKind, id: number, hotX=6, hotY=36): string {
    const key='cursor'+kind+id;
    let data=this.uri.get(key);
    if (!data) {
      const original=this.sprite(kind,id), node=surface(46,46), g=context(node);
      g.imageSmoothingQuality='high';
      const scale=Math.min(44/original.width,44/original.height);
      const w=original.width*scale,h=original.height*scale;
      g.drawImage(original,(46-w)/2,(46-h)/2,w,h);
      data=node.toDataURL(); this.uri.set(key,data);
    }
    return 'url("'+data+'") '+hotX+' '+hotY+', pointer';
  }
  harvestCursor(pinching:boolean):string {
    // The index finger and thumb meet at the same point in both poses (46 CSS pixels).
    return this.cursor('tool',pinching?9:8,9,15);
  }
  opaque(sprite: HTMLCanvasElement, u: number, v: number, threshold: number): boolean {
    if(u<0 || v<0 || u>=1 || v>=1) return false;
    let pixels=this.masks.get(sprite);
    if(!pixels) {
      pixels=context(sprite).getImageData(0,0,sprite.width,sprite.height).data;
      this.masks.set(sprite,pixels);
    }
    return pixels[(Math.floor(v*sprite.height)*sprite.width+Math.floor(u*sprite.width))*4+3] > threshold;
  }
}
