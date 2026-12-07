/* WeBoo — scriptul paginii Portofoliu (JavaScript simplu, fără biblioteci).
   Folosește aceleași efecte ca pagina principală: antet care se schimbă la derulare,
   meniu pe telefon, apariția treptată a textelor și politica de confidențialitate. */
(() => {
  'use strict';
  const root = document.documentElement;
  root.lang = 'ro';
  const EDIT = root.hasAttribute('data-editing'); // modul editare din panoul de administrare
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- cuvinte animate în titluri ---------- */
  function splitWords(el) {
    const walk = node => {
      Array.from(node.childNodes).forEach(child => {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'w';
            const i = document.createElement('span'); i.className = 'wi'; i.textContent = part;
            w.appendChild(i); frag.appendChild(w);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1) walk(child);
      });
    };
    walk(el);
    $$('.wi', el).forEach((s, i) => s.style.setProperty('--i', i));
  }
  if (!EDIT) $$('[data-split], [data-reveal="split"]').forEach(splitWords);

  /* ---------- apariție la derulare ---------- */
  if (!RM() && !EDIT && 'IntersectionObserver' in window) {
    const els = $$('[data-reveal]');
    els.forEach(el => { if (el.getBoundingClientRect().top > innerHeight * 0.92) el.classList.add('is-pending'); });
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.remove('is-pending');
      io.unobserve(e.target);
    }), { rootMargin: '0px 0px -8% 0px' });
    els.forEach(el => io.observe(el));
  }

  /* ---------- antet, bară de progres ---------- */
  const header = $('#header');
  const progress = $('.progress');
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    header.classList.toggle('is-scrolled', scrollY > 40);
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.setProperty('--sp', max > 0 ? (scrollY / max).toFixed(4) : 0);
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---------- indicatorul sub „Portofoliu” ---------- */
  const indicator = $('.nav-indicator');
  const placeIndicator = () => {
    const a = $('.nav a.is-active span');
    if (!a || !indicator) return;
    const nr = indicator.parentElement.getBoundingClientRect(), r = a.getBoundingClientRect();
    indicator.style.setProperty('--ix', (r.left - nr.left) + 'px');
    indicator.style.setProperty('--iw', r.width + 'px');
    indicator.classList.add('is-on');
  };
  addEventListener('resize', placeIndicator);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeIndicator); else placeIndicator();

  /* ---------- meniul de pe telefon ---------- */
  const burger = $('.burger');
  const menu = $('#meniu-mobil');
  const openMenu = () => {
    root.classList.add('menu-open');
    burger.setAttribute('aria-expanded', 'true');
    burger.setAttribute('aria-label', 'Închide meniul');
    menu.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const f = menu.querySelector('a'); if (f) f.focus({ preventScroll: true }); }, 350);
  };
  const closeMenu = () => {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'Deschide meniul');
    menu.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  };
  burger.addEventListener('click', () => root.classList.contains('menu-open') ? closeMenu() : openMenu());
  $$('a', menu).forEach(a => a.addEventListener('click', closeMenu));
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

  /* ---------- derulare lină la proiecte ---------- */
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href').slice(1);
    const el = id && document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: RM() ? 'auto' : 'smooth', block: 'start' });
    history.replaceState(null, '', '#' + id);
  }));

  /* ---------- butoane magnetice ---------- */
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

  /* ---------- politica de confidențialitate și termeni și condiții ---------- */
  const openDialog = d => { if (d.showModal) { try { d.showModal(); } catch (err) { d.setAttribute('open', ''); } } else d.setAttribute('open', ''); };
  [['#privacy', '[data-privacy]', 'confidentialitate'], ['#terms', '[data-terms]', 'termeni']].forEach(([id, trigger, hash]) => {
    const d = $(id);
    if (!d) return;
    $$(trigger).forEach(b => b.addEventListener('click', e => { e.preventDefault(); openDialog(d); }));
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) { if (d.close) d.close(); else d.removeAttribute('open'); } });
    if (location.hash === '#' + hash) openDialog(d);
  });

  /* ---------- subsol ---------- */
  $('#year').textContent = new Date().getFullYear();
  $('#to-top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: RM() ? 'auto' : 'smooth' }));
})();
