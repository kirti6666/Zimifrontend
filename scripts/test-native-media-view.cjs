/* Execute the real native video component. Camera textures are covered by the
   Android pixel test; this boundary must never mirror those textures again. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/native-media/view.tsx');
const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  fileName: filename,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const plain = value => JSON.parse(JSON.stringify(value));
const layout = {
  width: 390, height: 844, fullScreen: true,
  slots: [
    { kind: 'local', x: 270, y: 610, width: 100, height: 140, radius: 12, fit: 'contain' },
    { kind: 'remote', x: 0, y: 0, width: 390, height: 844, radius: 0, fit: 'cover' },
  ],
};

function renderer(mirroringAvailable) {
  let size = { width: 0, height: 0 };
  const dimensions = [];
  const module = { exports: {} };
  const jsx = (type, props, key) => ({ type, props, key });
  vm.runInNewContext(code, { module, exports: module.exports, require(name) {
    if (name === 'react') return { useState: () => [size, value => { size = value; }] };
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (name === 'react-native') return { Platform: { OS: 'android' }, StyleSheet: { absoluteFill: { position: 'absolute' } }, View: 'View' };
    if (name === 'react-native-webrtc') return { RTCView: 'RTCView' };
    if (name === '../../modules/binzo-media') return { nativeMediaAvailable: true, nativeCameraMirroringAvailable: mirroringAvailable };
    throw new Error(`Unexpected native view dependency: ${name}`);
  } }, { filename });
  const state = { local: { toURL: () => 'local-camera-stream' }, remote: { toURL: () => 'remote-peer-stream' }, camera: true, facing: 'user' };
  const render = (currentLayout = layout) => module.exports.NativeMediaLayer({ state, layout: currentLayout, onDimensions: (...args) => dimensions.push(args) });
  const surfaces = tree => Object.fromEntries(tree.props.children.filter(Boolean).map(wrapper => {
    assert.equal(wrapper.props.children.type, 'RTCView');
    return [wrapper.key, { geometry: plain(wrapper.props.style), rendererKey: wrapper.props.children.key, ...wrapper.props.children.props }];
  }));
  return { state, render, surfaces, dimensions };
}

test('member PiP starts above the remote stage before the first remote frame arrives', () => {
  const h = renderer(true);
  const local = { ...layout.slots[0], layer: 'overlay' };
  const remote = { ...layout.slots[1], layer: 'base' };
  const beforeRemote = h.surfaces(h.render({ ...layout, slots: [local] }));
  assert.equal(h.render({ ...layout, slots: [local] }).props.style.at(-1).backgroundColor, '#0b0c0f', 'Missing full-screen video retains the call canvas beneath its transparent WebView');
  assert.equal(beforeRemote.local.zOrder, 1, 'The sole available camera is already an Android media overlay');
  const connected = h.surfaces(h.render({ ...layout, slots: [local, remote] }));
  assert.equal(connected.remote.zOrder, 0);
  assert.equal(connected.local.zOrder, 1);
  assert.equal(connected.local.rendererKey, beforeRemote.local.rendererKey, 'Remote frames do not replace or re-layer the member camera renderer');
  assert.equal(connected.local.streamURL, beforeRemote.local.streamURL);
  assert.equal(connected.local.mirror, false, 'Native front camera frames retain their existing orientation');
});

test('stage and PiP transitions recreate Android renderers while preserving live media streams', () => {
  const h = renderer(true);
  const localStage = { ...layout.slots[1], kind: 'local', layer: 'base' };
  const localPip = { ...layout.slots[0], layer: 'overlay' };
  const remoteStage = { ...layout.slots[1], layer: 'base' };
  const remotePip = { ...layout.slots[0], kind: 'remote', layer: 'overlay' };
  const dialing = h.surfaces(h.render({ ...layout, slots: [localStage] }));
  const connected = h.surfaces(h.render({ ...layout, slots: [localPip, remoteStage] }));
  assert.notEqual(connected.local.rendererKey, dialing.local.rendererKey, 'Dialing preview must attach a new PiP SurfaceView with media-overlay enabled');
  const beauty = h.surfaces(h.render({ ...layout, slots: [localStage, remotePip] }));
  for (const kind of ['local', 'remote']) {
    assert.notEqual(beauty[kind].rendererKey, connected[kind].rendererKey, 'Beauty or swap changes native surface role before attachment');
    assert.equal(beauty[kind].streamURL, connected[kind].streamURL, 'Changing preview size never replaces the ongoing media stream');
  }
  assert.equal(beauty.local.zOrder, 0);
  assert.equal(beauty.remote.zOrder, 1);
  const restored = h.surfaces(h.render({ ...layout, slots: [localPip, remoteStage] }));
  assert.equal(restored.local.zOrder, 1);
  assert.notEqual(restored.local.rendererKey, beauty.local.rendererKey);
  h.state.camera = false;
  assert.deepEqual(Object.keys(h.surfaces(h.render({ ...layout, slots: [localPip, remoteStage] }))), ['remote']);
  h.state.camera = true;
  assert.equal(h.surfaces(h.render({ ...layout, slots: [localPip, remoteStage] })).local.zOrder, 1, 'Re-enabled member camera resumes in the overlay surface');
});

for (const [name, capability] of [['supported native mirroring', true], ['legacy native binary', false], ['missing native capability', undefined]]) {
  test(`${name}: local and remote render the expected camera orientation`, () => {
    const h = renderer(capability);
    h.render().props.onLayout({ nativeEvent: { layout: { width: 780, height: 1688 } } });
    let previousGeometry;
    for (const facing of ['user', 'environment', 'user']) {
      h.state.facing = facing;
      const surfaces = h.surfaces(h.render());
      assert.equal(surfaces.local.mirror, !capability && facing === 'user', 'Processed camera frames must not be mirrored a second time; old binaries keep their front preview');
      assert.equal(surfaces.remote.mirror, false, 'The receiver displays the sent orientation regardless of its own camera');
      assert.equal(surfaces.local.streamURL, 'local-camera-stream');
      assert.equal(surfaces.remote.streamURL, 'remote-peer-stream');
      const geometry = {};
      for (const slot of layout.slots) {
        const surface = surfaces[slot.kind];
        assert.equal(surface.objectFit, slot.fit);
        assert.deepEqual(surface.geometry, {
          position: 'absolute', left: slot.x * 2, top: slot.y * 2, width: slot.width * 2, height: slot.height * 2,
          borderRadius: slot.radius * 2, overflow: 'hidden',
        });
        geometry[slot.kind] = surface.geometry;
      }
      if (previousGeometry) assert.deepEqual(geometry, previousGeometry, 'Changing camera orientation preserves native surface placement');
      previousGeometry = geometry;
      surfaces.local.onDimensionsChange({ nativeEvent: { width: 1440, height: 1920 } });
      surfaces.remote.onDimensionsChange({ nativeEvent: { width: 1920, height: 1440 } });
      assert.deepEqual(h.dimensions.slice(-2), [['local', 1440, 1920], ['remote', 1920, 1440]], 'Renderer dimensions remain upright and associated with their own stream');
    }
    h.state.camera = false;
    const surfaces = h.surfaces(h.render());
    assert.deepEqual(Object.keys(surfaces), ['remote'], 'Camera-off hides only the local native surface');
    assert.equal(surfaces.remote.mirror, false);
  });
}

test('native capability discovery preserves preview mirroring until the binary supports outgoing mirroring', () => {
  const moduleFile = path.resolve(__dirname, '../modules/binzo-media/index.ts');
  const moduleCode = ts.transpileModule(fs.readFileSync(moduleFile, 'utf8'), {
    fileName: moduleFile, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [label, native, expected] of [
    ['missing module', null, false],
    ['older binary without the method', {}, false],
    ['unsupported binary', { isCameraMirroringSupported: () => false }, false],
    ['failed capability query', { isCameraMirroringSupported: () => { throw new Error('Native capability unavailable'); } }, false],
    ['supported binary', { isCameraMirroringSupported: () => true }, true],
  ]) {
    const module = { exports: {} };
    vm.runInNewContext(moduleCode, { module, exports: module.exports, require(name) {
      assert.equal(name, 'expo');
      return { requireOptionalNativeModule: name => { assert.equal(name, 'BinzoMedia'); return native; } };
    } }, { filename: moduleFile });
    assert.equal(module.exports.nativeMediaAvailable, !!native, label);
    assert.equal(module.exports.nativeCameraMirroringAvailable, expected, label);
    const h = renderer(module.exports.nativeCameraMirroringAvailable);
    const surfaces = h.surfaces(h.render());
    assert.equal(surfaces.local.mirror, !expected, label + ': actual native support selects the front-camera preview policy');
    assert.equal(surfaces.remote.mirror, false, label);
  }
});
