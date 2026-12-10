/* Reuses the real-device pixel/decoder harness at 1.25x without modifying its
   source or the user's smoke runner. Every frame must be traversed once, with
   one started/ended callback and the shorter wall-clock duration.
   Run: node scripts/test-native-gift-speed.cjs <adb-serial> [vap-dir] */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-gift-speed-'));
function replace(source, before, after, expected = 1) {
  assert.equal(source.split(before).length - 1, expected, `Speed harness anchor changed: ${before}`);
  return source.split(before).join(after);
}
function cleanup() {
  assert.equal(path.dirname(temp), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temp).startsWith('binzo-gift-speed-'));
  fs.rmSync(temp, { recursive: true, force: true });
}
process.once('exit', cleanup);
let fixture = fs.readFileSync(path.join(__dirname, 'fixtures/GiftPlayerSmoke.java'), 'utf8');
fixture = replace(fixture, 'package com.binzolive.giftsmoke;', 'package com.binzolive.giftspeedsmoke;');
fixture = replace(fixture, 'SystemClock.elapsedRealtime(), after);', 'SystemClock.elapsedRealtime(), after, 1.25f);');
fixture = replace(fixture, 'SystemClock.elapsedRealtime(), null);', 'SystemClock.elapsedRealtime(), null, 1.25f);', 3);
fixture = replace(fixture, 'layout.getFrames() * 1000L / layout.getFps()', 'Math.round(layout.getFrames() * 1000.0 / layout.getFps() / 1.25)', 3);
fixture = replace(fixture, 'volatile String error;', 'volatile String error; volatile int startCount, endCount;');
fixture = replace(fixture, '{ started = info; }', '{ startCount++; started = info; }');
fixture = replace(fixture, '{ ended = info; done.countDown(); }', '{ endCount++; ended = info; done.countDown(); }');
fixture = replace(fixture, 'check(events.started != null && events.ended != null, name + ": started and ended reported");',
  'check(events.started != null && events.ended != null, name + ": started and ended reported");\n'
  + '    check(events.startCount == 1 && events.endCount == 1, name + ": exactly one playback lifecycle");\n'
  + '    check(((Number) events.started.get("playbackRate")).doubleValue() == 1.25, name + ": native reports 1.25x");');
fixture = replace(fixture, '(file %dms)', '(1.25x expected %dms)');
const fixtureFile = path.join(temp, 'GiftPlayerSmoke.java');
fs.writeFileSync(fixtureFile, fixture);
let runner = fs.readFileSync(path.join(__dirname, 'test-native-gift-player.cjs'), 'utf8');
runner = replace(runner, "const packageName = 'com.binzolive.giftsmoke';", "const packageName = 'com.binzolive.giftspeedsmoke';");
runner = replace(runner, "path.join(__dirname, 'fixtures/GiftPlayerSmoke.java')", JSON.stringify(fixtureFile));
runner = replace(runner, 'artifacts/native-gift-player-device.log', 'artifacts/native-gift-speed-device.log');
console.log('Testing native gifts at 1.25x, exactly one playback per request');
const child = new Module(__filename, module);
child.filename = __filename;
child.paths = module.paths;
child._compile(runner, __filename);
