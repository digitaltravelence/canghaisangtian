import type { Assets } from '../resources/assets.js';
import type { FarmSettings } from '../model/types.js';

export type Sound = 'till' | 'sow' | 'water' | 'fertilize' | 'pick' | 'reap' | 'float-splash' | 'bite';
type Channel = 'music' | 'effects';
const sounds: Sound[] = ['till','sow','water','fertilize','pick','reap','float-splash','bite'];

export class Mixer {
  private engine?: AudioContext;
  private music?: GainNode;
  private effects?: GainNode;
  private score?: AudioBufferSourceNode;
  private starting = false;
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private readonly voices = new Set<AudioBufferSourceNode>();

  constructor(private assets: Assets, public preferences: FarmSettings, private onChange:()=>void) {
    for (const name of ['pasture',...sounds]) void assets.audioBytes(name).catch(()=>{});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden) void this.engine?.suspend().catch(()=>{});
      else if(this.engine) this.unlock();
    });
  }
  useSettings(settings:FarmSettings) {
    this.preferences=settings;
    for(const voice of this.voices)voice.stop();
    this.apply();
    if(this.engine && settings.musicOn)this.unlock();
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
    this.onChange();
  }
  private apply(){
    for(const ch of ['music','effects'] as const){
      const node=this[ch];if(node)node.gain.value=this.preferences[`${ch}On`]?this.preferences[ch]/100:0;
    }
  }
  play(name:Sound) {
    if(!this.engine||document.hidden||!this.preferences.effectsOn)return;
    const requested=performance.now(), farmSettings=this.preferences;
    void this.buffer(name).then(buffer=>{
      if(farmSettings!==this.preferences||document.hidden||!this.preferences.effectsOn||performance.now()-requested>800||this.voices.size>=12)return;
      const voice=this.engine!.createBufferSource();voice.buffer=buffer;voice.connect(this.effects!);
      this.voices.add(voice);voice.onended=()=>{voice.disconnect();this.voices.delete(voice);};voice.start();
    }).catch(()=>{});
  }
}

