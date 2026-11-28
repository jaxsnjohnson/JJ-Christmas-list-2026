// Browser regressions for keyboard, touch, enlarged text and forced colors.
// Run with Playwright installed or available on NODE_PATH.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, firefox, webkit} = require('playwright');

const url = file => pathToFileURL(resolve(__dirname, '..', file)).href;

async function checkKeyboard(page, file) {
  const shared = url(file) + '#browse=1&tag=Blind+boxes';
  await page.goto(shared);
  const cards = page.locator('article:visible');
  assert.equal(await cards.count(), 3);
  const focus = () => page.evaluate(() => document.activeElement.id);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('.skip').evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Enter');
  assert.equal(await focus(), 'title-gift-067');
  assert.equal(page.url(), shared);
  await page.keyboard.press('Tab');
  assert.match(await page.locator(':focus').getAttribute('aria-label'), /Miniature Market.*Baldur/);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').evaluate(el => el.tagName), 'SUMMARY');
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  assert.match(await page.locator(':focus').getAttribute('aria-label'), /Target.*Baldur/);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal(await cards.first().locator('details').evaluate(el => el.open), false);

  await page.locator('#filter-toggle').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  assert.equal(await focus(), 'collection');
  await page.keyboard.press('Escape');
  assert.equal(await focus(), 'filter-toggle');
  assert.equal(await page.locator('#filters').isHidden(), true);
  await page.locator('#search').fill('no gift matches this search');
  await page.locator('.skip').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').textContent(), 'No matching gifts');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.equal(await focus(), 'search');
  assert.equal(await page.locator('#result-count').getAttribute('role'), 'status');
  assert.equal(await cards.count(), await page.locator('article').count());
  const snow = page.getByRole('button', {name:'Snow', exact:true});
  assert.equal(await snow.getAttribute('aria-pressed'), 'false');
  await snow.focus();
  await page.keyboard.press('Space');
  assert.equal(await snow.getAttribute('aria-pressed'), 'true');
}

async function checkLayout(page, width, fontSize) {
  await page.setViewportSize({width, height: 844});
  await page.goto(url('index.html'));
  await page.addStyleTag({content: ':root { font-size: ' + fontSize + 'px; }'});
  await page.locator('#filter-toggle').click();
  const bounds = await page.evaluate(() => {
    const rect = s => document.querySelector(s).getBoundingClientRect();
    const snow = rect('#snow-toggle');
    const overlap = r => snow.left < r.right && r.left < snow.right && snow.top < r.bottom && r.top < snow.bottom;
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      headerCollision: ['h1','.intro','.mast-side'].some(s => overlap(rect(s))),
      smallControls: [...document.querySelectorAll('.browse-tools button, .browse-tools select, .browse-tools input')]
        .filter(e => e.getBoundingClientRect().height < 44).map(e => e.id || e.textContent),
    };
  });
  assert.deepEqual(bounds, {overflow:false, headerCollision:false, smallControls:[]}, width + 'px viewport, root ' + fontSize + 'px');
}

async function main() {
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({viewport:{width:1366,height:900}, reducedMotion:'reduce'});
      await checkKeyboard(page, engine === webkit ? 'downloads/JJs-Christmas-List-2026.html' : 'index.html');
      for (const width of [320,390,768,1366]) {
        for (const fontSize of [16,32]) await checkLayout(page, width, fontSize);
      }
      if (engine === chromium) {
        await page.emulateMedia({forcedColors:'active'});
        const quick = page.getByRole('button',{name:'Under $20',exact:true});
        await quick.focus();
        await page.keyboard.press('Space');
        assert.equal(await quick.evaluate(el => getComputedStyle(el).borderTopStyle), 'double');
        assert.equal(await quick.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
      }
      if (engine === webkit) {
        const phone = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
        await phone.goto(url('index.html') + '#browse=1&tag=Blind+boxes');
        await phone.getByRole('button',{name:'Under $20',exact:true}).tap();
        assert.equal(await phone.locator('article:visible').count(), 2);
        await phone.locator('article:visible summary').first().tap();
        assert.ok(await phone.locator('article:visible details[open] a').first().isVisible());
      }
      console.log(engine.name() + ': passed');
    } finally { await browser.close(); }
  }
}
main().catch(e => {console.error(e); process.exitCode = 1;});
