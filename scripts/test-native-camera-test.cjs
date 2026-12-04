const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const plain = value => JSON.parse(JSON.stringify(value));
const tick = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function harness() {
  let cursor = 0, captures = 0, peers = 0;
  const hooks = [], effects = [], cleanups = [], calls = [];
  const jsx = (type, props, key) => ({ type, props, key });
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = initial;
      return [hooks[index], next => { hooks[index] = typeof next === 'function' ? next(hooks[index]) : next; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = { current: initial };
      return hooks[index];
    },
    useEffect(effect) {
      const index = cursor++;
      if (!(index in hooks)) { hooks[index] = true; effects.push(effect); }
    },
  };
  const camera = { kind: 'video', enabled: true, getSettings: () => ({ width: 1920, height: 1440, frameRate: 30 }),
    _setVideoEffects: value => calls.push(['processor', value]), stop: () => calls.push(['cameraStop']) };
  const mic = { kind: 'audio', enabled: true, stop: () => calls.push(['micStop']) };
  const source = { getVideoTracks: () => [camera], getAudioTracks: () => [mic], getTracks: () => [camera, mic], release: value => calls.push(['sourceRelease', value]) };
  const decoded = { getVideoTracks: () => [{ kind: 'video' }] };
  const file = path.resolve(__dirname, '../src/native-media/camera-test.tsx');
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, __DEV__: true, process: { env: { EXPO_PUBLIC_NATIVE_CAMERA_TEST: '1' } },
    setInterval: () => 1, clearInterval: () => calls.push(['clearInterval']), console,
    require(name) {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name === 'react-native') return { Pressable: 'Pressable', Text: 'Text', View: 'View', StyleSheet: { absoluteFill: {}, create: value => value } };
      if (name === 'react-native-webrtc') return { mediaDevices: { getUserMedia: async constraints => { captures++; calls.push(['capture', plain(constraints)]); return source; } } };
      if (name === './view') return { NativeMediaLayer: 'ProductionNativeMediaLayer' };
      if (name === './loopback') return { createNativeLoopback(opened, onRemote) {
        assert.equal(opened, source); peers++;
        onRemote(decoded);
        return { ready: Promise.resolve(), sample: async () => null, stop: () => { calls.push(['peerStop']); onRemote(null); } };
      } };
      if (name === '../../modules/binzo-media') return {
        SELFIE_PROCESSOR: 'facebetter-selfie', BEAUTY_PROCESSOR: 'facebetter', nativeCameraMirroringAvailable: true,
        setBeautyEnabled: value => calls.push(['beautyEnabled', value]), beautyStats: () => ({ status: 'idle' }),
        onBeautyStatus: () => ({ remove: () => calls.push(['removeStatus']) }), releaseBeauty: async () => calls.push(['releaseProcessor']),
      };
      throw new Error(`Offline diagnostic imported an unexpected dependency: ${name}`);
    },
  }, { filename: file });
  const render = () => { cursor = 0; return module.exports.NativeCameraTest({ onClose: () => calls.push(['close']) }); };
  const walk = node => !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(walk)];
  const button = (tree, text) => walk(tree).find(node => node.type === 'Pressable' && node.props.children.props.children === text);
  const media = tree => walk(tree).find(node => node.type === 'ProductionNativeMediaLayer').props;
  return { module: module.exports, camera, source, decoded, calls, render, media, button,
    mount: async () => { render(); effects.splice(0).forEach(effect => cleanups.push(effect())); await tick(); },
    unmount: async () => { cleanups.forEach(cleanup => cleanup?.()); await tick(); },
    counts: () => ({ captures, peers }),
  };
}

test('offline diagnostic exercises the production member renderer across late remote, swap and camera changes', async () => {
  const h = harness(); await h.mount();
  assert.equal(h.module.NATIVE_CAMERA_TEST, true);
  let tree = h.render(), media = h.media(tree);
  assert.deepEqual(plain(media.layout.slots.map(slot => [slot.kind, slot.layer])), [['local', 'overlay']], 'The decoded stream is deliberately hidden so the member PiP exists first');
  assert.equal(media.state.local, h.source);
  assert.equal(media.state.remote, h.decoded);
  assert.equal(media.state.microphone, true);
  assert.equal(media.state.playbackMuted, true);
  assert.equal(h.calls.find(call => call[0] === 'capture')[1].audio, true);
  assert.deepEqual(h.calls.find(call => call[0] === 'beautyEnabled'), ['beautyEnabled', false], 'Offline mode never needs a licensed beauty engine');
  h.button(tree, 'Show remote').props.onPress();
  tree = h.render(); media = h.media(tree);
  assert.deepEqual(plain(media.layout.slots.map(slot => [slot.kind, slot.layer])), [['local', 'overlay'], ['remote', 'base']]);
  h.button(tree, 'Expand self').props.onPress();
  tree = h.render(); media = h.media(tree);
  assert.deepEqual(plain(media.layout.slots.map(slot => [slot.kind, slot.layer])), [['local', 'base'], ['remote', 'overlay']]);
  h.button(tree, 'Member PiP').props.onPress();
  tree = h.render();
  h.button(tree, 'Hide remote').props.onPress();
  tree = h.render();
  assert.deepEqual(plain(h.media(tree).layout.slots.map(slot => [slot.kind, slot.layer])), [['local', 'overlay']]);
  h.button(tree, 'Camera off').props.onPress();
  tree = h.render();
  assert.equal(h.camera.enabled, false);
  assert.equal(h.media(tree).layout.slots.length, 0);
  h.button(tree, 'Camera on').props.onPress();
  tree = h.render();
  assert.equal(h.camera.enabled, true);
  assert.equal(h.media(tree).layout.slots[0].layer, 'overlay');
  assert.deepEqual(h.counts(), { captures: 1, peers: 1 }, 'All scenarios retain one capture and the same local peer pair');
  h.button(tree, 'Close').props.onPress();
  await h.unmount();
  const order = h.calls.map(call => call[0]);
  assert.ok(order.indexOf('peerStop') < order.indexOf('releaseProcessor'));
  assert.ok(order.indexOf('releaseProcessor') < order.indexOf('cameraStop'));
  assert.equal(order.filter(value => value === 'micStop').length, 1);
  assert.equal(order.filter(value => value === 'sourceRelease').length, 1);
});

test('standalone offline entry requires explicit opt-in with devtools disabled and stays outside the production app', () => {
  const filename = path.resolve(__dirname, 'native-camera-test-entry.tsx');
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  for (const flag of [undefined, '', '0', 'true', '1']) {
    const enabled = flag === '1';
    let registered, closed = false;
    const module = { exports: {} }, jsx = (type, props) => ({ type, props });
    vm.runInNewContext(compiled, { module, exports: module.exports, __DEV__: false, process: { env: { EXPO_PUBLIC_NATIVE_CAMERA_TEST: flag } }, require(name) {
      if (name === 'react') return { useState: () => [closed, value => { closed = value; }] };
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name === 'react-native') return { View: 'View', Text: 'Text', StyleSheet: { create: value => value } };
      if (name === 'expo') return { registerRootComponent: component => { registered = component; } };
      if (name === '../src/native-media/camera-test') return { NATIVE_CAMERA_TEST: false, NativeCameraTest: 'NativeCameraTest' };
      throw new Error(`Offline entry imported app infrastructure: ${name}`);
    } }, { filename });
    assert.equal(registered, module.exports.OfflineNativeCameraTest);
    const tree = registered();
    assert.equal(tree.type, enabled ? 'NativeCameraTest' : 'View');
    if (enabled) { tree.props.onClose(); assert.equal(registered().type, 'View', 'Close unmounts capture and stays outside the authenticated app'); }
  }
  for (const productionEntry of ['index.js', 'App.tsx']) {
    assert.doesNotMatch(fs.readFileSync(path.resolve(__dirname, '..', productionEntry), 'utf8'), /native-camera-test-entry|camera-test|NativeCameraTest|EXPO_PUBLIC_NATIVE_CAMERA_TEST/, `${productionEntry} cannot enable or import the standalone diagnostic`);
  }
});
