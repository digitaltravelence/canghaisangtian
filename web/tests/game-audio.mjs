import assert from 'node:assert/strict';

// Installed before the page loads. All decoding, scheduling and mixing still use Chrome's Web Audio engine.
export function observeGameAudio() {
  const files = new Map(), buffers = new WeakMap(), outputs = new WeakMap();
  const playing = new Set(), starts = [];
  function fingerprint(bytes) {
    // The game decodes a copy of the fetched bytes, so object identity cannot identify the clip.
    const data = new Uint8Array(bytes);
    let hash = data.length;
    for (let i = 0; i < 64; i++) hash = Math.imul(hash ^ data[Math.floor(i * data.length / 64)], 16777619);
    return hash;
  }
  const arrayBuffer = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function() {
    const bytes = await arrayBuffer.call(this);
    const name = this.url.match(/\/assets\/audio\/([^/]+)\.(?:wav|mp3)(?:\?|$)/)?.[1];
    if (name) files.set(fingerprint(bytes), name);
    return bytes;
  };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function(bytes) {
    const name = files.get(fingerprint(bytes));
    const buffer = await decode.call(this, bytes);
    buffers.set(buffer, name);
    return buffer;
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function(target, ...ports) {
    const result = connect.call(this, target, ...ports);
    outputs.set(this, target);
    return result;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function(...args) {
    start.apply(this, args);
    starts.push(buffers.get(this.buffer));
    playing.add(this);
    this.addEventListener('ended', () => playing.delete(this), {once:true});
  };
  window.audioProbe = {
    starts,
    levels(name) {
      return [...playing].filter(voice => voice.loop && buffers.get(voice.buffer) === name).map(voice => {
        let gain = 1, node = voice;
        while (node && node !== voice.context.destination) {
          if (node instanceof GainNode) gain *= node.gain.value;
          node = outputs.get(node);
        }
        return node && voice.context.state === 'running' ? gain : 0;
      });
    }
  };
}

export function expectSounds(until, ...names) {
  return until(JSON.stringify(names)+'.every(name=>audioProbe.starts.includes(name))', 'audible actions '+names.join(', '));
}

export async function checkGameAudio({cmd, evaluate, until, control, screen}) {
  const flight = 'drone-flight', music = 'farm-music';
  const level = (name, desired) => {
    const predicate = desired === 0 ? 'v.length===0' : 'v.length===1 && Math.abs(v[0]-'+desired+')<0.006';
    return until('((v)=>'+predicate+')(audioProbe.levels('+JSON.stringify(name)+'))', name+' loop at '+desired);
  };
  const slide = (channel, value) => evaluate(`(()=>{
    const input=document.querySelector('[data-range="${channel}"]');
    input.value=${value};input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await cmd('Emulation.setTouchEmulationEnabled',{enabled:false});
  await expectSounds(until, 'purchase');
  await level(flight, 0); // In the future workshop the farm fleet is out of earshot.
  await control('close'); await control('travel');
  await level(flight, 1); // The workshop fixture owns multiple flying machines.
  await control('open-settings');
  if (await evaluate("document.querySelector('[data-action=mute-music]').getAttribute('aria-pressed')==='false'")) await control('mute-music');
  await slide('music', 70); await slide('effects', 55); await slide('master', 80);
  await level(music, .56); await level(flight, .44);
  if (process.env.CANGHAI_SHOTS) await until("document.querySelector('#toast').hidden", 'unobscured sound settings');
  await screen('audio-settings');
  await control('mute-effects'); await level(flight, 0); await level(music, .56);
  const mutedClicks = await evaluate("audioProbe.starts.filter(s=>s==='ui-click').length");
  await control('close'); await control('open-settings');
  assert.equal(await evaluate("audioProbe.starts.filter(s=>s==='ui-click').length"), mutedClicks);
  await control('mute-effects'); await level(flight, .44);
  await control('mute-master'); await level(music, 0); await level(flight, 0);
  await control('mute-master'); await level(music, .56); await level(flight, .44);
  await control('mute-music'); await level(music, 0); await level(flight, .44);
  await control('close'); await control('travel'); await level(flight, 0);
  console.log('PASS Web Audio: gesture unlock, action-specific buffers, one flight loop for the fleet, scene changes, and independent/master gains and mute.');
}
