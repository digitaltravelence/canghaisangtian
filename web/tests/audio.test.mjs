import test from 'node:test';
import assert from 'node:assert/strict';
import { Mixer } from '../.test-build/audio/mixer.js';
import { actionSounds } from '../.test-build/resources/assets.js';
import { defaultSettings } from '../.test-build/model/types.js';

const settle = () => new Promise(resolve => setImmediate(resolve));
const clips = [...actionSounds, 'pasture', 'drone-flight'];

// Trace scheduled Web Audio nodes and their actual bus connections without an audio device.
function audioGraph() {
  const sources = [], stalled = new Map();
  const wire = () => ({
    connect(next) { this.next = next; },
    disconnect() { this.next = undefined; },
  });
  const param = () => ({
    value: 1,
    setValueAtTime(n) { this.value = n; },
    linearRampToValueAtTime(n) { this.value = n; },
    setTargetAtTime(n) { this.value = n; },
    cancelScheduledValues() {},
  });
  class Context {
    state = 'running';
    currentTime = 1;
    destination = {};
    createGain() { return {...wire(), gain: param()}; }
    createDynamicsCompressor() {
      return {...wire(), threshold:param(), knee:param(), ratio:param(), attack:param(), release:param()};
    }
    createBufferSource() {
      const source = {...wire(), start(when) { this.when = when; sources.push(this); },
        stop() { this.stopped = true; this.onended?.(); }};
      return source;
    }
    async decodeAudioData(bytes) {
      const name = clips[new Uint8Array(bytes)[0]];
      if (stalled.has(name)) await stalled.get(name);
      return {name, duration: 8};
    }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
  }
  const assets = {audioBytes: async name => Uint8Array.of(clips.indexOf(name)).buffer};
  return {Context, assets, stalled, sources, live: name => sources.filter(s => s.buffer.name === name && !s.stopped)};
}

test('配乐、单层飞行和动作服从独立通道和总音量；关闭、隐藏或切档会取消延迟声音', async t => {
  const {Context, assets, stalled, sources, live} = audioGraph();
  const page = new EventTarget();
  for (const [name, value] of Object.entries({AudioContext: Context, document: page})) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {configurable: true, value});
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  let writes = 0;
  const mixer = new Mixer(assets, defaultSettings(), () => writes++);
  mixer.setFlight(true);
  mixer.play('sow');
  assert.equal(sources.length, 0);
  mixer.unlock();
  mixer.setFlight(true);
  mixer.unlock();
  mixer.play('sow');
  await settle();
  assert.equal(live('drone-flight').length, 1);
  assert.equal(live('pasture').length, 1);
  assert.ok(live('pasture')[0].loop && live('drone-flight')[0].loop);
  const music = live('pasture')[0].next.next, effects = live('sow')[0].next;
  assert.equal(live('drone-flight')[0].next.next, effects);
  assert.equal(music.next, effects.next);
  mixer.set('music', 35, true);
  mixer.set('effects', 70, true);
  mixer.set('master', 50, true);
  assert.equal(writes, 3);
  assert.deepEqual([music.gain.value, effects.gain.value, music.next.gain.value], [.35, .7, .5]);
  mixer.play('harvest-reward', .2);
  await settle();
  assert.ok(live('harvest-reward')[0].when > 1.1);
  mixer.set('effects', 70, false);
  assert.equal(live('pasture').length, 1);
  assert.equal(live('sow').length + live('drone-flight').length + live('harvest-reward').length, 0);
  mixer.set('effects', 70, true);
  await settle();
  assert.equal(live('drone-flight').length, 1);
  mixer.set('master', 50, false);
  mixer.play('till');
  await settle();
  assert.equal(sources.filter(s => !s.stopped).length, 0);
  mixer.set('master', 50, true);
  await settle();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(sources.filter(s => !s.stopped).length, 0);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(live('pasture').length + live('drone-flight').length, 2);
  let finish;
  stalled.set('unlock', new Promise(resolve => { finish = resolve; }));
  mixer.play('unlock');
  await settle();
  mixer.useSettings({...defaultSettings(), musicOn: false});
  finish();
  await settle();
  assert.equal(live('unlock').length + live('drone-flight').length + live('pasture').length, 0);
});
