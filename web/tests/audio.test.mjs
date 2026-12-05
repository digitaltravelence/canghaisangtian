import test from 'node:test';
import assert from 'node:assert/strict';
import { Mixer } from '../.test-build/audio/mixer.js';
import { actionSounds } from '../.test-build/resources/assets.js';
import { defaultSettings } from '../.test-build/model/types.js';

const settle = () => new Promise(resolve => setImmediate(resolve));
const clips = [...actionSounds, 'pasture', 'drone-flight', 'farm-music'];

// Trace scheduled Web Audio nodes and their actual bus connections without an audio device.
function audioGraph(t) {
  const sources = [], decoding = [], stalled = new Map();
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
      decoding.push(name);
      if (stalled.has(name)) await stalled.get(name);
      return {name, duration: 8};
    }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
  }
  const page = new EventTarget();
  for (const [name, value] of Object.entries({AudioContext: Context, document: page})) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {configurable: true, value});
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  const assets = {hasFarmMusic: false, audioBytes: async name => Uint8Array.of(clips.indexOf(name)).buffer};
  return {assets, page, decoding, stalled, sources, live: name => sources.filter(s => s.buffer.name === name && !s.stopped)};
}

test('配乐、单层飞行和动作服从独立通道和总音量；关闭、隐藏或切档会取消延迟声音', async t => {
  const {assets, page, stalled, sources, live} = audioGraph(t);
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

test('现代农场循环播放本地配乐，离开后丢弃延迟的播放请求', async t => {
  const {assets, decoding, stalled, sources, live} = audioGraph(t);
  assets.hasFarmMusic = true;
  const pending = Promise.withResolvers();
  stalled.set('farm-music', pending.promise);
  const mixer = new Mixer(assets, defaultSettings(), () => {});
  mixer.unlock();
  await settle();
  assert.ok(decoding.includes('farm-music'));
  mixer.setMusicScene('house');
  await settle();
  assert.equal(live('pasture').length, 1);
  pending.resolve();
  await settle();
  assert.ok(!sources.some(s => s.buffer.name === 'farm-music'));

  mixer.setMusicScene('harbor');
  await settle();
  assert.equal(live('pasture').length, 0);
  assert.equal(live('farm-music').length, 1);
  assert.ok(live('farm-music')[0].loop);
  const harborVoice = live('farm-music')[0];
  mixer.setMusicScene('farm');
  mixer.setMusicScene('harbor');
  await settle();
  assert.deepEqual(live('farm-music'), [harborVoice]);
  mixer.set('music', 60, false);
  await settle();
  assert.equal(live('farm-music').length, 0);
  mixer.set('music', 60, true);
  await settle();
  assert.equal(live('farm-music').length, 1);
  assert.equal(live('farm-music')[0].next.next.gain.value, .6);
});

test('本地农场配乐无法解码时播放原配乐', async t => {
  const {assets, decoding, stalled, live} = audioGraph(t);
  assets.hasFarmMusic = true;
  const pending = Promise.withResolvers();
  stalled.set('farm-music', pending.promise);
  const mixer = new Mixer(assets, defaultSettings(), () => {});
  mixer.unlock();
  await settle();
  assert.ok(decoding.includes('farm-music'));
  pending.reject(new Error('invalid MP3'));
  await settle();
  assert.equal(live('farm-music').length, 0);
  assert.equal(live('pasture').length, 1);
  assert.ok(live('pasture')[0].loop);
});

test('桌面农场在首次显示时自动播放，并沿用存档音量', async t => {
  const {assets, page, sources, live} = audioGraph(t);
  assets.hasFarmMusic = true;
  page.hidden = true;
  const mixer = new Mixer(assets, {...defaultSettings(), music: 42}, () => {});
  mixer.startOnEntry();
  await settle();
  assert.equal(sources.length, 0);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(live('farm-music').length, 1);
  assert.equal(live('farm-music')[0].next.next.gain.value, .42);
  mixer.unlock();
  await settle();
  assert.equal(live('farm-music').length, 1);
});

test('以音乐静音的存档进入桌面农场时不自动出声', async t => {
  const {assets, sources} = audioGraph(t);
  assets.hasFarmMusic = true;
  const mixer = new Mixer(assets, {...defaultSettings(), musicOn: false}, () => {});
  mixer.startOnEntry();
  await settle();
  assert.equal(sources.length, 0);
});
