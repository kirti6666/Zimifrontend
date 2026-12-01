/* Exercise the production GPU gift compositor with lossless canvas frames.
   All media is local and synthetic; no account or gift service is contacted. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const near = (actual, expected, tolerance, label) => {
  assert.equal(actual.length, expected.length, `${label}: channel count`);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) <= tolerance,
    `${label}: channel ${index} was ${value}, expected ${expected[index]} ± ${tolerance}`));
};

(async () => {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/^https?:\/\//, route => route.abort());
    await page.setContent('<!doctype html><title>Gift chroma fixtures</title>');
    await page.addScriptTag({ path: path.resolve(__dirname, '../web/gift-video.js') });
    const results = await page.evaluate(() => {
      let samples = 0;
      const readImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function(...args) {
        samples++;
        return readImageData.apply(this, args);
      };
      const color = rgb => `rgb(${rgb.join(',')})`;
      function fixture(background, paint = () => {}, width = 160, height = 120) {
        const source = document.createElement('canvas');
        source.width = width; source.height = height;
        Object.defineProperties(source, {
          videoWidth: { value: width }, videoHeight: { value: height },
          currentTime: { value: 0, writable: true }, readyState: { value: 4 },
        });
        const context = source.getContext('2d');
        if (background) { context.fillStyle = color(background); context.fillRect(0, 0, width, height); }
        paint(context, width, height);
        const canvas = document.createElement('canvas');
        const renderer = createGiftVideoRenderer(canvas, source);
        const gl = canvas.getContext('webgl');
        const read = (x, y) => {
          const pixel = new Uint8Array(4);
          gl.readPixels(x, height - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          return [...pixel];
        };
        const draw = () => { renderer.draw(); source.currentTime += 1 / 30; };
        draw();
        return { source, context, canvas, renderer, read, draw };
      }
      const swatches = [[255, 0, 0], [0, 0, 255], [255, 255, 255], [77, 91, 45]];
      const greens = [[0, 255, 0], [20, 180, 35], [55, 165, 42], [0, 115, 0]].map(background => {
        const f = fixture(background, context => swatches.forEach((rgb, index) => {
          context.fillStyle = color(rgb); context.fillRect(20 + index * 30, 45, 20, 30);
        }));
        const result = { background, corner: f.read(8, 8),
          swatches: swatches.map((rgb, index) => ({ rgb, pixel: f.read(30 + index * 30, 60) })),
          dimensions: [f.canvas.width, f.canvas.height] };
        const before = samples;
        for (let i = 0; i < 60; i++) f.draw();
        result.steadySamples = samples - before;
        f.renderer.destroy();
        f.renderer.destroy(); // Disposal may be reached by failure and subsequent cleanup.
        return result;
      });

      // The top two corners contain foreground; the rest of the perimeter is key green.
      const contaminated = fixture([0, 255, 0], context => {
        context.fillStyle = '#ff0000'; context.fillRect(0, 0, 14, 14); context.fillRect(146, 0, 14, 14);
        context.fillStyle = '#0000ff'; context.fillRect(60, 40, 40, 40);
      });
      const corners = { background: contaminated.read(8, 110), foreground: contaminated.read(6, 6),
        subject: contaminated.read(80, 60) };
      contaminated.renderer.destroy();

      // A short dark lead-in must not permanently prevent keying once the screen appears.
      const intro = fixture([0, 0, 0]);
      for (let i = 0; i < 4; i++) intro.draw();
      intro.context.fillStyle = '#00ff00'; intro.context.fillRect(0, 0, 160, 120);
      intro.context.fillStyle = '#ff0000'; intro.context.fillRect(60, 40, 40, 40);
      for (let i = 0; i < 8; i++) intro.draw();
      const delayed = { background: intro.read(8, 8), foreground: intro.read(80, 60) };
      intro.renderer.destroy();

      // Ordinary video content keeps its original colors and alpha, with bounded sampling.
      const plain = fixture([90, 30, 150], context => {
        context.fillStyle = '#4d5b2d'; context.fillRect(60, 40, 40, 40);
      });
      for (let i = 0; i < 80; i++) plain.draw();
      const beforePlain = samples;
      for (let i = 0; i < 80; i++) plain.draw();
      const passthrough = { background: plain.read(8, 8), subject: plain.read(80, 60),
        steadySamples: samples - beforePlain };
      plain.renderer.destroy();

      const transparent = fixture(null, context => {
        context.fillStyle = 'rgba(255,0,0,0.5)'; context.fillRect(40, 30, 80, 60);
      });
      const alpha = { clear: transparent.read(8, 8), subject: transparent.read(80, 60) };
      transparent.renderer.destroy();

      // A synthetic antialiased red edge over the green matte. Look for gradual coverage
      // and clean premultiplied color, without coupling the test to one threshold curve.
      const edge = fixture([0, 255, 0], context => {
        for (let x = 16; x < 144; x++) {
          const coverage = (x - 16) / 127;
          context.fillStyle = color([Math.round(255 * coverage), Math.round(255 * (1 - coverage)), 0]);
          context.fillRect(x, 35, 1, 50);
        }
      });
      const edgePixels = Array.from({ length: 128 }, (_, index) => edge.read(16 + index, 60));
      edge.renderer.destroy();
      const glow = fixture([0, 255, 0], context => {
        for (let x = 16; x < 144; x++) {
          const light = Math.round(255 * (x - 16) / 127);
          context.fillStyle = color([light, 255, light]);
          context.fillRect(x, 35, 1, 50);
        }
      });
      const neutralGlow = { faint: glow.read(48, 60), opaque: glow.read(143, 60) };
      glow.renderer.destroy();
      // Model 4:2:0 bleed: a two-pixel green-tinted rim is too far from the key
      // for the main color matte, but directly adjoins the removable backdrop.
      const rim = fixture([12, 159, 39], context => {
        context.fillStyle = 'rgb(120,145,100)'; context.fillRect(58, 38, 44, 44);
        context.fillStyle = 'rgb(220,100,140)'; context.fillRect(60, 40, 40, 40);
        context.fillStyle = 'rgb(77,91,45)'; context.fillRect(20, 40, 24, 40);
      });
      const compressedRim = { edge: rim.read(59, 60), subject: rim.read(80, 60),
        foliage: rim.read(32, 60), backdrop: rim.read(55, 60) };
      rim.renderer.destroy();
      // A muddy, uneven screen that the strict border check rejects must still
      // never be shown un-keyed: frames are held, then keyed by the relaxed check.
      const muddy = fixture(null, (context, width, height) => {
        for (let y = 0; y < height; y += 4) for (let x = 0; x < width; x += 4) {
          const red = 60 + (x * 7 + y * 3) % 20, blue = 55 + (x * 3 + y * 7) % 20;
          context.fillStyle = color([red, Math.max(red, blue) + 22 + (x * 5 + y * 11) % 14, blue]);
          context.fillRect(x, y, 4, 4);
        }
        context.fillStyle = 'rgb(220,100,140)'; context.fillRect(60, 40, 40, 40);
      });
      const muddyFirst = muddy.read(8, 8), muddyStrict = giftScreenColor(muddy.source, Object.assign(document.createElement('canvas'), { width: 24, height: 24 }));
      for (let i = 0; i < 8; i++) muddy.draw();
      const muddyResult = { strict: muddyStrict, first: muddyFirst, background: muddy.read(8, 8), subject: muddy.read(80, 60) };
      muddy.renderer.destroy();
      // WebM: an opaque green border means this decoder ignored the alpha channel.
      const opaqueWebm = fixture([30, 200, 60]), clearWebm = fixture(null, context => { context.fillStyle = 'rgb(220,100,140)'; context.fillRect(60, 40, 40, 40); });
      const webm = { ignored: giftAlphaIgnored(opaqueWebm.source), honored: giftAlphaIgnored(clearWebm.source) };
      opaqueWebm.renderer.destroy(); clearWebm.renderer.destroy();
      CanvasRenderingContext2D.prototype.getImageData = readImageData;
      return { greens, corners, delayed, passthrough, alpha, edgePixels, neutralGlow, compressedRim, muddyResult, webm };
    });

    for (const result of results.greens) {
      assert.equal(result.corner[3], 0, `${result.background}: screen is transparent`);
      assert.deepEqual(result.dimensions, [160, 120], 'Native source dimensions are preserved');
      for (const swatch of result.swatches) near(swatch.pixel, [...swatch.rgb, 255], 3, `${result.background}: foreground ${swatch.rgb}`);
      assert.equal(result.steadySamples, 0, 'A calibrated video does not repeatedly read pixels on the CPU');
    }
    assert.equal(results.corners.background[3], 0, 'Foreground in two corners does not prevent perimeter calibration');
    near(results.corners.foreground, [255, 0, 0, 255], 3, 'Foreground touching a corner is preserved');
    near(results.corners.subject, [0, 0, 255, 255], 3, 'Subject with contaminated corners is preserved');
    assert.equal(results.delayed.background[3], 0, 'Green appearing after a short dark intro is keyed');
    near(results.delayed.foreground, [255, 0, 0, 255], 3, 'Delayed-calibration subject is preserved');
    near(results.passthrough.background, [90, 30, 150, 255], 3, 'Non-green background passes through');
    near(results.passthrough.subject, [77, 91, 45, 255], 3, 'Olive subject in ordinary video passes through');
    assert.equal(results.passthrough.steadySamples, 0, 'Non-green video stops sampling after the calibration budget');
    near(results.alpha.clear, [0, 0, 0, 0], 1, 'Existing transparent background stays transparent');
    near(results.alpha.subject, [128, 0, 0, 128], 3, 'Existing translucent foreground keeps premultiplied alpha');
    const soft = results.edgePixels.filter(pixel => pixel[3] > 8 && pixel[3] < 247);
    assert.ok(soft.length >= 2, 'Antialiased edges retain fractional alpha rather than a binary cutout');
    assert.ok(new Set(soft.map(pixel => pixel[3])).size >= 2, 'Soft edge coverage changes gradually');
    const greenFringe = soft.filter(pixel => pixel[1] > pixel[0] + 8);
    assert.equal(greenFringe.length, 0, `Soft edges do not retain a dominant green fringe: ${JSON.stringify(greenFringe.slice(0, 8))}`);
    assert.ok(results.edgePixels.every(pixel => pixel.slice(0, 3).every(value => value <= pixel[3] + 2)), 'Output colors remain valid premultiplied alpha');
    const faint = results.neutralGlow.faint;
    assert.ok(faint[3] > 8 && faint[3] < 247 && faint[0] > 8 && faint[2] > 8,
      `Faint neutral glow retains visible translucent detail instead of being mistaken for a darker screen: ${faint}`);
    assert.ok(faint[1] <= Math.max(faint[0], faint[2]) + 8, 'Neutral glow does not retain green spill');
    near(results.neutralGlow.opaque, [255, 255, 255, 255], 3, 'Opaque white glow stays unchanged');
    const rim = results.compressedRim.edge;
    assert.ok(rim[3] > 8 && rim[3] < 247, `Compressed green rim adjoining the matte retains fractional coverage: ${rim}`);
    assert.ok(rim[1] <= Math.max(rim[0], rim[2]) + 8, `Compressed edge does not retain a dominant green outline: ${rim}`);
    near(results.compressedRim.subject, [220, 100, 140, 255], 3, 'Compressed-edge refinement preserves the pink interior');
    near(results.compressedRim.foliage, [77, 91, 45, 255], 3, 'Compressed-edge refinement preserves interior olive foliage');
    assert.equal(results.compressedRim.backdrop[3], 0, 'Backdrop adjoining the compressed edge remains transparent');
    assert.equal(results.muddyResult.strict, null, 'The uneven fixture really fails the strict border check');
    assert.equal(results.muddyResult.first[3], 0, `An uneven green screen is held, never shown un-keyed: ${results.muddyResult.first}`);
    assert.equal(results.muddyResult.background[3], 0, 'An uneven green screen is keyed by the relaxed border check');
    near(results.muddyResult.subject, [220, 100, 140, 255], 3, 'Relaxed keying preserves the subject');
    assert.deepEqual(results.webm, { ignored: true, honored: false }, 'Only a WebM whose alpha was dropped falls back to keying');
    assert.deepEqual(errors, [], 'Renderer produces no browser errors');
    console.log('PASS gift chroma: varied green mattes, preserved foreground and alpha, soft despilled edges and neutral glow, compressed green rims, corner contamination, dark intro calibration, native dimensions, bounded CPU sampling, and repeated cleanup.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
