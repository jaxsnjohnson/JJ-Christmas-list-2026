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
    });
    await page.clock.install({time: new Date('2026-11-27T12:00:00Z')});
    await page.clock.pauseAt(new Date('2026-11-27T12:00:02Z'));
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.clock.runFor(100);
    const card = page.locator('[data-id="gift-001"]');
    const bank = () => card.evaluate(el => ({
      clip: getComputedStyle(el, '::before').clipPath,
      position: getComputedStyle(el, '::before').position,
      top: el.getBoundingClientRect().top,
      scroll: scrollY
    }));
    const initial = await bank();
    await page.clock.runFor(32000);
    const settled = await bank();
    assert.notEqual(initial.clip, settled.clip, 'flakes must change the card’s own snowbank');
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
