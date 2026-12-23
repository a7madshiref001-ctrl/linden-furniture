(() => {
'use strict';
const D = window.DATA, BB = window.BBOX;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => Math.round(n).toLocaleString('en-US');
const egp = n => `<span class="egp"><bdi>${nf(n)}</bdi> جنيه</span>`;
const byId = id => D.P.find(p => p.id === id), setOf = id => D.SETS.find(s => s.id === id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = {
  mem: {}, /* لو المتصفح قافل التخزين */
  get(k, d) { try { return JSON.parse(localStorage.getItem('matrah.' + k)) ?? this.mem[k] ?? d; } catch { return this.mem[k] ?? d; } },
  set(k, v) { this.mem[k] = v; try { localStorage.setItem('matrah.' + k, JSON.stringify(v)); } catch { /* private mode */ } }
};

/* ?to=اسم المعرض : يعرض الموقع باسم المعرض اللي بنكلمه */
const to = new URLSearchParams(location.search).get('to');
const BRAND = (to || '').replace(/\s+/g, ' ').trim().slice(0, 26) || 'مطرح';

/* ---------- dates ---------- */
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const fmt = d => d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const offerEnds = (() => { const d = D.OFFER_END && new Date(D.OFFER_END + 'T23:59:59'); return d && d > new Date() ? ` العرض لحد ${d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' })}.` : ''; })();

/* ---------- product helpers ---------- */
const colorName = (p, c) => (p.fabric && p.fabric[c]) || D.FABRICS[c] || '';
const imgKey = (p, c) => { const f = p.colors && p.colors.find(x => x[0] === c); return f && f[1] ? f[1] : p.id; };
const pic = (p, c, small) => `assets/img/p-${imgKey(p, c)}${small ? '-s' : ''}.webp`;
const isReady = (p, c, size, dir) => {
  if (p.size && size && size !== p.size) return false;
  if (dir && dir !== 'left') return false;
  return Array.isArray(p.ready) ? p.ready.includes(c || p.colors[0][0]) : !!p.ready;
};
const sizeOf = (p, s) => p.sizes && (p.sizes.find(x => x[0] === (s || p.size)));
const widthOf = (p, s) => p.sizes ? sizeOf(p, s)[2] : p.w;
const priceOf = (p, s) => p.price + (p.sizes ? sizeOf(p, s)[3] : 0);
const setFull = s => s.items.reduce((t, [id, q]) => t + byId(id).price * q, 0);
const shipFor = (goods, z) => goods >= D.FREE_SHIP && z[0] === D.FREE_ZONE ? 0 : z[2];
const plan = n => { const dep = Math.round(n * D.DEPOSIT); return { dep, m: (n - dep) / D.MONTHS }; };
const planLine = n => `<p class="fine">تقسيط: مقدم ${egp(plan(n).dep)}، وبعده <span class="nw"><bdi>${nf(plan(n).m)}</bdi> × ${D.MONTHS} شهر</span></p>`;
const stockText = r => r ? 'في المعرض دلوقتي' : `بالطلب، حوالي ${D.MADE_DAYS} يوم`;
const DIR = { left: 'الشيزلونج شمال', right: 'الشيزلونج يمين' };

/* ---------- cart ---------- */
const MAX = 40;
const loadCart = () => { const raw = store.get('cart', []); return (Array.isArray(raw) ? raw : []).filter(l => {
  if (!l || !Number.isInteger(l.q) || l.q < 1) return false;
  if (l.last) { l.q = 1; return D.LAST.some(x => x.id === l.last); }
  const p = byId(l.id); if (!p) return false; l.q = Math.min(MAX, l.q);
  return (p.colors ? p.colors.some(c => c[0] === l.c) : !l.c) && (p.sizes ? p.sizes.some(z => z[0] === l.s) : !l.s) && (p.dir ? Object.hasOwn(DIR, l.dir || '') : !l.dir);
}); };
let cart = loadCart();
let zone = store.get('zone', 'cairo');
if (!D.ZONES.some(z => z[0] === zone)) zone = 'cairo';
const lineKey = l => l.last || [l.id, l.c || '', l.s || '', l.dir || ''].join('|');
const linePrice = l => l.last ? D.LAST.find(x => x.id === l.last).price : priceOf(byId(l.id), l.s);
const lineReady = l => l.last ? true : l.q <= (byId(l.id).stock || 3) && isReady(byId(l.id), l.c, l.s, l.dir);
function add(l, quiet) {
  const k = lineKey(l), f = cart.find(x => lineKey(x) === k);
  if (l.last) { if (f) return toast('القطعة دي واحدة بس، وهي في سلتك'); cart.push({ ...l, q: 1 }); }
  else if (f) f.q = Math.min(MAX, f.q + (l.q || 1)); else cart.push({ ...l, q: l.q || 1 });
  save(); if (!quiet) openCart();
}
function save() { store.set('cart', cart); badge(); }
function badge() { const n = cart.reduce((t, l) => t + l.q, 0); const b = $('#cartN'); b.textContent = n; b.hidden = !n; $('#cartBtn').setAttribute('aria-label', n ? `السلة، فيها ${n}` : 'السلة فاضية'); }
/* سعر الأوضة بيتحسب لوحده أول ما قطعها تكمل في السلة */
function totals() {
  const sub = cart.reduce((t, l) => t + linePrice(l) * l.q, 0);
  const have = {}; cart.forEach(l => { if (!l.last) have[l.id] = (have[l.id] || 0) + l.q; });
  let off = 0; const hits = [], near = [];
  D.SETS.forEach(s => {
    const n = Math.min(...s.items.map(([id, q]) => Math.floor((have[id] || 0) / q)));
    const save1 = setFull(s) - s.price;
    if (n > 0) { off += save1 * n; hits.push([s, save1 * n]); }
    else {
      const miss = s.items.map(([id, q]) => [id, q - Math.min(q, have[id] || 0)]).filter(x => x[1] > 0);
      if (miss.length < s.items.length) near.push([s, miss, save1]);
    }
  });
  const z = D.ZONES.find(x => x[0] === zone), goods = sub - off;
  const ship = cart.length ? shipFor(goods, z) : 0;
  const allReady = cart.every(lineReady), days = (allReady ? D.READY_DAYS : D.MADE_DAYS) + z[3];
  return { sub, off, hits, near, goods, ship, total: goods + ship, days, allReady, z };
}

/* ---------- small parts ---------- */
const ic = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  go: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'
};
const priceTag = (now, old) => `<p class="price">${old ? `<b class="sale">${egp(now)}</b><s><span class="sr">بدل </span>${egp(old)}</s>` : `<b>${egp(now)}</b>`}</p>`;
const title = (en, ar, id) => `<header class="ttl"><h2 ${id ? `id="${id}"` : ''} lang="en" dir="ltr">${en}</h2><p>${ar}</p></header>`;

function card(p, why) {
  const c = p.colors && p.colors[0][0];
  return `<article class="card" data-card="${p.id}">
    <a class="card-img" href="#/p/${p.id}" aria-label="${p.name}، ${p.kind}"><img src="${pic(p, c, 1)}" width="520" height="418" alt="" loading="lazy"></a>
    <h3><a href="#/p/${p.id}">${p.name}</a></h3>
    <p class="sub">${p.kind}، <span class="nw">عرض ${p.w} سم</span></p>
    ${priceTag(p.price, p.old)}
    ${why && p.why ? `<p class="why">${p.why}</p>` : ''}<p class="stock ${isReady(p, c) ? 'yes' : ''}">${stockText(isReady(p, c))}</p>
    ${p.colors ? `<div class="mini-sw">${p.colors.map(([k], i) => `<button data-act="cardcolor" data-id="${p.id}" data-c="${k}" aria-pressed="${!i}" aria-label="${p.name} ${colorName(p, k)}" style="background-image:url(assets/img/sw-${k}.webp)"></button>`).join('')}</div>` : ''}
  </article>`;
}

/* اختيارات القطعة المنجّدة جوه الأوضة: القماش، ومقاس السرير أو اتجاه الركنة */
const picks = {};
const mainOf = s => byId((s.items.find(([id]) => byId(id).colors) || [])[0]);
const pickOf = s => { const p = mainOf(s); return picks[s.id] ||= p ? { c: p.colors[0][0], s: p.size, dir: p.dir && 'left' } : {}; };
const setLine = (s, id, q) => { const p = byId(id), k = p.colors ? pickOf(s) : {}; return { id, q, c: k.c, s: k.s, dir: k.dir }; };
const opts = (l, v) => l.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
function setInfo(s, solo) {
  const p0 = mainOf(s), k = pickOf(s), lines = s.items.map(([id, q]) => setLine(s, id, q)), z = D.ZONES.find(x => x[0] === zone);
  const full = lines.reduce((t, l) => t + linePrice(l) * l.q, 0), save1 = setFull(s) - s.price, now = full - save1, ready = lines.every(lineReady), ship = shipFor(now, z);
  return `<h3>${solo ? s.name : `<a href="#/set/${s.id}">${s.name}</a>`}</h3>
      <ul>${lines.map(l => { const p = byId(l.id), main = p === p0; return `<li ${main ? 'class="has"' : ''}><a href="#/p/${p.id}${main ? '?' + new URLSearchParams(Object.entries({ c: k.c, s: k.s, d: k.dir }).filter(x => x[1])) : ''}"><img src="${pic(p, l.c, 1)}" width="64" height="52" alt="" ${l.dir === 'right' ? 'style="transform:scaleX(-1)"' : ''}><span>${l.q > 1 ? `<b class="q"><bdi>${l.q}×</bdi></b> ` : ''}${p.name}</span></a><span class="lp">${egp(linePrice(l) * l.q)}</span></li>${main ? `<li class="pick"><label>القماش<select data-pick="c" data-set="${s.id}">${opts(p.colors.map(([c]) => [c, colorName(p, c)]), k.c)}</select></label>${p.sizes ? `<label>المقاس<select data-pick="s" data-set="${s.id}">${opts(p.sizes, k.s)}</select></label>` : ''}${p.dir ? `<label>الاتجاه<select data-pick="dir" data-set="${s.id}">${opts(Object.entries(DIR), k.dir)}</select></label>` : ''}</li>` : ''}`; }).join('')}</ul>
      ${s.note ? `<p class="note">${s.note}</p>` : ''}
      <div class="set-sum"><p>كل قطعة لوحدها <s>${egp(full)}</s></p><p class="big"><span>الأوضة كاملة</span><b class="sale">${egp(now)}</b></p><p class="save">هتوفّر ${egp(save1)}</p></div>
      <p class="set-dl"><b>التوصيل المتوقع: ${fmt(day((ready ? D.READY_DAYS : D.MADE_DAYS) + z[3]))}</b><span>${z[1]}. التوصيل والتركيب ${ship ? egp(ship) : 'مجاني'}.</span></p>
      <button class="btn" data-act="addset" data-id="${s.id}">ضيف الأوضة للسلة</button>
      ${planLine(now)}`;
}

function setBlock(s, i, solo) {
  return `<article class="set ${i % 2 ? 'flip' : ''}">
    <div class="scene"><img src="assets/img/${s.img}.webp" srcset="assets/img/${s.img}-s.webp 760w, assets/img/${s.img}.webp 1600w" sizes="(max-width:900px) 100vw, 62vw" width="1600" height="1073" alt="${s.name}" loading="lazy">
      ${s.spots.map(([id, x, y]) => `<a class="spot" style="left:${x}%;top:${y}%" href="#/p/${id}" aria-label="${byId(id).name}، ${nf(byId(id).price)} جنيه"><i></i><span class="${x > 60 ? 'r' : x < 35 ? 'l' : ''}">${byId(id).name}<b>${egp(byId(id).price)}</b></span></a>`).join('')}
    </div>
    <div class="set-info" data-info="${s.id}" ${solo ? 'data-solo' : ''}>${setInfo(s, solo)}</div></article>`;
}

/* ---------- fit tool ---------- */
const FIT = ['sofa', 'sect', 'media', 'bed', 'ward', 'vanity', 'table', 'buffet'];
const fit = { id: 'sofa', wall: 320, door: 80, x: .5, ...store.get('fit', {}) };
if (!FIT.includes(fit.id)) fit.id = 'sofa';
fit.wall = clamp(+fit.wall || 320, 150, 500); fit.door = clamp(Math.round(+fit.door) || 80, 60, 150); fit.x = .5;
function fitBlock(only) {
  return `<div class="fit" data-fit ${only ? 'data-only' : ''}>
    <div class="fit-stage" dir="ltr"><div class="fit-room"><div class="fit-wall"></div><div class="fit-floor"></div>
      <div class="fit-item" tabindex="0" role="slider" aria-label="مكان القطعة على الحيطة" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"><img alt="" draggable="false"></div>
      <span class="gap gl"><b></b></span><span class="gap gr"><b></b></span><span class="gap gw"><b></b></span></div></div>
    <div class="fit-side">
      ${only ? '' : `<label class="fld"><span>القطعة</span><select data-fitpick>${FIT.map(id => `<option value="${id}" ${id === fit.id ? 'selected' : ''}>${byId(id).name}، ${byId(id).kind}</option>`).join('')}</select></label>`}
      <div class="fld"><label for="wallR">عرض الحيطة عندك</label><div class="wall-in"><input id="wallR" type="range" min="150" max="500" step="5" value="${fit.wall}" data-wall><span><input type="number" inputmode="numeric" min="150" max="500" value="${fit.wall}" data-walln aria-label="عرض الحيطة بالسنتيمتر"> سم</span></div></div>
      <div class="fld"><label for="doorN">أضيق باب في السكة</label><div class="wall-in door"><span><input id="doorN" type="number" inputmode="numeric" min="60" max="150" value="${fit.door}" data-door> سم</span><p class="fine">باب الشقة أو الأوضة أو الأسانسير</p></div></div>
      <div class="verdict" role="status"></div>
    </div></div>`;
}
function drawFit(root) {
  const p = byId(fit.id), size = root.hasAttribute('data-only') ? pdp.s : p.size, c = root.hasAttribute('data-only') ? pdp.c : (p.colors && p.colors[0][0]);
  const w = widthOf(p, size), H = 260, box = $('.fit-room', root), stage = $('.fit-stage', root);
  const sw = stage.clientWidth, sh = stage.clientHeight; if (!sw) return;
  const span = Math.max(fit.wall, w) , k = Math.min((sw - 24) / span, (sh * .7) / H);
  const floor = sh * .2, wallPx = fit.wall * k, left = (sw - wallPx) / 2;
  const wl = $('.fit-wall', root); wl.style.cssText = `left:${left}px;width:${wallPx}px;height:${H * k}px;bottom:${floor}px`;
  $('.fit-floor', root).style.height = floor + 'px';
  const key = imgKey(p, c), bb = BB[key], real = bb[3] / bb[2] * 900 / 1120; /* نسبة الصورة نفسها */
  const it = $('.fit-item', root), im = $('img', it), free = fit.wall - w, over = free < 0;
  const flip = root.hasAttribute('data-only') && pdp.dir === 'right';
  if (!im.src.endsWith(`c-${key}.webp`)) im.src = `assets/img/c-${key}.webp`;
  im.style.transform = flip ? 'scaleX(-1)' : '';
  const wp = w * k, x = over ? left + free * k / 2 : left + free * k * fit.x;
  it.style.cssText = `width:${wp}px;height:${wp * real}px;left:${x}px;bottom:${floor - Math.min(14, floor * .3)}px`;
  it.classList.toggle('over', over);
  it.setAttribute('aria-valuenow', Math.round(fit.x * 100));
  const L = Math.round(Math.max(0, free) * fit.x), Rr = Math.max(0, free) - L;
  it.setAttribute('aria-valuetext', over ? 'أكبر من الحيطة' : `فاضل ${L} سم من ناحية و${Rr} سم من التانية`);
  const g = (q, a, b, t) => { const e = $(q, root); e.style.cssText = `left:${a}px;width:${Math.max(0, b - a)}px;bottom:${q === '.gw' ? floor + H * k + 8 : floor + 10}px`; e.hidden = (b - a) < 30 && q !== '.gw'; $('b', e).textContent = t; };
  g('.gl', left, x, L + ' سم'); g('.gr', x + wp, left + wallPx, Rr + ' سم'); g('.gw', left, left + wallPx, fit.wall + ' سم');
  const m = p.m, okDoor = p.pass <= fit.door, w3 = (a, b) => m ? a : b; let v;
  const need = `${w3('محتاج', 'محتاجة')} باب ${p.pass} سم على الأقل، والباب عندك ${fit.door}`;
  if (over) {
    const so = byId('sofa'), alt = p.id === 'sect' && so.w <= fit.wall && so.pass <= fit.door, sz = p.sizes && okDoor && p.sizes.filter(z => z[2] <= fit.wall).pop();
    v = `<h3 class="no">${w3('مش هيدخل', 'مش هتدخل')}</h3><p>${w3('محتاج', 'محتاجة')} حيطة أعرض بـ${-free} سم.${alt ? ` جرّب <a href="#/p/sofa">${so.name}</a>، عرضها ${so.w} سم.` : sz ? ` مقاس ${sz[1]} عرضه ${sz[2]} سم وهيدخل.` : ''}</p>${okDoor ? '' : `<p>والباب كمان ضيق. ${need}.</p>`}`;
  } else if (!okDoor) v = `<h3 class="no">الباب ضيق</h3><p>الحيطة تكفي، بس ${need}. كلّمنا ونشوف حل.</p>`;
  else v = (free < 20 ? `<h3 class="mid">${w3('هيدخل على القد', 'هتدخل على القد')}</h3><p>فاضل ${free} سم بس. قيس تاني من عند الوزرة قبل ما تطلب.</p>` : `<h3 class="ok">${w3('هيدخل براحته', 'هتدخل براحتها')}</h3><p>فاضل ${free} سم على الحيطة. ${w3('حرّكه', 'حرّكها')} بإيدك وشوف.</p>`) + `<p>${w3('وبيعدّي', 'وبتعدّي')} من باب ${fit.door} سم. ${p.parts}.</p>`;
  if (!root.hasAttribute('data-only')) v += `<a class="lnk" href="#/p/${p.id}">شوف ${p.name}</a>`;
  const vd = $('.verdict', root); if (vd.dataset.v !== v) { vd.dataset.v = v; vd.innerHTML = v; }
  store.set('fit', { id: fit.id, wall: fit.wall, door: fit.door });
}
function bindFit(root) {
  const it = $('.fit-item', root), stage = $('.fit-stage', root);
  const redraw = () => drawFit(root);
  const wall = v => { fit.wall = clamp(Math.round(+v) || 150, 150, 500); redraw(); };
  $('[data-wall]', root).addEventListener('input', e => { $('[data-walln]', root).value = e.target.value; wall(e.target.value); });
  const n = $('[data-walln]', root);
  n.addEventListener('input', () => { const v = +n.value; if (v >= 150 && v <= 500) { $('[data-wall]', root).value = v; wall(v); } });
  n.addEventListener('change', () => { wall(n.value); n.value = fit.wall; $('[data-wall]', root).value = fit.wall; });
  const dr = $('[data-door]', root);
  dr.addEventListener('input', () => { const v = +dr.value; if (v >= 60 && v <= 150) { fit.door = v; redraw(); } });
  dr.addEventListener('change', () => { fit.door = clamp(Math.round(+dr.value) || 80, 60, 150); dr.value = fit.door; redraw(); });
  const pk = $('[data-fitpick]', root); if (pk) pk.addEventListener('change', () => { fit.id = pk.value; fit.x = .5; redraw(); });
  let sx, s0;
  it.addEventListener('pointerdown', e => { sx = e.clientX; s0 = fit.x; it.setPointerCapture(e.pointerId); it.classList.add('drag'); });
  it.addEventListener('pointermove', e => {
    if (sx === undefined) return;
    const wl = $('.fit-wall', root).clientWidth, free = wl - it.clientWidth; if (free <= 4) return;
    fit.x = clamp(s0 + (e.clientX - sx) / free, 0, 1); redraw();
  });
  const end = () => { sx = undefined; it.classList.remove('drag'); };
  it.addEventListener('pointerup', end); it.addEventListener('pointercancel', end);
  it.addEventListener('keydown', e => { const d = { ArrowLeft: -.05, ArrowDown: -.05, ArrowRight: .05, ArrowUp: .05, Home: -1, End: 1 }[e.key]; if (d) { e.preventDefault(); fit.x = clamp(fit.x + d, 0, 1); redraw(); } });
  new ResizeObserver(redraw).observe(stage); redraw();
}

/* الصور اللي لونها ثابت بيتكتب عليها اللون */
const CAP = { 'u-sofa': 'صورة توضيحية، بالكتان الزيتي', 'u-bed': 'صورة توضيحية، بالكتان البيج', 'u-table': 'صورة توضيحية في شقة عادية', 'd-sofa': 'بالكتان البيج', 'l-arm': 'بالصوف الخردلي' };

/* ---------- pages ---------- */
let pdp = {};
const pages = {
  home() {
    const best = D.P.filter(p => p.home), so = byId('sofa');
    return `<section class="hero">
      <picture><source media="(max-width:760px)" srcset="assets/img/hero-m.webp" width="1000" height="1241"><img src="assets/img/hero.webp" width="2000" height="1116" alt="كنبة بيج وفوتيه خردلي وترابيزة خشب مدوّرة في أوضة معيشة" fetchpriority="high"></picture>
      <div class="hero-t"><h1>كل حاجة<br>في مطرحها</h1><p>أثاث بسعره ومقاسه قدامك. جرّبه على مقاس حيطتك الأول، وبعدها اطلب.</p>
      <div class="row"><a class="btn" href="#/rooms">شوف الأوض</a><a class="btn ghost" href="#/fit">هتدخل عندي؟</a></div></div></section>
    <ul class="promise"><li><b>توصيل وتركيب</b><span>مجاني فوق ${nf(D.FREE_SHIP)} في القاهرة والجيزة</span></li><li><b>ضمان 3 سنين</b><span>على الشاسيه والخشب</span></li><li><b>تقسيط ${D.MONTHS} شهر</b><span>بمقدم ${D.DEPOSIT * 100}%، بعد الموافقة</span></li><li><b>عينة القماش ببلاش</b><span>بنبعتها لحد عندك</span></li></ul>
    <section class="wrap">${title('Full rooms', `الأوضة كاملة بسعر واحد، أوفر من كل قطعة لوحدها.${offerEnds}`)}<div class="tabs" role="group" aria-label="اختار الأوضة">${D.SETS.map((s, i) => `<button data-act="room" data-id="${s.id}" aria-pressed="${!i}">${D.CATS.find(c => c[0] === s.id)[1]}</button>`).join('')}</div><div id="room">${setBlock(D.SETS[0], 0)}</div></section>
    <section class="wrap">${title('Pieces', 'دوس على اللون وشوف القطعة بيه.')}<div class="grid">${best.map(p => card(p)).join('')}</div><p class="more"><a class="btn ghost" href="#/shop">كل القطع</a></p></section>
    <section class="cloth" data-cloth><div class="cloth-img"><img src="${pic(so, 'oat')}" width="1120" height="900" alt="كنبة عصاري، كتان بيج" loading="lazy"></div>
      <div class="cloth-t">${title('Your fabric', 'نفس الكنبة، بأربع أقمشة.')}<div class="sws">${so.colors.map(([k], i) => `<button data-act="cloth" data-c="${k}" aria-pressed="${!i}"><i style="background-image:url(assets/img/sw-${k}.webp)"></i>${colorName(so, k)}</button>`).join('')}</div><p>اللون على الشاشة بيفرق عن الحقيقة. اطلب العينات، المسها، وبعدها قرر.</p><button class="btn ghost" data-act="sample">ابعتولي عينات</button></div></section>
    <section class="wrap">${title('Will it fit?', 'اكتب عرض الحيطة، وشوف القطعة عليها بمقاسها الحقيقي.')}${fitBlock()}</section>
    <section class="wrap">${title('Last piece', 'قطع كانت معروضة في الصالة، بسعر أقل. واحدة بس من كل حاجة.')}${lastGrid()}</section>
    <section class="visit wrap"><div class="visit-img"><img src="assets/img/showroom.webp" width="1264" height="848" alt="صالة المعرض من جوه" loading="lazy"></div><div>${title('Come sit on it', 'تعالى اقعد عليها قبل ما تشتريها.')}<p class="open" data-open></p><p>كل يوم من 11 الصبح لـ11 بالليل، والجمعة من 2 الضهر.</p><p>${D.ADDRESS}</p><div class="row"><a class="btn" href="#/visit">احجز ميعاد</a><button class="btn ghost" data-act="contact" data-k="الخريطة">الطريق</button></div></div></section>`;
  },
  rooms() { return `<section class="wrap pg">${title('Full rooms', `الأوضة كاملة بسعر واحد.${offerEnds}`)}${D.SETS.map((s, i) => setBlock(s, i)).join('')}</section>`; },
  set(id) { const s = setOf(id); if (!s) return pages.missing(); return `<section class="wrap pg"><p class="crumb"><a href="#/rooms">الأوض الكاملة</a></p>${setBlock(s, 0, 1)}<h2 class="h-ar">قطع الأوضة</h2><div class="grid">${s.items.map(([i]) => card(byId(i))).join('')}</div></section>`; },
  shop() {
    return `<section class="wrap pg">${title('Pieces', 'كل القطع بأسعارها ومقاساتها.')}
      <div class="filters"><div class="chips" role="group" aria-label="القسم">${D.CATS.map(([k, n]) => `<button data-act="cat" data-c="${k}" aria-pressed="${shop.c === k}">${n}</button>`).join('')}</div>
      <label class="chk"><input type="checkbox" data-f="ready" ${shop.ready ? 'checked' : ''}>في المعرض دلوقتي</label>
      <label class="sel"><span>عرض القطعة</span><select data-f="w">${[[0, 'أي عرض'], [120, 'لحد 120 سم'], [180, 'لحد 180 سم'], [220, 'لحد 220 سم']].map(([v, t]) => `<option value="${v}" ${+shop.w === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="sel"><span>الترتيب</span><select data-f="s">${[['', 'المقترح'], ['lo', 'الأرخص الأول'], ['hi', 'الأغلى الأول']].map(([v, t]) => `<option value="${v}" ${shop.s === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <p class="count" role="status"></p><div class="grid" id="shopGrid"></div></section>`;
  },
  fit() { return `<section class="wrap pg">${title('Will it fit?', 'اكتب عرض الحيطة، وشوف القطعة عليها بمقاسها الحقيقي.')}${fitBlock()}</section>`; },
  offers() {
    return `<section class="wrap pg">${title('Offers', `أوض كاملة، وقطع نازل سعرها، وآخر قطع من الصالة.${offerEnds}`)}
      <div class="off-sets">${D.SETS.map(s => `<a class="off" href="#/set/${s.id}"><img src="assets/img/${s.img}-s.webp" width="760" height="510" alt="" loading="lazy"><span><b>${s.name}</b><em class="sale">${egp(s.price)}</em><s><span class="sr">بدل </span>${egp(setFull(s))}</s><small>هتوفّر ${egp(setFull(s) - s.price)} عن كل قطعة لوحدها</small></span></a>`).join('')}</div>
      <h2 class="h-ar">قطع نازل سعرها</h2><div class="grid">${D.P.filter(p => p.old).map(p => card(p, 1)).join('')}</div>
      <h2 class="h-ar">آخر قطعة من الصالة</h2>${lastGrid()}</section>`;
  },
  p(id) {
    const p = byId(id); if (!p) return pages.missing(); 
    pdp = { id, c: p.colors && p.colors[0][0], s: p.size, dir: p.dir ? 'left' : '', i: 0 }; fit.id = FIT.includes(id) ? id : fit.id; fit.x = .5;
    const s = D.SETS.find(x => x.items.some(y => y[0] === id));
    return `<section class="wrap pg pdp"><p class="crumb"><a href="#/shop">كل القطع</a></p>
      <div class="gal"><div class="gal-tr" tabindex="0" role="region" aria-label="صور ${p.name}">
        <figure><img data-main src="${pic(p, pdp.c)}" width="1120" height="900" alt="${p.name}"></figure>
        <figure class="dim"><img data-main src="${pic(p, pdp.c)}" width="1120" height="900" alt="مقاسات ${p.name}">${dims(p)}</figure>
        ${p.shots.map(x => `<figure class="${/^room/.test(x) ? 'land' : ''}"><img src="assets/img/${x}.webp" alt="${p.name} ${/^u-/.test(x) ? 'في شقة' : 'من قريب'}" loading="lazy">${CAP[x] ? `<figcaption>${CAP[x]}</figcaption>` : ''}</figure>`).join('')}
      </div><div class="gal-n" role="group" aria-label="اختار الصورة">${['القطعة', 'المقاسات', ...p.shots.map(x => /^u-/.test(x) ? 'في شقة' : /^d-/.test(x) ? 'من قريب' : 'في الأوضة')].map((t, i) => `<button data-act="shot" data-i="${i}" aria-current="${!i}">${t}</button>`).join('')}</div></div>
      <div class="buy"><h1>${p.name}</h1><p class="sub">${p.kind}</p><div data-price></div><p class="say">${p.say}</p>
        ${p.colors ? `<fieldset class="opt"><legend>القماش: <b data-cn></b></legend><div class="sws tight">${p.colors.map(([k]) => `<label title="${colorName(p, k)}"><input type="radio" name="c" value="${k}" ${k === pdp.c ? 'checked' : ''}><i style="background-image:url(assets/img/sw-${k}.webp)"></i><span class="sr">${colorName(p, k)}</span></label>`).join('')}</div><button class="lnk" data-act="sample">اطلب عينة ببلاش</button></fieldset>` : ''}
        ${p.sizes ? `<fieldset class="opt seg"><legend>المقاس</legend>${p.sizes.map(z => `<label><input type="radio" name="s" value="${z[0]}" ${z[0] === p.size ? 'checked' : ''}><span>${z[1]}</span></label>`).join('')}</fieldset>` : ''}
        ${p.dir ? `<fieldset class="opt seg"><legend>الاتجاه وإنت باصص عليها</legend>${Object.entries(DIR).map(([k, t]) => `<label><input type="radio" name="d" value="${k}" ${k === 'left' ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>` : ''}
        <div class="deliv"><label>التوصيل لـ<select data-zone>${D.ZONES.map(z => `<option value="${z[0]}" ${z[0] === zone ? 'selected' : ''}>${z[1]}</option>`).join('')}</select></label><p data-dl></p></div>
        <div class="buy-row"><button class="btn" data-act="addp">ضيف للسلة</button></div>
        <div class="after"><p data-ret></p><button class="lnk" data-act="contact" data-k="واتساب">${p.m ? 'اسأل عنه' : 'اسأل عنها'} على واتساب</button></div>
        ${s ? `<a class="up" href="#/set/${s.id}"><img src="assets/img/${s.img}-s.webp" width="120" height="80" alt="" loading="lazy"><span>خدها مع ${s.name}<b>ووفّر ${egp(setFull(s) - s.price)}</b></span></a>` : ''}
        <details open><summary>المقاسات والخامات</summary><dl><div><dt>العرض</dt><dd data-w>${widthOf(p, pdp.s)} سم</dd></div><div><dt>العمق</dt><dd>${p.d} سم</dd></div><div><dt>الارتفاع</dt><dd>${p.h} سم</dd></div><div><dt>أضيق باب ${p.m ? 'يعدّي' : 'تعدّي'} منه</dt><dd>${p.pass} سم</dd></div><div><dt>النقل والتركيب</dt><dd>${p.parts}</dd></div></dl><p>${p.mat}</p></details>
        <details><summary>التنضيف</summary><p>${p.care}</p></details>
        <details><summary>الضمان والاسترجاع</summary>${D.POLICY.slice(0, 2).map(x => `<p>${x}</p>`).join('')}<p>${/سوست/.test(p.mat) ? D.POLICY[5] : p.colors || /قماش|كتان/.test(p.mat) ? 'الضمان 3 سنين على الخشب، وسنة على القماش.' : 'الضمان 3 سنين على الخشب.'}</p><p><a class="lnk" href="#/returns">كل شروط الاسترجاع</a></p></details>
      </div></section>
      ${FIT.includes(id) ? `<section class="wrap">${title('Will it fit?', `${p.name} على حيطتك بمقاسها الحقيقي.`)}${fitBlock(1)}</section>` : ''}
      <section class="wrap"><h2 class="h-ar">من نفس القسم</h2><div class="grid">${D.P.filter(x => x.id !== id && x.cat === p.cat).slice(0, 4).map(x => card(x)).join('')}</div></section>
      <div class="stick" aria-hidden="true"><div><b>${p.name}</b><span data-sp></span></div><button class="btn" data-act="addp" tabindex="-1">ضيف للسلة</button></div>`;
  },
  visit() {
    const slots = ['12 الضهر', '2 الضهر', '4 العصر', '6 المغرب', '8 بالليل'];
    return `<section class="wrap pg form-pg"><div>${title('Come sit on it', 'اختار اليوم والساعة اللي يناسبوك.')}
      <form data-form="visit" novalidate><fieldset class="opt seg days"><legend>اليوم</legend>${[0, 1, 2, 3, 4, 5].map(i => { const d = day(i + 1); return `<label><input type="radio" name="day" ${d.getDay() === 5 ? 'data-fri' : ''} value="${esc(fmt(d))}" ${!i ? 'checked' : ''}><span>${d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'short' })}<b>${d.getDate()}</b></span></label>`; }).join('')}</fieldset>
      <fieldset class="opt seg"><legend>الساعة</legend>${slots.map((t, i) => `<label><input type="radio" name="time" value="${t}" ${i === 3 ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
      ${field('what', 'عايز تشوف إيه؟ (لو حابب)', 'placeholder="مثلًا: كنبة عصاري"')}
      ${field('name', 'الاسم', 'autocomplete="name"')}${field('phone', 'الموبايل', 'type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="01xxxxxxxxx"')}
      <button class="btn">احجز</button></form></div>
      <aside><img src="assets/img/showroom.webp" width="1264" height="848" alt="صالة المعرض من جوه"><p class="open" data-open></p><p>كل يوم من 11 الصبح لـ11 بالليل، والجمعة من 2 الضهر.</p><p>${D.ADDRESS}</p></aside></section>`;
  },
  checkout() {
    if (!cart.length) return `<section class="wrap pg empty"><h1>السلة فاضية</h1><p>ابدأ من أوضة كاملة، أو من قطعة واحدة.</p><div class="row"><a class="btn" href="#/rooms">الأوض الكاملة</a><a class="btn ghost" href="#/shop">كل القطع</a></div></section>`;
    return `<section class="wrap pg form-pg"><div><h1 class="h-ar">تأكيد الطلب</h1><form data-form="order" novalidate>
      ${field('name', 'الاسم', 'autocomplete="name"')}${field('phone', 'الموبايل', 'type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="01xxxxxxxxx"')}
      <div class="fld"><label for="f-zone">منطقة التوصيل</label><select id="f-zone" data-zone>${D.ZONES.map(z => `<option value="${z[0]}" ${z[0] === zone ? 'selected' : ''}>${z[1]}</option>`).join('')}</select></div>
      ${field('addr', 'العنوان بالتفصيل', 'autocomplete="street-address" placeholder="المحافظة، الحي، الشارع، رقم العمارة"')}
      <div class="two">${field('floor', 'الدور', 'inputmode="numeric"')}<div class="fld"><label for="f-lift">فيه أسانسير؟</label><select id="f-lift" name="lift"><option>فيه أسانسير</option><option>مفيش أسانسير</option></select></div></div>
      <p class="fine lift" hidden>من غير أسانسير، هنقولك تكلفة الطلوع في المكالمة قبل ما تأكد.</p>
      <fieldset class="opt pay"><legend>هتدفع إزاي</legend>
        <label><input type="radio" name="pay" value="عربون والباقي عند الاستلام" checked><span><b>عربون والباقي عند الاستلام</b><i data-pay="dep"></i></span></label>
        <label><input type="radio" name="pay" value="تقسيط ${D.MONTHS} شهر"><span><b>تقسيط ${D.MONTHS} شهر، بعد الموافقة</b><i data-pay="ins"></i></span></label></fieldset>
      <div class="due" data-due></div><button class="btn">ابعت الطلب</button><p class="fine">مش هتدفع حاجة دلوقتي. المعرض هيكلمك الأول يأكد المقاسات والميعاد. <a class="lnk" href="#/returns">الاسترجاع والعربون</a></p></form></div>
      <aside class="sum" data-sum></aside></section>`;
  },
  done() {
    const o = store.get('last', null); if (!o) return pages.missing();
    return `<section class="wrap pg done"><h1>${o.kind === 'visit' ? 'ميعادك اتحجز' : 'طلبك وصل'}</h1><p>${o.kind === 'visit' ? `مستنيينك ${esc(o.when)}.` : `رقم الطلب <bdi>${esc(o.no)}</bdi>. هنكلمك على <bdi>${esc(o.phone)}</bdi> في أقرب وقت من مواعيد المعرض.`}</p>
      <div class="wa"><p class="wa-h">الرسالة اللي بتوصل للمعرض على واتساب</p><pre dir="rtl">${esc(o.msg)}</pre></div>
      <p class="fine">دي نسخة تجريبية، فالرسالة ما اتبعتتش لحد.</p><a class="btn ghost" href="#/">ارجع للرئيسية</a></section>`;
  },
  returns() { return `<section class="wrap pg pol">${title('Returns', 'الاسترجاع والضمان والعربون.')}<ul>${D.POLICY.map(x => `<li>${x}</li>`).join('')}</ul></section>`; },
  missing() { return `<section class="wrap pg empty"><h1>الصفحة دي مش موجودة</h1><p>يمكن اللينك قديم.</p><a class="btn" href="#/shop">كل القطع</a></section>`; }
};
const field = (n, l, a = '') => `<div class="fld"><label for="f-${n}">${l}</label><input id="f-${n}" name="${n}" ${a}><p class="err" id="e-${n}" hidden></p></div>`;
const lastGrid = () => `<div class="last">${D.LAST.map(x => { const p = byId(x.of), sold = store.get('sold', []).includes(x.id), g = sold || cart.some(l => l.last === x.id); return `<article><a href="#/p/${p.id}" tabindex="-1" aria-hidden="true"><img src="${pic(p, x.color, 1)}" width="520" height="418" alt="" loading="lazy"></a><div><h3>${p.name}${x.color ? `، ${colorName(p, x.color)}` : ''}</h3><p>${x.why}</p><p class="fine">عرض ${p.w} سم، ${p.m ? 'بيعدّي' : 'بتعدّي'} من باب ${p.pass} سم</p>${priceTag(x.price, p.price)}<button class="btn sm" data-act="addlast" data-id="${x.id}" ${g ? 'aria-disabled="true"' : ''}>${sold ? 'اتباعت' : g ? 'في سلتك' : 'ضيف للسلة'}</button></div></article>`; }).join('')}</div>`;
function dims(p) {
  const b = BB[p.id], x = b[0], y = b[1], w = b[2], h = b[3];
  return `<div class="dw" style="left:${x}%;width:${w}%;top:${Math.min(94, y + h + 3)}%"><b data-dw></b></div><div class="dh" style="top:${y}%;height:${h}%;left:${Math.max(3, x - 4)}%"><b>${p.h} سم</b></div><p class="dd">العمق ${p.d} سم</p>`;
}

/* ---------- shop filter ---------- */
const shop = { c: 'all', ready: false, w: 0, s: '' };
function drawShop() {
  const g = $('#shopGrid'); if (!g) return;
  let l = D.P.filter(p => (shop.c === 'all' || p.cat === shop.c) && (!shop.ready || isReady(p, p.colors && p.colors[0][0])) && (!+shop.w || Math.min(p.w, ...(p.sizes || []).map(z => z[2])) <= +shop.w));
  if (shop.s) l = [...l].sort((a, b) => (a.price - b.price) * (shop.s === 'lo' ? 1 : -1));
  $('.count').textContent = l.length ? (l.length === 1 ? 'قطعة واحدة' : l.length === 2 ? 'قطعتين' : `${l.length} ${l.length < 11 ? 'قطع' : 'قطعة'}`) : '';
  g.innerHTML = l.map(p => card(p)).join('') || `<div class="nores"><p>مفيش قطعة بالمواصفات دي.</p><button class="btn ghost" data-act="clear">شيل الفلاتر</button></div>`;
}

/* ---------- pdp ---------- */
const optQs = () => new URLSearchParams(Object.entries({ c: pdp.c, s: pdp.s, d: pdp.dir }).filter(x => x[1]));
function drawPdp() {
  const p = byId(pdp.id); if (!p || !$('.pdp')) return;
  const pr = priceOf(p, pdp.s), z = D.ZONES.find(x => x[0] === zone), r = isReady(p, pdp.c, pdp.s, pdp.dir), ship = shipFor(pr, z);
  $('[data-price]').innerHTML = priceTag(pr, p.old) + planLine(pr);
  const cn = $('[data-cn]'); if (cn) cn.textContent = colorName(p, pdp.c);
  $$('[data-main]').forEach(i => { const s = pic(p, pdp.c); if (!i.src.endsWith(s)) i.src = s; i.style.transform = pdp.dir === 'right' ? 'scaleX(-1)' : ''; });
  $('[data-dw]').textContent = widthOf(p, pdp.s) + ' سم'; $('[data-w]').textContent = widthOf(p, pdp.s) + ' سم';
  $('[data-dl]').innerHTML = `<b>التوصيل المتوقع: ${fmt(day((r ? D.READY_DAYS : D.MADE_DAYS) + z[3]))}</b><span>${r ? 'في المعرض دلوقتي.' : `بالطلب، والتصنيع والتوصيل حوالي ${D.MADE_DAYS + z[3]} يوم.`} التوصيل والتركيب ${ship ? egp(ship) : 'مجاني'}.</span>`;
  $('[data-ret]').textContent = r ? (p.m ? 'ما عجبكش؟ رجّعه خلال 14 يوم وادفع النقل بس.' : 'ما عجبتكش؟ رجّعها خلال 14 يوم وادفع النقل بس.') : (p.m ? 'بيتصنّع بعد طلبك، وبيرجع بس لو فيه عيب.' : 'بتتصنّع بعد طلبك، وبترجع بس لو فيها عيب.');
  const up = $('.up'), us = up && setOf(up.getAttribute('href').split(/[/?]/)[2]); if (us && mainOf(us) === p) up.href = `#/set/${us.id}?` + optQs();
  $('[data-sp]').innerHTML = egp(pr);
  const f = $('[data-fit]'); if (f) drawFit(f);
}

/* ---------- cart drawer ---------- */
const dlg = $('#cart');
function cartHtml() {
  if (!cart.length) return `<div class="empty"><h3>السلة فاضية</h3><p>ابدأ من أوضة كاملة، أو من قطعة واحدة.</p><a class="btn" href="#/rooms">الأوض الكاملة</a></div>`;
  const t = totals();
  return `<ul class="lines">${cart.map(l => { const x = l.last && D.LAST.find(y => y.id === l.last), p = byId(x ? x.of : l.id), c = x ? x.color : l.c, k = esc(lineKey(l));
    return `<li><img src="${pic(p, c, 1)}" width="88" height="71" alt="" ${l.dir === 'right' ? 'style="transform:scaleX(-1)"' : ''}><div><b>${p.name}</b><p>${[c && colorName(p, c), l.s && sizeOf(p, l.s)[1], l.dir && DIR[l.dir], x && 'آخر قطعة'].filter(Boolean).join('، ') || p.kind}</p>
      <div class="qty">${x ? '' : `<button data-act="dec" data-k="${k}" aria-label="قلّل ${p.name}">−</button><span>${l.q}</span><button data-act="inc" data-k="${k}" aria-label="زوّد ${p.name}">+</button>`}<button class="lnk" data-act="rm" data-k="${k}" aria-label="شيل ${p.name}">شيل</button></div></div><span class="lp">${egp(linePrice(l) * l.q)}</span></li>`; }).join('')}</ul>
    ${t.near.filter(n => n[1].length <= 2).slice(0, 1).map(([s, m, sv]) => `<div class="near"><p>ناقصك ${m.map(([id, q]) => (q > 1 ? `<bdi>${q}×</bdi> ` : '') + byId(id).name).join(' و')} وتاخد سعر ${s.name}. هتوفّر ${egp(sv)}.</p><button class="btn sm ghost" data-act="complete" data-id="${s.id}">كمّل الأوضة</button></div>`).join('')}
    ${sums(t)}<a class="btn" href="#/checkout">كمّل الطلب</a>`;
}
const sums = t => `<dl class="sums"><div><dt>القطع</dt><dd>${egp(t.sub)}</dd></div>${t.hits.map(([s, v]) => `<div class="g"><dt>خصم ${s.name}</dt><dd>${egp(v)}<span aria-hidden="true">−</span></dd></div>`).join('')}<div><dt>توصيل وتركيب، ${t.z[1]}</dt><dd>${t.ship ? egp(t.ship) : 'مجاني'}</dd></div><div class="tot"><dt>الإجمالي</dt><dd>${egp(t.total)}</dd></div></dl><p class="fine">التوصيل المتوقع: ${fmt(day(t.days))}${t.allReady ? '' : '، عشان فيه حاجة بتتصنّع بالطلب'}.</p>`;
function drawCart() { $('#cartBody').innerHTML = cartHtml(); const s = $('[data-sum]'); if (s) drawSum(); }
dlg.addEventListener('close', () => { if (document.activeElement === document.body) $('#cartBtn').focus(); });
function openCart() { drawCart(); if (!dlg.open) dlg.showModal(); }
function drawSum() {
  const t = totals(), s = $('[data-sum]'); if (!s) return; if (!cart.length) return render();
  s.innerHTML = `<h2 class="h-ar">طلبك</h2><ul class="lines sm">${cart.map(l => { const x = l.last && D.LAST.find(y => y.id === l.last), p = byId(x ? x.of : l.id), c = x ? x.color : l.c; return `<li><img src="${pic(p, c, 1)}" width="60" height="48" alt="" ${l.dir === 'right' ? 'style="transform:scaleX(-1)"' : ''}><div><b>${l.q > 1 ? `<bdi>${l.q}×</bdi> ` : ''}${p.name}</b><p>${[c && colorName(p, c), l.s && sizeOf(p, l.s)[1], l.dir && DIR[l.dir], x && 'آخر قطعة'].filter(Boolean).join('، ')}</p></div><span class="lp">${egp(linePrice(l) * l.q)}</span></li>`; }).join('')}</ul>${sums(t)}<button class="lnk" data-act="cart">عدّل السلة</button>`;
  const pl = plan(t.goods);
  $('[data-pay=dep]').innerHTML = `${egp(pl.dep)} لما نأكد، و${egp(t.total - pl.dep)} عند الاستلام`;
  $('[data-pay=ins]').innerHTML = `مقدم ${egp(pl.dep)}، وبعده ${egp(pl.m)} × ${D.MONTHS} شهر${t.ship ? `. التوصيل ${egp(t.ship)} عند الاستلام` : ''}`;
  $('[data-due]').innerHTML = `<p><span>الإجمالي</span><b>${egp(t.total)}</b></p><p class="fine">التوصيل المتوقع: ${fmt(day(t.days))}</p>`;
}

/* ---------- toast, menu ---------- */
let tt; function toast(m) { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3200); }
const menu = $('#menu');

/* ---------- forms ---------- */
const digits = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/[^\d]/g, '').replace(/^(00)?20(?=0?1)/, '').replace(/^(?=1\d{9}$)/, '0');
function check(f, need) {
  let first; need.forEach(([n, test, msg]) => { const i = f.elements[n], e = $('#e-' + n), bad = !test(i.value.trim()); e.hidden = !bad; e.textContent = bad ? msg : ''; i.setAttribute('aria-invalid', bad); bad ? i.setAttribute('aria-describedby', 'e-' + n) : i.removeAttribute('aria-describedby'); if (bad && !first) first = i; });
  if (first) first.focus(); return !first;
}
const vName = ['name', v => v.length >= 2, 'اكتب اسمك'], vPhone = ['phone', v => /^01[0125]\d{8}$/.test(digits(v)), 'اكتب رقم موبايل مصري من 11 رقم، يبدأ بـ01'];
function submit(e) {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); const v = n => f.elements[n].value.trim();
  if (f.dataset.form === 'visit') {
    if (!check(f, [vName, vPhone])) return;
    const when = `${v('day')} الساعة ${v('time')}`;
    store.set('last', { kind: 'visit', when, msg: `حجز ميعاد زيارة\n${when}\nالاسم: ${v('name')}\nالموبايل: ${digits(v('phone'))}${v('what') ? `\nعايز يشوف: ${v('what')}` : ''}` });
  } else {
    if (!cart.length) return;
    if (!check(f, [vName, vPhone, ['addr', x => x.length >= 5, 'اكتب العنوان بالتفصيل'], ['floor', x => x.length > 0, 'اكتب الدور عشان نرتّب الطلوع']])) return;
    const t = totals(), pl = plan(t.goods), ins = /^تقسيط/.test(v('pay')), no = 'M' + String(Date.now()).slice(-6);
    const ls = cart.map(l => { const x = l.last && D.LAST.find(y => y.id === l.last), p = byId(x ? x.of : l.id), c = x ? x.color : l.c; return `${l.q} × ${[p.name, c && colorName(p, c), l.s && sizeOf(p, l.s)[1], l.dir && DIR[l.dir], x && 'آخر قطعة'].filter(Boolean).join('، ')}: ${nf(linePrice(l) * l.q)}`; });
    const msg = [`طلب جديد ${no}`, '', ...ls, ...t.hits.map(([s, m]) => `خصم ${s.name}: ${nf(m)}`), `توصيل ${t.z[1]}: ${t.ship ? nf(t.ship) : 'مجاني'}`, `الإجمالي: ${nf(t.total)} جنيه`, '', `الدفع: ${v('pay')}`, ...(ins ? [`المقدم بعد التأكيد: ${nf(pl.dep)} جنيه`, `القسط: ${nf(pl.m)} جنيه × ${D.MONTHS} شهر، بعد الموافقة`, ...(t.ship ? [`التوصيل عند الاستلام: ${nf(t.ship)} جنيه`] : [])] : [`العربون بعد التأكيد: ${nf(pl.dep)} جنيه`, `الباقي عند الاستلام: ${nf(t.total - pl.dep)} جنيه`]), '', `الاسم: ${v('name')}`, `الموبايل: ${digits(v('phone'))}`, `العنوان: ${v('addr')}، الدور ${v('floor')}، ${v('lift')}`, `ميعاد التوصيل المتوقع: ${fmt(day(t.days))}`].join('\n');
    store.set('last', { kind: 'order', no, phone: digits(v('phone')), msg }); store.set('sold', [...store.get('sold', []), ...cart.filter(l => l.last).map(l => l.last)]); cart = []; save(); draft.clear();
  }
  location.hash = '#/done';
}

/* ---------- events ---------- */
const acts = {
  cardcolor(b) { const p = byId(b.dataset.id), c = b.closest('.card'); $('.card-img img', c).src = pic(p, b.dataset.c, 1); $$('.mini-sw button', c).forEach(x => x.setAttribute('aria-pressed', x === b)); const r = isReady(p, b.dataset.c), s = $('.stock', c); s.textContent = stockText(r); s.classList.toggle('yes', r); $$('a', c).forEach(a => a.href = `#/p/${p.id}?c=${b.dataset.c}`); },
  cloth(b) { const r = b.closest('[data-cloth]'), p = byId('sofa'), i = $('.cloth-img img', r); $$('.sws button', r).forEach(x => x.setAttribute('aria-pressed', x === b)); i.src = pic(p, b.dataset.c); i.alt = `${p.name}، ${colorName(p, b.dataset.c)}`; },
  room(b) { $$('.tabs button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#room').innerHTML = setBlock(setOf(b.dataset.id), 0); },
  addset(b) {
    const s = setOf(b.dataset.id), have = id => cart.reduce((t, l) => t + (l.id === id ? l.q : 0), 0);
    /* لو فيه جزء من الأوضة في السلة، بنكمّل عليه بدل ما القطعة تتكرر */
    const n = Math.min(...s.items.map(([id, q]) => Math.floor(have(id) / q))), left = s.items.map(([id, q]) => Math.min(q, have(id) - n * q)), part = left.some(Boolean);
    const lines = s.items.map(([id, q], i) => setLine(s, id, q - left[i])).filter(l => l.q > 0);
    if (lines.some(l => l.q + (cart.find(x => lineKey(x) === lineKey(l)) || { q: 0 }).q > MAX)) return toast(`أقصى عدد من القطعة الواحدة ${MAX}. لو محتاج أكتر، كلّمنا.`);
    lines.forEach(l => add(l, 1)); openCart(); if (part) toast('كمّلنا الأوضة على اللي في سلتك');
  },
  complete(b) { const h = totals().near.find(n => n[0].id === b.dataset.id); if (h) h[1].forEach(([id, q]) => add(setLine(h[0], id, q), 1)); drawCart(); ($('#cart [data-act=complete]') || $('#cart .x')).focus(); },
  addlast(b) { if (b.getAttribute('aria-disabled')) return b.textContent === 'اتباعت' ? 0 : openCart(); add({ last: b.dataset.id }); $$(`[data-act=addlast][data-id="${b.dataset.id}"]`).forEach(x => { x.setAttribute('aria-disabled', 'true'); x.textContent = 'في سلتك'; }); },
  addp() { add({ id: pdp.id, c: pdp.c, s: pdp.s, dir: pdp.dir || undefined }); },
  shot(b) { const t = $('.gal-tr'), f = t.children[+b.dataset.i]; t.scrollTo({ left: f.offsetLeft - t.offsetLeft - (t.clientWidth - f.clientWidth), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); },
  inc(b) { const l = cart.find(x => lineKey(x) === b.dataset.k); if (l.q < MAX) l.q++; save(); drawCart(); refocus('inc', b.dataset.k); },
  dec(b) { const l = cart.find(x => lineKey(x) === b.dataset.k); if (--l.q < 1) cart = cart.filter(x => x !== l); save(); drawCart(); refocus('dec', b.dataset.k); },
  rm(b) { cart = cart.filter(x => lineKey(x) !== b.dataset.k); save(); drawCart(); $$('[data-act=addlast]').forEach(x => { if (x.dataset.id === b.dataset.k) { x.removeAttribute('aria-disabled'); x.textContent = 'ضيف للسلة'; } }); $('#cart .x').focus(); },
  cart: openCart, closecart() { dlg.close(); }, menu() { menu.showModal(); }, closemenu() { menu.close(); },
  cat(b) { shop.c = b.dataset.c; stay('#/shop' + (shop.c === 'all' ? '' : '?c=' + shop.c)); $$('[data-act=cat]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawShop(); },
  clear() { Object.assign(shop, { c: 'all', ready: false, w: 0, s: '' }); stay('#/shop'); render(); },
  sample() { toast('ديمو: هنا العميل بيكتب عنوانه والعينات بتتبعتله'); },
  contact(b) { toast(`ديمو: هنا بيفتح ${b.dataset.k} بتاع المعرض`); }
};
const refocus = (a, k) => { const e = $$(`#cart [data-act=${a}]`).find(x => x.dataset.k === k) || $('#cart .x'); e && e.focus(); };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (b) return acts[b.dataset.act](b);
  if (e.target === dlg || e.target === menu) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close(); }
  if (e.target.closest('dialog a')) { dlg.close(); menu.close(); }
});
document.addEventListener('submit', submit);
/* بيانات الطلب بتفضل مكتوبة لو العميل خرج من الصفحة ورجع */
const draft = {
  save(f) { try { sessionStorage.setItem('matrah.draft', JSON.stringify(Object.fromEntries(['name', 'phone', 'addr', 'floor', 'lift'].map(n => [n, f.elements[n].value])))); } catch { /* private mode */ } },
  load() { const f = $('[data-form=order]'); if (!f) return; try { Object.entries(JSON.parse(sessionStorage.getItem('matrah.draft')) || {}).forEach(([n, v]) => { if (f.elements[n]) f.elements[n].value = v; }); } catch { /* فاضي */ } lift(); },
  clear() { try { sessionStorage.removeItem('matrah.draft'); } catch { /* private mode */ } }
};
const lift = () => { const l = $('[name=lift]'); if (l) $('.lift').hidden = l.selectedIndex !== 1; };
document.addEventListener('input', e => { const f = e.target.closest('[data-form=order]'); if (f) draft.save(f); });
document.addEventListener('input', e => { const i = e.target; if (i.getAttribute('aria-invalid') === 'true') { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); $('#e-' + i.name).hidden = true; } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-zone]')) { zone = t.value; store.set('zone', zone); drawPdp(); drawSum(); }
  if (t.name === 'day') drawSlots(); if (t.name === 'lift') lift();
  if (t.matches('[data-pick]')) { const s = setOf(t.dataset.set), b = t.closest('[data-info]'); pickOf(s)[t.dataset.pick] = t.value; b.innerHTML = setInfo(s, 'solo' in b.dataset); $(`[data-pick=${t.dataset.pick}]`, b).focus(); }
  if (t.matches('[data-f]')) { shop[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value; drawShop(); }
  if (t.closest('.pdp') && ['c', 's', 'd'].includes(t.name)) { pdp[t.name === 'd' ? 'dir' : t.name] = t.value; stay(`#/p/${pdp.id}?` + optQs()); drawPdp(); if (t.name !== 's') { const g = $('.gal-tr'); if (Math.abs(g.scrollLeft) > g.clientWidth * 1.5) g.scrollTo({ left: 0 }); } }
});

/* ---------- router ---------- */
const names = { home: 'أثاث بسعره ومقاسه', rooms: 'الأوض الكاملة', shop: 'كل القطع', fit: 'هتدخل عندك؟', offers: 'العروض', visit: 'احجز ميعاد', checkout: 'تأكيد الطلب', done: 'تم', returns: 'الاسترجاع والضمان' };
function drawSlots() { const d = $('[name=day]:checked'); if (!d) return; const [noon, two] = $$('[name=time]'); noon.disabled = 'fri' in d.dataset; if (noon.disabled && noon.checked) two.checked = true; }
/* زرار الرجوع بيرجع لنفس المكان، واللينك الجديد بيبدأ من فوق */
let first = 1, cur; history.scrollRestoration = 'manual';
const pos = (() => { try { return JSON.parse(sessionStorage.getItem('matrah.pos')) || {}; } catch { return {}; } })();
const stay = h => { history.replaceState({ k: cur }, '', h); };
addEventListener('scroll', () => { pos[cur] = scrollY; }, { passive: true });
addEventListener('pagehide', () => { try { sessionStorage.setItem('matrah.pos', JSON.stringify(pos)); } catch { /* private mode */ } });
function render() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?'), [r = '', id] = path.split('/'), q = new URLSearchParams(qs || '');
  const key = r || 'home', fn = Object.hasOwn(pages, key) ? pages[key] : pages.missing;
  if (key === 'shop') shop.c = D.CATS.some(c => c[0] === q.get('c')) ? q.get('c') : 'all';
  if (key === 'set' && setOf(id) && mainOf(setOf(id))) { const p = mainOf(setOf(id)), k = pickOf(setOf(id)); if (p.colors.some(c => c[0] === q.get('c'))) k.c = q.get('c'); if (p.sizes?.some(z => z[0] === q.get('s'))) k.s = q.get('s'); if (p.dir && Object.hasOwn(DIR, q.get('d') || '')) k.dir = q.get('d'); }
  dlg.open && dlg.close(); menu.open && menu.close();
  const m = $('#main'); m.innerHTML = fn(id); document.body.dataset.page = key;
  document.title = `${key === 'p' && byId(id) ? byId(id).name : key === 'set' && setOf(id) ? setOf(id).name : (Object.hasOwn(names, key) && names[key]) || 'مش موجودة'} | ${BRAND}`;
  $$('[data-nav]').forEach(a => a.dataset.nav === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (key === 'p' && q.get('c') && byId(id)?.colors?.some(c => c[0] === q.get('c'))) { pdp.c = q.get('c'); const i = $(`.pdp input[name=c][value="${pdp.c}"]`); if (i) i.checked = true; }
  if (key === 'p' && $('.pdp')) [['s', 's'], ['d', 'dir']].forEach(([n, k]) => { const i = $$(`.pdp input[name=${n}]`).find(x => x.value === q.get(n)); if (i) { i.checked = true; pdp[k] = i.value; } });
  drawShop(); $$('[data-fit]').forEach(bindFit); drawPdp(); drawSum(); drawSlots(); draft.load(); openNow();
  const g = $('.gal-tr'); if (g) { g.addEventListener('scroll', () => { const i = Math.round(Math.abs(g.scrollLeft) / g.firstElementChild.clientWidth); $$('.gal-n button').forEach((b, j) => b.setAttribute('aria-current', i === j)); }, { passive: true });
    const row = $('.buy-row'), st = $('.stick'); new IntersectionObserver(([e]) => { const on = !e.isIntersecting && e.boundingClientRect.top < 0; st.classList.toggle('on', on); document.body.classList.toggle('stuck', on); st.setAttribute('aria-hidden', !on); $('button', st).tabIndex = on ? 0 : -1; }, { rootMargin: '0px 0px 100000px 0px' }).observe(row); } else document.body.classList.remove('stuck');
  cur = history.state?.k; if (!cur) { cur = Date.now() + '-' + Math.random(); history.replaceState({ k: cur }, ''); } scrollTo(0, pos[cur] || 0); if (!first) { m.focus({ preventScroll: true }); } first = 0;
}
function openNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const o = p.weekday === 'Fri' ? 14 : 11, on = +p.hour >= o && +p.hour < 23;
  $$('[data-open]').forEach(e => { e.textContent = on ? 'فاتحين دلوقتي' : 'قافلين دلوقتي'; e.classList.toggle('on', on); });
}
$$('[data-brand]').forEach(e => { e.textContent = BRAND; }); if (to) document.body.classList.add('is-to');
badge();
addEventListener('storage', e => { if (e.key !== 'matrah.cart' && e.key !== null) return; cart = loadCart(); badge(); dlg.open ? drawCart() : drawSum(); });
addEventListener('hashchange', render); render();
})();
