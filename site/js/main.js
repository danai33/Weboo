/* WeBoo — scriptul site-ului (JavaScript simplu, fără biblioteci). */
(() => {
  'use strict';
  const root = document.documentElement;
  root.lang = 'ro';
  // în panoul de administrare pagina se deschide în modul editare: fără animațiile care schimbă textele
  const EDIT = root.hasAttribute('data-editing');

  /* ============ CONFIGURARE ============
     Completează datele de contact. Apar în subsol (coloana „Contact”); câmpurile goale nu apar pe site. */
  const CONFIG = {
    email: '',
    telefon: '',
    whatsapp: '',
    instagram: '',
    facebook: ''
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const RM = () => mqReduce.matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const header = $('#header');

  /* ---------- split words ---------- */
  function splitWords(el) {
    const walk = node => {
      Array.from(node.childNodes).forEach(child => {
        if (child.nodeType === 3) {
          const parts = child.textContent.split(/(\s+)/);
          const frag = document.createDocumentFragment();
          parts.forEach(p => {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'w';
            const i = document.createElement('span'); i.className = 'wi'; i.textContent = p;
            w.appendChild(i); frag.appendChild(w);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1) walk(child);
      });
    };
    walk(el);
    $$('.wi', el).forEach((s, idx) => s.style.setProperty('--i', idx));
  }
  if (!EDIT) $$('[data-split], [data-reveal="split"]').forEach(splitWords);

  /* ---------- reveal on scroll ---------- */
  const onRevealFns = [];
  function setupReveal() {
    const els = $$('[data-reveal]');
    if (RM() || !('IntersectionObserver' in window)) return;
    const vh = innerHeight;
    els.forEach(el => { if (el.getBoundingClientRect().top > vh * 0.92) el.classList.add('is-pending'); });
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        e.target.classList.remove('is-pending');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    els.forEach(el => io.observe(el));
  }
  if (!EDIT) setupReveal();

  /* ---------- count-up prices & term bars ---------- */
  (function () {
    const counters = $$('[data-count]');
    const bars = $$('.term-bar');
    if (RM() || EDIT || !('IntersectionObserver' in window)) return;
    const vh = innerHeight;
    bars.forEach(b => { if (b.getBoundingClientRect().top > vh * 0.9) b.classList.add('is-pending'); });
    // ținta animației e chiar prețul scris pe pagină (poate fi schimbat din panoul de administrare)
    counters.forEach(c => { c.dataset.final = c.textContent; c.dataset.count = c.textContent.replace(/[^\d]/g, ''); });
    const pend = counters.filter(c => c.dataset.count && c.getBoundingClientRect().top > vh * 0.9);
    pend.forEach(c => { c.textContent = '0'; });
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        const el = e.target; io.unobserve(el);
        if (el.classList.contains('term-bar')) { el.classList.remove('is-pending'); return; }
        if (!pend.includes(el)) return;
        const target = +el.dataset.count, dur = 1500, t0 = performance.now();
        const step = now => {
          const k = clamp((now - t0) / dur, 0, 1), eased = 1 - Math.pow(1 - k, 4);
          el.textContent = k < 1 ? String(Math.round(target * eased)) : el.dataset.final;
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    counters.forEach(c => io.observe(c));
    bars.forEach(b => io.observe(b));
  })();

  /* ---------- pause ambient animations offscreen ---------- */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => e.target.classList.toggle('is-offscreen', !e.isIntersecting)), { rootMargin: '120px 0px' });
    $$('.hero, .marquee, .welcome, .details, .packages, .about').forEach(s => io.observe(s));
  }

  /* ---------- smooth anchor navigation ---------- */
  function goTo(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: RM() ? 'auto' : 'smooth', block: 'start' });
  }
  $$('[data-nav]').forEach(a => a.addEventListener('click', e => {
    const href = a.getAttribute('href') || '';
    if (!href.startsWith('#')) return;
    e.preventDefault();
    closeMenu();
    goTo(href.slice(1));
  }));

  /* ---------- active section indicator ---------- */
  const navLinks = $$('.nav a[data-target]');
  const indicator = $('.nav-indicator');
  const navMap = { acasa: 'acasa', 'bun-venit': 'acasa', servicii: 'servicii', pachete: 'pachete', detalii: 'pachete', proces: 'proces', portofoliu: 'portofoliu', despre: 'despre' };
  let activeId = 'acasa';
  function moveIndicator() {
    const a = navLinks.find(l => l.dataset.target === activeId);
    navLinks.forEach(l => l.classList.toggle('is-active', l === a));
    navLinks.forEach(l => { if (l === a) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current'); });
    if (!a || !indicator) return;
    const span = a.querySelector('span');
    const nr = indicator.parentElement.getBoundingClientRect(), r = span.getBoundingClientRect();
    indicator.style.setProperty('--ix', (r.left - nr.left) + 'px');
    indicator.style.setProperty('--iw', r.width + 'px');
    indicator.classList.add('is-on');
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { activeId = navMap[e.target.dataset.section] || activeId; moveIndicator(); } });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('[data-section]').forEach(s => io.observe(s));
  }
  addEventListener('resize', moveIndicator);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(moveIndicator);

  /* ---------- mobile menu ---------- */
  const burger = $('.burger');
  const menu = $('#meniu-mobil');
  let lastFocus = null;
  function openMenu() {
    lastFocus = document.activeElement;
    root.classList.add('menu-open');
    burger.setAttribute('aria-expanded', 'true');
    burger.setAttribute('aria-label', 'Închide meniul');
    menu.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const f = menu.querySelector('a'); f && f.focus({ preventScroll: true }); }, 350);
  }
  function closeMenu() {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'Deschide meniul');
    menu.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (lastFocus && lastFocus === burger) burger.focus({ preventScroll: true });
  }
  burger.addEventListener('click', () => root.classList.contains('menu-open') ? closeMenu() : openMenu());
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMenu();
    if (e.key === 'Tab' && root.classList.contains('menu-open')) {
      const f = [burger, ...$$('a', menu)];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  matchMedia('(min-width: 1081px)').addEventListener('change', e => { if (e.matches) closeMenu(); });

  /* ---------- magnetic buttons ---------- */
  if (fine && !EDIT) {
    $$('.magnetic').forEach(el => {
      el.addEventListener('pointermove', e => {
        if (RM()) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) / r.width, y = (e.clientY - r.top - r.height / 2) / r.height;
        el.style.transform = `translate3d(${x * 10}px, ${y * 8}px, 0)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }

  /* ---------- custom cursor ---------- */
  const cursor = $('.cursor');
  if (fine && cursor && !RM() && !EDIT) {
    let cx = -100, cy = -100, tx = -100, ty = -100, raf = 0;
    const tick = () => {
      cx += (tx - cx) * 0.2; cy += (ty - cy) * 0.2;
      cursor.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.3 ? requestAnimationFrame(tick) : 0;
    };
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      tx = e.clientX; ty = e.clientY;
      cursor.classList.add('is-on');
      const t = e.target;
      cursor.classList.toggle('is-hover', !!(t.closest && t.closest('a, button, label, select, input, textarea, .pkg')));
      cursor.classList.toggle('is-dark', !!(t.closest && t.closest('.dark, .details, .marquee, .pkg--adv, .pkg--premium, .mobile-menu')));
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    document.addEventListener('pointerleave', () => cursor.classList.remove('is-on'));
  }

  /* ---------- hero parallax (pointer) ---------- */
  const stage = $('#comp');
  const hero = $('.hero');
  if (fine && stage) {
    hero.addEventListener('pointermove', e => {
      if (RM()) return;
      const r = hero.getBoundingClientRect();
      stage.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      stage.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    hero.addEventListener('pointerleave', () => { stage.style.setProperty('--px', 0); stage.style.setProperty('--py', 0); });
  }

  /* ---------- packages: expand, tilt, spotlight, carousel ---------- */
  $$('.inc-toggle').forEach(btn => btn.addEventListener('click', () => {
    const card = btn.closest('.pkg');
    const open = !card.classList.contains('is-open');
    card.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.querySelector('.lbl').textContent = open ? btn.dataset.less : btn.dataset.more;
  }));
  if (EDIT) $$('.pkg').forEach(card => card.classList.add('is-open'));
  if (fine && !EDIT) {
    $$('.pkg').forEach(card => {
      const inner = $('.pkg-inner', card);
      card.addEventListener('pointermove', e => {
        if (RM()) return;
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        inner.style.setProperty('--ry', ((x - 0.5) * 5).toFixed(2) + 'deg');
        inner.style.setProperty('--rx', ((0.5 - y) * 4).toFixed(2) + 'deg');
        inner.style.setProperty('--sx', (x * 100).toFixed(1) + '%');
        inner.style.setProperty('--sy', (y * 100).toFixed(1) + '%');
      });
      card.addEventListener('pointerleave', () => { inner.style.setProperty('--rx', '0deg'); inner.style.setProperty('--ry', '0deg'); });
    });
  }
  const grid = $('#pkg-grid');
  const pagerOut = $('.pager output');
  const pagerBtns = $$('.pager button');
  function pkgIndex() {
    const cards = $$('.pkg', grid);
    const gl = grid.getBoundingClientRect().left;
    let best = 0, bd = Infinity;
    cards.forEach((c, i) => { const d = Math.abs(c.getBoundingClientRect().left - gl - parseFloat(getComputedStyle(grid).paddingLeft)); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function updatePager() {
    const i = pkgIndex();
    pagerOut.textContent = String(i + 1).padStart(2, '0') + ' / 03';
    pagerBtns[0].disabled = grid.scrollLeft < 8;
    pagerBtns[1].disabled = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 8;
  }
  function scrollToCard(i) {
    const cards = $$('.pkg', grid);
    const c = cards[clamp(i, 0, cards.length - 1)];
    if (!c) return;
    grid.scrollTo({ left: c.offsetLeft - parseFloat(getComputedStyle(grid).paddingLeft), behavior: RM() ? 'auto' : 'smooth' });
  }
  pagerBtns.forEach(b => b.addEventListener('click', () => scrollToCard(pkgIndex() + Number(b.dataset.pg))));
  let pgRaf = 0;
  grid.addEventListener('scroll', () => { if (!pgRaf) pgRaf = requestAnimationFrame(() => { pgRaf = 0; updatePager(); }); }, { passive: true });
  addEventListener('resize', updatePager);
  updatePager();

  /* ---------- contact details from CONFIG (footer) ---------- */
  (function () {
    const foot = $('#foot-contact'), soc = $('#foot-social-list');
    const digits = s => s.replace(/[^\d+]/g, '');
    const items = [];
    if (CONFIG.email) items.push({ label: CONFIG.email, href: 'mailto:' + CONFIG.email });
    if (CONFIG.telefon) items.push({ label: CONFIG.telefon, href: 'tel:' + digits(CONFIG.telefon) });
    if (CONFIG.whatsapp) items.push({ label: 'WhatsApp', href: 'https://wa.me/' + digits(CONFIG.whatsapp).replace('+', ''), ext: true });
    items.forEach(it => {
      const li = document.createElement('li');
      const a = document.createElement('a'); a.href = it.href; a.textContent = it.label; a.className = 'link-u';
      if (it.ext) { a.target = '_blank'; a.rel = 'noopener'; }
      li.appendChild(a); foot.appendChild(li);
    });
    if (items.length) $('#foot-contact-col').hidden = false;
    const socials = [['Instagram', CONFIG.instagram], ['Facebook', CONFIG.facebook]].filter(s => s[1]);
    socials.forEach(([n, url]) => { const li = document.createElement('li'); const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.className = 'link-u'; a.textContent = n; li.appendChild(a); soc.appendChild(li); });
    if (socials.length) $('#foot-social').hidden = false;
  })();

  /* ---------- politica de confidențialitate și termeni și condiții ---------- */
  const openDialog = d => { if (d.showModal) { try { d.showModal(); } catch (err) { d.setAttribute('open', ''); } } else d.setAttribute('open', ''); };
  [['#privacy', '[data-privacy]', 'confidentialitate'], ['#terms', '[data-terms]', 'termeni']].forEach(([id, trigger, hash]) => {
    const d = $(id);
    if (!d) return;
    $$(trigger).forEach(b => b.addEventListener('click', e => { e.preventDefault(); openDialog(d); }));
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) { if (d.close) d.close(); else d.removeAttribute('open'); } });
    if (location.hash === '#' + hash) openDialog(d);
  });

  /* ---------- footer ---------- */
  $('#year').textContent = new Date().getFullYear();
  $('#to-top').addEventListener('click', () => { goTo('acasa'); setTimeout(() => $('.logo').focus({ preventScroll: true }), RM() ? 0 : 700); });

  /* ---------- details lens ---------- */
  const details = $('#detalii');
  const lensRing = $('.lens-ring', details);
  let lensHover = false, lensVisible = false, lensT0 = performance.now(), lensRaf = 0;
  function setLens(x, y) {
    details.style.setProperty('--lx', x + 'px'); details.style.setProperty('--ly', y + 'px');
    lensRing.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }
  function lensIdle(now) {
    lensRaf = 0;
    if (lensHover || !lensVisible) return;
    const w = details.clientWidth, h = details.clientHeight, t = (now - lensT0) / 1000;
    setLens(w * (0.58 + 0.24 * Math.sin(t * 0.23)), h * (0.42 + 0.22 * Math.sin(t * 0.31 + 1.2)));
    if (!RM()) lensRaf = requestAnimationFrame(lensIdle);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => es.forEach(e => { lensVisible = e.isIntersecting; if (lensVisible && !lensRaf) lensRaf = requestAnimationFrame(lensIdle); }), { threshold: 0 }).observe(details);
  } else { lensVisible = true; }
  requestAnimationFrame(lensIdle);
  if (fine) {
    details.addEventListener('pointermove', e => {
      const r = details.getBoundingClientRect();
      lensHover = true; setLens(e.clientX - r.left, e.clientY - r.top);
    });
    details.addEventListener('pointerleave', () => { lensHover = false; lensT0 = performance.now() - 2000; if (!lensRaf) lensRaf = requestAnimationFrame(lensIdle); });
  }

  /* ---------- scroll-driven updates ---------- */
  const progress = $('.progress');
  const track = $('#process-track');
  const stages = $$('.stage', track);
  const rows = $$('.details-title .row');
  const aboutDraw = $('#about-draw');
  const aboutEboo = $('#about-eboo');
  const aboutFig = $('#about-fig');
  const vertical = matchMedia('(max-width: 900px)');
  const wlFig = $('#wl-fig');
  const pline = $('#process-line');
  const plFill = $('.pl-fill', pline);
  function buildLine() {
    const W = Math.max(320, track.clientWidth);
    const s = x => (x / 1000 * W).toFixed(1);
    const d = `M${s(0)} 100 C ${s(70)} 100, ${s(80)} 46, ${s(125)} 46 C ${s(230)} 46, ${s(270)} 154, ${s(375)} 154 C ${s(480)} 154, ${s(520)} 46, ${s(625)} 46 C ${s(730)} 46, ${s(770)} 154, ${s(875)} 154 C ${s(920)} 154, ${s(940)} 100, ${s(1000)} 100`;
    pline.setAttribute('viewBox', `0 0 ${W} 200`);
    $$('path', pline).forEach(path => path.setAttribute('d', d));
  }
  buildLine();
  addEventListener('resize', buildLine);
  let ticking = false;
  function onScroll() {
    ticking = false;
    const y = scrollY, vh = innerHeight;
    header.classList.toggle('is-scrolled', y > 40);
    const max = document.documentElement.scrollHeight - vh;
    progress.style.setProperty('--sp', max > 0 ? (y / max).toFixed(4) : 0);

    const rm = RM();
    // process line
    const tr = track.getBoundingClientRect();
    let p = rm ? 1 : clamp((vh * 0.82 - tr.top) / (tr.height * 0.55 + vh * 0.2), 0, 1);
    track.style.setProperty('--p', p.toFixed(4));
    plFill.style.strokeDashoffset = (1 - p).toFixed(4);
    stages.forEach((s, i) => {
      let th;
      if (vertical.matches) {
        const sr = s.getBoundingClientRect();
        th = (sr.top + 20 - tr.top) / Math.max(1, tr.height);
      } else th = (i * 2 + 1) / 8;
      s.classList.toggle('is-on', p >= th - 0.01);
    });

    // welcome photo: slow drift inside the arch
    const wr = wlFig.getBoundingClientRect();
    if (wr.bottom > 0 && wr.top < vh) {
      const k = rm ? 0 : (vh - wr.top) / (vh + wr.height) - 0.5;
      wlFig.style.setProperty('--wp', (k * -44).toFixed(1) + 'px');
    }

    // details title drift
    const dr = details.getBoundingClientRect();
    if (dr.bottom > 0 && dr.top < vh && !rm) {
      const k = (vh - dr.top) / (vh + dr.height) - 0.5;
      rows.forEach(r => r.style.setProperty('--shift', (k * 120 * Number(r.dataset.shift)).toFixed(1) + 'px'));
    }

    // about logo draw
    const ar = aboutFig.getBoundingClientRect();
    const ap = rm ? 1 : clamp((vh * 0.9 - ar.top) / (vh * 0.65), 0, 1);
    aboutDraw.style.strokeDashoffset = (1 - ap).toFixed(4);
    aboutEboo.style.opacity = ap > 0.62 ? 1 : 0;
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();
})();
