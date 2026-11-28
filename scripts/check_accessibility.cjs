// Browser regressions for keyboard, touch, enlarged text and forced colors.
// Run with Playwright installed or available on NODE_PATH.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {readFileSync} = require('node:fs');
const {chromium, firefox, webkit} = require('playwright');

const url = file => pathToFileURL(resolve(__dirname, '..', file)).href;

async function checkSorting(page) {
  // Exercise scored and unrated gifts even before JJ enters personal ratings.
  const template = readFileSync(resolve(__dirname, '../downloads/JJs-Christmas-List-2026.html'), 'utf8');
  const fixture = template.replace(/(<script type="application\/json" id="catalog-data">)(.*?)(<\/script>)/s, (_, start, json, end) => {
    const catalog = JSON.parse(json);
    const scores = [null, 0, 4, 2, 4];
    catalog.items = catalog.items.slice(0, scores.length);
    catalog.items.forEach((item, index) => { item.desirability = scores[index]; });
    return start + JSON.stringify(catalog) + end;
  });
  const address = 'https://wishlist.test/';
  await page.route(address, route => route.fulfill({contentType:'text/html', body:fixture}));
  await page.goto(address);
  const sort = page.getByRole('combobox', {name:'Sort by'});
  assert.ok(await sort.isVisible());
  assert.ok(await page.locator('#filters').isHidden());
  const visibleIDs = () => page.locator('article:visible').evaluateAll(cards => cards.map(card => card.dataset.id));
  const original = await visibleIDs();
  await sort.selectOption('most-wanted');
  assert.deepEqual(await visibleIDs(), [2,4,3,1,0].map(i => original[i]));
  assert.equal(await page.locator('#filter-count').textContent(), '');
  await page.goto(address);
  assert.equal(await sort.inputValue(), 'most-wanted');
  await sort.selectOption('price-ascending');
  const ascending = await visibleIDs();
  const items = await page.locator('#catalog-data').evaluate(el => JSON.parse(el.textContent).items);
  assert.deepEqual(ascending, items.sort((a,b) => a.reference_price.usd - b.reference_price.usd).map(i => i.id));
  await page.goto(address + '#browse=1&sort=price-descending');
  await page.waitForFunction(() => document.getElementById('sort').value === 'price-descending');
  assert.deepEqual(await visibleIDs(), items.sort((a,b) => b.reference_price.usd - a.reference_price.usd).map(i => i.id));
  await sort.selectOption('list-order');
  assert.deepEqual(await visibleIDs(), original);
}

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
      await checkSorting(page);
      await checkKeyboard(page, engine === webkit ? 'downloads/JJs-Christmas-List-2026.html' : 'index.html');
      for (const width of [320,390,768,1366]) {
        for (const fontSize of [16,32]) await checkLayout(page, width, fontSize);
      }
      await checkTextSpacing(page);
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
async function checkTextSpacing(page) {
  await page.setViewportSize({width:320,height:800});
  await page.goto(url('index.html'));
  await page.locator('#filter-toggle').click();
  await page.evaluate(() => document.querySelectorAll('article details').forEach(panel => { panel.open = true; }));
  await page.addStyleTag({content:`
    :root { font-size: 32px; }
    * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }
    p { margin-bottom: 2em !important; }
  `});
  const clipped = await page.evaluate(() => {
    const elements = document.querySelectorAll('.masthead, .browse-tools label span, .gift-main, .product-photo, article');
    return [...elements].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
      .map(el => el.closest('article')?.dataset.id || el.textContent);
  });
  assert.deepEqual(clipped, [], 'enlarged and spaced text must fit its label or gift card');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page must reflow');
}
main().catch(e => {console.error(e); process.exitCode = 1;});
