(() => {
  'use strict';
  const data = JSON.parse(document.getElementById('catalog-data').textContent);
  const config = JSON.parse(document.getElementById('site-config').textContent);
  const $ = id => document.getElementById(id);
  const grid = document.querySelector('.gift-grid');
  const cards = new Map([...grid.children].map(card => [card.dataset.id, card]));
  const analytics = config.posthog;
  const analyticsEnabled = analytics?.enabled && /^phc_/.test(analytics.projectToken)
    && location.protocol === 'https:' && !navigator.globalPrivacyControl && navigator.doNotTrack !== '1';
  const visitor = analyticsEnabled ? globalThis.crypto?.randomUUID?.() : null;
  function capture(event, properties = {}) {
    if (!visitor || !Object.hasOwn(analytics.events, event)) return;
    const allowed = Object.fromEntries(analytics.events[event].map(key => [key, properties[key]]));
    const payload = {api_key: analytics.projectToken, distinct_id: visitor, event, properties: {
      ...allowed, $process_person_profile: false, $geoip_disable: true
    }};
    fetch(analytics.options.api_host + '/i/v0/e/', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
      keepalive:true, credentials:'omit', referrerPolicy:'no-referrer'
    }).catch(() => {});
  }
  capture('wishlist_viewed');
  grid.addEventListener('click', event => {
    const anchor = event.target.closest('a');
    if (!anchor || !visitor) return;
    const id = anchor.closest('.gift').dataset.id;
    const link = data.items.find(item => item.id === id)?.links.find(link => link.url === anchor.getAttribute('href'));
    if (link) capture('wishlist_retailer_opened', {item_id:id, retailer:link.retailer, link_kind:link.kind});
  });
  const defaults = {q:'', department:'', collection:'', budget:'', format:'', retailer:'', tag:'', status:'', sort:config.defaultSort};
  const state = {...defaults};
  const controlKeys = ['department', 'collection', 'format', 'retailer', 'tag', 'status', 'sort'];
  const filterLabels = {q:'Search', department:'Department', collection:'Gift list', budget:'Budget', format:'Format', retailer:'Retailer', tag:'Tag', status:'Price status', sort:'Sort'};
  const advancedKeys = ['collection', 'format', 'retailer', 'tag', 'status'];
  const validValues = new Map(controlKeys.map(key => [key, new Set([...$(key).options].map(option => option.value))]));
  const shortcuts = [...document.querySelectorAll('.browse-shortcuts button')];
  const budgetButtons = new Map(shortcuts.filter(button => button.name === 'budget').map(button => [button.value, button]));
  function readHash() {
    const params = new URLSearchParams(location.hash.slice(1));
    if (!params.has('browse')) return false;
    state.q = params.get('q') || '';
    for (const key of controlKeys) {
      const value = params.get(key);
      state[key] = validValues.get(key).has(value) ? value : defaults[key];
    }
    // Older shared links stored the budget in the gift-list selector.
    const legacyBudget = [...budgetButtons.values()].find(button => button.dataset.legacyCollection === params.get('collection'));
    const budget = params.get('budget') ?? legacyBudget?.value;
    state.budget = budgetButtons.has(budget) ? budget : '';
    return true;
  }
  if (!readHash()) {
    try {
      const sort = localStorage.getItem('wishlist-sort');
      if (validValues.get('sort').has(sort)) state.sort = sort;
    } catch { /* Local preferences are optional. */ }
  }
  const collectionMatches = (item, index) => Object.entries(config.collections[index].where).every(([key, rule]) => {
    const value = key.split('.').reduce((obj, part) => obj?.[part], item);
    if (typeof rule !== 'object') return value === rule;
    if ('lt' in rule) return typeof value === 'number' && value < rule.lt;
    if ('contains' in rule) return Array.isArray(value) && value.includes(rule.contains);
    return false;
  });
  const normalize = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const searchable = new Map(data.items.map(item => [item.id, normalize([item.name,item.category,item.subcategory,item.format,item.isbn,item.note,item.buying_note,...item.tags,...item.links.flatMap(link => [link.retailer,link.evidence]),item.reference_price.basis].filter(Boolean).join(' '))]));
  function update(writeHash = true) {
    const words = normalize(state.q).trim().split(/\s+/).filter(Boolean);
    const matchesBudget = item => !state.budget || (typeof item.reference_price.usd === 'number' && item.reference_price.usd < Number(state.budget));
    const results = data.items.filter(item => matchesBudget(item) && words.every(word => searchable.get(item.id).includes(word)) && (!state.department || item.category === state.department) && (state.collection === '' || collectionMatches(item, Number(state.collection))) && (!state.format || item.format === state.format) && (!state.retailer || item.links.some(link => link.retailer === state.retailer)) && (!state.tag || item.tags.includes(state.tag)) && (!state.status || item.reference_price.status === state.status));
    results.sort((a,b) => {
      if (state.sort === 'most-wanted') return (b.desirability ?? -1) - (a.desirability ?? -1);
      if (state.sort.startsWith('price-')) {
        const pa=a.reference_price.usd, pb=b.reference_price.usd;
        const av=typeof pa === 'number', bv=typeof pb === 'number';
        if (!av || !bv) return av ? -1 : bv ? 1 : 0;
        return state.sort === 'price-ascending' ? pa-pb : pb-pa;
      }
      if (state.sort.startsWith('name-')) return a.name.localeCompare(b.name) * (state.sort === 'name-ascending' ? 1 : -1);
      if (state.sort === 'category') return a.category.localeCompare(b.category);
      return 0;
    });
    const visible = new Set(results.map(item => item.id));
    for (const [id,card] of cards) card.hidden = !visible.has(id);
    // Move only the cards whose visible order changed. Filtering alone keeps
    // card focus, details state and the elements that hold accumulated snow.
    let current = grid.firstElementChild;
    for (const item of results) {
      while (current?.hidden) current = current.nextElementSibling;
      const card = cards.get(item.id);
      if (card === current) current = current.nextElementSibling;
      else grid.insertBefore(card, current);
    }
    const count = `${results.length} of ${data.items.length} gifts`;
    if ($('result-count').textContent !== count) $('result-count').textContent = count;
    document.querySelector('.empty').hidden = results.length !== 0;
    shortcuts.forEach(button => button.setAttribute('aria-pressed', String(state[button.name] === button.value)));
    if ($('search').value !== state.q) $('search').value = state.q;
    controlKeys.forEach(key => $(key).value = state[key]);
    const activeKeys = Object.keys(state).filter(key => state[key] !== defaults[key]);
    const advancedCount = advancedKeys.filter(key => activeKeys.includes(key)).length;
    $('filter-count').textContent = advancedCount ? `(${advancedCount})` : '';
    $('active-filters').textContent = activeKeys.map(key => {
      if (key === 'sort' && state.sort === 'most-wanted' && results.length && results.every(item => item.desirability == null)) {
        return 'These gifts are in list order until I rate them.';
      }
      if (key === 'budget') return `Budget: ${budgetButtons.get(state.budget).textContent}`;
      const value = key === 'q' ? `“${state.q}”` : $(key).selectedOptions[0].textContent;
      return `${filterLabels[key]}: ${value}`;
    }).join(' · ');
    $('active-filters').hidden = !activeKeys.length;
    $('clear').setAttribute('aria-disabled', String(!activeKeys.length));
    if (writeHash) {
      const params = new URLSearchParams();
      if (activeKeys.length) {
        params.set('browse','1');
        for (const key of activeKeys) params.set(key, state[key]);
      }
      try { history.replaceState(null,'',location.pathname+location.search+(params.size ? '#'+params : '')); } catch { /* Browsing also works from a local file. */ }
    }
  }
  $('search').addEventListener('input', event => { state.q = event.target.value; update(); });
  controlKeys.forEach(key => $(key).addEventListener('change', event => {
    state[key] = event.target.value;
    if (key === 'collection' && state.collection) capture('wishlist_collection_selected', {collection:config.collections[state.collection].label});
    if (key === 'sort') {
      try { localStorage.setItem('wishlist-sort', state.sort); } catch {}
    }
    update();
  }));
  shortcuts.forEach(button => button.addEventListener('click', () => {
    state[button.name] = state[button.name] === button.value ? '' : button.value;
    if (state[button.name]) capture('wishlist_collection_selected', {collection:button.textContent});
    update();
  }));
  function clear() {
    Object.assign(state, defaults);
    try { localStorage.removeItem('wishlist-sort'); } catch {}
    update();
    $('search').focus({preventScroll:true});
    $('browse-controls').scrollIntoView({block:'nearest'});
  }
  $('clear').addEventListener('click', () => {
    if ($('clear').getAttribute('aria-disabled') !== 'true') clear();
  });
  $('empty-clear').addEventListener('click', clear);
  $('filter-toggle').addEventListener('click', () => {
    const expanded = $('filter-toggle').getAttribute('aria-expanded') === 'true';
    $('filter-toggle').setAttribute('aria-expanded', String(!expanded));
    $('filters').hidden = expanded;
  });
  $('filters').addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      $('filter-toggle').focus();
      $('filter-toggle').click();
    }
  });
  const filterReturn = document.querySelector('.filter-return');
  const controls = $('browse-controls');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      filterReturn.hidden = entry.boundingClientRect.bottom >= 0;
    });
    observer.observe(controls);
  } else {
    filterReturn.hidden = false;
  }
  filterReturn.addEventListener('click', event => {
    event.preventDefault();
    $('search').focus({preventScroll:true});
    controls.scrollIntoView({block:'start'});
  });
  document.querySelector('.skip').addEventListener('click', event => {
    event.preventDefault();
    const firstResult = grid.querySelector('.gift:not([hidden]) h2') || document.querySelector('.empty h2');
    firstResult.focus({preventScroll:true});
    firstResult.closest('.gift, .empty').scrollIntoView({block:'start'});
  });
  document.querySelector('.notes-link').addEventListener('click', event => {
    event.preventDefault();
    const notes = $('before-you-buy');
    notes.focus({preventScroll:true});
    notes.scrollIntoView({block:'start'});
  });
  document.querySelector('footer a').addEventListener('click', event => {
    event.preventDefault();
    document.querySelector('.masthead h1').focus({preventScroll:true});
    window.scrollTo(0, 0);
  });
  window.addEventListener('hashchange', () => {
    if (readHash()) update(false);
    else if (!location.hash) {
      Object.assign(state, defaults);
      update(false);
    }
  });
  update(false);
})();

// A bounded snowfall layer: flakes settle on the actual visible UI edges.
(() => {
  'use strict';
  const config = JSON.parse(document.getElementById('site-config').textContent).snow || {};
  const canvas = document.getElementById('snow-canvas');
  const toggle = document.getElementById('snow-toggle');
  const ctx = canvas.getContext('2d');
  if (!ctx) { toggle.hidden = true; return; }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const maxFlakes = Math.max(0, Math.min(32, config.maxFlakes ?? 32));
  const fps = Math.max(1, Math.min(30, config.maxFramesPerSecond ?? 30));
  let enabled = !reduced.matches;
  try { const preference = localStorage.getItem('midnight-snow'); if (preference !== null) enabled = preference === 'on'; } catch {}
  let width = 0, height = 0, frame = 0, previous = 0, dirty = true;
  let surfaces = [];
  const piles = new WeakMap();
  const ballRadius = 8;
  const packingDepth = 18;
  const flakes = [];
  let pointer = null;
  let sweepFrom = null;
  function makeFlake() {
    return {x: Math.random() * width, y: -3 - Math.random() * 80,
      r: .8 + Math.random() * 1.4, speed: 30 + Math.random() * 32, drift: Math.random() * 12 - 6};
  }
  function startFlakes() {
    flakes.length = 0;
    for (let i=0; i<maxFlakes; i++) flakes.push(makeFlake());
  }
  function clearPointer() {
    pointer = null;
    sweepFrom = null;
  }
  function resize() {
    width = innerWidth; height = innerHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    startFlakes();
    dirty = true;
  }
  // The snowbank is clipped on the card itself. Scrolling or sorting moves it in the
  // same paint as its card, even while animation frames are paused or throttled.
  function paintBank(element, pile) {
    const height = Math.max(8, Math.ceil(Math.max(...pile)));
    element.style.setProperty('--snow-height', height + 'px');
    const points = Array.from(pile, (depth, i) =>
      `${(100 * i / (pile.length - 1)).toFixed(2)}% ${(height - depth).toFixed(2)}px`
    );
    element.style.setProperty('--snow-profile', `polygon(0 100%, ${points.join(',')}, 100% 100%)`);
  }
  function cacheSurfaces() {
    surfaces = [];
    for (const element of document.querySelectorAll('.snow-ledge:not([hidden])')) {
      const rect = element.getBoundingClientRect();
      if (rect.width < 12 || rect.top < 0 || rect.top > height || rect.right < 0 || rect.left > width) continue;
      let ledge = piles.get(element);
      if (!ledge) {
        // Keep the normalized profile across changes in width and orientation.
        const bins = Math.max(8, Math.min(96, Math.ceil(rect.width / 12)));
        ledge = {pile: new Float32Array(bins), balls: []};
        piles.set(element, ledge);
      }
      surfaces.push({element, left: rect.left + 3, right: rect.right - 3, top: rect.top, ...ledge});
    }
    surfaces.sort((a,b) => a.top - b.top);
    dirty = false;
  }
  function placeBall(ball, position) {
    ball.position = Math.max(0, Math.min(1, position));
    ball.node.style.left = `clamp(${ballRadius + 3}px, ${ball.position * 100}%, calc(100% - ${ballRadius + 3}px))`;
  }
  function ballX(surface, ball) {
    return Math.max(surface.left + ballRadius, Math.min(surface.right - ballRadius,
      surface.left + ball.position * (surface.right - surface.left)));
  }
  function packBall(surface, bin) {
    const {element, balls, pile, left, right} = surface;
    if (pile[bin] < packingDepth || balls.length >= 6) return;
    const position = bin / (pile.length - 1);
    const x = ballX(surface, {position});
    if (balls.some(ball => Math.abs(ballX(surface, ball) - x) < 2 * ballRadius)) return;
    pile[bin] -= packingDepth;
    const node = document.createElement('span');
    node.className = 'packed-snow';
    node.setAttribute('aria-hidden', 'true');
    node.dataset.layers = '1';
    const ball = {node, layers: 1, position};
    placeBall(ball, position);
    balls.push(ball);
    element.append(node);
  }
  function pushBall(surface, from, to) {
    const {balls, left, right, top} = surface;
    const direction = Math.sign(to.x - from.x);
    // Use the entire stroke so fast sweeps cannot skip a ball or its neighbor.
    const ordered = balls.slice().sort((a,b) => direction * (a.position - b.position));
    const index = ordered.findIndex(ball => {
      const x = ballX(surface, ball);
      return (x - from.x) * direction >= -ballRadius && (x - to.x) * direction <= ballRadius
        && Math.min(from.y, to.y) >= top - ball.layers * ballRadius * 2 - 3
        && Math.max(from.y, to.y) <= top + 6;
    });
    if (index < 0) return;
    const ball = ordered[index];
    if (ball.layers === 3) return;
    let x = to.x + direction * ballRadius;
    const next = ordered[index + 1];
    if (next && (ballX(surface, next) - x) * direction <= 2 * ballRadius) {
      if (next.layers + ball.layers <= 3) {
        next.layers += ball.layers;
        next.node.dataset.layers = String(next.layers);
        ball.node.remove();
        balls.splice(balls.indexOf(ball), 1);
        return;
      }
      x = ballX(surface, next) - direction * 2 * ballRadius;
    }
    placeBall(ball, (x - left) / (right - left));
  }
  function brushBanks() {
    const from = sweepFrom;
    if (!from || !pointer) return;
    if (Math.abs(pointer.x - from.x) < 2 && Math.abs(pointer.y - from.y) < 2) return;
    sweepFrom = pointer;
    if (Math.abs(pointer.x - from.x) < 2) return;
    const direction = Math.sign(pointer.x - from.x);
    for (const surface of surfaces) {
      const {left, right, top, pile, element} = surface;
      if (Math.max(from.x, pointer.x) < left || Math.min(from.x, pointer.x) > right) continue;
      if (surface.balls.length) pushBall(surface, from, pointer);
      const reach = Math.max(10, Math.max(...pile) + 3);
      if (pointer.y < top - reach || pointer.y > top + 10 || from.y < top - reach - 4 || from.y > top + 14) continue;
      const binAt = x => Math.round((Math.max(left, Math.min(right, x)) - left) / (right - left) * (pile.length - 1));
      const first = binAt(from.x), last = binAt(pointer.x);
      let moved = 0;
      for (let i = first; i !== last + direction; i += direction) {
        const amount = pile[i] * .65;
        pile[i] -= amount;
        moved += amount;
      }
      if (!moved) continue;
      // Pack the snow against the next drift. Once its crest is full, widen
      // it along the ledge, including back toward the brush at a card edge.
      const crest = Math.max(0, Math.min(pile.length - 1, last + direction));
      for (const step of [direction, -direction]) {
        const start = step === direction ? crest : crest + step;
        for (let i = start; moved > 0 && i >= 0 && i < pile.length; i += step) {
          const added = Math.min(moved, 20 - pile[i]);
          pile[i] += added;
          moved -= added;
        }
      }
      packBall(surface, crest);
      paintBank(element, pile);
    }
  }
  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#e8f5ff';
    if (!reduced.matches) for (const flake of flakes) {ctx.globalAlpha=.45+flake.r*.18;ctx.beginPath();ctx.arc(flake.x,flake.y,flake.r,0,Math.PI*2);ctx.fill();}
    ctx.globalAlpha=1;
  }
  function step(now) {
    frame = 0;
    if (!enabled || document.hidden || reduced.matches) return;
    if (now-previous < 1000/fps) {frame=requestAnimationFrame(step);return;}
    const delta = Math.min(.07,(now-previous)/1000 || 1/fps);previous=now;
    if (dirty) cacheSurfaces();
    brushBanks();
    for (const flake of flakes) {
      const oldY=flake.y;
      flake.y += flake.speed*delta;flake.x += flake.drift*delta;
      if (pointer && flake.y >= 0) {
        const dx = flake.x - pointer.x, dy = flake.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 65) {
          const push = (1 - distance / 65) * 125 * delta / (distance || 1);
          flake.x += (distance ? dx : 1) * push;
          flake.y += dy * push;
        }
      }
      let landed=false;
      for (const surface of surfaces) {
        if (flake.x < surface.left || flake.x > surface.right) continue;
        const bin = Math.round((flake.x-surface.left)/(surface.right-surface.left)*(surface.pile.length-1));
        const top = surface.top-surface.pile[bin];
        // Some flakes pass in front of each ledge and reach the cards below.
        if (oldY < top && flake.y >= top && Math.random() < .65) {
          // Fresh snowfall lightly covers the ledge without flattening a brushed crest.
          if (surface.pile[bin] < 7) surface.pile[bin] = Math.min(7,surface.pile[bin]+1.5);
          if (bin>0 && surface.pile[bin-1]<6) surface.pile[bin-1]=Math.min(6,surface.pile[bin-1]+.65);
          if (bin<surface.pile.length-1 && surface.pile[bin+1]<6) surface.pile[bin+1]=Math.min(6,surface.pile[bin+1]+.65);
          paintBank(surface.element, surface.pile);
          landed=true;break;
        }
      }
      if (landed || flake.y>height+10 || flake.x < -10 || flake.x>width+10) Object.assign(flake,makeFlake());
    }
    draw();frame=requestAnimationFrame(step);
  }
  function sync() {
    clearPointer();
    if (frame) cancelAnimationFrame(frame);
    frame=0;previous=0;
    document.body.dataset.snow = enabled ? 'on' : 'off';
    toggle.setAttribute('aria-pressed',String(enabled));
    document.getElementById('snow-state').textContent = enabled ? 'on' : 'off';
    ctx.clearRect(0,0,width,height);
    if (!enabled || document.hidden) return;
    cacheSurfaces();
    if (reduced.matches) {
      draw();
    } else frame=requestAnimationFrame(step);
  }
  toggle.addEventListener('click',()=>{enabled=!enabled;if(enabled)startFlakes();try{localStorage.setItem('midnight-snow',enabled ? 'on' : 'off');}catch{}sync();});
  document.addEventListener('pointermove', event => {
    if (!enabled || reduced.matches || event.pointerType !== 'mouse') return;
    const next = {x:event.clientX, y:event.clientY};
    if (!pointer) sweepFrom = next;
    pointer = next;
  }, {passive:true});
  document.addEventListener('pointerout', event => { if (!event.relatedTarget) clearPointer(); });
  addEventListener('blur', clearPointer);
  addEventListener('resize',()=>{resize();sync();},{passive:true});
  addEventListener('scroll',()=>{dirty=true;},{passive:true});
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',()=>{if(reduced.matches)enabled=false;sync();});
  const observer = new MutationObserver(()=>{dirty=true;if(enabled && reduced.matches)sync();});
  observer.observe(document.querySelector('.gift-grid'),{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open']});
  observer.observe(document.getElementById('filters'),{attributes:true,attributeFilter:['hidden']});
  resize();sync();
})();
