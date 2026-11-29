import type { Assets } from '../resources/assets.js';

export type Sound = 'till' | 'sow' | 'water' | 'fertilize' | 'pick' | 'reap' | 'float-splash' | 'bite';
type Channel = 'music' | 'effects';
interface Preferences { music: number; effects: number; musicOn: boolean; effectsOn: boolean }
const key = 'canghai.audio.v1';
const sounds: Sound[] = ['till','sow','water','fertilize','pick','reap','float-splash','bite'];

export class Mixer {
  readonly preferences: Preferences = { music:100, effects:100, musicOn:true, effectsOn:true };
  private engine?: AudioContext;
  private music?: GainNode;
  private effects?: GainNode;
  private score?: AudioBufferSourceNode;
  private starting = false;
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private readonly voices = new Set<AudioBufferSourceNode>();

  constructor(private assets: Assets) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Preferences>;
      for (const channel of ['music', 'effects'] as const) {
        const volume=saved[channel], enabled=saved[`${channel}On`];
        if (typeof volume==='number' && Number.isFinite(volume)) this.preferences[channel]=Math.max(0,Math.min(100,volume));
        if (typeof enabled==='boolean') this.preferences[`${channel}On`]=enabled;
      }
    } catch { /* Browsers may disable storage. */ }
    for (const name of ['pasture',...sounds]) void assets.audioBytes(name).catch(()=>{});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden) void this.engine?.suspend().catch(()=>{});
      else if(this.engine) this.unlock();
    });
  }
  private buffer(name:string):Promise<AudioBuffer> {
    let task=this.buffers.get(name);
    if(!task){
      const ctx=this.engine!;
      task=this.assets.audioBytes(name).then(bytes=>ctx.decodeAudioData(bytes.slice(0)));
      this.buffers.set(name,task);
      void task.catch(()=>this.buffers.delete(name));
    }
    return task;
  }
  unlock() {
    if(document.hidden)return;
    if(!this.engine){
      try {
        this.engine=new AudioContext();
        this.music=this.engine.createGain();this.effects=this.engine.createGain();
        this.music.connect(this.engine.destination);this.effects.connect(this.engine.destination);
        this.apply();
      } catch {return;}
    }
    if(this.engine.state!=='running')void this.engine.resume().catch(()=>{});
    if(this.score||this.starting||!this.preferences.musicOn)return;
    this.starting=true;
    void this.buffer('pasture').then(buffer=>{
      const source=this.engine!.createBufferSource();
      source.buffer=buffer;source.loop=true;source.connect(this.music!);source.start();
      this.score=source;
    }).catch(()=>{}).finally(()=>{this.starting=false;});
  }
  set(channel:Channel, volume:number, enabled:boolean) {
    this.preferences[channel]=Math.max(0,Math.min(100,volume));
    this.preferences[`${channel}On`]=enabled;this.apply();
    if(channel==='music'&&enabled)this.unlock();
    try{localStorage.setItem(key,JSON.stringify(this.preferences));}catch{ /* Active for this session. */ }
  }
  private apply(){
    for(const ch of ['music','effects'] as const){
      const node=this[ch];if(node)node.gain.value=this.preferences[`${ch}On`]?this.preferences[ch]/100:0;
    }
  }
  play(name:Sound) {
    if(!this.engine||document.hidden||!this.preferences.effectsOn)return;
    const requested=performance.now();
    void this.buffer(name).then(buffer=>{
      if(document.hidden||!this.preferences.effectsOn||performance.now()-requested>800||this.voices.size>=12)return;
      const voice=this.engine!.createBufferSource();voice.buffer=buffer;voice.connect(this.effects!);
      this.voices.add(voice);voice.onended=()=>{voice.disconnect();this.voices.delete(voice);};voice.start();
    }).catch(()=>{});
  }
}

