// Run with Playwright installed or available on NODE_PATH.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function check() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: {width: 1280, height: 900}});
    // Use deterministic flake positions and run the actual animation for 32 seconds.
    await page.addInitScript(() => {
      let seed = 23;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      const canvas = CanvasRenderingContext2D.prototype;
      const clear = canvas.clearRect, arc = canvas.arc;
      canvas.clearRect = function (...args) {
        window.drawnFlakes = [];
        return clear.apply(this, args);
      };
      canvas.arc = function (x, y, ...args) {
        window.drawnFlakes.push({x, y});
        return arc.call(this, x, y, ...args);
      };
    });
    await page.clock.install({time: new Date('2026-11-27T12:00:00Z')});
    await page.clock.pauseAt(new Date('2026-11-27T12:00:02Z'));
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.clock.runFor(100);
    const firstFrame = await page.evaluate(() => window.drawnFlakes);
    assert.ok(firstFrame.length && firstFrame.every(f => f.y < 12), 'all snowfall begins at the top');
    await page.clock.runFor(1300);
    const flakes = await page.evaluate(() => window.drawnFlakes);
    const target = flakes.findIndex(f => f.x > 40 && f.x < 1200 && f.y > 15);
    assert.notEqual(target, -1);
    await page.mouse.move(flakes[target].x - 20, flakes[target].y);
    await page.clock.runFor(250);
    const pushedX = await page.evaluate(i => window.drawnFlakes[i].x, target);
    assert.ok(pushedX > flakes[target].x + 8, 'a hovering mouse pushes a falling flake sideways');
    await page.mouse.move(0, 0);
    const card = page.locator('[data-id="gift-001"]');
    const bank = () => card.evaluate(el => ({
      clip: getComputedStyle(el, '::before').clipPath,
      position: getComputedStyle(el, '::before').position,
      top: el.getBoundingClientRect().top,
      scroll: scrollY
    }));
    const initial = await bank();
    await page.clock.runFor(32000);
    const accumulated = await bank();
    assert.notEqual(initial.clip, accumulated.clip, 'top-origin snow must still accumulate on lower cards');
    // Brush a bin with accumulated snow and inspect that same bin after one frame.
    const bankDepths = (ledge = card) => ledge.evaluate(el => {
      const height = parseFloat(getComputedStyle(el, '::before').height);
      return [...el.style.getPropertyValue('--snow-profile').matchAll(/% ([\d.]+)px/g)].map(m => height - Number(m[1]));
    });
    const depths = await bankDepths();
    const bin = depths.findIndex((depth, i) => depth > .6 && i > 0 && i < depths.length - 2);
    assert.ok(bin >= 0);
    const rect = await card.boundingBox();
    const binWidth = (rect.width - 6) / (depths.length - 1);
    const x = rect.x + 3 + bin * binWidth;
    await page.mouse.move(x, rect.y - 1);
    await page.clock.runFor(48);
    await page.mouse.move(x + binWidth, rect.y - 1);
    await page.clock.runFor(48);
    assert.ok((await bankDepths())[bin] < depths[bin], 'brushing the ledge moves settled snow');
    const toolbar = page.locator('#browse-controls');
    const toolbarRect = await toolbar.boundingBox();
    const toolbarLeft = toolbarRect.x + 3;
    const toolbarRight = toolbarRect.x + toolbarRect.width - 3;
    const toolbarY = toolbarRect.y - 1;
    await page.mouse.move(toolbarLeft, toolbarY);
    await page.clock.runFor(48);
    const beforePush = await bankDepths(toolbar);
    const totalDepth = profile => profile.reduce((sum, depth) => sum + depth, 0);
    const crest = beforePush.findIndex((depth, i) => i > beforePush.length / 2 && depth > 0);
    assert.ok(crest > 1, 'sweep toward an existing deposit');
    const stepWidth = (toolbarRight - toolbarLeft) / (beforePush.length - 1);
    await page.mouse.move(toolbarLeft + stepWidth * (crest - 1), toolbarY);
    await page.clock.runFor(48);
    const afterPush = await bankDepths(toolbar);
    assert.ok(afterPush[crest] > Math.max(7, beforePush[crest]), 'brushed snow builds above the natural layer');
    assert.ok(totalDepth(afterPush) >= totalDepth(beforePush) - .1, 'a full crest spreads excess snow');
    await page.mouse.move(toolbarLeft - 2, toolbarY);
    await page.clock.runFor(48);
    const atEdge = await bankDepths(toolbar);
    assert.ok(atEdge[0] > afterPush[0], 'reversing the brush builds a pile at the edge');
    assert.ok(totalDepth(atEdge) >= totalDepth(afterPush) - .1, 'pushing to the edge keeps the displaced snow');
    const settled = await bank();
    assert.equal(settled.position, 'absolute');
    // No animation frame between scroll and measurement. The same profile must move with its card.
    await page.evaluate(() => scrollBy(0, 165));
    const scrolled = await bank();
    assert.equal(scrolled.clip, settled.clip);
    assert.equal(settled.top - scrolled.top, scrolled.scroll - settled.scroll);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.clock.runFor(100);
    await page.evaluate(() => scrollTo(0, 0));
    assert.equal((await bank()).clip, settled.clip, 'offscreen cards must retain their snow');
    await page.locator('#sort').evaluate(s => { s.value='price-ascending'; s.dispatchEvent(new Event('change')); });
    assert.equal((await bank()).clip, settled.clip, 'sorting must preserve snow on the same gift');
    await page.locator('#snow-toggle').evaluate(b => b.click());
    assert.equal(await card.evaluate(el=>getComputedStyle(el,'::before').content), 'none');
    await page.reload();
    assert.equal(await page.locator('#snow-toggle').getAttribute('aria-pressed'), 'false');
    const reduced = await browser.newContext({reducedMotion: 'reduce'});
    const staticPage = await reduced.newPage();
    await staticPage.goto(page.url());
    assert.equal(await staticPage.locator('#snow-toggle').getAttribute('aria-pressed'), 'false');
    await staticPage.locator('#snow-toggle').click();
    const pixels = () => staticPage.locator('canvas').evaluate(c => c.toDataURL());
    const first = await pixels();
    await staticPage.waitForTimeout(150);
    assert.equal(await pixels(), first, 'reduced-motion snow is stationary');
    console.log('Snow accumulation, same-frame scroll anchoring, offscreen return, sorting and motion preferences passed.');
  } finally {
    await browser.close();
  }
}
check().catch(error => {console.error(error);process.exitCode=1;});
